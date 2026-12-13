/* CiberNodo — Auth (cuenta única MultiSoftCreations)
   Compatible con base unificada. Colección: CIBERNODO/{uid}
*/
(function () {
  "use strict";

  var firebaseConfig = (window.MSC_FIREBASE && window.MSC_FIREBASE.unified) || {
    apiKey: "AIzaSyDXRR0MVoc-2dLABjEZjbqZoHOXtqP2n-4",
    authDomain: "multisoftcreationsdatabase.firebaseapp.com",
    projectId: "multisoftcreationsdatabase",
    storageBucket: "multisoftcreationsdatabase.firebasestorage.app",
    messagingSenderId: "448107615117",
    appId: "1:448107615117:web:bdce9c1cf6108bac88e3c4",
    measurementId: "G-PQFHCBG6EZ"
  };

  var COLLECTION = (window.MSC_FIREBASE && window.MSC_FIREBASE.collectionCiberNodo) || "CIBERNODO";

  // Cuentas de prueba (códigos de recursos infinitos / acelerar)
  var TEST_EMAILS = [
    "ricardotorresgalvez005@gmail.com",
    "ricardotorresgalvez003@gmail.com",
    "multisoftcreations2025@gmail.com",
    "multisoftcreations.ricardo@gmail.com"
  ];

  var auth = null;
  var db = null;
  var user = null;
  var initPromise = null;
  var profile = null;

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      if (document.querySelector('script[src="' + src + '"]')) {
        resolve();
        return;
      }
      var s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error("script " + src)); };
      document.head.appendChild(s);
    });
  }

  function init() {
    if (initPromise) return initPromise;
    initPromise = loadScript("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js")
      .then(function () {
        return loadScript("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js");
      })
      .then(function () {
        return loadScript("https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js");
      })
      .then(function () {
        if (!window.firebase) throw new Error("Firebase missing");
        if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
        auth = firebase.auth();
        db = firebase.firestore();
        auth.onAuthStateChanged(function (u) {
          user = u;
          if (u) {
            pullProfile().catch(function () {});
          } else {
            profile = null;
          }
          if (typeof window.__onCiberAuthChange === "function") {
            window.__onCiberAuthChange(u);
          }
        });
        return true;
      })
      .catch(function (err) {
        console.warn("[CiberAuth]", err);
        return false;
      });
    return initPromise;
  }

  function isTestAccount() {
    if (!user || !user.email) return false;
    var e = String(user.email).toLowerCase().trim();
    return TEST_EMAILS.some(function (a) { return e === a; });
  }

  function getUser() {
    return user;
  }

  function getDb() {
    return db;
  }

  function getCollection() {
    return COLLECTION;
  }

  function defaultProfile(u) {
    var now = Date.now();
    return {
      uid: u.uid,
      email: u.email || "",
      displayName: u.displayName || (u.email ? u.email.split("@")[0] : "Operador"),
      createdAt: now,
      updatedAt: now,
      money: 500,
      bits: 50,
      moneyCap: 10000,
      bitsCap: 2000,
      wanted: 0,
      coreLevel: 1,
      network: null,
      lastResourceTick: now,
      testMode: false,
      version: 1,
      _localOnly: true
    };
  }

  function ensureProfile(u) {
    if (!u) return Promise.resolve(null);
    if (!db) {
      profile = defaultProfile(u);
      return Promise.resolve(profile);
    }
    var ref = db.collection(COLLECTION).doc(u.uid);
    return ref.get().then(function (snap) {
      if (snap.exists) {
        profile = snap.data();
        return profile;
      }
      var data = defaultProfile(u);
      delete data._localOnly;
      return ref.set(data).then(function () {
        profile = data;
        return profile;
      }).catch(function (err) {
        console.warn("[CiberAuth] create profile (permisos?)", err);
        profile = defaultProfile(u);
        return profile;
      });
    }).catch(function (err) {
      console.warn("[CiberAuth] read profile (permisos?)", err);
      profile = defaultProfile(u);
      return profile;
    });
  }

  function pullProfile() {
    if (!user) return Promise.resolve(null);
    return ensureProfile(user);
  }

  function saveProfile(partial) {
    if (!user) return Promise.resolve(false);
    if (profile) Object.assign(profile, partial || {}, { updatedAt: Date.now() });
    if (!db) return Promise.resolve(false);
    var ref = db.collection(COLLECTION).doc(user.uid);
    var payload = Object.assign({}, partial || {}, { updatedAt: Date.now() });
    return ref.set(payload, { merge: true }).then(function () {
      if (profile) delete profile._localOnly;
      return true;
    }).catch(function (err) {
      console.warn("[CiberAuth] save (permisos?)", err);
      return false;
    });
  }

  function signInEmail(email, password) {
    return init().then(function () {
      return auth.signInWithEmailAndPassword(email, password);
    }).then(function (cred) {
      return ensureProfile(cred.user).catch(function () {
        return defaultProfile(cred.user);
      });
    });
  }

  function registerEmail(email, password) {
    return init().then(function () {
      return auth.createUserWithEmailAndPassword(email, password);
    }).then(function (cred) {
      return ensureProfile(cred.user).catch(function () {
        return defaultProfile(cred.user);
      });
    });
  }

  function signInGoogle() {
    return init().then(function () {
      var provider = new firebase.auth.GoogleAuthProvider();
      return auth.signInWithPopup(provider);
    }).then(function (cred) {
      return ensureProfile(cred.user).catch(function () {
        return defaultProfile(cred.user);
      });
    });
  }

  function signOut() {
    if (!auth) return Promise.resolve();
    return auth.signOut();
  }

  function getProfile() {
    return profile;
  }

  // Códigos de prueba: validados en Firestore (colección premiumCodes o cibernodoCodes)
  // Solo cuentas de prueba pueden redimir.
  function redeemTestCode(code) {
    code = String(code || "").trim().toUpperCase().replace(/\s+/g, "");
    if (code.length < 6) return Promise.resolve({ ok: false, error: "Código inválido" });
    if (!isTestAccount()) return Promise.resolve({ ok: false, error: "Solo cuentas de prueba" });

    return init().then(function () {
      if (!db) return { ok: false, error: "Sin conexión" };
      // Mismo patrón que Space Strike: buscar en colección de códigos
      var ref = db.collection("premiumCodes").doc(code);
      return ref.get().then(function (snap) {
        if (!snap.exists) {
          // Intentar colección específica
          return db.collection("cibernodoCodes").doc(code).get();
        }
        return snap;
      }).then(function (snap) {
        if (!snap.exists) return { ok: false, error: "Código no encontrado" };
        var data = snap.data() || {};
        if (data.used && data.usedBy && data.usedBy !== user.uid) {
          return { ok: false, error: "Código ya usado" };
        }
        // Aplicar efectos
        var effects = data.effects || data;
        var updates = {};
        if (effects.infiniteResources || effects.testMode) {
          updates.testMode = true;
        }
        if (typeof effects.money === "number") updates.money = (profile.money || 0) + effects.money;
        if (typeof effects.bits === "number") updates.bits = (profile.bits || 0) + effects.bits;
        if (effects.speedBuild) updates.speedBuild = true;

        return saveProfile(updates).then(function () {
          // Marcar usado si es de un solo uso
          if (data.singleUse !== false) {
            return snap.ref.set({ used: true, usedBy: user.uid, usedAt: Date.now() }, { merge: true });
          }
        }).then(function () {
          return { ok: true, effects: updates };
        });
      });
    }).catch(function (err) {
      console.warn("[redeem]", err);
      return { ok: false, error: "Error de red" };
    });
  }

  window.CiberAuth = {
    init: init,
    getUser: getUser,
    getDb: getDb,
    getCollection: getCollection,
    getProfile: getProfile,
    pullProfile: pullProfile,
    saveProfile: saveProfile,
    ensureProfile: ensureProfile,
    signInEmail: signInEmail,
    registerEmail: registerEmail,
    signInGoogle: signInGoogle,
    signOut: signOut,
    isTestAccount: isTestAccount,
    redeemTestCode: redeemTestCode
  };
})();
