// ============================================
// CHECKOUT - Frete + Pagamento (Mercado Pago)
// ============================================
(function () {
  const { db, COLLECTIONS, formatPrice, generateId, functions } = window.firebaseApp;
  const { getCurrentUser } = window.authModule;
  const { getCartSubtotal } = window.cartSync;

  // ========== CONFIGURACAO ==========
  const CONFIG = {
    FREE_SHIPPING_THRESHOLD: 150.00,
    DEFAULT_SHIPPING: 15.00
  };

  let selectedShipping = 0;

  const FALLBACK_SHIPPING = [
    { id: 'pac', name: 'PAC', price: 15.90, deliveryTime: '7-10 dias uteis', carrier: 'Correios' },
    { id: 'sedex', name: 'SEDEX', price: 28.50, deliveryTime: '2-4 dias uteis', carrier: 'Correios' }
  ];

  // ========== CALCULAR FRETE ==========
  async function calculateShipping(cepDestino, cartItems) {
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

    try {
      if (!functions) throw new Error('Funcoes do Firebase nao carregadas');

      const products = cartItems.map(item => ({
        id: item.id.toString(),
        width: 15, height: 10, length: 20,
        weight: item.weight || 0.5,
        price: item.price,
        quantity: item.quantity
      }));

      const calculateShippingFn = functions.httpsCallable('calculateShipping');
      const result = await calculateShippingFn({ cepDestino, products });

      if (result.data && result.data.success && result.data.options.length > 0) {
        return result.data;
      }
      return { success: true, options: FALLBACK_SHIPPING };
    } catch (error) {
      console.error('Erro ao calcular frete:', error);
      return { success: true, options: FALLBACK_SHIPPING };
    }
  }

  function buildOrderData(orderId, cartItems, shippingOption, customerData, status, paymentMethod) {
    const subtotal = getCartSubtotal();
    const shippingOptionData = shippingOption && typeof shippingOption === 'object' ? shippingOption : {};
    const shipping = Number(shippingOptionData.price) || 0;
    const user = getCurrentUser();

    return {
      orderId: orderId,
      userId: user ? user.uid : null,
      customer: customerData || {},
      items: (cartItems || []).map(item => ({
        productId: item.id != null ? String(item.id) : '',
        name: item.name || 'Produto',
        price: Number(item.price) || 0,
        quantity: Number(item.quantity) || 1,
        image: item.image || ''
      })),
      subtotal: subtotal,
      shipping: {
        method: shippingOptionData.name || 'Frete',
        price: shipping,
        deliveryTime: shippingOptionData.deliveryTime || 'Prazo a combinar',
        carrier: shippingOptionData.carrier || 'Transportadora'
      },
      total: subtotal + shipping,
      status: status,
      paymentMethod: paymentMethod,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };
  }

  // ========== CRIAR SESSION DE PAGAMENTO (MERCADO PAGO) ==========
  async function createMercadoPagoCheckout(cartItems, shippingOption, customerData) {
    try {
      const user = getCurrentUser();
      if (!user) {
        return { success: false, error: 'Entre na sua conta para finalizar a compra.' };
      }
      if (!functions) {
        return { success: false, error: 'Funcoes do Firebase nao carregadas.' };
      }

      // Criar pedido no Firestore primeiro (a Cloud Function le os dados daqui)
      const orderId = generateId();
      const orderData = buildOrderData(orderId, cartItems, shippingOption, customerData, 'pending', 'mercado_pago');
      await db.collection(COLLECTIONS.ORDERS).doc(orderId).set(orderData);

      // Chamar a Cloud Function 'createCheckoutSession' (definida em functions/index.js)
      const createCheckoutSession = functions.httpsCallable('createCheckoutSession');
      const result = await createCheckoutSession({
        orderId: orderId,
        customerName: customerData.name,
        successUrl: `${window.location.origin}/sucesso.html?order=${orderId}`,
        cancelUrl: `${window.location.origin}/carrinho.html`
      });

      const session = result.data;

      if (session && session.url) {
        window.location.href = session.url;
        return { success: true, orderId };
      }

      return { success: false, error: 'Nao foi possivel iniciar o pagamento.' };

    } catch (error) {
      console.error('Erro no checkout:', error);
      return { success: false, error: error.message };
    }
  }

  // ========== PIX VIA MERCADO PAGO ==========
  async function createPixPayment(cartItems, shippingOption, customerData) {
    try {
      const user = getCurrentUser();
      if (!user) {
        return { success: false, error: 'Entre na sua conta para finalizar a compra.' };
      }
      if (!functions) {
        return { success: false, error: 'Funcoes do Firebase nao carregadas.' };
      }

      const orderId = generateId();
      const orderData = buildOrderData(orderId, cartItems, shippingOption, customerData, 'awaiting_payment', 'pix');

      // Salvar pedido antes de gerar o PIX (a Cloud Function le os dados daqui)
      await db.collection(COLLECTIONS.ORDERS).doc(orderId).set(orderData);

      // Chamar a Cloud Function 'createPixPayment' (definida em functions/index.js)
      const createPixPaymentFn = functions.httpsCallable('createPixPayment');
      const result = await createPixPaymentFn({
        orderId: orderId
      });

      const data = result.data;

      if (data && data.pixCode) {
        // A propria Cloud Function grava pixCode/paymentId no pedido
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
  async function createBoletoPayment() {
    if (typeof window.showToast === 'function') {
      window.showToast('Boleto em desenvolvimento. Use Cartao ou PIX.');
    }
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
})();
