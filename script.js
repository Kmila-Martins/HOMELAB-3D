// ============================================
// HOMELAB 3D - JavaScript Principal
// Vitrine carregada dinamicamente do Firestore (colecao "produtos")
// ============================================
(function () {
  const { db, COLLECTIONS, formatPrice } = window.firebaseApp;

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
  function addToCart(id, name, price, image, weight) {
    if (window.cartSync) {
      window.cartSync.addToCart(id, name, price, image, 1, weight);
    }
  }

  // ===== HELPERS =====
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toArray(value) {
    if (Array.isArray(value)) {
      return value.map(v => String(v).trim().toLowerCase()).filter(Boolean);
    }
    if (typeof value === 'string') {
      return value.split(',').map(v => v.trim().toLowerCase()).filter(Boolean);
    }
    return [];
  }

  function timestampToMillis(ts) {
    if (!ts) return 0;
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    const d = new Date(ts);
    return isNaN(d.getTime()) ? 0 : d.getTime();
  }

  const PLACEHOLDER_IMAGE = 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="100%" height="100%" fill="#F0E8DC"/><text x="50%" y="50%" text-anchor="middle" fill="#B89A7A" font-family="sans-serif" font-size="28">Sem imagem</text></svg>'
  );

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
  let productsLoaded = false;

  const NO_RESULTS_TITLE = 'Nenhum produto encontrado';
  const NO_RESULTS_TEXT = 'Tente ajustar os filtros ou a busca.';

  function setNoResults(title, text) {
    const noResults = document.getElementById('noResults');
    if (!noResults) return;
    const h3 = noResults.querySelector('h3');
    const p = noResults.querySelector('p');
    if (h3) h3.textContent = title;
    if (p) p.textContent = text;
  }

  function filterProducts() {
    if (!productsLoaded) return;

    const cards = document.querySelectorAll('.product-card');
    const noResults = document.getElementById('noResults');
    const productsGrid = document.getElementById('productsGrid');
    if (!noResults || !productsGrid) return;

    let visibleCount = 0;

    cards.forEach(card => {
      const category = card.dataset.category || '';
      const colors = (card.dataset.color || '').split(',');
      const sizes = (card.dataset.size || '').split(',');
      const name = (card.dataset.name || '').toLowerCase();

      const categoryMatch = activeCategory === 'all' || category === activeCategory;
      const colorMatch = activeColors.length === 0 || activeColors.some(c => colors.includes(c));
      const sizeMatch = activeSizes.length === 0 || activeSizes.some(s => sizes.includes(s));
      const searchMatch = searchQuery === '' || name.includes(searchQuery.toLowerCase());

      const isVisible = categoryMatch && colorMatch && sizeMatch && searchMatch;

      card.style.display = isVisible ? 'block' : 'none';
      if (isVisible) visibleCount++;
    });

    const countEl = document.getElementById('productCount');
    if (countEl) countEl.textContent = visibleCount;

    if (visibleCount === 0 && cards.length > 0) {
      setNoResults(NO_RESULTS_TITLE, NO_RESULTS_TEXT);
    }
    noResults.style.display = visibleCount === 0 ? 'block' : 'none';
    productsGrid.style.display = visibleCount === 0 ? 'none' : 'grid';
  }

  // ===== VITRINE DINAMICA (FIRESTORE) =====
  function renderProducts(products) {
    const grid = document.getElementById('productsGrid');
    if (!grid) return;

    grid.innerHTML = products.map(p => {
      const name = escapeHtml(p.name || 'Produto');
      const price = Number(p.price) || 0;
      const image = escapeHtml(p.imageUrl || PLACEHOLDER_IMAGE);
      const colors = toArray(p.colors);
      const sizes = toArray(p.sizes);
      const description = p.description
        ? `<p class="product-description">${escapeHtml(p.description)}</p>`
        : '';
      const installment = price >= 10
        ? `2 x de ${formatPrice(price / 2)} sem juros`
        : 'à vista';

      return `
        <div class="product-card" data-category="${escapeHtml(p.category || '')}" data-color="${escapeHtml(colors.join(','))}" data-size="${escapeHtml(sizes.join(','))}" data-name="${name}">
          <div class="product-image">
            <img src="${image}" alt="${name}" loading="lazy">
            <button class="add-to-cart" data-id="${escapeHtml(p.id)}" data-name="${name}" data-price="${price.toFixed(2)}" data-image="${image}" data-weight="${Number(p.weight) || 0.5}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            </button>
          </div>
          <div class="product-info">
            <h3 class="product-name">${name}</h3>
            ${description}
            <p class="product-price">${formatPrice(price)}</p>
            <p class="product-installment">${installment}</p>
          </div>
        </div>`;
    }).join('');
  }

  function loadProducts() {
    const grid = document.getElementById('productsGrid');
    const noResults = document.getElementById('noResults');
    if (!grid) return;

    function showEmpty(title, text) {
      productsLoaded = true;
      grid.innerHTML = '';
      grid.style.display = 'none';
      setNoResults(title, text);
      if (noResults) noResults.style.display = 'block';
      const countEl = document.getElementById('productCount');
      if (countEl) countEl.textContent = '0';
    }

    try {
      db.collection(COLLECTIONS.PRODUCTS).onSnapshot((snapshot) => {
        const products = [];
        snapshot.forEach(doc => {
          const data = doc.data();
          if (data.active === false) return;
          products.push({ id: doc.id, ...data });
        });

        if (products.length === 0) {
          showEmpty('Nenhum produto cadastrado', 'Os produtos aparecerão aqui assim que forem cadastrados no painel.');
          return;
        }

        products.sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));

        productsLoaded = true;
        grid.style.display = 'grid';
        renderProducts(products);
        filterProducts();
      }, (error) => {
        console.error('Erro ao carregar produtos:', error);
        showEmpty('Não foi possível carregar os produtos', 'Tente novamente em instantes.');
      });
    } catch (error) {
      console.error('Erro ao iniciar catalogo:', error);
      showEmpty('Não foi possível carregar os produtos', 'Tente novamente em instantes.');
    }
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

    // Add to cart (delegacao de evento: vale para cards dinamicos)
    const productsGrid = document.getElementById('productsGrid');
    if (productsGrid) {
      productsGrid.addEventListener('click', (e) => {
        const btn = e.target.closest('.add-to-cart');
        if (!btn) return;
        e.stopPropagation();
        const id = btn.dataset.id;
        const name = btn.dataset.name;
        const price = btn.dataset.price;
        const image = btn.dataset.image;
        const weight = btn.dataset.weight;
        addToCart(id, name, price, image, weight);
      });
    }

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

    // Carregar catalogo do Firestore
    loadProducts();
  });

})();
