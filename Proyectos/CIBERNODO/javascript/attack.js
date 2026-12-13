/* CiberNodo v0.2 — Ataque por rutas + infección / recuperación */
(function () {
  "use strict";

  var REBOOT_SECONDS = 180;
  var SECURITY_SECONDS = 50;
  var PACKET_INTERVAL = 0.55;
  var PACKET_CHARGE = 6;
  var CHARGE_DECAY = 2.5;
  var RECOVERY_RATE = 12;

  function createAttackState(targetNet, entryAccessId) {
    var net = JSON.parse(JSON.stringify(targetNet));
    net.nodes.forEach(function (n) {
      if (!n.owner) n.owner = "ai";
      n.infected = false;
      n.captureProgress = 0;
      if (typeof n.charge !== "number") n.charge = 0;
      if (typeof n.maxCharge !== "number") n.maxCharge = 80;
    });

    var access = CiberNetwork.findNode(net, entryAccessId);
    if (!access || access.type !== "access") {
      access = net.nodes.find(function (n) { return n.type === "access"; });
    }
    if (access) {
      access.infected = true;
      access.owner = "attacker";
      access.captureProgress = 100;
    }

    return {
      net: net,
      entryId: access ? access.id : null,
      startTime: Date.now(),
      rebootEnd: Date.now() + REBOOT_SECONDS * 1000,
      securityEnd: Date.now() + SECURITY_SECONDS * 1000,
      programs: [],
      packets: [],
      packetTimer: 0,
      lootMoney: 0,
      lootBits: 0,
      nodesInfected: access ? 1 : 0,
      status: "running",
      log: ["Entrada por punto de acceso."]
    };
  }

  function getInfectedIds(state) {
    return state.net.nodes.filter(function (n) { return n.infected; }).map(function (n) { return n.id; });
  }

  function canDeployOn(state, nodeId) {
    var node = CiberNetwork.findNode(state.net, nodeId);
    if (!node || node.infected) return false;
    var infected = getInfectedIds(state);
    var neigh = CiberNetwork.neighbors(state.net, nodeId);
    return neigh.some(function (id) { return infected.indexOf(id) !== -1; });
  }

  function deployProgram(state, programInstance, nodeId) {
    if (state.status !== "running") return { ok: false, error: "Ataque terminado" };
    if (!canDeployOn(state, nodeId)) return { ok: false, error: "Nodo no alcanzable por ruta" };

    var inst = Object.assign({}, programInstance);
    inst.targetNodeId = nodeId;
    inst.installedAt = Date.now();
    inst.readyAt = Date.now() + (inst.installTime || 5) * 1000;
    inst.hp = inst.maxHp || inst.hp;
    state.programs.push(inst);
    state.securityEnd = Date.now() + SECURITY_SECONDS * 1000;
    state.log.push("Desplegado " + inst.name + ".");
    return { ok: true };
  }

  function spawnPackets(state, dt) {
    state.packetTimer = (state.packetTimer || 0) + dt;
    if (state.packetTimer < PACKET_INTERVAL) return;
    state.packetTimer = 0;

    state.net.nodes.forEach(function (av) {
      if (av.infected) return;
      if (av.type !== "antivirus" && av.type !== "antivirus_strong") return;
      if (av.buildEnd && av.buildEnd > Date.now()) return;
      var neigh = CiberNetwork.neighbors(state.net, av.id);
      neigh.forEach(function (nid) {
        var target = CiberNetwork.findNode(state.net, nid);
        if (!target || target.infected) return;
        state.packets.push({
          from: av.id,
          to: nid,
          fx: av.x,
          fy: av.y,
          tx: target.x,
          ty: target.y,
          progress: 0,
          speed: 1.8
        });
        target.charge = Math.min(target.maxCharge || 80, (target.charge || 0) + PACKET_CHARGE * 0.35);
      });
    });
  }

  function tickPackets(state, dt) {
    var remain = [];
    state.packets.forEach(function (p) {
      p.progress += (p.speed || 1.5) * dt;
      if (p.progress >= 1) {
        var target = CiberNetwork.findNode(state.net, p.to);
        if (target && !target.infected) {
          target.charge = Math.min(target.maxCharge || 80, (target.charge || 0) + PACKET_CHARGE);
        }
      } else {
        remain.push(p);
      }
    });
    state.packets = remain;
  }

  function defenseDps(state, node) {
    var dps = 0;
    if ((node.charge || 0) > 5) {
      dps += 10 + (node.charge / 10);
    }
    var neigh = CiberNetwork.neighbors(state.net, node.id).concat([node.id]);
    neigh.forEach(function (nid) {
      var dn = CiberNetwork.findNode(state.net, nid);
      if (!dn || dn.infected) return;
      if (dn.type === "turret") dps += 14 * (dn.level || 1);
      if (dn.type === "antivirus" || dn.type === "antivirus_strong") dps += 6 * (dn.level || 1);
    });
    return dps;
  }

  function tryRecoverCore(state, dt) {
    var core = CiberNetwork.findNode(state.net, "core");
    if (!core || !core.infected) return;
    var cleanAV = state.net.nodes.filter(function (n) {
      return !n.infected && (n.type === "antivirus" || n.type === "antivirus_strong");
    });
    if (!cleanAV.length) return;
    var canReach = cleanAV.some(function (av) {
      return CiberNetwork.shortestPath(state.net, av.id, "core").dist >= 0;
    });
    if (!canReach) return;
    core.charge = (core.charge || 0) + RECOVERY_RATE * dt;
    if (core.charge >= (core.maxCharge || 100) * 0.85) {
      core.infected = false;
      core.owner = "ai";
      core.captureProgress = 0;
      core.charge = (core.maxCharge || 100) * 0.5;
      state.nodesInfected = Math.max(0, state.nodesInfected - 1);
      state.log.push("Núcleo recuperado por antivirus.");
    }
  }

  function tickDt(state, dt) {
    if (state.status !== "running") return state;
    var now = Date.now();

    if (now >= state.rebootEnd) {
      var core = CiberNetwork.findNode(state.net, "core");
      if (core && core.infected) {
        state.status = "won";
        state.lootMoney += 180 + (state.net.coreLevel || 1) * 140;
        state.lootBits += 35 + (state.net.coreLevel || 1) * 20;
        state.log.push("Tiempo: núcleo infectado. Victoria.");
      } else {
        state.status = "lost_time";
        state.log.push("Reinicio de red. Núcleo limpio.");
      }
      return state;
    }
    if (now >= state.securityEnd) {
      state.status = "lost_security";
      state.log.push("Actualización de seguridad. Expulsado.");
      return state;
    }

    spawnPackets(state, dt);
    tickPackets(state, dt);

    state.net.nodes.forEach(function (n) {
      if (n.infected) return;
      var fed = false;
      CiberNetwork.neighbors(state.net, n.id).forEach(function (nid) {
        var av = CiberNetwork.findNode(state.net, nid);
        if (av && !av.infected && (av.type === "antivirus" || av.type === "antivirus_strong")) fed = true;
      });
      if (!fed && (n.charge || 0) > 0) {
        n.charge = Math.max(0, n.charge - CHARGE_DECAY * dt);
      }
    });

    state.programs.forEach(function (p) {
      if (p.readyAt && now < p.readyAt) return;
      if (p.done) return;
      var node = CiberNetwork.findNode(state.net, p.targetNodeId);
      if (!node || node.infected) {
        p.done = true;
        return;
      }

      var dps = defenseDps(state, node);
      if (p.stealthSeconds && (now - p.installedAt) / 1000 < p.stealthSeconds) {
        dps *= 0.3;
      }
      p.hp -= dps * dt;
      if (p.hp <= 0) {
        p.done = true;
        state.log.push(p.name + " neutralizado.");
        return;
      }

      if ((node.charge || 0) > 0) {
        node.charge = Math.max(0, node.charge - 8 * dt);
      }

      var force = p.force || 10;
      if (p.swarm) force *= 0.7;
      node.captureProgress = (node.captureProgress || 0) + force * dt * 1.6;

      if (node.captureProgress >= 100) {
        var wasCore = node.type === "core";
        node.infected = true;
        node.owner = "attacker";
        node.captureProgress = 100;
        state.nodesInfected++;
        p.done = true;

        var m = Math.round(30 + Math.random() * 60 * (node.level || 1));
        var b = Math.round(4 + Math.random() * 12 * (node.level || 1));
        if (node.type === "resource" || node.type === "vault" || wasCore) {
          state.lootMoney += m;
          state.lootBits += b;
        }
        state.log.push((wasCore ? "Núcleo" : "Nodo") + " infectado.");
        if (wasCore) {
          state.lootMoney += 100;
          state.lootBits += 20;
          state.log.push("Núcleo caído — la red intenta recuperar.");
        }
      }
    });

    state.programs = state.programs.filter(function (p) { return !p.done; });
    tryRecoverCore(state, dt);

    var allInfected = state.net.nodes.every(function (n) {
      return n.type === "access" || n.infected;
    });
    if (allInfected) {
      state.status = "won";
      state.log.push("Red completamente infectada.");
    }
    return state;
  }

  function getTimeLeft(state) {
    return Math.max(0, Math.ceil((state.rebootEnd - Date.now()) / 1000));
  }

  function getSecurityLeft(state) {
    return Math.max(0, Math.ceil((state.securityEnd - Date.now()) / 1000));
  }

  window.CiberAttack = {
    REBOOT_SECONDS: REBOOT_SECONDS,
    createAttackState: createAttackState,
    canDeployOn: canDeployOn,
    deployProgram: deployProgram,
    tickDt: tickDt,
    getTimeLeft: getTimeLeft,
    getSecurityLeft: getSecurityLeft,
    getInfectedIds: getInfectedIds
  };
})();
