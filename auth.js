// ============================================
// AUTHENTICATION (Firebase Auth)
// Login, Cadastro, Logout, Estado do Usuario
// ============================================
(function () {
const { auth: firebaseAuth, db: firebaseDb, COLLECTIONS: FIREBASE_COLLECTIONS } = window.firebaseApp;

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Estado do usuario
let currentUser = null;
let isAdmin = false;

// Promessa resolvida quando o estado inicial de autenticacao termina
let resolveAuthReady;
const authReady = new Promise((resolve) => { resolveAuthReady = resolve; });

// Listener de estado de autenticacao
firebaseAuth.onAuthStateChanged(async (user) => {
  currentUser = user;

  if (user) {
    const userDoc = await firebaseDb.collection(FIREBASE_COLLECTIONS.USERS).doc(user.uid).get();
    isAdmin = userDoc.exists && userDoc.data().role === 'admin';

    updateUIForLoggedUser(user);
    await syncAnonymousCart(user.uid);
  } else {
    isAdmin = false;
    updateUIForGuest();
  }

  window.dispatchEvent(new CustomEvent('authStateChanged', { detail: { user, isAdmin } }));
  resolveAuthReady({ user, isAdmin });
});

// ========== CADASTRO ==========
async function registerUser(email, password, name, phone) {
  try {
    const userCredential = await firebaseAuth.createUserWithEmailAndPassword(email, password);
    const user = userCredential.user;

    await firebaseDb.collection(FIREBASE_COLLECTIONS.USERS).doc(user.uid).set({
      uid: user.uid,
      name: name,
      email: email,
      phone: phone || '',
      role: 'customer',
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      addresses: []
    });

    showToast('Cadastro realizado com sucesso!');
    return { success: true, user };
  } catch (error) {
    console.error('Erro no cadastro:', error);
    return { success: false, error: getAuthErrorMessage(error.code) };
  }
}

// ========== LOGIN ==========
async function loginUser(email, password) {
  try {
    const userCredential = await firebaseAuth.signInWithEmailAndPassword(email, password);
    showToast('Login realizado com sucesso!');
    return { success: true, user: userCredential.user };
  } catch (error) {
    console.error('Erro no login:', error);
    return { success: false, error: getAuthErrorMessage(error.code) };
  }
}

// ========== LOGOUT ==========
async function logoutUser() {
  try {
    await firebaseAuth.signOut();
    showToast('Voce saiu da sua conta');
    return { success: true };
  } catch (error) {
    console.error('Erro no logout:', error);
    return { success: false, error: error.message };
  }
}

// ========== LOGIN COM GOOGLE ==========
async function loginWithGoogle() {
  try {
    const provider = new firebase.auth.GoogleAuthProvider();
    const result = await firebaseAuth.signInWithPopup(provider);
    const user = result.user;

    const userDoc = await firebaseDb.collection(FIREBASE_COLLECTIONS.USERS).doc(user.uid).get();
    if (!userDoc.exists) {
      await firebaseDb.collection(FIREBASE_COLLECTIONS.USERS).doc(user.uid).set({
        uid: user.uid,
        name: user.displayName || '',
        email: user.email || '',
        phone: user.phoneNumber || '',
        photoURL: user.photoURL || '',
        role: 'customer',
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        addresses: []
      });
    }

    showToast('Login com Google realizado!');
    return { success: true, user };
  } catch (error) {
    console.error('Erro login Google:', error);
    return { success: false, error: error.message };
  }
}

// ========== RECUPERAR SENHA ==========
async function resetPassword(email) {
  try {
    await firebaseAuth.sendPasswordResetEmail(email);
    showToast('Email de recuperacao enviado!');
    return { success: true };
  } catch (error) {
    console.error('Erro ao recuperar senha:', error);
    return { success: false, error: getAuthErrorMessage(error.code) };
  }
}

// ========== ATUALIZAR PERFIL ==========
async function updateUserProfile(data) {
  if (!currentUser) return { success: false, error: 'Nao autenticado' };

  try {
    await firebaseDb.collection(FIREBASE_COLLECTIONS.USERS).doc(currentUser.uid).update({
      ...data,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    if (data.name) {
      await currentUser.updateProfile({ displayName: data.name });
    }

    showToast('Perfil atualizado!');
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

// ========== SINCRONIZAR CARRINHO ANONIMO ==========
async function syncAnonymousCart(userId) {
  const localCart = JSON.parse(localStorage.getItem('homelabCart') || localStorage.getItem('miuseCart')) || [];
  if (localCart.length === 0) return;

  try {
    const cartRef = firebaseDb.collection(FIREBASE_COLLECTIONS.CARTS).doc(userId);
    const cartDoc = await cartRef.get();

    if (cartDoc.exists) {
      const cloudCart = cartDoc.data().items || [];
      const mergedCart = mergeCarts(localCart, cloudCart);
      await cartRef.update({ items: mergedCart, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    } else {
      await cartRef.set({
        userId: userId,
        items: localCart,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
    }

    localStorage.removeItem('homelabCart');
    localStorage.removeItem('miuseCart');
  } catch (error) {
    console.error('Erro ao sincronizar carrinho:', error);
  }
}

function mergeCarts(local, cloud) {
  const merged = [...cloud];
  local.forEach(localItem => {
    const existing = merged.find(item => item.id === localItem.id);
    if (existing) {
      existing.quantity += localItem.quantity;
    } else {
      merged.push(localItem);
    }
  });
  return merged;
}

// ========== UI HELPERS ==========
function updateUIForLoggedUser(user) {
  const loginLink = document.querySelector('.action-link[href="#"]');
  if (loginLink) {
    loginLink.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
        <circle cx="12" cy="7" r="4"></circle>
      </svg>
      <span>${escapeHtml(user.displayName || 'Minha Conta')}</span>
    `;
    loginLink.onclick = (e) => {
      e.preventDefault();
      toggleUserMenu();
    };
  }
}

function updateUIForGuest() {
  const loginLink = document.querySelector('.action-link[href="#"]');
  if (loginLink) {
    loginLink.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
        <circle cx="12" cy="7" r="4"></circle>
      </svg>
      <span>Login / Cadastre-se</span>
    `;
    loginLink.onclick = (e) => {
      e.preventDefault();
      const overlay = document.getElementById('authOverlay');
      if (overlay) overlay.style.display = 'flex';
    };
  }
}

async function toggleUserMenu() {
  const confirmed = typeof window.uiConfirm === 'function'
    ? await window.uiConfirm('Deseja sair da sua conta?', {
        title: 'Sair da conta',
        type: 'question',
        confirmText: 'Sair',
        cancelText: 'Cancelar'
      })
    : confirm('Deseja sair da sua conta?');
  if (confirmed) {
    await logoutUser();
  }
}

// ========== MENSAGENS DE ERRO ==========
function getAuthErrorMessage(code) {
  const messages = {
    'auth/email-already-in-use': 'Este email ja esta cadastrado.',
    'auth/invalid-email': 'Email invalido. Confira se digitou corretamente.',
    'auth/missing-email': 'Digite seu email.',
    'auth/weak-password': 'A senha deve ter pelo menos 6 caracteres.',
    'auth/user-not-found': 'Conta nao encontrada. Se voce criou a conta com o Google, use o botao "Entrar com Google".',
    'auth/wrong-password': 'Senha incorreta. Se sua conta foi criada com o Google, use o botao "Entrar com Google".',
    'auth/invalid-credential': 'Email ou senha invalidos. Se sua conta foi criada com o Google, use o botao "Entrar com Google".',
    'auth/invalid-login-credentials': 'Email ou senha invalidos. Se sua conta foi criada com o Google, use o botao "Entrar com Google".',
    'auth/account-exists-with-different-credential': 'Este email ja usa outro metodo de login. Use o botao "Entrar com Google".',
    'auth/operation-not-allowed': 'Este metodo de login esta desativado.',
    'auth/too-many-requests': 'Muitas tentativas. Tente novamente mais tarde.',
    'auth/popup-closed-by-user': 'Login cancelado.',
    'auth/cancelled-popup-request': 'Login cancelado.',
    'auth/network-request-failed': 'Erro de conexao. Verifique sua internet.'
  };
  return messages[code] || 'Ocorreu um erro. Tente novamente.';
}

// Exportar funcoes
window.authModule = {
  authReady,
  registerUser,
  loginUser,
  logoutUser,
  loginWithGoogle,
  resetPassword,
  updateUserProfile,
  getCurrentUser: () => currentUser,
  isAdmin: () => isAdmin,
  toggleUserMenu
};

console.log('[auth] window.authModule definido:', !!window.authModule);
})();
