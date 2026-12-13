/* CiberNodo v0.3 — Red por puertos, desconectar, auto-conexión */
(function () {
  "use strict";

  var NODE_TYPES = {
    core:      { name: "Núcleo",     ports: 5, color: "#00c853", radius: 30, canBuild: false },
    access:    { name: "Acceso",     ports: 1, color: "#e53935", radius: 14, canBuild: false },
    antivirus: { name: "Antivirus",  ports: 3, color: "#2979ff", radius: 18, canBuild: true },
    antivirus_strong: { name: "Antivirus+", ports: 4, color: "#1565c0", radius: 20, canBuild: true },
    turret:    { name: "Torreta",    ports: 3, color: "#448aff", radius: 18, canBuild: true },
    compiler:  { name: "Compilador", ports: 3, color: "#7c4dff", radius: 18, canBuild: true },
    vault:     { name: "Bóveda",     ports: 3, color: "#00b0ff", radius: 18, canBuild: true },
    resource:  { name: "Recursos",   ports: 3, color: "#26a69a", radius: 18, canBuild: true },
    empty:     { name: "Nodo",       ports: 3, color: "#546e7a", radius: 16, canBuild: true }
  };

  var CORE_LIMITS = {
    1: { maxNodes: 10, maxAccess: 2, moneyCap: 10000, bitsCap: 2000, corePorts: 5 },
    2: { maxNodes: 14, maxAccess: 3, moneyCap: 18000, bitsCap: 3500, corePorts: 6 },
    3: { maxNodes: 20, maxAccess: 3, moneyCap: 30000, bitsCap: 6000, corePorts: 7 },
    4: { maxNodes: 28, maxAccess: 4, moneyCap: 50000, bitsCap: 10000, corePorts: 8 }
  };

  function uid() {
    return "n_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }

  function portsOf(node) {
    if (!node) return 0;
    if (typeof node.ports === "number") return node.ports;
    var t = NODE_TYPES[node.type] || NODE_TYPES.empty;
    var base = t.ports || 3;
    var bonus = (node.level || 1) >= 3 ? 1 : 0;
    if (node.type === "core") {
      var lim = CORE_LIMITS[node.level || 1] || CORE_LIMITS[1];
      return lim.corePorts || 5;
    }
    return base + bonus;
  }

  function usedPorts(net, nodeId) {
    if (!net || !net.links) return 0;
    var n = 0;
    for (var i = 0; i < net.links.length; i++) {
      var L = net.links[i];
      if (L.a === nodeId || L.b === nodeId) n++;
    }
    return n;
  }

  function freePorts(net, nodeId) {
    var node = findNode(net, nodeId);
    return Math.max(0, portsOf(node) - usedPorts(net, nodeId));
  }

  function createEmptyNetwork(coreLevel) {
    coreLevel = Math.max(1, Math.min(4, coreLevel || 1));
    var limits = CORE_LIMITS[coreLevel] || CORE_LIMITS[1];
    var core = {
      id: "core", type: "core", x: 0, y: 0, level: coreLevel,
      hp: 120 + coreLevel * 40, maxHp: 120 + coreLevel * 40,
      owner: "player", buildEnd: 0, charge: 0, maxCharge: 100, infected: false
    };
    var access1 = {
      id: uid(), type: "access", x: -220, y: 160, level: 1,
      hp: 30, maxHp: 30, owner: "player", buildEnd: 0, charge: 0, maxCharge: 0, infected: false
    };
    var access2 = {
      id: uid(), type: "access", x: 220, y: 160, level: 1,
      hp: 30, maxHp: 30, owner: "player", buildEnd: 0, charge: 0, maxCharge: 0, infected: false
    };
    var av1 = {
      id: uid(), type: "antivirus", x: -100, y: 70, level: 1,
      hp: 50, maxHp: 50, owner: "player", buildEnd: 0, charge: 0, maxCharge: 80, infected: false
    };
    var av2 = {
      id: uid(), type: "antivirus", x: 100, y: 70, level: 1,
      hp: 50, maxHp: 50, owner: "player", buildEnd: 0, charge: 0, maxCharge: 80, infected: false
    };
    var net = {
      coreLevel: coreLevel,
      nodes: [core, access1, access2, av1, av2],
      links: [
        { a: "core", b: av1.id },
        { a: "core", b: av2.id }
      ],
      limits: limits,
      power: 0,
      version: 3
    };
    calcPower(net);
    return net;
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

  function areLinked(net, a, b) {
    if (!net.links) return false;
    for (var i = 0; i < net.links.length; i++) {
      var L = net.links[i];
      if ((L.a === a && L.b === b) || (L.a === b && L.b === a)) return true;
    }
    return false;
  }

  function canAddNode(net) {
    var lim = getLimits(net.coreLevel);
    var count = net.nodes.filter(function (n) { return n.type !== "access"; }).length;
    return count < lim.maxNodes;
  }

  function canLink(net, a, b) {
    if (a === b) return { ok: false, error: "Mismo nodo" };
    if (!findNode(net, a) || !findNode(net, b)) return { ok: false, error: "Nodo inválido" };
    if (areLinked(net, a, b)) return { ok: false, error: "Ya conectados" };
    var na = findNode(net, a);
    var nb = findNode(net, b);
    if (na.type === "access" && usedPorts(net, a) >= 1) {
      return { ok: false, error: "Acceso ya tiene su conexión" };
    }
    if (nb.type === "access" && usedPorts(net, b) >= 1) {
      return { ok: false, error: "Acceso ya tiene su conexión" };
    }
    if (freePorts(net, a) <= 0) return { ok: false, error: "Sin puertos libres" };
    if (freePorts(net, b) <= 0) return { ok: false, error: "Sin puertos libres" };
    return { ok: true };
  }

  function shortestPath(net, fromId, toId) {
    if (fromId === toId) return { dist: 0, path: [fromId] };
    var q = [fromId];
    var prev = {};
    prev[fromId] = null;
    var seen = {};
    seen[fromId] = true;
    while (q.length) {
      var cur = q.shift();
      var neigh = neighbors(net, cur);
      for (var i = 0; i < neigh.length; i++) {
        var nb = neigh[i];
        if (seen[nb]) continue;
        seen[nb] = true;
        prev[nb] = cur;
        if (nb === toId) {
          var path = [toId];
          var p = cur;
          while (p !== null) {
            path.push(p);
            p = prev[p];
          }
          path.reverse();
          return { dist: path.length - 1, path: path };
        }
        q.push(nb);
      }
    }
    return { dist: -1, path: [] };
  }

  // ¿Todos los nodos (excepto accesos sin conectar aún) tienen ruta al núcleo?
  function allConnectedToCore(net) {
    for (var i = 0; i < net.nodes.length; i++) {
      var n = net.nodes[i];
      if (n.type === "access" && usedPorts(net, n.id) === 0) continue; // acceso aún no cableado
      if (shortestPath(net, n.id, "core").dist < 0) return false;
    }
    return true;
  }

  // Nodo con puerto libre más cercano al punto (x,y); prioriza núcleo
  function findAttachTarget(net, x, y) {
    if (freePorts(net, "core") > 0) return "core";
    var best = null;
    var bestD = 1e12;
    net.nodes.forEach(function (n) {
      if (n.type === "access") return;
      if (freePorts(net, n.id) <= 0) return;
      if (shortestPath(net, n.id, "core").dist < 0) return;
      var d = Math.hypot((n.x || 0) - x, (n.y || 0) - y);
      if (d < bestD) { bestD = d; best = n.id; }
    });
    return best;
  }

  function addNode(net, type, x, y) {
    if (!canAddNode(net)) return null;
    if (!NODE_TYPES[type] || !NODE_TYPES[type].canBuild) type = "empty";
    var n = {
      id: uid(), type: type, x: x, y: y, level: 1,
      hp: 45, maxHp: 45, owner: "player", buildEnd: Date.now() + 8000,
      charge: 0,
      maxCharge: (type === "antivirus" || type === "antivirus_strong") ? 100 : 60,
      infected: false,
      storage: (type === "resource" || type === "vault") ? { money: 0, bits: 0 } : undefined
    };
    net.nodes.push(n);
    // Auto-conectar
    var target = findAttachTarget(net, x, y);
    if (target) {
      var chk = canLink(net, n.id, target);
      if (chk.ok) net.links.push({ a: n.id, b: target });
    }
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
    var check = canLink(net, a, b);
    if (!check.ok) return check;
    net.links.push({ a: a, b: b });
    return { ok: true };
  }

  // Quitar enlace solo si nadie queda aislado del núcleo
  function removeLinkSafe(net, a, b) {
    if (!areLinked(net, a, b)) return { ok: false, error: "No hay enlace" };
    // Simular
    var backup = net.links.slice();
    net.links = net.links.filter(function (L) {
      return !((L.a === a && L.b === b) || (L.a === b && L.b === a));
    });
    // Accesos pueden quedar sin conexión temporalmente; el resto no
    var isolated = [];
    net.nodes.forEach(function (n) {
      if (n.id === "core") return;
      if (n.type === "access") return;
      if (shortestPath(net, n.id, "core").dist < 0) isolated.push(n.id);
    });
    if (isolated.length) {
      net.links = backup;
      return { ok: false, error: "Dejaría nodos sin ruta al núcleo" };
    }
    return { ok: true };
  }

  function removeLink(net, a, b) {
    return removeLinkSafe(net, a, b);
  }

  // Hit-test de enlace cerca de un punto mundo
  function hitLink(net, wx, wy, threshold) {
    threshold = threshold || 14;
    var best = null;
    var bestD = threshold;
    if (!net.links) return null;
    for (var i = 0; i < net.links.length; i++) {
      var L = net.links[i];
      var a = findNode(net, L.a);
      var b = findNode(net, L.b);
      if (!a || !b) continue;
      // Distancia punto-segmento
      var dx = b.x - a.x, dy = b.y - a.y;
      var len2 = dx * dx + dy * dy;
      var t = len2 < 1e-6 ? 0 : Math.max(0, Math.min(1, ((wx - a.x) * dx + (wy - a.y) * dy) / len2));
      var px = a.x + t * dx, py = a.y + t * dy;
      var d = Math.hypot(wx - px, wy - py);
      if (d < bestD) {
        bestD = d;
        best = { a: L.a, b: L.b, dist: d };
      }
    }
    return best;
  }

  function accessWarnings(net) {
    var warns = [];
    net.nodes.forEach(function (n) {
      if (n.type !== "access") return;
      var sp = shortestPath(net, n.id, "core");
      if (sp.dist === 1) {
        warns.push({ accessId: n.id, dist: 1, msg: "Acceso a 1 salto del núcleo — muy vulnerable" });
      } else if (sp.dist < 0) {
        warns.push({ accessId: n.id, dist: -1, msg: "Acceso sin ruta al núcleo" });
      } else if (sp.dist === 2) {
        warns.push({ accessId: n.id, dist: 2, msg: "Acceso a 2 saltos del núcleo" });
      }
    });
    return warns;
  }

  function calcPower(net) {
    var p = 0;
    net.nodes.forEach(function (n) {
      if (n.infected) return;
      var lvl = n.level || 1;
      if (n.type === "antivirus" || n.type === "antivirus_strong") p += 18 * lvl;
      else if (n.type === "turret") p += 14 * lvl;
      else if (n.type === "core") p += 30 * lvl;
      else if (n.type === "compiler") p += 8 * lvl;
      else if (n.type === "vault") p += 6 * lvl;
      else p += 3;
    });
    net.power = p;
    return p;
  }

  function serialize(net) {
    return JSON.parse(JSON.stringify(net));
  }

  function migrateNetwork(data) {
    if (!data || !data.nodes) return createEmptyNetwork(1);
    if (data.version >= 3) return data;
    data.nodes.forEach(function (n) {
      if (n.type === "defense") n.type = "turret";
      if (n.type === "program") n.type = "compiler";
      if (typeof n.charge !== "number") n.charge = 0;
      if (typeof n.maxCharge !== "number") {
        n.maxCharge = (n.type === "antivirus" || n.type === "antivirus_strong") ? 100 : 60;
      }
      if (n.type === "access") n.maxCharge = 0;
      if (typeof n.infected !== "boolean") n.infected = false;
    });
    data.version = 3;
    data.limits = getLimits(data.coreLevel || 1);
    calcPower(data);
    return data;
  }

  function deserialize(data) {
    if (!data || !data.nodes) return createEmptyNetwork(1);
    return migrateNetwork(data);
  }

  function generateAINetwork(difficulty) {
    difficulty = Math.max(1, Math.min(3, difficulty || 1));
    var coreLevel = difficulty;
    var limits = getLimits(coreLevel);
    var core = {
      id: "core", type: "core", x: 0, y: 0, level: coreLevel,
      hp: 120 + coreLevel * 50, maxHp: 120 + coreLevel * 50,
      owner: "ai", buildEnd: 0, charge: 40, maxCharge: 100, infected: false
    };
    var nodes = [core];
    var links = [];

    function add(type, x, y, lvl) {
      var n = {
        id: uid(), type: type, x: x, y: y, level: lvl || 1,
        hp: 40 + (lvl || 1) * 12, maxHp: 40 + (lvl || 1) * 12,
        owner: "ai", buildEnd: 0,
        charge: type.indexOf("antivirus") >= 0 ? 30 : 20,
        maxCharge: type === "access" ? 0 : 80, infected: false
      };
      nodes.push(n);
      return n;
    }

    var avL = add(difficulty >= 2 ? "antivirus_strong" : "antivirus", -90, 50, Math.min(3, difficulty));
    var turL = add("turret", -160, 110, difficulty);
    var accL = add("access", -220, 170, 1);
    links.push({ a: "core", b: avL.id });
    links.push({ a: avL.id, b: turL.id });
    links.push({ a: turL.id, b: accL.id });

    var avR = add("antivirus", 90, 50, difficulty);
    var empR = add(difficulty >= 2 ? "turret" : "empty", 160, 110, 1);
    var accR = add("access", 220, 170, 1);
    links.push({ a: "core", b: avR.id });
    links.push({ a: avR.id, b: empR.id });
    links.push({ a: empR.id, b: accR.id });

    // Segundo antivirus conectado al primero (cura mutua)
    if (difficulty >= 2) {
      links.push({ a: avL.id, b: avR.id });
    }

    if (difficulty >= 2) {
      var vault = add("vault", 0, -90, difficulty);
      links.push({ a: "core", b: vault.id });
      var res = add("resource", -50, -140, 1);
      links.push({ a: vault.id, b: res.id });
    }
    if (difficulty >= 3) {
      var comp = add("compiler", 50, -130, 2);
      links.push({ a: "core", b: comp.id });
      var av3 = add("antivirus", 0, 130, 2);
      links.push({ a: "core", b: av3.id });
      var acc3 = add("access", 0, 200, 1);
      links.push({ a: av3.id, b: acc3.id });
    }

    var net = { coreLevel: coreLevel, nodes: nodes, links: links, limits: limits, power: 0, version: 3 };
    calcPower(net);
    return net;
  }

  window.CiberNetwork = {
    NODE_TYPES: NODE_TYPES,
    CORE_LIMITS: CORE_LIMITS,
    createEmptyNetwork: createEmptyNetwork,
    getLimits: getLimits,
    findNode: findNode,
    neighbors: neighbors,
    areLinked: areLinked,
    canAddNode: canAddNode,
    canLink: canLink,
    portsOf: portsOf,
    usedPorts: usedPorts,
    freePorts: freePorts,
    addNode: addNode,
    removeNode: removeNode,
    addLink: addLink,
    removeLink: removeLink,
    removeLinkSafe: removeLinkSafe,
    hitLink: hitLink,
    shortestPath: shortestPath,
    accessWarnings: accessWarnings,
    findAttachTarget: findAttachTarget,
    calcPower: calcPower,
    serialize: serialize,
    deserialize: deserialize,
    migrateNetwork: migrateNetwork,
    generateAINetwork: generateAINetwork
  };
})();
