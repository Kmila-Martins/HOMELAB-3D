// ============================================
// HOMELAB 3D - JavaScript Principal
// ============================================
(function () {

// ===== TOAST =====
function showToast(message) {
  const toast = document.getElementById('toast');
  const toastMessage = document.getElementById('toastMessage');
  if (!toast || !toastMessage) return;
  toastMessage.textContent = message;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 3000);
}
window.showToast = showToast;

// ===== CARRINHO (delega para cart-sync.js) =====
function addToCart(id, name, price, image) {
  if (window.cartSync) {
    window.cartSync.addToCart(id, name, price, image);
  }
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
  if (slides.length === 0) return;
  showSlide((currentSlide + 1) % slides.length);
}

function startBanner() {
  if (slides.length === 0) return;
  stopBanner();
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

// ===== EVENT LISTENERS =====
document.addEventListener('DOMContentLoaded', function() {
  // Banner rotativo
  const heroBanner = document.getElementById('heroBanner');
  if (heroBanner) {
    startBanner();
    heroBanner.addEventListener('mouseenter', stopBanner);
    heroBanner.addEventListener('mouseleave', startBanner);
  }

  dots.forEach((dot, index) => {
    dot.addEventListener('click', () => {
      stopBanner();
      showSlide(index);
      startBanner();
    });
  });

  // Carrinho sidebar
  const cartToggle = document.getElementById('cartToggle');
  const cartSidebar = document.getElementById('cartSidebar');
  const cartOverlay = document.getElementById('cartOverlay');
  const cartClose = document.getElementById('cartClose');

  function closeCart() {
    if (cartSidebar) cartSidebar.classList.remove('open');
    if (cartOverlay) cartOverlay.classList.remove('open');
    document.body.style.overflow = '';
  }

  if (cartToggle) {
    cartToggle.addEventListener('click', () => {
      if (cartSidebar) cartSidebar.classList.add('open');
      if (cartOverlay) cartOverlay.classList.add('open');
      document.body.style.overflow = 'hidden';
    });
  }
  if (cartClose) cartClose.addEventListener('click', closeCart);
  if (cartOverlay) cartOverlay.addEventListener('click', closeCart);

  // Add to cart buttons
  document.querySelectorAll('.add-to-cart').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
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
      const produtos = document.getElementById('produtos');
      if (produtos) produtos.scrollIntoView({ behavior: 'smooth' });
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
  const searchInput = document.getElementById('searchInput');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      filterProducts();
    });
  }

  // Fechar carrinho com ESC
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeCart();
  });
});

})();
