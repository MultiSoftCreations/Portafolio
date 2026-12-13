/* CiberNodo v0.3 — Programas + biblioteca */
(function () {
  "use strict";

  var ATTACK = {
    pulso: {
      id: "pulso", name: "Pulso", type: "attack",
      desc: "Daño directo concentrado.",
      baseCost: 40, baseBits: 0, baseTime: 4, baseForce: 28, baseHp: 40, color: "#e74c3c"
    },
    enjambre: {
      id: "enjambre", name: "Enjambre", type: "attack",
      desc: "Muchos programas débiles.",
      baseCost: 55, baseBits: 2, baseTime: 6, baseForce: 12, baseHp: 22, swarm: 4, color: "#f39c12"
    },
    ariete: {
      id: "ariete", name: "Ariete", type: "attack",
      desc: "Fuerte y lento.",
      baseCost: 90, baseBits: 4, baseTime: 10, baseForce: 55, baseHp: 80, color: "#8e44ad"
    },
    sigilo: {
      id: "sigilo", name: "Sigilo", type: "attack",
      desc: "Tarda en ser detectado.",
      baseCost: 70, baseBits: 3, baseTime: 7, baseForce: 22, baseHp: 35, stealthSeconds: 8, color: "#1abc9c"
    }
  };

  function scale(stat, level) {
    level = Math.max(1, level | 0);
    return Math.round(stat * (1 + (level - 1) * 0.22));
  }

  function createInstance(def, level) {
    level = Math.max(1, level || 1);
    return {
      id: def.id,
      name: def.name,
      type: def.type,
      level: level,
      cost: scale(def.baseCost, level),
      bitsCost: scale(def.baseBits || 0, level),
      installTime: Math.max(2, Math.round(def.baseTime * (1 - (level - 1) * 0.06))),
      force: scale(def.baseForce, level),
      hp: scale(def.baseHp, level),
      maxHp: scale(def.baseHp, level),
      color: def.color,
      stealthSeconds: def.stealthSeconds || 0,
      swarm: def.swarm || 0,
      compileTime: Math.max(3, Math.round((def.baseTime || 5) * 1.5 * (1 + (level - 1) * 0.15))),
      uid: "p_" + Math.random().toString(36).slice(2, 9)
    };
  }

  function libraryCap(level) {
    level = Math.max(1, level || 1);
    return 15 + level * 5; // Nv1=20, Nv2=25, Nv3=30
  }

  function getAttackList() {
    return Object.keys(ATTACK).map(function (k) { return ATTACK[k]; });
  }

  function getById(id) {
    return ATTACK[id] || null;
  }

  // Biblioteca en profile: profile.library = [{id, name, level, force, hp, maxHp, ...}]
  function ensureLibrary(profile) {
    if (!profile.library) profile.library = [];
    if (!profile.libraryLevel) profile.libraryLevel = 1;
    return profile;
  }

  function libraryCount(profile) {
    ensureLibrary(profile);
    return profile.library.length;
  }

  function canCompile(profile) {
    ensureLibrary(profile);
    return profile.library.length < libraryCap(profile.libraryLevel);
  }

  function addToLibrary(profile, instance) {
    ensureLibrary(profile);
    if (profile.library.length >= libraryCap(profile.libraryLevel)) {
      return { ok: false, error: "Biblioteca llena (" + libraryCap(profile.libraryLevel) + ")" };
    }
    var entry = {
      uid: instance.uid || ("p_" + Math.random().toString(36).slice(2, 9)),
      id: instance.id,
      name: instance.name,
      level: instance.level || 1,
      force: instance.force,
      hp: instance.maxHp || instance.hp,
      maxHp: instance.maxHp || instance.hp,
      installTime: instance.installTime,
      stealthSeconds: instance.stealthSeconds || 0,
      swarm: instance.swarm || 0,
      color: instance.color
    };
    profile.library.push(entry);
    return { ok: true, entry: entry };
  }

  function takeFromLibrary(profile, uid) {
    ensureLibrary(profile);
    var idx = -1;
    for (var i = 0; i < profile.library.length; i++) {
      if (profile.library[i].uid === uid) { idx = i; break; }
    }
    if (idx < 0) {
      // fallback: primer programa del tipo si se pasa id de tipo
      for (var j = 0; j < profile.library.length; j++) {
        if (profile.library[j].id === uid) { idx = j; break; }
      }
    }
    if (idx < 0) return null;
    return profile.library.splice(idx, 1)[0];
  }

  function countByType(profile, typeId) {
    ensureLibrary(profile);
    return profile.library.filter(function (p) { return p.id === typeId; }).length;
  }

  window.CiberPrograms = {
    ATTACK: ATTACK,
    createInstance: createInstance,
    getAttackList: getAttackList,
    getById: getById,
    scale: scale,
    libraryCap: libraryCap,
    ensureLibrary: ensureLibrary,
    libraryCount: libraryCount,
    canCompile: canCompile,
    addToLibrary: addToLibrary,
    takeFromLibrary: takeFromLibrary,
    countByType: countByType
  };
})();
