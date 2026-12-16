// ============================================
// PRODUCTS ADMIN - CRUD de Produtos (Firestore)
// Apenas usuarios com role='admin' podem acessar
// ============================================
(function () {
const { db, storage, COLLECTIONS, generateId } = window.firebaseApp;

function toast(message) {
  if (typeof window.showToast === 'function') window.showToast(message);
}

let productsUnsubscribe = null;
let editingProductId = null;

// ========== CARREGAR PRODUTOS ==========
function loadProducts(callback) {
  if (productsUnsubscribe) productsUnsubscribe();

  productsUnsubscribe = db.collection(COLLECTIONS.PRODUCTS)
    .orderBy('createdAt', 'desc')
    .onSnapshot((snapshot) => {
      const products = [];
      snapshot.forEach(doc => {
        products.push({ id: doc.id, ...doc.data() });
      });
      callback(products);
    }, (error) => {
      console.error('Erro ao carregar produtos:', error);
    });
}

// ========== ADICIONAR PRODUTO ==========
async function addProduct(productData, imageFile) {
  try {
    let imageUrl = productData.imageUrl || '';

    // Upload de imagem se houver arquivo
    if (imageFile) {
      imageUrl = await uploadProductImage(imageFile, generateId());
    }

    const newProduct = {
      ...productData,
      imageUrl: imageUrl,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      active: productData.active !== false
    };

    const docRef = await db.collection(COLLECTIONS.PRODUCTS).add(newProduct);

    toast('Produto adicionado com sucesso!');
    return { success: true, id: docRef.id };

  } catch (error) {
    console.error('Erro ao adicionar produto:', error);
    return { success: false, error: error.message };
  }
}

// ========== ATUALIZAR PRODUTO ==========
async function updateProduct(productId, productData, imageFile) {
  try {
    let updateData = { ...productData };

    // Upload de nova imagem se houver
    if (imageFile) {
      updateData.imageUrl = await uploadProductImage(imageFile, productId);
    }

    updateData.updatedAt = firebase.firestore.FieldValue.serverTimestamp();

    await db.collection(COLLECTIONS.PRODUCTS).doc(productId).update(updateData);

    toast('Produto atualizado com sucesso!');
    return { success: true };

  } catch (error) {
    console.error('Erro ao atualizar produto:', error);
    return { success: false, error: error.message };
  }
}

// ========== EXCLUIR PRODUTO ==========
async function deleteProduct(productId) {
  const confirmed = typeof window.uiConfirm === 'function'
    ? await window.uiConfirm('Tem certeza que deseja excluir este produto? Esta acao nao pode ser desfeita.', {
        title: 'Excluir produto',
        type: 'warning',
        confirmText: 'Excluir',
        cancelText: 'Cancelar',
        danger: true
      })
    : confirm('Tem certeza que deseja excluir este produto?');
  if (!confirmed) {
    return { success: false, cancelled: true };
  }

  try {
    await db.collection(COLLECTIONS.PRODUCTS).doc(productId).delete();
    toast('Produto excluido!');
    return { success: true };
  } catch (error) {
    console.error('Erro ao excluir produto:', error);
    return { success: false, error: error.message };
  }
}

// ========== UPLOAD DE IMAGEM ==========
async function uploadProductImage(file, productId) {
  try {
    const fileName = `products/${productId}_${Date.now()}.${file.name.split('.').pop()}`;
    const storageRef = storage.ref(fileName);

    const snapshot = await storageRef.put(file);
    const downloadUrl = await snapshot.ref.getDownloadURL();

    return downloadUrl;
  } catch (error) {
    console.error('Erro no upload:', error);
    throw error;
  }
}

// ========== BUSCAR PRODUTO POR ID ==========
async function getProductById(productId) {
  try {
    const doc = await db.collection(COLLECTIONS.PRODUCTS).doc(productId).get();
    if (!doc.exists) return null;
    return { id: doc.id, ...doc.data() };
  } catch (error) {
    console.error('Erro ao buscar produto:', error);
    return null;
  }
}

// ========== GERENCIAR CATEGORIAS ==========
async function addCategory(name, slug) {
  try {
    await db.collection(COLLECTIONS.CATEGORIES).doc(slug).set({
      name: name,
      slug: slug,
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    toast('Categoria adicionada!');
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

async function loadCategories(callback) {
  db.collection(COLLECTIONS.CATEGORIES)
    .orderBy('name')
    .onSnapshot((snapshot) => {
      const categories = [];
      snapshot.forEach(doc => categories.push({ id: doc.id, ...doc.data() }));
      callback(categories);
    });
}

// ========== ESTATISTICAS DO PAINEL ==========
async function getDashboardStats() {
  try {
    const productsSnapshot = await db.collection(COLLECTIONS.PRODUCTS).get();
    const ordersSnapshot = await db.collection(COLLECTIONS.ORDERS).get();

    const totalProducts = productsSnapshot.size;
    const totalOrders = ordersSnapshot.size;

    let totalRevenue = 0;
    let pendingOrders = 0;

    ordersSnapshot.forEach(doc => {
      const data = doc.data();
      if (data.status === 'paid' || data.status === 'shipped' || data.status === 'delivered') {
        totalRevenue += data.total || 0;
      }
      if (data.status === 'pending' || data.status === 'awaiting_payment') {
        pendingOrders++;
      }
    });

    return {
      totalProducts,
      totalOrders,
      totalRevenue,
      pendingOrders
    };
  } catch (error) {
    console.error('Erro nas estatisticas:', error);
    return { totalProducts: 0, totalOrders: 0, totalRevenue: 0, pendingOrders: 0 };
  }
}

// ========== RENDERIZAR LISTA DE PRODUTOS (Admin) ==========
function renderAdminProductList(products, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (products.length === 0) {
    container.innerHTML = '<p class="empty-state">Nenhum produto cadastrado.</p>';
    return;
  }

  container.innerHTML = `
    <table class="admin-table">
      <thead>
        <tr>
          <th>Imagem</th>
          <th>Nome</th>
          <th>Categoria</th>
          <th>Preco</th>
          <th>Estoque</th>
          <th>Status</th>
          <th>Acoes</th>
        </tr>
      </thead>
      <tbody>
        ${products.map(p => `
          <tr data-id="${p.id}">
            <td><img src="${p.imageUrl || 'https://via.placeholder.com/60'}" alt="${p.name}" class="admin-thumb"></td>
            <td>${p.name}</td>
            <td>${p.category || '-'}</td>
            <td>R$ ${p.price?.toFixed(2).replace('.', ',') || '0,00'}</td>
            <td>${p.stock || 0}</td>
            <td><span class="status-badge ${p.active ? 'active' : 'inactive'}">${p.active ? 'Ativo' : 'Inativo'}</span></td>
            <td>
              <button class="btn-icon edit" onclick="window.adminProducts.editProduct('${p.id}')" title="Editar">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
              </button>
              <button class="btn-icon delete" onclick="window.adminProducts.deleteProduct('${p.id}')" title="Excluir">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
              </button>
            </td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;
}

// ========== PREENCHER FORMULARIO DE EDICAO ==========
async function editProduct(productId) {
  const product = await getProductById(productId);
  if (!product) {
    toast('Produto nao encontrado');
    return;
  }

  editingProductId = productId;

  // Preencher formulario
  const form = document.getElementById('productForm');
  if (form) {
    form.querySelector('[name="name"]').value = product.name || '';
    form.querySelector('[name="price"]').value = product.price || '';
    form.querySelector('[name="category"]').value = product.category || '';
    form.querySelector('[name="stock"]').value = product.stock || '';
    form.querySelector('[name="description"]').value = product.description || '';
    form.querySelector('[name="colors"]').value = (product.colors || []).join(', ');
    form.querySelector('[name="sizes"]').value = (product.sizes || []).join(', ');
    form.querySelector('[name="weight"]').value = product.weight || '';
    form.querySelector('[name="active"]').checked = product.active !== false;

    // Preview da imagem (limpa selecao anterior de arquivo)
    const imageInput = document.getElementById('productImage');
    if (imageInput) imageInput.value = '';
    const preview = document.getElementById('imagePreview');
    if (preview) {
      if (product.imageUrl) {
        preview.src = product.imageUrl;
        preview.classList.add('show');
      } else {
        preview.src = '';
        preview.classList.remove('show');
      }
    }

    // Mudar titulo do form
    const formTitle = document.getElementById('formTitle');
    if (formTitle) formTitle.textContent = 'Editar Produto';

    // Mostrar botao cancelar
    const cancelBtn = document.getElementById('cancelEdit');
    if (cancelBtn) cancelBtn.style.display = 'inline-block';

    // Abrir a aba do formulario e rolar ate ele
    if (typeof window.showProductTab === 'function') window.showProductTab('form');
    form.scrollIntoView({ behavior: 'smooth' });
  }
}

// ========== RESETAR FORMULARIO ==========
function resetProductForm() {
  editingProductId = null;
  const form = document.getElementById('productForm');
  if (form) {
    form.reset();
    const imageInput = document.getElementById('productImage');
    if (imageInput) imageInput.value = '';
    const preview = document.getElementById('imagePreview');
    if (preview) {
      preview.src = '';
      preview.classList.remove('show');
    }
  }
  const formTitle = document.getElementById('formTitle');
  if (formTitle) formTitle.textContent = 'Novo Produto';
  const cancelBtn = document.getElementById('cancelEdit');
  if (cancelBtn) cancelBtn.style.display = 'none';
}

// ========== SALVAR PRODUTO (Add ou Update) ==========
async function saveProduct(formData, imageFile) {
  const productData = {
    name: formData.name,
    price: parseFloat(formData.price),
    category: formData.category,
    stock: parseInt(formData.stock) || 0,
    description: formData.description || '',
    colors: formData.colors ? formData.colors.split(',').map(c => c.trim().toLowerCase()) : [],
    sizes: formData.sizes ? formData.sizes.split(',').map(s => s.trim().toLowerCase()) : [],
    weight: parseFloat(formData.weight) || 0.5,
    active: formData.active === 'on' || formData.active === true
  };

  if (editingProductId) {
    return await updateProduct(editingProductId, productData, imageFile);
  } else {
    return await addProduct(productData, imageFile);
  }
}

// Exportar
window.adminProducts = {
  loadProducts,
  addProduct,
  updateProduct,
  deleteProduct,
  getProductById,
  loadCategories,
  addCategory,
  getDashboardStats,
  renderAdminProductList,
  editProduct,
  resetProductForm,
  saveProduct
};
})();
