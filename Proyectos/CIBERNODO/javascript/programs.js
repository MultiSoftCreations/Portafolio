/* CiberNodo — Programas (nombres de casa, simulación pura) */
(function () {
  "use strict";

  // Ataque
  var ATTACK = {
    pulso: {
      id: "pulso",
      name: "Pulso",
      type: "attack",
      desc: "Daño directo concentrado.",
      baseCost: 40,
      baseTime: 4,       // segundos de instalación
      baseForce: 28,
      baseHp: 40,
      color: "#e74c3c"
    },
    enjambre: {
      id: "enjambre",
      name: "Enjambre",
      type: "attack",
      desc: "Muchos programas débiles.",
      baseCost: 55,
      baseTime: 6,
      baseForce: 12,
      baseHp: 22,
      swarm: 4,
      color: "#f39c12"
    },
    ariete: {
      id: "ariete",
      name: "Ariete",
      type: "attack",
      desc: "Fuerte y lento.",
      baseCost: 90,
      baseTime: 10,
      baseForce: 55,
      baseHp: 80,
      color: "#8e44ad"
    },
    sigilo: {
      id: "sigilo",
      name: "Sigilo",
      type: "attack",
      desc: "Tarda en ser detectado por defensas.",
      baseCost: 70,
      baseTime: 7,
      baseForce: 22,
      baseHp: 35,
      stealthSeconds: 8,
      color: "#1abc9c"
    }
  };

  // Defensa / pasivos
  var DEFENSE = {
    firewall: {
      id: "firewall",
      name: "Firewall",
      type: "defense",
      desc: "Daña atacantes conectados.",
      baseCost: 60,
      baseTime: 8,
      baseForce: 18,
      baseHp: 60,
      color: "#3498db"
    },
    centinela: {
      id: "centinela",
      name: "Centinela",
      type: "defense",
      desc: "Protege nodos vecinos.",
      baseCost: 80,
      baseTime: 9,
      baseForce: 10,
      baseHp: 50,
      protectNeighbors: true,
      color: "#2ecc71"
    },
    trampa: {
      id: "trampa",
      name: "Trampa",
      type: "defense",
      desc: "Explota al ser capturada.",
      baseCost: 45,
      baseTime: 5,
      baseForce: 40,
      baseHp: 15,
      explodeOnCapture: true,
      color: "#e67e22"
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
      installTime: Math.max(2, Math.round(def.baseTime * (1 - (level - 1) * 0.06))),
      force: scale(def.baseForce, level),
      hp: scale(def.baseHp, level),
      maxHp: scale(def.baseHp, level),
      color: def.color,
      stealthSeconds: def.stealthSeconds || 0,
      swarm: def.swarm || 0,
      protectNeighbors: !!def.protectNeighbors,
      explodeOnCapture: !!def.explodeOnCapture,
      installedAt: 0,
      targetNodeId: null
    };
  }

  function getAttackList() {
    return Object.keys(ATTACK).map(function (k) { return ATTACK[k]; });
  }

  function getDefenseList() {
    return Object.keys(DEFENSE).map(function (k) { return DEFENSE[k]; });
  }

  function getById(id) {
    return ATTACK[id] || DEFENSE[id] || null;
  }

  window.CiberPrograms = {
    ATTACK: ATTACK,
    DEFENSE: DEFENSE,
    createInstance: createInstance,
    getAttackList: getAttackList,
    getDefenseList: getDefenseList,
    getById: getById,
    scale: scale
  };
})();
