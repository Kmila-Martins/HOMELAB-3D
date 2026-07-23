// ============================================
// MIUSE HOME - JavaScript Principal
// ============================================

// ===== CARRINHO DE COMPRAS =====
let cart = JSON.parse(localStorage.getItem('miuseCart')) || [];

function saveCart() {
  localStorage.setItem('miuseCart', JSON.stringify(cart));
}

function updateCartCount() {
  const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
  document.getElementById('cartCount').textContent = totalItems;
}

function formatPrice(price) {
  return 'R$' + price.toFixed(2).replace('.', ',');
}

function addToCart(id, name, price, image) {
  const existingItem = cart.find(item => item.id === id);
  if (existingItem) {
    existingItem.quantity++;
  } else {
    cart.push({ id, name, price: parseFloat(price), image, quantity: 1 });
  }
  saveCart();
  updateCartCount();
  renderCart();
  showToast(name + ' adicionado ao carrinho!');
}

function removeFromCart(id) {
  cart = cart.filter(item => item.id !== id);
  saveCart();
  updateCartCount();
  renderCart();
}

function updateQuantity(id, change) {
  const item = cart.find(item => item.id === id);
  if (item) {
    item.quantity += change;
    if (item.quantity <= 0) {
      removeFromCart(id);
      return;
    }
    saveCart();
    updateCartCount();
    renderCart();
  }
}

function renderCart() {
  const cartItems = document.getElementById('cartItems');
  const cartEmpty = document.getElementById('cartEmpty');
  const cartFooter = document.getElementById('cartFooter');
  const cartSubtotal = document.getElementById('cartSubtotal');

  if (cart.length === 0) {
    cartItems.innerHTML = `
      <div class="cart-empty">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
        <p>Seu carrinho esta vazio</p>
        <span>Adicione produtos para continuar</span>
      </div>`;
    cartFooter.style.display = 'none';
    return;
  }

  let html = '';
  let subtotal = 0;

  cart.forEach(item => {
    subtotal += item.price * item.quantity;
    html += `
      <div class="cart-item">
        <div class="cart-item-image"><img src="${item.image}" alt="${item.name}"></div>
        <div class="cart-item-details">
          <p class="cart-item-name">${item.name}</p>
          <p class="cart-item-price">${formatPrice(item.price)}</p>
          <div class="cart-item-actions">
            <button class="qty-btn" onclick="updateQuantity(${item.id}, -1)">-</button>
            <span class="cart-item-qty">${item.quantity}</span>
            <button class="qty-btn" onclick="updateQuantity(${item.id}, 1)">+</button>
            <button class="remove-item" onclick="removeFromCart(${item.id})">Remover</button>
          </div>
        </div>
      </div>`;
  });

  cartItems.innerHTML = html;
  cartSubtotal.textContent = formatPrice(subtotal);
  cartFooter.style.display = 'block';
}

// ===== BANNER ROTATIVO =====
let currentSlide = 0;
let slideInterval;
const slides = document.querySelectorAll('.banner-slide');
const dots = document.querySelectorAll('.dot');

function showSlide(index) {
  slides.forEach((slide, i) => {
    slide.classList.toggle('active', i === index);
  });
  dots.forEach((dot, i) => {
    dot.classList.toggle('active', i === index);
  });
  currentSlide = index;
}

function nextSlide() {
  showSlide((currentSlide + 1) % slides.length);
}

function startBanner() {
  slideInterval = setInterval(nextSlide, 3000);
}

function stopBanner() {
  clearInterval(slideInterval);
}

// ===== FILTROS =====
let activeCategory = 'all';
let activeColors = [];
let activeSizes = [];
let searchQuery = '';

function filterProducts() {
  const cards = document.querySelectorAll('.product-card');
  const noResults = document.getElementById('noResults');
  const productsGrid = document.getElementById('productsGrid');
  let visibleCount = 0;

  cards.forEach(card => {
    const category = card.dataset.category;
    const colors = card.dataset.color.split(',');
    const size = card.dataset.size;
    const name = card.dataset.name.toLowerCase();

    const categoryMatch = activeCategory === 'all' || category === activeCategory;
    const colorMatch = activeColors.length === 0 || activeColors.some(c => colors.includes(c));
    const sizeMatch = activeSizes.length === 0 || activeSizes.includes(size);
    const searchMatch = searchQuery === '' || name.includes(searchQuery.toLowerCase());

    const isVisible = categoryMatch && colorMatch && sizeMatch && searchMatch;

    card.style.display = isVisible ? 'block' : 'none';
    if (isVisible) visibleCount++;
  });

  document.getElementById('productCount').textContent = visibleCount;
  noResults.style.display = visibleCount === 0 ? 'block' : 'none';
  productsGrid.style.display = visibleCount === 0 ? 'none' : 'grid';
}

// ===== TOAST =====
function showToast(message) {
  const toast = document.getElementById('toast');
  const toastMessage = document.getElementById('toastMessage');
  toastMessage.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}

// ===== EVENT LISTENERS =====
document.addEventListener('DOMContentLoaded', function() {
  // Inicializar carrinho
  updateCartCount();
  renderCart();

  // Banner rotativo
  startBanner();
  document.getElementById('heroBanner').addEventListener('mouseenter', stopBanner);
  document.getElementById('heroBanner').addEventListener('mouseleave', startBanner);

  dots.forEach((dot, index) => {
    dot.addEventListener('click', () => {
      stopBanner();
      showSlide(index);
      startBanner();
    });
  });

  // Carrinho sidebar
  document.getElementById('cartToggle').addEventListener('click', () => {
    document.getElementById('cartSidebar').classList.add('open');
    document.getElementById('cartOverlay').classList.add('open');
    document.body.style.overflow = 'hidden';
  });

  function closeCart() {
    document.getElementById('cartSidebar').classList.remove('open');
    document.getElementById('cartOverlay').classList.remove('open');
    document.body.style.overflow = '';
  }

  document.getElementById('cartClose').addEventListener('click', closeCart);
  document.getElementById('cartOverlay').addEventListener('click', closeCart);

  // Add to cart buttons
  document.querySelectorAll('.add-to-cart').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = parseInt(btn.dataset.id);
      const name = btn.dataset.name;
      const price = btn.dataset.price;
      const image = btn.dataset.image;
      addToCart(id, name, price, image);
    });
  });

  // Filtro de categoria
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      activeCategory = btn.dataset.category;
      filterProducts();
    });
  });

  // Dropdown menu filtros
  document.querySelectorAll('.dropdown-menu a').forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const cat = link.dataset.filter;
      document.querySelectorAll('.filter-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.category === cat);
      });
      activeCategory = cat;
      filterProducts();
      document.getElementById('produtos').scrollIntoView({ behavior: 'smooth' });
    });
  });

  // Filtro de cor
  document.querySelectorAll('.color-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      activeColors = Array.from(document.querySelectorAll('.color-checkbox:checked')).map(c => c.dataset.color);
      filterProducts();
    });
  });

  // Filtro de tamanho
  document.querySelectorAll('.size-checkbox').forEach(cb => {
    cb.addEventListener('change', () => {
      activeSizes = Array.from(document.querySelectorAll('.size-checkbox:checked')).map(c => c.dataset.size);
      filterProducts();
    });
  });

  // Busca
  document.getElementById('searchInput').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    filterProducts();
  });

  // Fechar carrinho com ESC
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeCart();
  });
});
