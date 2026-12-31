// CODEVERSE — Authentication & Admin Panel + AI Tunnel
// MultiSoftCreations

import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

import { 
  doc, 
  setDoc, 
  getDoc, 
  collection, 
  addDoc, 
  query, 
  where, 
  getDocs,
  updateDoc,
  serverTimestamp,
  orderBy,
  limit
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

import { auth, db } from "./firebase-config.js?v=20261230-1";

// Correos con privilegios de administrador (pueden generar códigos para IAs)
const ADMIN_EMAILS = [
  "ricardotorresgalvez005@gmail.com",
  "ricardotorresgalvez003@gmail.com",
  "multisoftcreations2025@gmail.com",
  "multisoftcreations.ricardo@gmail.com"
];

const googleProvider = new GoogleAuthProvider();

// ======================
// Helpers
// ======================

export function isAdmin(user) {
  if (!user || !user.email) return false;
  return ADMIN_EMAILS.includes(user.email.toLowerCase());
}

export function getCurrentUser() {
  return auth.currentUser;
}

// ======================
// Auth actions
// ======================

export async function loginWithEmail(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email, password);
  await ensureUserProfile(cred.user);
  return cred.user;
}

export async function registerWithEmail(email, password, username) {
  const emailNorm = String(email || "").trim().toLowerCase();
  const userNorm = String(username || "").trim().toLowerCase();
  if (!emailNorm || !password) throw new Error("Correo y contraseña son obligatorios");
  if (userNorm) {
    if (userNorm.length < 3 || userNorm.length > 20) {
      throw new Error("El nombre de usuario debe tener entre 3 y 20 caracteres");
    }
    if (!/^[a-z0-9_]+$/.test(userNorm)) {
      throw new Error("Usuario: solo minúsculas, números y _");
    }
    const unameRef = doc(db, "usernames", userNorm);
    const taken = await getDoc(unameRef);
    if (taken.exists()) {
      throw new Error("Ese nombre de usuario ya está en uso");
    }
  }
  const cred = await createUserWithEmailAndPassword(auth, emailNorm, password);
  if (userNorm) {
    await setDoc(doc(db, "usernames", userNorm), {
      uid: cred.user.uid,
      createdAt: serverTimestamp()
    });
  }
  await ensureUserProfile(cred.user, { username: userNorm || "" });
  try {
    await sendEmailVerification(cred.user);
  } catch (e) {
    console.warn("[auth] verification email", e);
  }
  return cred.user;
}

/** Enmascara correo: exa****@example.com */
export function maskEmail(email) {
  const e = String(email || "");
  const at = e.indexOf("@");
  if (at < 1) return "****";
  const local = e.slice(0, at);
  const domain = e.slice(at);
  const show = local.slice(0, Math.min(3, local.length));
  return show + "****" + domain;
}

export async function loginWithGoogle() {
  const cred = await signInWithPopup(auth, googleProvider);
  await ensureUserProfile(cred.user);
  return cred.user;
}

export async function logout() {
  await signOut(auth);
}

export function onUserChanged(callback) {
  return onAuthStateChanged(auth, callback);
}

async function ensureUserProfile(user, extra = {}) {
  const ref = doc(db, "users", user.uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    await setDoc(ref, {
      email: (user.email || "").toLowerCase(),
      displayName: user.displayName || extra.username || "",
      username: extra.username || "",
      photoURL: user.photoURL || "",
      isAdmin: isAdmin(user),
      status: "active",
      blockReason: null,
      createdAt: serverTimestamp(),
      lastLogin: serverTimestamp()
    });
  } else {
    const patch = {
      lastLogin: serverTimestamp(),
      isAdmin: isAdmin(user)
    };
    if (extra.username && !snap.data().username) patch.username = extra.username;
    await updateDoc(ref, patch);
  }
}

// ======================
// AI Access Codes
// El código de 8 dígitos ES el ID del documento → permite validación sin login
// ======================

/**
 * Genera un código de 8 dígitos único para una IA
 * Solo admins
 */
export async function generateAICode(label = "IA", hoursValid = 72) {
  const user = auth.currentUser;
  if (!user || !isAdmin(user)) {
    throw new Error("No tienes permisos de administrador");
  }

  // Generar código de 8 dígitos (será el ID del documento)
  let code;
  let exists = true;
  let attempts = 0;

  while (exists && attempts < 10) {
    code = String(Math.floor(10000000 + Math.random() * 90000000));
    const check = await getDoc(doc(db, "ai_access_codes", code));
    exists = check.exists();
    attempts++;
  }

  if (exists) throw new Error("No se pudo generar un código único. Intenta de nuevo.");

  const expiresAt = new Date();
  expiresAt.setHours(expiresAt.getHours() + hoursValid);

  await setDoc(doc(db, "ai_access_codes", code), {
    code,
    label,
    createdBy: user.uid,
    createdByEmail: user.email,
    createdAt: serverTimestamp(),
    expiresAt: expiresAt,
    used: false,
    usedAt: null,
    usedBy: null
  });

  return { id: code, code, label, expiresAt };
}

/**
 * Lista los códigos (solo admin)
 */
export async function listAICodes(max = 20) {
  const user = auth.currentUser;
  if (!user || !isAdmin(user)) {
    throw new Error("No tienes permisos de administrador");
  }

  const q = query(
    collection(db, "ai_access_codes"),
    orderBy("createdAt", "desc"),
    limit(max)
  );

  const snapshot = await getDocs(q);
  return snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
}

/**
 * Valida un código de IA (NO requiere estar logueado)
 * El código es el ID del documento
 */
export async function validateAICode(code) {
  if (!code || code.length !== 8 || !/^\d{8}$/.test(code)) {
    throw new Error("El código debe tener exactamente 8 dígitos");
  }

  const ref = doc(db, "ai_access_codes", code);
  const snap = await getDoc(ref);

  if (!snap.exists()) {
    throw new Error("Código inválido");
  }

  const data = snap.data();

  if (data.used === true) {
    throw new Error("Este código ya fue utilizado");
  }

  // Verificar expiración
  let expiresAt = null;
  if (data.expiresAt) {
    expiresAt = data.expiresAt.toDate ? data.expiresAt.toDate() : new Date(data.expiresAt);
    if (expiresAt < new Date()) {
      throw new Error("El código ha expirado");
    }
  }

  // Marcar como usado
  await updateDoc(ref, {
    used: true,
    usedAt: serverTimestamp(),
    usedBy: "AI_TUNNEL"
  });

  // Guardar sesión de túnel (válida en esta pestaña del navegador)
  sessionStorage.setItem("ai_tunnel_access", JSON.stringify({
    code: code,
    label: data.label || "IA",
    grantedAt: Date.now(),
    expiresAt: expiresAt ? expiresAt.getTime() : null
  }));

  return { id: code, ...data };
}

/**
 * Verifica si hay sesión de túnel válida
 */
export function hasValidAITunnelSession() {
  try {
    const raw = sessionStorage.getItem("ai_tunnel_access");
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (data.expiresAt && data.expiresAt < Date.now()) {
      sessionStorage.removeItem("ai_tunnel_access");
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function clearAITunnelSession() {
  sessionStorage.removeItem("ai_tunnel_access");
}

export function getAITunnelInfo() {
  try {
    const raw = sessionStorage.getItem("ai_tunnel_access");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export { auth, db };


export async function resetPassword(email) {
  const emailNorm = String(email || "").trim().toLowerCase();
  if (!emailNorm) throw new Error("Escribe tu correo");
  try {
    await sendPasswordResetEmail(auth, emailNorm);
  } catch (e) {
    const code = e && e.code;
    if (code === "auth/invalid-email") throw new Error("Correo no válido");
    if (code === "auth/user-not-found") {
      // No revelar existencia: mismo mensaje genérico
      return true;
    }
    if (code === "auth/too-many-requests") throw new Error("Demasiados intentos. Espera un momento.");
    throw new Error((e && e.message) || "No se pudo enviar el correo");
  }
  return true;
}


export async function resendVerification() {
  const u = auth.currentUser;
  if (!u) throw new Error("Inicia sesión primero");
  if (u.emailVerified) return true;
  await sendEmailVerification(u);
  return true;
}
