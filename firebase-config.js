// ============================================
// FIREBASE CONFIGURATION
// Inicializa o Firebase e expoe tudo em window.firebaseApp
// ============================================
(function () {
  const firebaseConfig = {
    apiKey: "AIzaSyDcTR2Js25y6s6Gt7DJEnokzbIG2A11g2o",
    authDomain: "homelab-3d.firebaseapp.com",
    projectId: "homelab-3d",
    storageBucket: "homelab-3d.firebasestorage.app",
    messagingSenderId: "931131380897",
    appId: "1:931131380897:web:48a3c78b9c37bbd4984ce0",
    measurementId: "G-QWWSNCS98B"
  };

  if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
  }

  const auth = firebase.auth();
  const db = firebase.firestore();
  const storage = firebase.storage ? firebase.storage() : null;
  // So estara definido nas paginas que incluirem o SDK firebase-functions-compat.js
  // As Cloud Functions estao publicadas em southamerica-east1 (ver functions/index.js)
  const functionsInstance = firebase.functions ? firebase.app().functions('southamerica-east1') : null;

  const COLLECTIONS = {
    PRODUCTS: 'produtos',
    USERS: 'usuarios',
    ORDERS: 'pedidos',
    CARTS: 'carrinhos',
    CATEGORIES: 'categorias'
  };

  function formatPrice(value) {
    return 'R$ ' + parseFloat(value).toFixed(2).replace('.', ',');
  }

  function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  window.firebaseApp = { auth, db, storage, functions: functionsInstance, COLLECTIONS, formatPrice, generateId };

  console.log('[firebase-config] window.firebaseApp definido:', !!window.firebaseApp);
})();
