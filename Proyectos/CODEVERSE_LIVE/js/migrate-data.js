// CODEVERSE — Mudar datos desde proyecto legacy (codeverse-d2ee0)
// a la base unificada multisoftcreationsdatabase
// MultiSoftCreations

import {
  initializeApp,
  getApp,
  getApps,
  deleteApp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  collection,
  getDocs,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

import {
  auth as newAuth,
  db as newDb,
  legacyCodeverseConfig,
  COLLECTION_CODEVERSE
} from "./firebase-config.js";

const LEGACY_APP_NAME = "codeverse-legacy";
const googleProvider = new GoogleAuthProvider();

function getLegacyApp() {
  const existing = getApps().find((a) => a.name === LEGACY_APP_NAME);
  if (existing) return existing;
  return initializeApp(legacyCodeverseConfig, LEGACY_APP_NAME);
}

function getLegacyServices() {
  const app = getLegacyApp();
  return {
    app,
    auth: getAuth(app),
    db: getFirestore(app)
  };
}

/**
 * Copia un documento y, si existe, subcolecciones conocidas de CODEVERSE.
 * Subcolecciones: progress, projects, folders, meta
 */
async function copyUserTree(legacyDb, newDb, oldUid, newUid) {
  const report = { profile: false, progress: 0, projects: 0, folders: 0, meta: 0, errors: [] };

  // Perfil raíz users/{uid}
  try {
    const oldProfile = await getDoc(doc(legacyDb, "users", oldUid));
    if (oldProfile.exists()) {
      const data = { ...oldProfile.data(), migratedAt: serverTimestamp(), migratedFrom: "codeverse-d2ee0", legacyUid: oldUid };
      // Compat: misma ruta users/{uid} en el proyecto nuevo
      await setDoc(doc(newDb, "users", newUid), data, { merge: true });
      // Colección por producto
      await setDoc(doc(newDb, COLLECTION_CODEVERSE, newUid), {
        ...data,
        source: "CODEVERSE",
        legacyUid: oldUid
      }, { merge: true });
      report.profile = true;
    }
  } catch (e) {
    report.errors.push("profile: " + (e.message || e));
  }

  const subcols = [
    { name: "progress", key: "progress" },
    { name: "projects", key: "projects" },
    { name: "folders", key: "folders" },
    { name: "meta", key: "meta" }
  ];

  for (const { name, key } of subcols) {
    try {
      const snap = await getDocs(collection(legacyDb, "users", oldUid, name));
      for (const d of snap.docs) {
        const payload = { ...d.data(), migratedAt: serverTimestamp() };
        await setDoc(doc(newDb, "users", newUid, name, d.id), payload, { merge: true });
        await setDoc(doc(newDb, COLLECTION_CODEVERSE, newUid, name, d.id), payload, { merge: true });
        report[key] = (report[key] || 0) + 1;
      }
    } catch (e) {
      report.errors.push(name + ": " + (e.message || e));
    }
  }

  // Marca de migración completada
  try {
    await setDoc(
      doc(newDb, "users", newUid),
      {
        migration: {
          codeverse: {
            done: true,
            at: serverTimestamp(),
            legacyUid: oldUid,
            counts: {
              progress: report.progress,
              projects: report.projects,
              folders: report.folders,
              meta: report.meta
            }
          }
        }
      },
      { merge: true }
    );
  } catch (e) {
    report.errors.push("marker: " + (e.message || e));
  }

  return report;
}

/**
 * Flujo completo del botón "Mudar datos de Google":
 * 1) Inicia sesión en el proyecto LEGACY con Google (sesión del dispositivo).
 * 2) Asegura sesión en el proyecto NUEVO (si no hay, también Google o la actual).
 * 3) Copia users/{uid} + subcolecciones a la base unificada.
 *
 * Nota: UIDs entre proyectos distintos NO coinciden. Se usa el UID de la
 * cuenta en el proyecto NUEVO como destino. El legacyUid queda guardado.
 * Si más adelante importas usuarios con Admin SDK conservando UID, se puede
 * re-mapear; por ahora la garantía es "no perder datos" bajo el UID nuevo.
 */
export async function migrateCodeverseFromGoogle(onProgress) {
  const log = (msg) => {
    if (typeof onProgress === "function") onProgress(msg);
  };

  log("Conectando con la base anterior de CODEVERSE…");
  const { auth: legacyAuth, db: legacyDb } = getLegacyServices();

  // 1) Usuario en legacy
  let legacyUser = legacyAuth.currentUser;
  if (!legacyUser) {
    log("Inicia sesión con Google en la cuenta que tiene tu progreso…");
    const cred = await signInWithPopup(legacyAuth, googleProvider);
    legacyUser = cred.user;
  }
  log("Cuenta legacy: " + (legacyUser.email || legacyUser.uid));

  // 2) Usuario en proyecto nuevo
  let newUser = newAuth.currentUser;
  if (!newUser) {
    log("Inicia sesión también en la base unificada…");
    const credNew = await signInWithPopup(newAuth, googleProvider);
    newUser = credNew.user;
  }
  log("Cuenta unificada: " + (newUser.email || newUser.uid));

  // Aviso si los correos no coinciden
  if (
    legacyUser.email &&
    newUser.email &&
    legacyUser.email.toLowerCase() !== newUser.email.toLowerCase()
  ) {
    throw new Error(
      "El correo de Google en la base vieja (" +
        legacyUser.email +
        ") no coincide con el de la base nueva (" +
        newUser.email +
        "). Usa la misma cuenta de Google."
    );
  }

  log("Copiando progreso, proyectos y datos…");
  const report = await copyUserTree(legacyDb, newDb, legacyUser.uid, newUser.uid);

  log(
    "Listo. Perfil: " +
      (report.profile ? "sí" : "no") +
      " · progreso: " +
      report.progress +
      " · proyectos: " +
      report.projects +
      " · meta: " +
      report.meta
  );

  if (report.errors.length) {
    log("Avisos: " + report.errors.join(" | "));
  }

  return { legacyUid: legacyUser.uid, newUid: newUser.uid, report };
}

/**
 * ¿Ya migró este usuario?
 */
export async function hasCodeverseMigration(uid) {
  if (!uid) return false;
  const snap = await getDoc(doc(newDb, "users", uid));
  if (!snap.exists()) return false;
  const m = snap.data().migration;
  return !!(m && m.codeverse && m.codeverse.done);
}

export function waitForNewAuthUser(timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      unsub();
      reject(new Error("Tiempo de espera de sesión agotado"));
    }, timeoutMs);
    const unsub = onAuthStateChanged(newAuth, (u) => {
      if (u) {
        clearTimeout(t);
        unsub();
        resolve(u);
      }
    });
  });
}
