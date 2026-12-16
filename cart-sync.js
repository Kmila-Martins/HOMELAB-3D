// ============================================
// CARRINHO SINCRONIZADO (Firestore)
// Persiste entre dispositivos quando logado
// Fallback para localStorage quando anonimo
// ============================================
(function () {
  const { db, COLLECTIONS, formatPrice } = window.firebaseApp;
  const { getCurrentUser } = window.authModule;

  const CART_KEY = 'homelabCart';
  const LEGACY_CART_KEY = 'miuseCart';
  let cart = [];
  let cartUnsubscribe = null;

  // Resolve quando o carrinho inicial terminou de carregar
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });

  function notify() {
    window.dispatchEvent(new CustomEvent('cartUpdated'));
  }

  function toast(message) {
    if (typeof window.showToast === 'function') window.showToast(message);
  }

  // Inicializar carrinho
  document.addEventListener('DOMContentLoaded', () => {
    initCart();
  });

  window.addEventListener('authStateChanged', async (e) => {
    const { user } = e.detail;
    if (user) {
      await loadCartFromCloud(user.uid);
    } else {
      if (cartUnsubscribe) { cartUnsubscribe(); cartUnsubscribe = null; }
      loadCartFromLocal();
    }
    resolveReady();
  });

  async function initCart() {
    const user = getCurrentUser();
    if (user) {
      await loadCartFromCloud(user.uid);
    } else {
      loadCartFromLocal();
    }
    resolveReady();
  }

  // ========== CARREGAR DO LOCALSTORAGE ==========
  function loadCartFromLocal() {
    try {
      const stored = localStorage.getItem(CART_KEY) || localStorage.getItem(LEGACY_CART_KEY);
      cart = JSON.parse(stored) || [];
      if (localStorage.getItem(LEGACY_CART_KEY)) {
        localStorage.setItem(CART_KEY, JSON.stringify(cart));
        localStorage.removeItem(LEGACY_CART_KEY);
      }
    } catch (e) {
      cart = [];
    }
    updateCartUI();
  }

  // ========== CARREGAR DO FIRESTORE ==========
  async function loadCartFromCloud(userId) {
    if (cartUnsubscribe) { cartUnsubscribe(); cartUnsubscribe = null; }

    await new Promise((resolve) => {
      let first = true;
      cartUnsubscribe = db.collection(COLLECTIONS.CARTS).doc(userId)
        .onSnapshot((doc) => {
          if (doc.exists) {
            cart = doc.data().items || [];
          } else {
            cart = [];
          }
          updateCartUI();
          if (first) { first = false; resolve(); }
        }, (error) => {
          console.error('Erro ao carregar carrinho:', error);
          loadCartFromLocal();
          if (first) { first = false; resolve(); }
        });
    });
  }

  // ========== SALVAR CARRINHO ==========
  async function saveCart() {
    const user = getCurrentUser();

    if (user) {
      try {
        await db.collection(COLLECTIONS.CARTS).doc(user.uid).set({
          userId: user.uid,
          items: cart,
          updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      } catch (error) {
        console.error('Erro ao salvar carrinho:', error);
      }
    } else {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    }

    updateCartUI();
  }

  // ========== ADICIONAR AO CARRINHO ==========
  async function addToCart(productId, name, price, image, quantity = 1, weight = null) {
    const existingItem = cart.find(item => String(item.id) === String(productId));

    if (existingItem) {
      existingItem.quantity += quantity;
      if (weight) existingItem.weight = parseFloat(weight) || existingItem.weight || 0.5;
    } else {
      cart.push({
        id: productId,
        name: name,
        price: parseFloat(price),
        image: image,
        quantity: quantity,
        weight: (weight !== null && weight !== undefined && weight !== '' && !isNaN(parseFloat(weight)))
          ? parseFloat(weight)
          : 0.5
      });
    }

    await saveCart();
    toast(`${name} adicionado ao carrinho!`);
  }

  // ========== REMOVER DO CARRINHO ==========
  async function removeFromCart(productId) {
    cart = cart.filter(item => String(item.id) !== String(productId));
    await saveCart();
  }

  // ========== ATUALIZAR QUANTIDADE ==========
  async function updateQuantity(productId, change) {
    const item = cart.find(item => String(item.id) === String(productId));
    if (!item) return;

    item.quantity += change;

    if (item.quantity <= 0) {
      await removeFromCart(productId);
      return;
    }

    await saveCart();
  }

  // ========== LIMPAR CARRINHO ==========
  async function clearCart() {
    cart = [];
    await saveCart();
  }

  // ========== ATUALIZAR UI DO CARRINHO ==========
  function updateCartUI() {
    const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
    const cartCountEl = document.getElementById('cartCount');
    if (cartCountEl) cartCountEl.textContent = totalItems;

    renderCartSidebar();
    notify();
  }

  // ========== RENDERIZAR SIDEBAR DO CARRINHO ==========
  function renderCartSidebar() {
    const cartItems = document.getElementById('cartItems');
    const cartFooter = document.getElementById('cartFooter');
    const cartSubtotal = document.getElementById('cartSubtotal');

    if (!cartItems) return;

    if (cart.length === 0) {
      cartItems.innerHTML = `
        <div class="cart-empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
            <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path>
            <line x1="3" y1="6" x2="21" y2="6"></line>
            <path d="M16 10a4 4 0 0 1-8 0"></path>
          </svg>
          <p>Seu carrinho esta vazio</p>
          <span>Adicione produtos para continuar</span>
        </div>`;
      if (cartFooter) cartFooter.style.display = 'none';
      return;
    }

    let html = '';
    let subtotal = 0;

    cart.forEach(item => {
      subtotal += item.price * item.quantity;
      html += `
        <div class="cart-item">
          <div class="cart-item-image">
            <img src="${item.image}" alt="${item.name}">
          </div>
          <div class="cart-item-details">
            <p class="cart-item-name">${item.name}</p>
            <p class="cart-item-price">${formatPrice(item.price)}</p>
            <div class="cart-item-actions">
              <button class="qty-btn" onclick="window.cartSync.updateQuantity('${String(item.id).replace(/'/g, '')}', -1)">-</button>
              <span class="cart-item-qty">${item.quantity}</span>
              <button class="qty-btn" onclick="window.cartSync.updateQuantity('${String(item.id).replace(/'/g, '')}', 1)">+</button>
              <button class="remove-item" onclick="window.cartSync.removeFromCart('${String(item.id).replace(/'/g, '')}')">Remover</button>
            </div>
          </div>
        </div>`;
    });

    cartItems.innerHTML = html;
    if (cartSubtotal) cartSubtotal.textContent = formatPrice(subtotal);
    if (cartFooter) cartFooter.style.display = 'block';
  }

  // ========== OBTER SUBTOTAL ==========
  function getCartSubtotal() {
    return cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  }

  function getCartItems() {
    return [...cart];
  }

  // Exportar
  window.cartSync = {
    ready,
    addToCart,
    removeFromCart,
    updateQuantity,
    clearCart,
    getCartSubtotal,
    getCartItems,
    saveCart
  };
})();
