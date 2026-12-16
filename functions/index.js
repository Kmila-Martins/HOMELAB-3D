// ============================================
// CLOUD FUNCTIONS - Mercado Pago Checkout + PIX + Frete
// ============================================

const crypto = require('crypto');
const functionsV1 = require('firebase-functions/v1');
const functions = functionsV1.region('southamerica-east1');
const HttpsError = functionsV1.https.HttpsError;
const admin = require('firebase-admin');

// Garante que as funcoes HTTPS sejam invocaveis publicamente (a autorizacao fica no codigo)
const publicFn = functions.runWith({
  invoker: 'public',
  secrets: ['MERCADOPAGO_ACCESS_TOKEN', 'MELHOR_ENVIO_TOKEN']
});

admin.initializeApp();

const WEBHOOK_URL = 'https://southamerica-east1-homelab-3d.cloudfunctions.net/mpWebhook';

let client;
let prefClass;
let payClass;

function getClient() {
  if (!client) {
    if (!process.env.MERCADOPAGO_ACCESS_TOKEN) {
      throw new HttpsError('internal', 'Access Token do Mercado Pago nao configurado');
    }
    const { MercadoPagoConfig, Preference, Payment } = require('mercadopago');
    prefClass = Preference;
    payClass = Payment;
    client = new MercadoPagoConfig({ accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN });
  }
  return client;
}

function requireAuth(context) {
  if (!context.auth) {
    throw new HttpsError('unauthenticated', 'Login necessario');
  }
  return context.auth.uid;
}

// Busca o pedido no Firestore e garante que pertence ao usuario autenticado
async function getOwnedOrder(orderId, uid) {
  if (!orderId || typeof orderId !== 'string') {
    throw new HttpsError('invalid-argument', 'orderId obrigatorio');
  }
  const ref = admin.firestore().collection('pedidos').doc(orderId);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Pedido nao encontrado');
  }
  const order = snap.data();
  if (order.userId !== uid) {
    throw new HttpsError('permission-denied', 'Pedido nao pertence ao usuario');
  }
  return { ref, order };
}

// ============================================
// CRIAR SESSAO DE CHECKOUT DO MERCADO PAGO (cartao e outros)
// Os itens, frete e total vem do pedido salvo no Firestore, nao do cliente
// ============================================
exports.createCheckoutSession = publicFn.https.onCall(async (data, context) => {
  try {
    const uid = requireAuth(context);
    const { orderId, successUrl, cancelUrl } = data || {};
    const { ref, order } = await getOwnedOrder(orderId, uid);

    if (order.status !== 'pending') {
      throw new HttpsError('failed-precondition', 'Pedido nao esta pendente');
    }
    if (!Array.isArray(order.items) || order.items.length === 0) {
      throw new HttpsError('invalid-argument', 'Pedido sem itens');
    }

    const lineItems = order.items.map(item => ({
      title: String(item.name || 'Produto'),
      quantity: Math.max(1, Math.floor(Number(item.quantity) || 0)),
      unit_price: Number(item.price),
      currency_id: 'BRL',
      picture_url: item.image || undefined
    }));

    const shipping = Number(order.shipping && order.shipping.price) || 0;
    if (shipping > 0) {
      lineItems.push({
        title: 'Frete',
        quantity: 1,
        unit_price: shipping,
        currency_id: 'BRL'
      });
    }

    const customer = order.customer || {};
    const baseUrl = successUrl && /^https?:\/\//.test(successUrl) ? successUrl : 'https://homelab-3d.web.app/sucesso.html';
    const cancel = cancelUrl && /^https?:\/\//.test(cancelUrl) ? cancelUrl : 'https://homelab-3d.web.app/carrinho.html';

    getClient();
    const preference = new prefClass(getClient());
    const created = await preference.create({
      body: {
        items: lineItems,
        payer: {
          email: customer.email || undefined,
          name: customer.name || undefined
        },
        external_reference: orderId,
        back_urls: {
          success: baseUrl,
          failure: cancel,
          pending: cancel
        },
        auto_return: 'approved',
        notification_url: WEBHOOK_URL
      }
    });

    await ref.update({
      preferenceId: created.id,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    return {
      success: true,
      id: created.id,
      url: created.init_point
    };

  } catch (error) {
    console.error('Erro Mercado Pago checkout:', error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', error.message);
  }
});

// ============================================
// CRIAR PAGAMENTO PIX VIA MERCADO PAGO
// Valor, cliente e descricao vem do pedido salvo no Firestore
// ============================================
exports.createPixPayment = publicFn.https.onCall(async (data, context) => {
  try {
    const uid = requireAuth(context);
    const { orderId } = data || {};
    const { ref, order } = await getOwnedOrder(orderId, uid);

    if (!['pending', 'awaiting_payment'].includes(order.status)) {
      throw new HttpsError('failed-precondition', 'Pedido nao esta aguardando pagamento');
    }

    const amount = Number(order.total);
    if (!(amount > 0)) {
      throw new HttpsError('invalid-argument', 'Valor do pedido invalido');
    }

    const customer = order.customer || {};
    const cpf = String(customer.cpf || '').replace(/\D/g, '');
    if (cpf.length !== 11) {
      throw new HttpsError('invalid-argument', 'CPF invalido');
    }
    const nameParts = String(customer.name || '').trim().split(/\s+/);

    getClient();
    const payment = await new payClass(getClient()).create({
      body: {
        transaction_amount: amount, // em reais
        description: `Pedido HOMELAB 3D #${orderId}`,
        payment_method_id: 'pix',
        payer: {
          email: customer.email,
          first_name: nameParts[0] || undefined,
          last_name: nameParts.slice(1).join(' ') || undefined,
          identification: {
            type: 'CPF',
            number: cpf
          }
        },
        notification_url: WEBHOOK_URL,
        external_reference: orderId
      }
    });

    const qrData = payment.point_of_interaction && payment.point_of_interaction.transaction_data;
    const pixCode = qrData ? qrData.qr_code : null;
    const qrCode = qrData ? qrData.qr_code_base64 : null;

    if (!pixCode) {
      throw new HttpsError('internal', 'Mercado Pago nao retornou o codigo PIX');
    }

    await ref.update({
      status: 'awaiting_payment',
      pixCode: pixCode,
      pixQrCode: qrCode || null,
      mercadopagoPaymentId: String(payment.id),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    return {
      success: true,
      pixCode: pixCode,
      qrCode: qrCode,
      pixCodeText: pixCode,
      paymentId: String(payment.id),
      expiresAt: null
    };

  } catch (error) {
    console.error('Erro PIX:', error);
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', error.message);
  }
});

// ============================================
// WEBHOOK DO MERCADO PAGO
// ============================================
function getWebhookPaymentId(req) {
  if (req.query) {
    if (req.query['data.id']) return req.query['data.id'];
    if (req.query.data && req.query.data.id) return req.query.data.id;
  }
  if (req.body && req.body.data && req.body.data.id) return req.body.data.id;
  return null;
}

function verifyWebhookSignature(req, paymentId) {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  // Se o secret nao estiver configurado, mantem o comportamento anterior
  if (!secret) return true;

  const signature = req.headers['x-signature'];
  const requestId = req.headers['x-request-id'];
  if (!signature || !paymentId) return false;

  const parts = {};
  String(signature).split(',').forEach(part => {
    const idx = part.indexOf('=');
    if (idx > 0) parts[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  });

  if (!parts.ts || !parts.v1) return false;

  const manifest = `id:${String(paymentId).toLowerCase()};request-id:${requestId || ''};ts:${parts.ts};`;
  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  const received = parts.v1;

  if (expected.length !== received.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}

exports.mpWebhook = publicFn.https.onRequest(async (req, res) => {
  const paymentId = getWebhookPaymentId(req);
  const type = (req.query && req.query.type) || (req.body && req.body.type) || (req.body && req.body.action);

  try {
    if (String(type) === 'payment' && paymentId) {
      if (!verifyWebhookSignature(req, paymentId)) {
        console.warn('Webhook com assinatura invalida');
        res.status(401).json({ error: 'invalid signature' });
        return;
      }
      // Processa ANTES de responder para garantir que a funcao nao seja encerrada antes
      await handlePaymentNotification(paymentId);
    }
    res.status(200).json({ received: true });
  } catch (error) {
    console.error('Erro ao processar webhook:', error);
    res.status(200).json({ received: true });
  }
});

async function handlePaymentNotification(paymentId) {
  try {
    getClient();
    const payment = await new payClass(getClient()).get({ id: String(paymentId) });
    if (!payment || payment.status !== 'approved') {
      console.log(`Pagamento ${paymentId} status:`, payment ? payment.status : 'indefinido');
      return;
    }

    const externalRef = payment.external_reference;
    const preferenceId = payment.preference_id;
    let orderId = externalRef;

    if (!orderId && preferenceId) {
      const snapshot = await admin.firestore()
        .collection('pedidos')
        .where('paymentId', '==', preferenceId)
        .limit(1)
        .get();

      if (!snapshot.empty) {
        orderId = snapshot.docs[0].id;
      }
    }

    if (!orderId) {
      console.log('Sem pedido correspondente para o pagamento', paymentId);
      return;
    }

    const orderRef = admin.firestore().collection('pedidos').doc(String(orderId));
    const orderSnap = await orderRef.get();
    if (!orderSnap.exists) {
      console.log('Pedido nao encontrado:', orderId);
      return;
    }

    await orderRef.update({
      status: 'paid',
      mercadopagoPaymentId: String(paymentId),
      paidAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    console.log('Pagamento confirmado:', orderId);
  } catch (error) {
    console.error('Erro ao atualizar pedido:', error);
  }
}

// ============================================
// ESTATISTICAS DO DASHBOARD (Admin)
// ============================================
exports.getDashboardStats = publicFn.https.onCall(async (data, context) => {
  if (!context.auth) throw new HttpsError('unauthenticated', 'Login necessario');

  const userDoc = await admin.firestore().collection('usuarios').doc(context.auth.uid).get();
  if (!userDoc.exists || userDoc.data().role !== 'admin') {
    throw new HttpsError('permission-denied', 'Acesso negado');
  }

  const [productsSnap, ordersSnap] = await Promise.all([
    admin.firestore().collection('produtos').get(),
    admin.firestore().collection('pedidos').get()
  ]);

  let totalRevenue = 0;
  let pendingOrders = 0;

  ordersSnap.forEach(doc => {
    const data = doc.data();
    if (['paid', 'shipped', 'delivered'].includes(data.status)) {
      totalRevenue += data.total || 0;
    }
    if (['pending', 'awaiting_payment'].includes(data.status)) {
      pendingOrders++;
    }
  });

  return {
    totalProducts: productsSnap.size,
    totalOrders: ordersSnap.size,
    totalRevenue: totalRevenue,
    pendingOrders: pendingOrders
  };
});

// ============================================
// CALCULAR FRETE (Melhor Envio)
// ============================================
const ORIGIN_CEP = '88107451';

exports.calculateShipping = publicFn.https.onCall(async (data, context) => {
  const fallback = {
    success: true,
    options: [
      { id: 'pac', name: 'PAC', price: 15.90, deliveryTime: '7-10 dias uteis', carrier: 'Correios' },
      { id: 'sedex', name: 'SEDEX', price: 28.50, deliveryTime: '2-4 dias uteis', carrier: 'Correios' }
    ]
  };

  try {
    // Calculo de frete publico (nao exige login) para permitir simulacao na loja
    const { cepDestino, products } = data || {};
    const token = process.env.MELHOR_ENVIO_TOKEN;

    if (!token) throw new HttpsError('internal', 'Token Melhor Envio nao configurado');
    if (!cepDestino) throw new HttpsError('invalid-argument', 'CEP de destino obrigatorio');

    const cleanCEP = String(cepDestino).replace(/\D/g, '');
    if (cleanCEP.length !== 8) throw new HttpsError('invalid-argument', 'CEP invalido');

    const productList = (Array.isArray(products) && products.length > 0) ? products : [{
      id: '1', width: 15, height: 10, length: 20, weight: 0.5, insurance_value: 50, quantity: 1
    }];

    const response = await fetch(
      'https://www.melhorenvio.com.br/api/v2/me/shipment/calculate',
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        body: JSON.stringify({
          from: { postal_code: ORIGIN_CEP },
          to: { postal_code: cleanCEP },
          products: productList.slice(0, 50).map(p => ({
            id: String(p.id || '1'),
            width: Number(p.width || 15),
            height: Number(p.height || 10),
            length: Number(p.length || 20),
            weight: Number(p.weight || 0.5),
            insurance_value: Number(p.price || p.insurance_value || 50),
            quantity: Number(p.quantity || 1)
          })),
          options: { receipt: false, own_hand: false, collect: false },
          services: '1,2,17'
        })
      }
    );

    const result = await response.json();
    if (!Array.isArray(result)) throw new Error('Resposta inesperada do Melhor Envio');

    const options = result
      .filter(o => o.error === undefined)
      .map(option => ({
        id: option.id,
        name: option.name,
        price: parseFloat(option.price),
        deliveryTime: option.delivery_time ? `${option.delivery_time} dias uteis` : '5-10 dias uteis',
        carrier: option.company && option.company.name ? option.company.name : 'Transportadora'
      }));

    if (options.length === 0) return fallback;
    return { success: true, options };

  } catch (error) {
    console.error('Erro Melhor Envio:', error && error.message ? error.message : error);
    return fallback;
  }
});

