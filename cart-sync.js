// ============================================
// CARRINHO SINCRONIZADO (Firestore)
// Persiste entre dispositivos quando logado
// Fallback para localStorage quando anonimo
// ============================================

const { db, COLLECTIONS, formatPrice } = window.firebaseApp;
const { getCurrentUser } = window.authModule;

let cart = [];
let cartUnsubscribe = null;

// Inicializar carrinho
document.addEventListener('DOMContentLoaded', () => {
  initCart();
});

window.addEventListener('authStateChanged', (e) => {
  const { user } = e.detail;
  if (user) {
    loadCartFromCloud(user.uid);
  } else {
    loadCartFromLocal();
  }
});

async function initCart() {
  const user = getCurrentUser();
  if (user) {
    await loadCartFromCloud(user.uid);
  } else {
    loadCartFromLocal();
  }
}

// ========== CARREGAR DO LOCALSTORAGE ==========
function loadCartFromLocal() {
  cart = JSON.parse(localStorage.getItem('miuseCart')) || [];
  updateCartUI();
}

// ========== CARREGAR DO FIRESTORE ==========
async function loadCartFromCloud(userId) {
  if (cartUnsubscribe) cartUnsubscribe();

  cartUnsubscribe = db.collection(COLLECTIONS.CARTS).doc(userId)
    .onSnapshot((doc) => {
      if (doc.exists) {
        cart = doc.data().items || [];
      } else {
        cart = [];
      }
      updateCartUI();
    }, (error) => {
      console.error('Erro ao carregar carrinho:', error);
      loadCartFromLocal();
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
    localStorage.setItem('miuseCart', JSON.stringify(cart));
  }

  updateCartUI();
}

// ========== ADICIONAR AO CARRINHO ==========
async function addToCart(productId, name, price, image, quantity = 1) {
  const existingItem = cart.find(item => item.id === productId);

  if (existingItem) {
    existingItem.quantity += quantity;
  } else {
    cart.push({
      id: productId,
      name: name,
      price: parseFloat(price),
      image: image,
      quantity: quantity
    });
  }

  await saveCart();
  showToast(`${name} adicionado ao carrinho!`);
}

// ========== REMOVER DO CARRINHO ==========
async function removeFromCart(productId) {
  cart = cart.filter(item => item.id !== productId);
  await saveCart();
}

// ========== ATUALIZAR QUANTIDADE ==========
async function updateQuantity(productId, change) {
  const item = cart.find(item => item.id === productId);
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
}

// ========== RENDERIZAR SIDEBAR DO CARRINHO ==========
function renderCartSidebar() {
  const cartItems = document.getElementById('cartItems');
  const cartEmpty = document.getElementById('cartEmpty');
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
            <button class="qty-btn" onclick="window.cartSync.updateQuantity(${item.id}, -1)">-</button>
            <span class="cart-item-qty">${item.quantity}</span>
            <button class="qty-btn" onclick="window.cartSync.updateQuantity(${item.id}, 1)">+</button>
            <button class="remove-item" onclick="window.cartSync.removeFromCart(${item.id})">Remover</button>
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
  addToCart,
  removeFromCart,
  updateQuantity,
  clearCart,
  getCartSubtotal,
  getCartItems,
  saveCart
};
