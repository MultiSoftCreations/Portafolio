/* CiberNodo — Flujo de ataque (simulación pura)
   Entrar por acceso → capturar nodos → núcleo o tiempo.
*/
(function () {
  "use strict";

  var REBOOT_SECONDS = 180; // 3:00 reinicio de red
  var SECURITY_UPDATE_SECONDS = 45; // actualización de seguridad del defensor (si no hay actividad)

  function createAttackState(targetNet, entryAccessId, attackerProfile) {
    var net = JSON.parse(JSON.stringify(targetNet)); // copia profunda
    // Marcar todos como ai
    net.nodes.forEach(function (n) {
      if (!n.owner) n.owner = "ai";
      n.captured = false;
      n.captureProgress = 0;
    });

    var access = CiberNetwork.findNode(net, entryAccessId);
    if (!access || access.type !== "access") {
      // Elegir primer acceso
      access = net.nodes.find(function (n) { return n.type === "access"; });
    }
    if (access) {
      access.owner = "attacker";
      access.captured = true;
    }

    return {
      net: net,
      entryId: access ? access.id : null,
      startTime: Date.now(),
      rebootEnd: Date.now() + REBOOT_SECONDS * 1000,
      securityEnd: Date.now() + SECURITY_UPDATE_SECONDS * 1000,
      programs: [],           // programas activos del atacante
      lootMoney: 0,
      lootBits: 0,
      nodesCaptured: 1,
      status: "running",      // running | won | lost_time | lost_security
      log: ["Entrada por punto de acceso."]
    };
  }

  function getCapturedIds(state) {
    return state.net.nodes.filter(function (n) { return n.owner === "attacker"; }).map(function (n) { return n.id; });
  }

  function canDeployOn(state, nodeId) {
    var node = CiberNetwork.findNode(state.net, nodeId);
    if (!node || node.owner === "attacker") return false;
    // Debe estar conectado a un nodo ya capturado
    var captured = getCapturedIds(state);
    var neigh = CiberNetwork.neighbors(state.net, nodeId);
    return neigh.some(function (id) { return captured.indexOf(id) !== -1; });
  }

  function deployProgram(state, programInstance, nodeId) {
    if (state.status !== "running") return { ok: false, error: "Ataque terminado" };
    if (!canDeployOn(state, nodeId)) return { ok: false, error: "Nodo no alcanzable" };

    var inst = Object.assign({}, programInstance);
    inst.targetNodeId = nodeId;
    inst.installedAt = Date.now();
    inst.readyAt = Date.now() + (inst.installTime || 5) * 1000;
    inst.hp = inst.maxHp || inst.hp;
    state.programs.push(inst);
    state.securityEnd = Date.now() + SECURITY_UPDATE_SECONDS * 1000; // reset seguridad
    state.log.push("Desplegado " + inst.name + " → nodo.");
    return { ok: true };
  }

  function tick(state, now) {
    now = now || Date.now();
    if (state.status !== "running") return state;

    // Tiempo
    if (now >= state.rebootEnd) {
      state.status = "lost_time";
      state.log.push("Reinicio de red. Desconectado.");
      return state;
    }
    if (now >= state.securityEnd) {
      state.status = "lost_security";
      state.log.push("Actualización de seguridad. Expulsado.");
      return state;
    }

    // Procesar programas listos
    state.programs.forEach(function (p) {
      if (p.readyAt && now < p.readyAt) return;
      if (p.done) return;
      var node = CiberNetwork.findNode(state.net, p.targetNodeId);
      if (!node || node.owner === "attacker") {
        p.done = true;
        return;
      }

      // Daño de defensas conectadas
      var defDmg = 0;
      var neigh = CiberNetwork.neighbors(state.net, node.id);
      neigh.concat([node.id]).forEach(function (nid) {
        var dn = CiberNetwork.findNode(state.net, nid);
        if (!dn || dn.owner === "attacker") return;
        if (dn.type === "defense" && (!dn.buildEnd || dn.buildEnd <= now)) {
          defDmg += 6 * (dn.level || 1);
        }
      });
      // Sigilo reduce detección inicial
      if (p.stealthSeconds && (now - p.installedAt) / 1000 < p.stealthSeconds) {
        defDmg *= 0.25;
      }
      p.hp -= defDmg * 0.05; // por tick ~50ms se llama, ajustar fuera

      if (p.hp <= 0) {
        p.done = true;
        state.log.push(p.name + " destruido por defensas.");
        return;
      }

      // Progreso de captura
      var force = p.force || 10;
      node.captureProgress = (node.captureProgress || 0) + force * 0.04;
      if (node.captureProgress >= 100) {
        // Captura
        var wasCore = node.type === "core";
        node.owner = "attacker";
        node.captured = true;
        node.captureProgress = 100;
        state.nodesCaptured++;
        p.done = true;

        // Botín de nodos de recurso
        if (node.type === "resource" || node.type === "core") {
          var m = Math.round(40 + Math.random() * 80 * (node.level || 1));
          var b = Math.round(5 + Math.random() * 15 * (node.level || 1));
          state.lootMoney += m;
          state.lootBits += b;
          state.log.push("Capturado. +" + m + "$ +" + b + "₿");
        } else {
          state.log.push("Nodo capturado.");
        }

        // Trampa
        if (node.type === "defense") {
          // posible explosión (trampa se modela por programa, aquí simplificado)
        }

        if (wasCore) {
          state.status = "won";
          state.lootMoney += 200 + (state.net.coreLevel || 1) * 150;
          state.lootBits += 40 + (state.net.coreLevel || 1) * 25;
          state.log.push("¡Núcleo capturado!");
        }
      }
    });

    // Limpiar programas terminados
    state.programs = state.programs.filter(function (p) { return !p.done || (p.hp > 0 && !p.done); });

    return state;
  }

  // Versión de tick más gruesa para el loop principal (dt en segundos)
  function tickDt(state, dt) {
    if (state.status !== "running") return state;
    var now = Date.now();

    if (now >= state.rebootEnd) {
      state.status = "lost_time";
      state.log.push("Reinicio de red. Desconectado.");
      return state;
    }
    if (now >= state.securityEnd) {
      state.status = "lost_security";
      state.log.push("Actualización de seguridad. Expulsado.");
      return state;
    }

    state.programs.forEach(function (p) {
      if (p.readyAt && now < p.readyAt) return;
      if (p.done) return;
      var node = CiberNetwork.findNode(state.net, p.targetNodeId);
      if (!node || node.owner === "attacker") {
        p.done = true;
        return;
      }

      var defDmg = 0;
      var checkIds = CiberNetwork.neighbors(state.net, node.id).concat([node.id]);
      checkIds.forEach(function (nid) {
        var dn = CiberNetwork.findNode(state.net, nid);
        if (!dn || dn.owner === "attacker") return;
        if (dn.type === "defense") defDmg += 8 * (dn.level || 1);
      });
      if (p.stealthSeconds && (now - p.installedAt) / 1000 < p.stealthSeconds) {
        defDmg *= 0.3;
      }
      p.hp -= defDmg * dt;
      if (p.hp <= 0) {
        p.done = true;
        state.log.push(p.name + " neutralizado.");
        return;
      }

      var force = p.force || 10;
      if (p.swarm) force *= 0.7; // enjambre más lento por unidad pero múltiples
      node.captureProgress = (node.captureProgress || 0) + force * dt * 1.8;
      if (node.captureProgress >= 100) {
        var wasCore = node.type === "core";
        node.owner = "attacker";
        node.captured = true;
        node.captureProgress = 100;
        state.nodesCaptured++;
        p.done = true;
        var m = Math.round(35 + Math.random() * 70 * (node.level || 1));
        var b = Math.round(4 + Math.random() * 12 * (node.level || 1));
        if (node.type === "resource" || node.type === "core") {
          state.lootMoney += m;
          state.lootBits += b;
        }
        state.log.push((wasCore ? "Núcleo" : "Nodo") + " capturado.");
        if (wasCore) {
          state.status = "won";
          state.lootMoney += 180 + (state.net.coreLevel || 1) * 140;
          state.lootBits += 35 + (state.net.coreLevel || 1) * 20;
        }
      }
    });

    state.programs = state.programs.filter(function (p) { return !p.done; });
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
    tick: tick,
    tickDt: tickDt,
    getTimeLeft: getTimeLeft,
    getSecurityLeft: getSecurityLeft,
    getCapturedIds: getCapturedIds
  };
})();
