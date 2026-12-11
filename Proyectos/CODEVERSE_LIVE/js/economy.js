// CODEVERSE — Economía: monedas, tienda, boosts temporales, compartir
// MultiSoftCreations

import { getCurrentUser, hasValidAITunnelSession, getAITunnelInfo } from "./auth.js";

/** Carga perezosa de Firestore (no bloquea Academia si no se usa la tienda). */
let _fs = null;
async function firestoreApi() {
  if (_fs) return _fs;
  const mod = await import("https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js");
  const { db } = await import("./firebase-config.js");
  _fs = {
    doc: mod.doc,
    getDoc: mod.getDoc,
    setDoc: mod.setDoc,
    serverTimestamp: mod.serverTimestamp,
    db
  };
  return _fs;
}

/** Monedas base por tipo de paso (primera vez). */
export const COINS_BY_TYPE = {
  lesson: 8,
  practice: 14,
  exam: 22
};

/** Catálogo de tienda (ampliable). */
export const SHOP_ITEMS = {
  xp_boost_15: {
    id: "xp_boost_15",
    name: "Multiplicador EXP ×1.5",
    description: "Todas las EXP ganadas ×1.5 durante 2 horas.",
    price: 100,
    durationMs: 2 * 60 * 60 * 1000,
    multiplier: 1.5,
    kind: "xp_boost"
  }
};

/** Recompensa por compartir (máx. 1 vez cada 20 h). */
export const SHARE_REWARD = 15;
export const SHARE_COOLDOWN_MS = 20 * 60 * 60 * 1000;

function walletLocalKey() {
  if (hasValidAITunnelSession()) {
    const info = getAITunnelInfo();
    const tag = (info && info.code) ? String(info.code) : "ai";
    return "codeverse_wallet_ai_" + tag;
  }
  return "codeverse_wallet";
}

export function emptyWallet() {
  return {
    coins: 0,
    activeBoosts: {},
    lastShareAt: null,
    updatedAt: null
  };
}

function readLocalWallet() {
  try {
    const raw = localStorage.getItem(walletLocalKey());
    if (!raw) return emptyWallet();
    return { ...emptyWallet(), ...JSON.parse(raw) };
  } catch {
    return emptyWallet();
  }
}

function writeLocalWallet(w) {
  try {
    localStorage.setItem(walletLocalKey(), JSON.stringify(w));
  } catch (_) {}
}

/** Limpia boosts caducados (mutates). */
export function pruneExpiredBoosts(wallet, now = Date.now()) {
  const active = { ...(wallet.activeBoosts || {}) };
  let changed = false;
  for (const [id, b] of Object.entries(active)) {
    const exp = Number(b && b.expiresAt) || 0;
    if (!exp || exp <= now) {
      delete active[id];
      changed = true;
    }
  }
  wallet.activeBoosts = active;
  return changed;
}

/**
 * Multiplicador de EXP activo (producto de boosts vigentes).
 */
export function activeXpMultiplier(wallet) {
  pruneExpiredBoosts(wallet);
  let m = 1;
  for (const b of Object.values(wallet.activeBoosts || {})) {
    const n = Number(b && b.multiplier) || 1;
    if (n > 0) m *= n;
  }
  return m;
}

export async function loadWallet() {
  let wallet = readLocalWallet();
  pruneExpiredBoosts(wallet);

  const user = getCurrentUser();
  if (!user || (hasValidAITunnelSession() && !user)) {
    return { ...wallet, source: hasValidAITunnelSession() ? "ai_tunnel" : "local" };
  }

  try {
    const { doc, getDoc, db } = await firestoreApi();
    const snap = await getDoc(doc(db, "users", user.uid, "meta", "wallet"));
    if (snap.exists()) {
      const remote = snap.data() || {};
      const remoteCoins = Math.max(0, Math.floor(Number(remote.coins) || 0));
      const localCoins = Math.max(0, Math.floor(Number(wallet.coins) || 0));
      // Preferir el mayor en monedas (evita perder por race); boosts: merge por expiresAt más lejano
      const activeBoosts = { ...(remote.activeBoosts || {}) };
      for (const [id, b] of Object.entries(wallet.activeBoosts || {})) {
        const re = Number(activeBoosts[id]?.expiresAt) || 0;
        const le = Number(b?.expiresAt) || 0;
        if (le > re) activeBoosts[id] = b;
      }
      wallet = {
        coins: Math.max(remoteCoins, localCoins),
        activeBoosts,
        lastShareAt: remote.lastShareAt || wallet.lastShareAt || null,
        updatedAt: remote.updatedAt || null
      };
      pruneExpiredBoosts(wallet);
      // Si algo expiró en nube, sincronizar borrado
      writeLocalWallet(wallet);
      await persistWallet(wallet);
      return { ...wallet, source: "cloud" };
    }
  } catch (err) {
    console.warn("[CODEVERSE] wallet nube:", err);
  }
  return { ...wallet, source: "local" };
}

export async function persistWallet(wallet) {
  pruneExpiredBoosts(wallet);
  const payload = {
    coins: Math.max(0, Math.floor(Number(wallet.coins) || 0)),
    activeBoosts: wallet.activeBoosts || {},
    lastShareAt: wallet.lastShareAt || null
  };
  writeLocalWallet(payload);

  if (hasValidAITunnelSession() && !getCurrentUser()) {
    return { ...payload, source: "ai_tunnel" };
  }
  const user = getCurrentUser();
  if (!user) return { ...payload, source: "local" };

  try {
    const { doc, setDoc, serverTimestamp, db } = await firestoreApi();
    await setDoc(
      doc(db, "users", user.uid, "meta", "wallet"),
      { ...payload, updatedAt: serverTimestamp() },
      { merge: true }
    );
    return { ...payload, source: "cloud" };
  } catch (err) {
    console.warn("[CODEVERSE] no se pudo guardar wallet:", err);
    return { ...payload, source: "local" };
  }
}

export function coinsForLesson(lesson) {
  const t = (lesson && lesson.type) || "lesson";
  return COINS_BY_TYPE[t] || COINS_BY_TYPE.lesson;
}

/** Otorga monedas (solo si no se había dado ya — el caller controla first-time). */
export async function grantCoins(amount) {
  const n = Math.max(0, Math.floor(Number(amount) || 0));
  if (!n) return loadWallet();
  const w = await loadWallet();
  w.coins = Math.max(0, Math.floor(Number(w.coins) || 0)) + n;
  return persistWallet(w);
}

export async function buyShopItem(itemId) {
  const item = SHOP_ITEMS[itemId];
  if (!item) throw new Error("Artículo no encontrado");
  const w = await loadWallet();
  pruneExpiredBoosts(w);
  const coins = Math.max(0, Math.floor(Number(w.coins) || 0));
  if (coins < item.price) throw new Error("Monedas insuficientes");

  // Si ya hay boost del mismo id vigente, no apilar tiempo de forma abusiva: reemplaza/renueva
  const now = Date.now();
  w.coins = coins - item.price;
  if (item.kind === "xp_boost") {
    w.activeBoosts = w.activeBoosts || {};
    w.activeBoosts[item.id] = {
      multiplier: item.multiplier,
      expiresAt: now + item.durationMs,
      boughtAt: now
    };
  }
  const saved = await persistWallet(w);
  return { wallet: saved, item };
}

/**
 * Recompensa por compartir. Devuelve monedas ganadas (0 si en cooldown).
 */
export async function claimShareReward() {
  const w = await loadWallet();
  const now = Date.now();
  let last = 0;
  if (typeof w.lastShareAt === "number") last = w.lastShareAt;
  else if (w.lastShareAt && typeof w.lastShareAt.toMillis === "function") last = w.lastShareAt.toMillis();
  else if (w.lastShareAt) last = Date.parse(w.lastShareAt) || 0;

  if (last && now - last < SHARE_COOLDOWN_MS) {
    const left = SHARE_COOLDOWN_MS - (now - last);
    return { gained: 0, wallet: w, cooldownMs: left };
  }

  w.coins = Math.max(0, Math.floor(Number(w.coins) || 0)) + SHARE_REWARD;
  w.lastShareAt = now;
  const saved = await persistWallet(w);
  return { gained: SHARE_REWARD, wallet: saved, cooldownMs: 0 };
}

export function formatBoostRemaining(wallet) {
  pruneExpiredBoosts(wallet);
  const boosts = Object.values(wallet.activeBoosts || {});
  if (!boosts.length) return null;
  const exp = Math.max(...boosts.map((b) => Number(b.expiresAt) || 0));
  const left = Math.max(0, exp - Date.now());
  if (!left) return null;
  const m = Math.floor(left / 60000);
  const h = Math.floor(m / 60);
  const mm = m % 60;
  if (h > 0) return `${h}h ${mm}m`;
  return `${mm} min`;
}
