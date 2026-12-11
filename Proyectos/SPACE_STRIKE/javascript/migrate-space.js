/* SPACE STRIKE — Mudar datos legacy → base unificada (colección Space_Strike) */
(function () {
  "use strict";

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      if (document.querySelector('script[src="' + src + '"]')) return resolve();
      var s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error("script " + src)); };
      document.head.appendChild(s);
    });
  }

  function ensureFirebase() {
    return loadScript("https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js")
      .then(function () { return loadScript("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth-compat.js"); })
      .then(function () { return loadScript("https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore-compat.js"); });
  }

  function cfg() {
    if (!window.MSC_FIREBASE) throw new Error("Falta firebase-unified-config.js");
    return window.MSC_FIREBASE;
  }

  function getOrInit(name, config) {
    try {
      return firebase.app(name);
    } catch (e) {
      return firebase.initializeApp(config, name);
    }
  }

  /**
   * @param {function(string):void} onProgress
   */
  window.migrateSpaceStrikeFromGoogle = function (onProgress) {
    var log = function (m) { if (typeof onProgress === "function") onProgress(m); };

    return ensureFirebase().then(function () {
      var c = cfg();
      var legacyApp = getOrInit("space-legacy", c.legacySpaceStrike);
      var newApp = getOrInit("msc-unified", c.unified);
      var legacyAuth = legacyApp.auth();
      var legacyDb = legacyApp.firestore();
      var newAuth = newApp.auth();
      var newDb = newApp.firestore();
      var provider = new firebase.auth.GoogleAuthProvider();

      log("Conectando base anterior de Space Strike…");
      var pLegacy = legacyAuth.currentUser
        ? Promise.resolve(legacyAuth.currentUser)
        : legacyAuth.signInWithPopup(provider).then(function (cr) { return cr.user; });

      return pLegacy.then(function (legacyUser) {
        log("Legacy: " + (legacyUser.email || legacyUser.uid));
        var pNew = newAuth.currentUser
          ? Promise.resolve(newAuth.currentUser)
          : newAuth.signInWithPopup(provider).then(function (cr) { return cr.user; });
        return pNew.then(function (newUser) {
          if (
            legacyUser.email &&
            newUser.email &&
            legacyUser.email.toLowerCase() !== newUser.email.toLowerCase()
          ) {
            throw new Error("Usa la misma cuenta de Google en ambas bases.");
          }
          log("Leyendo progreso en la nube…");
          return legacyDb.collection("users").doc(legacyUser.uid).get().then(function (snap) {
            var data = snap.exists ? snap.data() : {};
            data.migratedAt = firebase.firestore.FieldValue.serverTimestamp();
            data.migratedFrom = "space-strike-2b542";
            data.legacyUid = legacyUser.uid;
            log("Escribiendo en Space_Strike / users unificado…");
            var batchWrites = [
              newDb.collection(c.collectionSpace).doc(newUser.uid).set(data, { merge: true }),
              newDb.collection("users").doc(newUser.uid).set(
                {
                  email: newUser.email || null,
                  displayName: newUser.displayName || null,
                  migration: {
                    spaceStrike: {
                      done: true,
                      legacyUid: legacyUser.uid,
                      at: firebase.firestore.FieldValue.serverTimestamp()
                    }
                  }
                },
                { merge: true }
              )
            ];
            return Promise.all(batchWrites).then(function () {
              log("Mudanza de Space Strike completada.");
              return { legacyUid: legacyUser.uid, newUid: newUser.uid };
            });
          });
        });
      });
    });
  };
})();
