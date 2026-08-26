// ============================================
// CLOUD FUNCTION - Mercado Pago Checkout + PIX
// ============================================

const functions = require('firebase-functions/v1').region('southamerica-east1');
const admin = require('firebase-admin');

admin.initializeApp();

let client;
let prefClass;
let payClass;
function getClient() {
  if (!client) {
    if (!process.env.MERCADOPAGO_ACCESS_TOKEN) {
      throw new functions.https.HttpsError('internal', 'Access Token do Mercado Pago nao configurado');
    }
    const { MercadoPagoConfig, Preference, Payment } = require('mercadopago');
    prefClass = Preference;
    payClass = Payment;
    client = new MercadoPagoConfig({ accessToken: process.env.MERCADOPAGO_ACCESS_TOKEN });
  }
  return client;
}

// Criar sessao de checkout do Mercado Pago (cartao e outros metodos)
exports.createCheckoutSession = functions.https.onCall(async (data, context) => {
  try {
    const { items, shipping, customerEmail, orderId, customerName, successUrl, cancelUrl } = data;

    const lineItems = items.map(item => ({
      title: item.name,
      quantity: Number(item.quantity),
      unit_price: Number(item.price), // em reais
      currency_id: 'BRL',
      picture_url: item.image || undefined
    }));

    if (shipping > 0) {
      lineItems.push({
        title: 'Frete',
        quantity: 1,
        unit_price: Number(shipping),
        currency_id: 'BRL'
      });
    }

    getClient();
    const preference = new prefClass(getClient());
    const created = await preference.create({
      body: {
        items: lineItems,
        payer: {
          email: customerEmail || undefined,
          name: customerName || undefined
        },
        external_reference: orderId,
        back_urls: {
          success: successUrl,
          failure: cancelUrl,
          pending: cancelUrl
        },
        auto_return: 'approved',
        notification_url: 'https://southamerica-east1-homelab-3d.cloudfunctions.net/mpWebhook'
      }
    });

    return {
      success: true,
      id: created.id,
      url: created.init_point
    };

  } catch (error) {
    console.error('Erro Mercado Pago checkout:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Webhook do Mercado Pago para confirmar pagamento
exports.mpWebhook = functions.https.onRequest(async (req, res) => {
  res.json({ received: true });

  try {
    if (req.query.type === 'payment' && req.query.data && req.query.data.id) {
      await handlePaymentNotification(req.query.data.id);
    } else if (req.body && req.body.action && req.body.data && req.body.type === 'payment') {
      await handlePaymentNotification(req.body.data.id);
    }
  } catch (error) {
    console.error('Erro ao processar webhook:', error);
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

    await admin.firestore().collection('pedidos').doc(String(orderId)).update({
      status: 'paid',
      paymentId: payment.preference_id || null,
      mercadopagoPaymentId: String(paymentId),
      paidAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    console.log('Pagamento confirmado:', orderId);
  } catch (error) {
    console.error('Erro ao atualizar pedido:', error);
  }
}

// Criar pagamento PIX via Mercado Pago
exports.createPixPayment = functions.https.onCall(async (data, context) => {
  try {
    const { amount, currency, description, customer, metadata } = data;

    getClient();
    const payment = await new payClass(getClient()).create({
      body: {
        transaction_amount: Number(amount), // em reais
        description: description || 'Pedido',
        payment_method_id: 'pix',
        payer: {
          email: customer.email,
          first_name: (customer.name || '').split(' ')[0] || undefined,
          last_name: (customer.name || '').split(' ').slice(1).join(' ') || undefined,
          identification: {
            type: 'CPF',
            number: customer.cpf
          }
        },
        notification_url: 'https://southamerica-east1-homelab-3d.cloudfunctions.net/mpWebhook',
        external_reference: metadata && metadata.orderId
      }
    });

    const qrData = payment.point_of_interaction && payment.point_of_interaction.transaction_data;

    return {
      success: true,
      pixCode: qrData ? qrData.qr_code : null,
      qrCode: qrData ? qrData.qr_code_base64 : null,
      qrCodeText: qrData ? qrData.qr_code : null,
      paymentId: String(payment.id),
      createdAt: qrData ? qrData.qr_code_base64 : null,
      expiresAt: null
    };

  } catch (error) {
    console.error('Erro PIX:', error);
    throw new functions.https.HttpsError('internal', error.message);
  }
});

// Obter estatisticas do dashboard
exports.getDashboardStats = functions.https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated', 'Login necessario');

  const userDoc = await admin.firestore().collection('usuarios').doc(context.auth.uid).get();
  if (!userDoc.exists || userDoc.data().role !== 'admin') {
    throw new functions.https.HttpsError('permission-denied', 'Acesso negado');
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

// ========== CALCULAR FRETE (Melhor Envio) ==========
const ORIGIN_CEP = '88107451';

exports.calculateShipping = functions.https.onCall(async (data, context) => {
  try {
    const { cepDestino, products } = data;
    const token = process.env.MELHOR_ENVIO_TOKEN;

    if (!token) throw new functions.https.HttpsError('internal', 'Token Melhor Envio nao configurado');
    if (!cepDestino) throw new functions.https.HttpsError('invalid-argument', 'CEP de destino obrigatorio');

    const cleanCEP = cepDestino.replace(/\D/g, '');
    if (cleanCEP.length !== 8) throw new functions.https.HttpsError('invalid-argument', 'CEP invalido');

    const productList = (products && products.length > 0) ? products : [{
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
          products: productList.map(p => ({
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

    const data = await response.json();
    const options = data
      .filter(o => o.error === undefined)
      .map(option => ({
        id: option.id,
        name: option.name,
        price: parseFloat(option.price),
        deliveryTime: option.delivery_time ? `${option.delivery_time} dias uteis` : '5-10 dias uteis',
        carrier: option.company?.name || 'Transportadora'
      }));

    return { success: true, options };

  } catch (error) {
    console.error('Erro Melhor Envio:', error.response ? error.response.data : error.message);
    return {
      success: true,
      options: [
        { id: 'pac', name: 'PAC', price: 15.90, deliveryTime: '7-10 dias uteis', carrier: 'Correios' },
        { id: 'sedex', name: 'SEDEX', price: 28.50, deliveryTime: '2-4 dias uteis', carrier: 'Correios' }
      ]
    };
  }
});