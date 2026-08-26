 //============================================
// CHECKOUT - Frete + Pagamento (Mercado Pago)
// ============================================
 
const { db, COLLECTIONS, formatPrice, generateId, functions } = window.firebaseApp;
const { getCurrentUser } = window.authModule;
const { getCartItems, getCartSubtotal, clearCart } = window.cartSync;
 
// ========== CONFIGURACAO ==========
const CONFIG = {
  FREE_SHIPPING_THRESHOLD: 150.00,
  DEFAULT_SHIPPING: 15.00
};
 
let selectedShipping = 0;

// ========== CALCULAR FRETE ==========
async function calculateShipping(cepDestino, cartItems) {
  try {
    const totalValue = getCartSubtotal();

    if (totalValue >= CONFIG.FREE_SHIPPING_THRESHOLD) {
      return {
        success: true,
        options: [{
          id: 'free',
          name: 'Frete Gratis',
          price: 0,
          deliveryTime: '5-10 dias uteis',
          carrier: 'Transportadora'
        }]
      };
    }

    const products = cartItems.map(item => ({
      id: item.id.toString(),
      width: 15, height: 10, length: 20,
      weight: item.weight || 0.5,
      price: item.price,
      quantity: item.quantity
    }));

    const calculateShippingFn = functions.httpsCallable('calculateShipping');
    const result = await calculateShippingFn({ cepDestino, products });

    if (result.data.success && result.data.options.length > 0) {
      return result.data;
    }

    return {
      success: true,
      options: [
        { id: 'pac', name: 'PAC', price: 15.90, deliveryTime: '7-10 dias uteis', carrier: 'Correios' },
        { id: 'sedex', name: 'SEDEX', price: 28.50, deliveryTime: '2-4 dias uteis', carrier: 'Correios' }
      ]
    };

  } catch (error) {
    console.error('Erro ao calcular frete:', error);
    return {
      success: true,
      options: [
        { id: 'pac', name: 'PAC', price: 15.90, deliveryTime: '7-10 dias uteis', carrier: 'Correios' },
        { id: 'sedex', name: 'SEDEX', price: 28.50, deliveryTime: '2-4 dias uteis', carrier: 'Correios' }
      ]
    };
  }
}
 
// ========== CRIAR SESSION DE PAGAMENTO (MERCADO PAGO) ==========
async function createMercadoPagoCheckout(cartItems, shippingOption, customerData) {
  try {
    const subtotal = getCartSubtotal();
    const shipping = shippingOption.price;
    const total = subtotal + shipping;
 
    // Criar pedido no Firestore primeiro
    const orderId = generateId();
    const orderData = {
      orderId: orderId,
      userId: getCurrentUser()?.uid || null,
      customer: customerData,
      items: cartItems.map(item => ({
        productId: item.id,
        name: item.name,
        price: item.price,
        quantity: item.quantity,
        image: item.image
      })),
      subtotal: subtotal,
      shipping: {
        method: shippingOption.name,
        price: shipping,
        deliveryTime: shippingOption.deliveryTime
      },
      total: total,
      status: 'pending', // pending, paid, shipped, delivered, cancelled
      paymentMethod: 'mercado_pago',
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
 
    await db.collection(COLLECTIONS.ORDERS).doc(orderId).set(orderData);
 
    // Chamar a Cloud Function 'createCheckoutSession' (definida em functions/index.js)
    // via SDK, ja que ela foi criada como functions.https.onCall(...)
const createCheckoutSession = functions.httpsCallable('createCheckoutSession');
    const result = await createCheckoutSession({
      orderId: orderId,
      customerName: customerData.name,
      items: cartItems.map(item => ({
        name: item.name,
        price: Number(item.price), // Mercado Pago usa reais
        quantity: item.quantity,
        image: item.image
      })),
      shipping: Number(shipping),
      customerEmail: customerData.email,
      successUrl: `${window.location.origin}/sucesso.html?order=${orderId}`,
      cancelUrl: `${window.location.origin}/carrinho.html`
    });

    const session = result.data;

    if (session.url) {
      window.location.href = session.url;
    }
 
    return { success: true, orderId };
 
  } catch (error) {
    console.error('Erro no checkout:', error);
    return { success: false, error: error.message };
  }
}
 
// ========== PIX VIA STRIPE ==========
async function createPixPayment(cartItems, shippingOption, customerData) {
  try {
    const subtotal = getCartSubtotal();
    const shipping = shippingOption.price;
    const total = subtotal + shipping;
 
    const orderId = generateId();
 
    // Chamar a Cloud Function 'createPixPayment' (definida em functions/index.js)
    const createPixPaymentFn = functions.httpsCallable('createPixPayment');
    const result = await createPixPaymentFn({
      amount: Math.round(total * 100),
      currency: 'brl',
      description: `Pedido Miuse Home #${orderId}`,
      customer: {
        name: customerData.name,
        email: customerData.email,
        cpf: customerData.cpf
      },
      metadata: { orderId: orderId }
    });
 
    const data = result.data;
 
    if (data.pixCode) {
      // Salvar pedido
      await db.collection(COLLECTIONS.ORDERS).doc(orderId).set({
        orderId: orderId,
        userId: getCurrentUser()?.uid || null,
        customer: customerData,
        items: cartItems,
        subtotal: subtotal,
        shipping: shippingOption,
        total: total,
        status: 'awaiting_payment',
        paymentMethod: 'pix',
        pixCode: data.pixCode,
        pixQrCode: data.qrCode,
        createdAt: firebase.firestore.FieldValue.serverTimestamp()
      });
 
      return {
        success: true,
        orderId: orderId,
        pixCode: data.pixCode,
        qrCode: data.qrCode,
        expiresAt: data.expiresAt
      };
    }
 
    return { success: false, error: 'Erro ao gerar PIX' };
 
  } catch (error) {
    console.error('Erro PIX:', error);
    return { success: false, error: error.message };
  }
}
 
// ========== FINALIZAR PEDIDO (Boleto) ==========
async function createBoletoPayment(cartItems, shippingOption, customerData) {
  // Implementar via Stripe ou PagSeguro
  // Stripe nao suporta boleto diretamente no Brasil
  // Recomendo usar Mercado Pago ou PagSeguro para boleto
  showToast('Boleto em desenvolvimento. Use Cartao ou PIX.');
  return { success: false, error: 'Metodo nao implementado' };
}
 
// ========== RENDERIZAR OPCOES DE FRETE ==========
function renderShippingOptions(options, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
 
  container.innerHTML = options.map((option, index) => `
    <label class="shipping-option ${index === 0 ? 'selected' : ''}" data-id="${option.id}" data-price="${option.price}">
      <input type="radio" name="shipping" value="${option.id}" ${index === 0 ? 'checked' : ''}>
      <div class="shipping-info">
        <span class="shipping-name">${option.name}</span>
        <span class="shipping-time">${option.deliveryTime}</span>
      </div>
      <span class="shipping-price">${option.price === 0 ? 'GRATIS' : formatPrice(option.price)}</span>
    </label>
  `).join('');
 
  // Event listeners
  container.querySelectorAll('.shipping-option').forEach(opt => {
    opt.addEventListener('click', () => {
      container.querySelectorAll('.shipping-option').forEach(o => o.classList.remove('selected'));
      opt.classList.add('selected');
      selectedShipping = parseFloat(opt.dataset.price);
      updateOrderTotal();
    });
  });
 
  if (options.length > 0) {
    selectedShipping = options[0].price;
  }
}
 
// ========== ATUALIZAR TOTAL DO PEDIDO ==========
function updateOrderTotal() {
  const subtotal = getCartSubtotal();
  const total = subtotal + selectedShipping;
 
  const subtotalEl = document.getElementById('orderSubtotal');
  const shippingEl = document.getElementById('orderShipping');
  const totalEl = document.getElementById('orderTotal');
 
  if (subtotalEl) subtotalEl.textContent = formatPrice(subtotal);
  if (shippingEl) shippingEl.textContent = selectedShipping === 0 ? 'GRATIS' : formatPrice(selectedShipping);
  if (totalEl) totalEl.textContent = formatPrice(total);
}
 
// ========== VALIDAR CEP ==========
function validateCEP(cep) {
  const clean = cep.replace(/\D/g, '');
  return clean.length === 8;
}
 
function formatCEP(cep) {
  return cep.replace(/\D/g, '').replace(/^(\d{5})(\d)/, '$1-$2');
}
 
// ========== MASCARA DE CPF ==========
function formatCPF(cpf) {
  return cpf.replace(/\D/g, '')
    .replace(/^(\d{3})(\d)/, '$1.$2')
    .replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1-$2')
    .slice(0, 14);
}
 
function validateCPF(cpf) {
  const clean = cpf.replace(/\D/g, '');
  if (clean.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(clean)) return false;
 
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += parseInt(clean[i]) * (10 - i);
  let rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(clean[9])) return false;
 
  sum = 0;
  for (let i = 0; i < 10; i++) sum += parseInt(clean[i]) * (11 - i);
  rev = 11 - (sum % 11);
  if (rev === 10 || rev === 11) rev = 0;
  if (rev !== parseInt(clean[10])) return false;
 
  return true;
}
 
// Exportar
window.checkoutModule = {
  calculateShipping,
  createMercadoPagoCheckout,
  createPixPayment,
  createBoletoPayment,
  renderShippingOptions,
  updateOrderTotal,
  validateCEP,
  formatCEP,
  validateCPF,
  formatCPF,
  getSelectedShipping: () => selectedShipping
};