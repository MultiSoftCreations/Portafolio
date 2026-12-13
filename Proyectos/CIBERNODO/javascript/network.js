/* CiberNodo — Red (editor de nodos + grafo)
   Simulación pura. Nodos, conexiones, núcleo, accesos.
*/
(function () {
  "use strict";

  var NODE_TYPES = {
    core: { name: "Núcleo", color: "#c41e3a", radius: 28, canBuild: false },
    access: { name: "Acceso", color: "#e74c3c", radius: 14, canBuild: false },
    resource: { name: "Recursos", color: "#27ae60", radius: 18, canBuild: true },
    defense: { name: "Defensa", color: "#2980b9", radius: 18, canBuild: true },
    program: { name: "Programas", color: "#8e44ad", radius: 18, canBuild: true },
    empty: { name: "Nodo", color: "#7f8c8d", radius: 16, canBuild: true }
  };

  // Límites por nivel de núcleo
  var CORE_LIMITS = {
    1: { maxNodes: 8, maxLinks: 10, maxAccess: 2, moneyCap: 10000, bitsCap: 2000 },
    2: { maxNodes: 12, maxLinks: 16, maxAccess: 3, moneyCap: 18000, bitsCap: 3500 },
    3: { maxNodes: 18, maxLinks: 24, maxAccess: 3, moneyCap: 30000, bitsCap: 6000 },
    4: { maxNodes: 26, maxLinks: 36, maxAccess: 4, moneyCap: 50000, bitsCap: 10000 }
  };

  function uid() {
    return "n_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  function createEmptyNetwork(coreLevel) {
    coreLevel = Math.max(1, Math.min(4, coreLevel || 1));
    var limits = CORE_LIMITS[coreLevel] || CORE_LIMITS[1];
    var core = {
      id: "core",
      type: "core",
      x: 0,
      y: 0,
      level: coreLevel,
      hp: 100 + coreLevel * 40,
      maxHp: 100 + coreLevel * 40,
      owner: "player",
      buildEnd: 0,
      storage: { money: 0, bits: 0 }
    };
    // 2 accesos por defecto
    var access1 = {
      id: uid(),
      type: "access",
      x: -180,
      y: 120,
      level: 1,
      hp: 30,
      maxHp: 30,
      owner: "player",
      buildEnd: 0
    };
    var access2 = {
      id: uid(),
      type: "access",
      x: 180,
      y: 120,
      level: 1,
      hp: 30,
      maxHp: 30,
      owner: "player",
      buildEnd: 0
    };
    return {
      coreLevel: coreLevel,
      nodes: [core, access1, access2],
      links: [
        { a: "core", b: access1.id },
        { a: "core", b: access2.id }
      ],
      limits: limits,
      power: 0
    };
  }

  function getLimits(coreLevel) {
    return CORE_LIMITS[coreLevel] || CORE_LIMITS[1];
  }

  function findNode(net, id) {
    if (!net || !net.nodes) return null;
    for (var i = 0; i < net.nodes.length; i++) {
      if (net.nodes[i].id === id) return net.nodes[i];
    }
    return null;
  }

  function countLinks(net) {
    return (net && net.links) ? net.links.length : 0;
  }

  function canAddNode(net) {
    var lim = getLimits(net.coreLevel);
    var nonAccess = net.nodes.filter(function (n) { return n.type !== "access"; }).length;
    return nonAccess < lim.maxNodes;
  }

  function canAddLink(net) {
    var lim = getLimits(net.coreLevel);
    return countLinks(net) < lim.maxLinks;
  }

  function areLinked(net, a, b) {
    if (!net.links) return false;
    for (var i = 0; i < net.links.length; i++) {
      var L = net.links[i];
      if ((L.a === a && L.b === b) || (L.a === b && L.b === a)) return true;
    }
    return false;
  }

  function neighbors(net, id) {
    var out = [];
    if (!net.links) return out;
    for (var i = 0; i < net.links.length; i++) {
      var L = net.links[i];
      if (L.a === id) out.push(L.b);
      else if (L.b === id) out.push(L.a);
    }
    return out;
  }

  function addNode(net, type, x, y) {
    if (!canAddNode(net)) return null;
    if (!NODE_TYPES[type] || !NODE_TYPES[type].canBuild) type = "empty";
    var n = {
      id: uid(),
      type: type,
      x: x,
      y: y,
      level: 1,
      hp: 40,
      maxHp: 40,
      owner: "player",
      buildEnd: Date.now() + 8000, // 8s construcción base
      storage: type === "resource" ? { money: 0, bits: 0 } : undefined,
      programSlots: type === "program" ? 2 : 0
    };
    net.nodes.push(n);
    return n;
  }

  function removeNode(net, id) {
    if (id === "core") return false;
    var node = findNode(net, id);
    if (!node || node.type === "access") return false;
    net.nodes = net.nodes.filter(function (n) { return n.id !== id; });
    net.links = net.links.filter(function (L) { return L.a !== id && L.b !== id; });
    return true;
  }

  function addLink(net, a, b) {
    if (a === b) return false;
    if (!findNode(net, a) || !findNode(net, b)) return false;
    if (areLinked(net, a, b)) return false;
    if (!canAddLink(net)) return false;
    net.links.push({ a: a, b: b });
    return true;
  }

  function removeLink(net, a, b) {
    net.links = net.links.filter(function (L) {
      return !((L.a === a && L.b === b) || (L.a === b && L.b === a));
    });
  }

  function calcPower(net) {
    var p = 0;
    net.nodes.forEach(function (n) {
      if (n.owner !== "player") return;
      if (n.type === "defense") p += 15 * (n.level || 1);
      else if (n.type === "core") p += 25 * (n.level || 1);
      else if (n.type === "program") p += 8 * (n.level || 1);
      else p += 3;
    });
    net.power = p;
    return p;
  }

  function serialize(net) {
    return JSON.parse(JSON.stringify(net));
  }

  function deserialize(data) {
    if (!data || !data.nodes) return createEmptyNetwork(1);
    return data;
  }

  // Generar red de máquina (IA) con dificultad 1-3
  function generateAINetwork(difficulty) {
    difficulty = Math.max(1, Math.min(3, difficulty || 1));
    var coreLevel = difficulty;
    var net = createEmptyNetwork(coreLevel);
    // Mover accesos un poco
    var accesses = net.nodes.filter(function (n) { return n.type === "access"; });
    if (accesses[0]) { accesses[0].x = -160 - difficulty * 20; accesses[0].y = 100 + difficulty * 30; }
    if (accesses[1]) { accesses[1].x = 160 + difficulty * 20; accesses[1].y = 100 + difficulty * 30; }

    // Añadir nodos de defensa y recursos
    var positions = [
      { x: -80, y: -60 }, { x: 80, y: -60 },
      { x: -140, y: 0 }, { x: 140, y: 0 },
      { x: 0, y: -120 }, { x: -60, y: 80 }, { x: 60, y: 80 }
    ];
    var typesSeq = difficulty === 1
      ? ["resource", "defense", "empty"]
      : difficulty === 2
        ? ["resource", "defense", "defense", "program", "resource"]
        : ["resource", "defense", "defense", "program", "defense", "resource", "program"];

    typesSeq.forEach(function (t, i) {
      var pos = positions[i % positions.length];
      var n = addNode(net, t, pos.x + (Math.random() - 0.5) * 40, pos.y + (Math.random() - 0.5) * 30);
      if (n) {
        n.owner = "ai";
        n.buildEnd = 0;
        n.level = Math.min(3, 1 + Math.floor(difficulty / 2));
        // Conectar al núcleo o a un vecino cercano
        addLink(net, "core", n.id);
        if (i > 0 && net.nodes[net.nodes.length - 2]) {
          addLink(net, net.nodes[net.nodes.length - 2].id, n.id);
        }
      }
    });

    // Un acceso extra en dificultad alta
    if (difficulty >= 3 && net.nodes.filter(function (n) { return n.type === "access"; }).length < 3) {
      var a3 = {
        id: uid(),
        type: "access",
        x: 0,
        y: 180,
        level: 1,
        hp: 40,
        maxHp: 40,
        owner: "ai",
        buildEnd: 0
      };
      net.nodes.push(a3);
      addLink(net, "core", a3.id);
    }

    net.nodes.forEach(function (n) {
      if (n.type === "core") n.owner = "ai";
      if (n.type === "access") n.owner = "ai";
    });

    calcPower(net);
    return net;
  }

  window.CiberNetwork = {
    NODE_TYPES: NODE_TYPES,
    CORE_LIMITS: CORE_LIMITS,
    createEmptyNetwork: createEmptyNetwork,
    getLimits: getLimits,
    findNode: findNode,
    canAddNode: canAddNode,
    canAddLink: canAddLink,
    areLinked: areLinked,
    neighbors: neighbors,
    addNode: addNode,
    removeNode: removeNode,
    addLink: addLink,
    removeLink: removeLink,
    calcPower: calcPower,
    serialize: serialize,
    deserialize: deserialize,
    generateAINetwork: generateAINetwork
  };
})();
