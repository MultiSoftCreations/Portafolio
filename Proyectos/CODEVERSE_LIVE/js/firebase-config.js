// CODEVERSE — Firebase Configuration (base unificada MultiSoftCreations)
// Proyecto: multisoftcreationsdatabase
// SDK modular v11+ (compatible con 13.x CDN si se actualiza el import)

import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

/** Proyecto NUEVO unificado */
const firebaseConfig = {
  apiKey: "AIzaSyDXRR0MVoc-2dLABjEZjbqZoHOXtqP2n-4",
  authDomain: "multisoftcreationsdatabase.firebaseapp.com",
  projectId: "multisoftcreationsdatabase",
  storageBucket: "multisoftcreationsdatabase.firebasestorage.app",
  messagingSenderId: "448107615117",
  appId: "1:448107615117:web:bdce9c1cf6108bac88e3c4",
  measurementId: "G-PQFHCBG6EZ"
};

/**
 * Proyecto VIEJO CODEVERSE (solo para el botón "Mudar datos de Google").
 * Se inicializa como app secundaria: name = "codeverse-legacy"
 */
export const legacyCodeverseConfig = {
  apiKey: "AIzaSyD4Av1hN2j5B9HWGbnElz2Ql6XF2YPDtE0",
  authDomain: "codeverse-d2ee0.firebaseapp.com",
  projectId: "codeverse-d2ee0",
  storageBucket: "codeverse-d2ee0.firebasestorage.app",
  messagingSenderId: "108805963130",
  appId: "1:108805963130:web:9375332021a19a47c96ac3",
  measurementId: "G-17SPRVEB0Z"
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const UNIFIED_PROJECT_ID = firebaseConfig.projectId;
export const COLLECTION_CODEVERSE = "CODEVERSE";

export default app;
