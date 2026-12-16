// ============================================
// ORDERS - Historico de Pedidos e Rastreamento
// ============================================
(function () {
const { db, COLLECTIONS, formatPrice, generateId } = window.firebaseApp;
const { getCurrentUser } = window.authModule;

let ordersUnsubscribe = null;

function toast(message) {
  if (typeof window.showToast === 'function') window.showToast(message);
}

// ========== CRIAR PEDIDO ==========
async function createOrder(orderData) {
  try {
    const orderId = generateId();
    const completeOrder = {
      orderId: orderId,
      ...orderData,
      status: 'pending',
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    await db.collection(COLLECTIONS.ORDERS).doc(orderId).set(completeOrder);

    // Enviar notificacao (pode integrar com Firebase Cloud Messaging)
    console.log('Pedido criado:', orderId);

    return { success: true, orderId };
  } catch (error) {
    console.error('Erro ao criar pedido:', error);
    return { success: false, error: error.message };
  }
}

// ========== CARREGAR PEDIDOS DO USUARIO ==========
function loadUserOrders(callback) {
  const user = getCurrentUser();
  if (!user) {
    callback([]);
    return;
  }

  if (ordersUnsubscribe) ordersUnsubscribe();

  ordersUnsubscribe = db.collection(COLLECTIONS.ORDERS)
    .where('userId', '==', user.uid)
    .orderBy('createdAt', 'desc')
    .onSnapshot((snapshot) => {
      const orders = [];
      snapshot.forEach(doc => {
        orders.push({ id: doc.id, ...doc.data() });
      });
      callback(orders);
    }, (error) => {
      console.error('Erro ao carregar pedidos:', error);
      callback([]);
    });
}

// ========== CARREGAR TODOS OS PEDIDOS (Admin) ==========
function loadAllOrders(callback, statusFilter = null) {
  // Filtra o status no cliente para nao exigir indice composto no Firestore
  const query = db.collection(COLLECTIONS.ORDERS).orderBy('createdAt', 'desc');

  return query.onSnapshot((snapshot) => {
    const orders = [];
    snapshot.forEach(doc => {
      const order = { id: doc.id, ...doc.data() };
      if (!statusFilter || order.status === statusFilter) {
        orders.push(order);
      }
    });
    callback(orders);
  }, (error) => {
    console.error('Erro ao carregar pedidos:', error);
    callback([]);
  });
}

// ========== ATUALIZAR STATUS DO PEDIDO ==========
async function updateOrderStatus(orderId, newStatus, trackingCode = null) {
  try {
    const updateData = {
      status: newStatus,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    };

    if (trackingCode) {
      updateData.trackingCode = trackingCode;
    }

    // Se status for "shipped", registrar data de envio
    if (newStatus === 'shipped') {
      updateData.shippedAt = firebase.firestore.FieldValue.serverTimestamp();
    }

    // Se status for "delivered", registrar data de entrega
    if (newStatus === 'delivered') {
      updateData.deliveredAt = firebase.firestore.FieldValue.serverTimestamp();
    }

    await db.collection(COLLECTIONS.ORDERS).doc(orderId).update(updateData);

    toast(`Status atualizado para: ${getStatusLabel(newStatus)}`);
    return { success: true };
  } catch (error) {
    console.error('Erro ao atualizar status:', error);
    return { success: false, error: error.message };
  }
}

// ========== CANCELAR PEDIDO ==========
async function cancelOrder(orderId, reason = '') {
  try {
    await db.collection(COLLECTIONS.ORDERS).doc(orderId).update({
      status: 'cancelled',
      cancelReason: reason,
      cancelledAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    toast('Pedido cancelado');
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// ========== OBTER PEDIDO POR ID ==========
async function getOrderById(orderId) {
  try {
    const doc = await db.collection(COLLECTIONS.ORDERS).doc(orderId).get();
    if (!doc.exists) return null;
    return { id: doc.id, ...doc.data() };
  } catch (error) {
    console.error('Erro ao buscar pedido:', error);
    return null;
  }
}

// ========== LABELS DE STATUS ==========
const STATUS_LABELS = {
  'pending': 'Aguardando Pagamento',
  'awaiting_payment': 'Aguardando Pagamento',
  'paid': 'Pago',
  'processing': 'Em Processamento',
  'shipped': 'Enviado',
  'delivered': 'Entregue',
  'cancelled': 'Cancelado',
  'refunded': 'Reembolsado'
};

const STATUS_COLORS = {
  'pending': 'warning',
  'awaiting_payment': 'warning',
  'paid': 'success',
  'processing': 'info',
  'shipped': 'info',
  'delivered': 'success',
  'cancelled': 'danger',
  'refunded': 'secondary'
};

function getStatusLabel(status) {
  return STATUS_LABELS[status] || status;
}

function getStatusColor(status) {
  return STATUS_COLORS[status] || 'default';
}

// ========== RASTREAMENTO (Melhor Envio) ==========
async function trackOrder(trackingCode, carrier = null) {
  try {
    // Usar API do Melhor Envio para rastreamento
    const response = await fetch(`https://sandbox.melhorenvio.com.br/api/v2/me/shipment/tracking`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer SEU_TOKEN_MELHOR_ENVIO`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        orders: [trackingCode]
      })
    });

    const data = await response.json();
    return { success: true, tracking: data };
  } catch (error) {
    console.error('Erro no rastreamento:', error);
    return { success: false, error: error.message };
  }
}

// ========== RENDERIZAR LISTA DE PEDIDOS ==========
function renderOrdersList(orders, containerId, isAdmin = false) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (orders.length === 0) {
    container.innerHTML = `
      <div class="empty-orders">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
          <polyline points="14 2 14 8 20 8"></polyline>
          <line x1="16" y1="13" x2="8" y2="13"></line>
          <line x1="16" y1="17" x2="8" y2="17"></line>
        </svg>
        <p>Nenhum pedido encontrado</p>
      </div>`;
    return;
  }

  container.innerHTML = orders.map(order => {
    const date = order.createdAt?.toDate ? order.createdAt.toDate().toLocaleDateString('pt-BR') : '-';
    const statusLabel = getStatusLabel(order.status);
    const statusColor = getStatusColor(order.status);

    return `
      <div class="order-card">
        <div class="order-header">
          <div>
            <span class="order-id">#${order.orderId || order.id.slice(-6)}</span>
            <span class="order-date">${date}</span>
          </div>
          <span class="status-badge ${statusColor}">${statusLabel}</span>
        </div>
        <div class="order-items">
          ${(order.items || []).slice(0, 3).map(item => `
            <div class="order-item-mini">
              <img src="${item.image}" alt="${item.name}">
              <span>${item.name} x${item.quantity}</span>
            </div>
          `).join('')}
          ${(order.items || []).length > 3 ? `<span class="more-items">+${order.items.length - 3} itens</span>` : ''}
        </div>
        <div class="order-footer">
          <span class="order-total">Total: ${formatPrice(order.total || 0)}</span>
          ${isAdmin ? `
            <div class="admin-actions">
              <select onchange="window.ordersModule.updateOrderStatus('${order.id}', this.value)">
                <option value="" disabled selected>Mudar status</option>
                <option value="paid">Pago</option>
                <option value="processing">Em Processamento</option>
                <option value="shipped">Enviado</option>
                <option value="delivered">Entregue</option>
                <option value="cancelled">Cancelado</option>
              </select>
              ${order.status === 'shipped' && order.trackingCode ? `
                <span class="tracking-code">Rastreio: ${order.trackingCode}</span>
              ` : ''}
            </div>
          ` : `
            <a href="pedido.html?id=${order.id}" class="btn-outline">Ver detalhes</a>
          `}
        </div>
      </div>
    `;
  }).join('');
}

// ========== RENDERIZAR DETALHES DO PEDIDO ==========
function renderOrderDetail(order, containerId) {
  const container = document.getElementById(containerId);
  if (!container || !order) return;

  const date = order.createdAt?.toDate ? order.createdAt.toDate().toLocaleDateString('pt-BR') : '-';
  const statusLabel = getStatusLabel(order.status);
  const statusColor = getStatusColor(order.status);

  container.innerHTML = `
    <div class="order-detail">
      <div class="order-detail-header">
        <h2>Pedido #${order.orderId || order.id.slice(-6)}</h2>
        <span class="status-badge ${statusColor}">${statusLabel}</span>
      </div>
      <div class="order-detail-info">
        <p><strong>Data:</strong> ${date}</p>
        <p><strong>Pagamento:</strong> ${order.paymentMethod === 'mercado_pago' ? 'Cartao de Credito' : order.paymentMethod === 'stripe' ? 'Cartao de Credito' : order.paymentMethod === 'pix' ? 'PIX' : order.paymentMethod}</p>
        ${order.trackingCode ? `<p><strong>Codigo de Rastreio:</strong> ${order.trackingCode}</p>` : ''}
      </div>
      <div class="order-detail-items">
        <h3>Itens do Pedido</h3>
        ${(order.items || []).map(item => `
          <div class="detail-item">
            <img src="${item.image}" alt="${item.name}">
            <div>
              <p class="item-name">${item.name}</p>
              <p class="item-qty">Quantidade: ${item.quantity}</p>
              <p class="item-price">${formatPrice(item.price)} cada</p>
            </div>
          </div>
        `).join('')}
      </div>
      <div class="order-detail-totals">
        <div class="total-row"><span>Subtotal</span><span>${formatPrice(order.subtotal || 0)}</span></div>
        <div class="total-row"><span>Frete (${order.shipping?.method || '-'})</span><span>${order.shipping?.price === 0 ? 'GRATIS' : formatPrice(order.shipping?.price || 0)}</span></div>
        <div class="total-row total-final"><span>Total</span><span>${formatPrice(order.total || 0)}</span></div>
      </div>
      ${order.customer ? `
        <div class="order-detail-customer">
          <h3>Dados do Cliente</h3>
          <p><strong>Nome:</strong> ${order.customer.name}</p>
          <p><strong>Email:</strong> ${order.customer.email}</p>
          <p><strong>Telefone:</strong> ${order.customer.phone || '-'}</p>
          ${order.customer.address ? `
            <p><strong>Endereco:</strong> ${order.customer.address.street}, ${order.customer.address.number} - ${order.customer.address.city}/${order.customer.address.state}</p>
          ` : ''}
        </div>
      ` : ''}
    </div>
  `;
}

// Exportar
window.ordersModule = {
  createOrder,
  loadUserOrders,
  loadAllOrders,
  updateOrderStatus,
  cancelOrder,
  getOrderById,
  trackOrder,
  getStatusLabel,
  getStatusColor,
  renderOrdersList,
  renderOrderDetail
};
})();
