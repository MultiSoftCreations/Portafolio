/**
 * Firebase — MultiSoftCreations Portafolio
 */
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js";
import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  where,
  serverTimestamp,
  arrayUnion,
  increment,
  limit,
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-firestore.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
} from "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyDXRR0MVoc-2dLABjEZjbqZoHOXtqP2n-4",
  authDomain: "multisoftcreationsdatabase.firebaseapp.com",
  projectId: "multisoftcreationsdatabase",
  storageBucket: "multisoftcreationsdatabase.firebasestorage.app",
  messagingSenderId: "448107615117",
  appId: "1:448107615117:web:bdce9c1cf6108bac88e3c4",
  measurementId: "G-PQFHCBG6EZ",
};

/** Correos admin (panel + asignar rangos). Debe coincidir con reglas Firestore. */
export const ADMIN_EMAILS = [
  "ricardotorresgalvez005@gmail.com",
  "yocepliliamurguia@gmail.com",
];

/** Rangos del equipo: muestran logo verificado */
export const TEAM_RANGOS = ["creador", "co-creador", "colaborador"];

export const RANGOS = [
  { id: "creador", label: "Creador", className: "rank-creador", team: true },
  { id: "co-creador", label: "Co-creador/a", className: "rank-cocreador", team: true },
  { id: "colaborador", label: "Colaborador", className: "rank-colaborador", team: true },
  { id: "cliente-frecuente", label: "Cliente frecuente", className: "rank-cliente-frecuente", team: false },
  { id: "cliente", label: "Cliente", className: "rank-cliente", team: false },
  { id: "usuario", label: "Usuario", className: "rank-usuario", team: false },
];

export function isAdminEmail(email) {
  if (!email) return false;
  return ADMIN_EMAILS.map((x) => x.toLowerCase().trim()).includes(String(email).toLowerCase().trim());
}

export function isTeamRango(rango) {
  return TEAM_RANGOS.includes(rango);
}

export function rangoLabel(id) {
  return RANGOS.find((r) => r.id === id)?.label || "Usuario";
}

export function rangoClass(id) {
  return RANGOS.find((r) => r.id === id)?.className || "rank-usuario";
}

/** Username: 3–20 chars, letras números _ - */
export function normalizeUsername(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_-]/g, "");
}

export function validUsername(u) {
  return /^[a-z0-9_-]{3,20}$/.test(u);
}

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

export {
  app,
  db,
  auth,
  collection,
  addDoc,
  getDocs,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  where,
  serverTimestamp,
  arrayUnion,
  increment,
  limit,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
};

export function maskEmail(email) {
  const e = String(email || "");
  const at = e.indexOf("@");
  if (at < 1) return "****";
  return e.slice(0, Math.min(3, at)) + "****" + e.slice(at);
}

