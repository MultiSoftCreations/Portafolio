/* CiberNodo v0.1 — Main loop, canvas, UI */
(function () {
  "use strict";

  var canvas, ctx;
  var W = 0, H = 0;
  var dpr = Math.min(window.devicePixelRatio || 1, 2.5);

  // Cámara
  var cam = { x: 0, y: 0, zoom: 1 };
  var dragging = false;
  var dragNode = null;
  var lastTouch = null;
  var linkFrom = null;

  // Estado
  var mode = "build"; // build | world | attack
  var profile = null;
  var network = null;
  var attackState = null;
  var selectedNode = null;
  var selectedProgram = "pulso";
  var aiNetworks = [];
  var message = "";
  var messageTimer = 0;
  var lastSave = 0;
  var lastTick = Date.now();

  function showMsg(txt, ms) {
    message = txt;
    messageTimer = Date.now() + (ms || 2500);
  }

  // ---------- Init ----------
  function init() {
    canvas = document.getElementById("gameCanvas");
    if (!canvas) return;
    ctx = canvas.getContext("2d");
    resize();
    window.addEventListener("resize", resize);

    // Input
    canvas.addEventListener("mousedown", onPointerDown);
    canvas.addEventListener("mousemove", onPointerMove);
    canvas.addEventListener("mouseup", onPointerUp);
    canvas.addEventListener("mouseleave", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd);

    // Botones
    bindUI();

    // Auth
    window.__onCiberAuthChange = function (u) {
      updateAuthUI(u);
      // Cerrar modal siempre al autenticarse
      var modal = document.getElementById("authModal");
      if (modal) modal.classList.remove("open");

      if (u) {
        CiberAuth.pullProfile().then(function (p) {
          profile = p || CiberAuth.getProfile();
          if (!profile) {
            profile = {
              uid: u.uid,
              email: u.email || "",
              displayName: u.displayName || "Operador",
              money: 500,
              bits: 50,
              moneyCap: 10000,
              bitsCap: 2000,
              wanted: 0,
              coreLevel: 1,
              network: null,
              lastResourceTick: Date.now(),
              testMode: false,
              version: 1
            };
          }
          if (profile.network) {
            network = CiberNetwork.deserialize(profile.network);
          } else {
            network = CiberNetwork.createEmptyNetwork(1);
          }
          CiberNetwork.calcPower(network);
          generateAITargets();
          showMsg(profile._localOnly
            ? "Sesión OK (modo local: falta permiso Firestore CIBERNODO)"
            : "Red cargada. Bienvenido, operador.");
          requestSave();
          updateHUD();
        }).catch(function () {
          // Fallback total: jugar en local
          profile = {
            uid: u.uid,
            email: u.email || "",
            displayName: u.displayName || "Operador",
            money: 500,
            bits: 50,
            moneyCap: 10000,
            bitsCap: 2000,
            wanted: 0,
            coreLevel: 1,
            network: null,
            lastResourceTick: Date.now(),
            testMode: false,
            version: 1,
            _localOnly: true
          };
          network = CiberNetwork.createEmptyNetwork(1);
          CiberNetwork.calcPower(network);
          generateAITargets();
          showMsg("Sesión OK (modo local: falta permiso Firestore CIBERNODO)");
          updateHUD();
        });
      } else {
        profile = null;
        network = null;
      }
    };

    CiberAuth.init().then(function () {
      // listo
    });

    // Loop
    requestAnimationFrame(loop);
  }

  function resize() {
    var wrap = document.getElementById("canvasWrap");
    W = wrap.clientWidth;
    H = wrap.clientHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // ---------- Cámara / coords ----------
  function screenToWorld(sx, sy) {
    return {
      x: (sx - W / 2) / cam.zoom + cam.x,
      y: (sy - H / 2) / cam.zoom + cam.y
    };
  }

  function worldToScreen(wx, wy) {
    return {
      x: (wx - cam.x) * cam.zoom + W / 2,
      y: (wy - cam.y) * cam.zoom + H / 2
    };
  }

  // ---------- Input ----------
  function onPointerDown(e) {
    var rect = canvas.getBoundingClientRect();
    var sx = e.clientX - rect.left;
    var sy = e.clientY - rect.top;
    handleDown(sx, sy);
  }

  function onPointerMove(e) {
    var rect = canvas.getBoundingClientRect();
    var sx = e.clientX - rect.left;
    var sy = e.clientY - rect.top;
    handleMove(sx, sy);
  }

  function onPointerUp() {
    handleUp();
  }

  function onWheel(e) {
    e.preventDefault();
    var delta = e.deltaY > 0 ? 0.9 : 1.1;
    cam.zoom = Math.max(0.35, Math.min(2.8, cam.zoom * delta));
  }

  function onTouchStart(e) {
    e.preventDefault();
    if (e.touches.length === 1) {
      var t = e.touches[0];
      var rect = canvas.getBoundingClientRect();
      handleDown(t.clientX - rect.left, t.clientY - rect.top);
      lastTouch = { x: t.clientX, y: t.clientY };
    } else if (e.touches.length === 2) {
      // pinch start
      var d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      lastTouch = { pinch: d, zoom: cam.zoom };
    }
  }

  function onTouchMove(e) {
    e.preventDefault();
    if (e.touches.length === 1 && lastTouch && !lastTouch.pinch) {
      var t = e.touches[0];
      var rect = canvas.getBoundingClientRect();
      handleMove(t.clientX - rect.left, t.clientY - rect.top);
      // pan si no hay nodo
      if (dragging && !dragNode) {
        cam.x -= (t.clientX - lastTouch.x) / cam.zoom;
        cam.y -= (t.clientY - lastTouch.y) / cam.zoom;
        lastTouch = { x: t.clientX, y: t.clientY };
      }
    } else if (e.touches.length === 2 && lastTouch && lastTouch.pinch) {
      var d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      cam.zoom = Math.max(0.35, Math.min(2.8, lastTouch.zoom * (d / lastTouch.pinch)));
    }
  }

  function onTouchEnd(e) {
    if (e.touches.length === 0) handleUp();
  }

  function hitNode(wx, wy, net) {
    if (!net) return null;
    var best = null;
    var bestD = 9999;
    net.nodes.forEach(function (n) {
      var r = (CiberNetwork.NODE_TYPES[n.type] || {}).radius || 16;
      var d = Math.hypot(n.x - wx, n.y - wy);
      if (d < r + 8 && d < bestD) {
        bestD = d;
        best = n;
      }
    });
    return best;
  }

  function handleDown(sx, sy) {
    var w = screenToWorld(sx, sy);
    var net = mode === "attack" && attackState ? attackState.net : network;
    var node = hitNode(w.x, w.y, net);
    dragging = true;

    if (mode === "build" && node) {
      selectedNode = node;
      dragNode = node;
      updateNodePanel();
    } else if (mode === "attack" && attackState) {
      selectedNode = node;
      if (node && CiberAttack.canDeployOn(attackState, node.id)) {
        // desplegar programa seleccionado
        var def = CiberPrograms.getById(selectedProgram);
        if (def) {
          var inst = CiberPrograms.createInstance(def, 1);
          var cost = inst.cost;
          if (profile && (profile.testMode || (profile.money || 0) >= cost)) {
            if (!profile.testMode) profile.money -= cost;
            var res = CiberAttack.deployProgram(attackState, inst, node.id);
            if (res.ok) showMsg(inst.name + " en camino");
            else showMsg(res.error || "No se pudo");
          } else {
            showMsg("Sin fondos ($" + cost + ")");
          }
        }
      }
      updateAttackPanel();
    } else {
      dragNode = null;
      selectedNode = null;
    }
  }

  function handleMove(sx, sy) {
    if (!dragging) return;
    var w = screenToWorld(sx, sy);
    if (mode === "build" && dragNode && dragNode.type !== "access") {
      // no mover núcleo lejos de forma rara; permitir
      dragNode.x = w.x;
      dragNode.y = w.y;
    } else if (!dragNode) {
      // pan con mouse: se hace en mousemove si botón
    }
  }

  function handleUp() {
    dragging = false;
    dragNode = null;
    if (mode === "build") requestSave();
  }

  // ---------- UI bindings ----------
  function bindUI() {
    document.getElementById("btnLogin").onclick = function () {
      document.getElementById("authModal").classList.add("open");
    };
    document.getElementById("btnLogout").onclick = function () {
      CiberAuth.signOut();
    };
    document.getElementById("btnCloseAuth").onclick = function () {
      document.getElementById("authModal").classList.remove("open");
    };
    document.getElementById("btnEmailLogin").onclick = doEmailLogin;
    document.getElementById("btnEmailRegister").onclick = doEmailRegister;
    document.getElementById("btnGoogle").onclick = function () {
      CiberAuth.signInGoogle().then(function () {
        document.getElementById("authModal").classList.remove("open");
      }).catch(function (e) { showMsg("Error Google: " + (e.message || e)); });
    };

    document.getElementById("btnMundo").onclick = function () {
      if (!profile) return showMsg("Inicia sesión primero");
      mode = "world";
      attackState = null;
      setTab("world");
      renderWorldList();
    };
    document.getElementById("btnConstruir").onclick = function () {
      if (!profile) return showMsg("Inicia sesión primero");
      mode = "build";
      attackState = null;
      setTab("build");
      updateNodePanel();
    };

    document.getElementById("btnAddResource").onclick = function () { addNodeOfType("resource"); };
    document.getElementById("btnAddDefense").onclick = function () { addNodeOfType("defense"); };
    document.getElementById("btnAddProgram").onclick = function () { addNodeOfType("program"); };
    document.getElementById("btnAddEmpty").onclick = function () { addNodeOfType("empty"); };
    document.getElementById("btnLink").onclick = startLinkMode;
    document.getElementById("btnUpgrade").onclick = upgradeSelected;
    document.getElementById("btnDelete").onclick = deleteSelected;
    document.getElementById("btnCode").onclick = function () {
      var c = prompt("Código de prueba:");
      if (!c) return;
      CiberAuth.redeemTestCode(c).then(function (r) {
        if (r.ok) {
          profile = CiberAuth.getProfile();
          showMsg("Código aplicado");
          updateHUD();
        } else showMsg(r.error || "Falló");
      });
    };

    // Programas de ataque
    ["pulso", "enjambre", "ariete", "sigilo"].forEach(function (id) {
      var el = document.getElementById("prog_" + id);
      if (el) el.onclick = function () {
        selectedProgram = id;
        document.querySelectorAll(".prog-btn").forEach(function (b) { b.classList.remove("active"); });
        el.classList.add("active");
      };
    });
  }

  function setTab(t) {
    document.getElementById("btnMundo").classList.toggle("active", t === "world");
    document.getElementById("btnConstruir").classList.toggle("active", t === "build");
    document.getElementById("buildPanel").style.display = t === "build" ? "flex" : "none";
    document.getElementById("worldPanel").style.display = t === "world" ? "flex" : "none";
    document.getElementById("attackPanel").style.display = t === "attack" ? "flex" : "none";
  }

  function doEmailLogin() {
    var email = document.getElementById("authEmail").value.trim();
    var pass = document.getElementById("authPass").value;
    CiberAuth.signInEmail(email, pass).then(function () {
      document.getElementById("authModal").classList.remove("open");
    }).catch(function (e) {
      showMsg("Login: " + (e.message || e));
    });
  }

  function doEmailRegister() {
    var email = document.getElementById("authEmail").value.trim();
    var pass = document.getElementById("authPass").value;
    CiberAuth.registerEmail(email, pass).then(function () {
      document.getElementById("authModal").classList.remove("open");
    }).catch(function (e) {
      showMsg("Registro: " + (e.message || e));
    });
  }

  function updateAuthUI(u) {
    var logged = !!u;
    document.getElementById("btnLogin").style.display = logged ? "none" : "inline-flex";
    document.getElementById("btnLogout").style.display = logged ? "inline-flex" : "none";
    document.getElementById("userLabel").textContent = logged
      ? (u.displayName || u.email || "Operador")
      : "Sin sesión";
  }

  // ---------- Build actions ----------
  function addNodeOfType(type) {
    if (!network || !profile) return;
    if (!CiberNetwork.canAddNode(network)) return showMsg("Límite de nodos del núcleo");
    var cost = CiberEconomy.buildCost(type, 1);
    if (!CiberEconomy.canAfford(profile, cost.money, cost.bits)) {
      return showMsg("Fondos insuficientes ($" + cost.money + ")");
    }
    CiberEconomy.spend(profile, cost.money, cost.bits);
    var n = CiberNetwork.addNode(network, type, cam.x + (Math.random() - 0.5) * 80, cam.y + (Math.random() - 0.5) * 80);
    if (n) {
      var t = CiberEconomy.buildTimeMs(type, 1, profile.testMode, profile.speedBuild);
      n.buildEnd = Date.now() + t;
      // Auto-conectar al núcleo si cabe
      if (CiberNetwork.canAddLink(network)) {
        CiberNetwork.addLink(network, "core", n.id);
      }
      selectedNode = n;
      CiberNetwork.calcPower(network);
      updateNodePanel();
      updateHUD();
      requestSave();
      showMsg(CiberNetwork.NODE_TYPES[type].name + " en construcción");
    }
  }

  function startLinkMode() {
    if (!selectedNode) return showMsg("Selecciona un nodo primero");
    linkFrom = selectedNode.id;
    showMsg("Toca el nodo destino para conectar");
    // Simplificado: siguiente click en nodo hace el link
    var once = function (e) {
      canvas.removeEventListener("click", once);
      var rect = canvas.getBoundingClientRect();
      var w = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      var target = hitNode(w.x, w.y, network);
      if (target && linkFrom) {
        if (CiberNetwork.addLink(network, linkFrom, target.id)) {
          showMsg("Conexión creada");
          requestSave();
        } else showMsg("No se pudo conectar (límite o ya existe)");
      }
      linkFrom = null;
    };
    setTimeout(function () { canvas.addEventListener("click", once); }, 100);
  }

  function upgradeSelected() {
    if (!selectedNode || !profile || !network) return;
    if (selectedNode.type === "access" || selectedNode.type === "core") {
      if (selectedNode.type === "core") {
        // Subir nivel de núcleo es caro
        var next = (network.coreLevel || 1) + 1;
        if (next > 4) return showMsg("Núcleo al máximo");
        var cost = { money: 800 * next, bits: 40 * next };
        if (!CiberEconomy.canAfford(profile, cost.money, cost.bits)) return showMsg("Fondos insuficientes");
        CiberEconomy.spend(profile, cost.money, cost.bits);
        network.coreLevel = next;
        selectedNode.level = next;
        network.limits = CiberNetwork.getLimits(next);
        profile.coreLevel = next;
        profile.moneyCap = network.limits.moneyCap;
        profile.bitsCap = network.limits.bitsCap;
        showMsg("Núcleo nivel " + next);
        requestSave();
        updateHUD();
        return;
      }
      return showMsg("No se puede mejorar este nodo");
    }
    var cost = CiberEconomy.upgradeCost(selectedNode);
    if (!CiberEconomy.canAfford(profile, cost.money, cost.bits)) return showMsg("Fondos insuficientes");
    CiberEconomy.spend(profile, cost.money, cost.bits);
    selectedNode.level = (selectedNode.level || 1) + 1;
    selectedNode.maxHp = 40 + selectedNode.level * 15;
    selectedNode.hp = selectedNode.maxHp;
    var t = CiberEconomy.buildTimeMs(selectedNode.type, selectedNode.level, profile.testMode, profile.speedBuild);
    selectedNode.buildEnd = Date.now() + t;
    CiberNetwork.calcPower(network);
    updateNodePanel();
    updateHUD();
    requestSave();
    showMsg("Mejorando a nivel " + selectedNode.level);
  }

  function deleteSelected() {
    if (!selectedNode || selectedNode.id === "core" || selectedNode.type === "access") {
      return showMsg("No se puede eliminar");
    }
    if (CiberNetwork.removeNode(network, selectedNode.id)) {
      selectedNode = null;
      CiberNetwork.calcPower(network);
      updateNodePanel();
      requestSave();
      showMsg("Nodo eliminado");
    }
  }

  function updateNodePanel() {
    var el = document.getElementById("nodeInfo");
    if (!selectedNode) {
      el.innerHTML = "<p>Toca un nodo para ver opciones.</p>";
      return;
    }
    var n = selectedNode;
    var building = n.buildEnd && n.buildEnd > Date.now();
    var left = building ? Math.ceil((n.buildEnd - Date.now()) / 1000) + "s" : "Listo";
    el.innerHTML =
      "<strong>" + (CiberNetwork.NODE_TYPES[n.type] || {}).name + "</strong> · Nv " + (n.level || 1) +
      "<br>Estado: " + left +
      (n.type === "core" ? "<br>Nivel núcleo: " + (network.coreLevel || 1) : "");
  }

  // ---------- World / Attack ----------
  function generateAITargets() {
    aiNetworks = [
      { id: "ai1", name: "Nodo-Alpha", diff: 1, net: CiberNetwork.generateAINetwork(1) },
      { id: "ai2", name: "Nodo-Beta", diff: 2, net: CiberNetwork.generateAINetwork(2) },
      { id: "ai3", name: "Nodo-Gamma", diff: 3, net: CiberNetwork.generateAINetwork(3) }
    ];
  }

  function renderWorldList() {
    var list = document.getElementById("worldList");
    list.innerHTML = "";
    aiNetworks.forEach(function (ai) {
      var btn = document.createElement("button");
      btn.className = "world-target";
      btn.innerHTML = "<span>" + ai.name + "</span><small>Dificultad " + ai.diff + " · Poder " + (ai.net.power || 0) + "</small>";
      btn.onclick = function () { startAttack(ai); };
      list.appendChild(btn);
    });
  }

  function startAttack(ai) {
    if (!profile) return;
    // Elegir primer acceso
    var access = ai.net.nodes.find(function (n) { return n.type === "access"; });
    attackState = CiberAttack.createAttackState(ai.net, access ? access.id : null, profile);
    mode = "attack";
    setTab("attack");
    document.getElementById("attackPanel").style.display = "flex";
    document.getElementById("buildPanel").style.display = "none";
    document.getElementById("worldPanel").style.display = "none";
    cam.x = 0;
    cam.y = 0;
    cam.zoom = 1;
    showMsg("Ataque iniciado. Elige nodos conectados y despliega programas.");
    updateAttackPanel();
  }

  function updateAttackPanel() {
    if (!attackState) return;
    var t = CiberAttack.getTimeLeft(attackState);
    var s = CiberAttack.getSecurityLeft(attackState);
    document.getElementById("attackTimer").textContent =
      "Reinicio " + Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0") +
      " · Seguridad " + s + "s";
    document.getElementById("attackLoot").textContent =
      "Botín: $" + Math.round(attackState.lootMoney) + " · ₿" + Math.round(attackState.lootBits) +
      " · Nodos " + attackState.nodesCaptured;
    var log = document.getElementById("attackLog");
    log.innerHTML = attackState.log.slice(-5).map(function (l) { return "<div>" + l + "</div>"; }).join("");
  }

  function endAttack() {
    if (!attackState || !profile) return;
    var won = attackState.status === "won";
    var factor = won ? 1 : 0.45;
    var m = Math.round(attackState.lootMoney * factor);
    var b = Math.round(attackState.lootBits * factor);
    profile.money = (profile.money || 0) + m;
    profile.bits = (profile.bits || 0) + b;
    if (won) {
      profile.wanted = Math.min(100, (profile.wanted || 0) + 8 + attackState.net.coreLevel * 3);
    } else {
      profile.wanted = Math.max(0, (profile.wanted || 0) - 2);
    }
    // Escudo temporal del defensor no aplica a IA en prototipo
    showMsg((won ? "Victoria" : "Retirada") + ": +$" + m + " +₿" + b);
    attackState = null;
    mode = "world";
    setTab("world");
    renderWorldList();
    updateHUD();
    requestSave();
  }

  // ---------- Save ----------
  function requestSave() {
    if (!profile || !network) return;
    var now = Date.now();
    if (now - lastSave < 2000) return; // throttle
    lastSave = now;
    profile.network = CiberNetwork.serialize(network);
    profile.money = Math.round(profile.money * 100) / 100;
    profile.bits = Math.round(profile.bits * 100) / 100;
    CiberAuth.saveProfile(profile);
  }

  // ---------- HUD ----------
  function updateHUD() {
    if (!profile) {
      document.getElementById("hudMoney").textContent = "—";
      document.getElementById("hudBits").textContent = "—";
      document.getElementById("hudPower").textContent = "—";
      document.getElementById("hudWanted").textContent = "—";
      return;
    }
    document.getElementById("hudMoney").textContent = "$" + Math.floor(profile.money || 0);
    document.getElementById("hudBits").textContent = "₿" + Math.floor(profile.bits || 0);
    document.getElementById("hudPower").textContent = "✊" + (network ? (network.power || 0) : 0);
    document.getElementById("hudWanted").textContent = "⚠" + (profile.wanted || 0);
  }

  // ---------- Render ----------
  function drawGrid() {
    ctx.save();
    ctx.strokeStyle = "rgba(180,200,220,0.25)";
    ctx.lineWidth = 1;
    var step = 40 * cam.zoom;
    if (step < 12) step = 12;
    var ox = ((W / 2 - cam.x * cam.zoom) % step + step) % step;
    var oy = ((H / 2 - cam.y * cam.zoom) % step + step) % step;
    for (var x = ox; x < W; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (var y = oy; y < H; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawNetwork(net, isAttack) {
    if (!net) return;
    // Links
    ctx.save();
    net.links.forEach(function (L) {
      var a = CiberNetwork.findNode(net, L.a);
      var b = CiberNetwork.findNode(net, L.b);
      if (!a || !b) return;
      var sa = worldToScreen(a.x, a.y);
      var sb = worldToScreen(b.x, b.y);
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
      ctx.strokeStyle = "rgba(100,120,140,0.55)";
      ctx.lineWidth = 1.5 * cam.zoom;
      ctx.stroke();
    });
    ctx.restore();

    // Nodes
    net.nodes.forEach(function (n) {
      var s = worldToScreen(n.x, n.y);
      var typeInfo = CiberNetwork.NODE_TYPES[n.type] || CiberNetwork.NODE_TYPES.empty;
      var r = typeInfo.radius * cam.zoom;
      var color = typeInfo.color;
      if (isAttack) {
        if (n.owner === "attacker") color = "#c41e3a";
        else if (n.type === "access") color = "#e74c3c";
      }
      // Sombra
      ctx.beginPath();
      ctx.arc(s.x + 2, s.y + 3, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.fill();
      // Cuerpo
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = (selectedNode && selectedNode.id === n.id ? 3 : 1.5) * cam.zoom;
      ctx.strokeStyle = selectedNode && selectedNode.id === n.id ? "#222" : "rgba(255,255,255,0.7)";
      ctx.stroke();

      // Progreso de captura
      if (isAttack && n.captureProgress > 0 && n.owner !== "attacker") {
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 4, -Math.PI / 2, -Math.PI / 2 + (n.captureProgress / 100) * Math.PI * 2);
        ctx.strokeStyle = "#c41e3a";
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      // Construyendo
      if (n.buildEnd && n.buildEnd > Date.now()) {
        var pct = 1 - (n.buildEnd - Date.now()) / 15000;
        pct = Math.max(0, Math.min(1, pct));
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 5, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        ctx.strokeStyle = "#f1c40f";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Label
      if (cam.zoom > 0.6) {
        ctx.fillStyle = "#2c3e50";
        ctx.font = Math.max(10, 11 * cam.zoom) + "px system-ui,sans-serif";
        ctx.textAlign = "center";
        var label = n.type === "core" ? "NÚCLEO" : (n.type === "access" ? "ACCESO" : "");
        if (label) ctx.fillText(label, s.x, s.y + r + 12 * cam.zoom);
      }
    });
  }

  function loop(ts) {
    var now = Date.now();
    var dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;

    // Economía
    if (profile && network && mode !== "attack") {
      CiberEconomy.tickResources(profile, network, now);
    }

    // Ataque tick
    if (attackState && attackState.status === "running") {
      CiberAttack.tickDt(attackState, dt);
      updateAttackPanel();
      if (attackState.status !== "running") {
        setTimeout(endAttack, 1200);
      }
    }

    // Draw
    ctx.clearRect(0, 0, W, H);
    // Fondo cristal
    var grd = ctx.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0, "#eef3f8");
    grd.addColorStop(1, "#dce6f0");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, W, H);
    drawGrid();

    if (mode === "attack" && attackState) {
      drawNetwork(attackState.net, true);
    } else if (network) {
      drawNetwork(network, false);
    } else {
      ctx.fillStyle = "#7f8c8d";
      ctx.font = "16px system-ui,sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Inicia sesión para operar tu red", W / 2, H / 2);
    }

    // Mensaje
    if (message && now < messageTimer) {
      ctx.fillStyle = "rgba(20,30,40,0.82)";
      var tw = ctx.measureText(message).width + 28;
      ctx.fillRect(W / 2 - tw / 2, 18, tw, 34);
      ctx.fillStyle = "#fff";
      ctx.font = "14px system-ui,sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(message, W / 2, 40);
    }

    updateHUD();
    if (mode === "build" && selectedNode) updateNodePanel();

    // Auto-save periódico
    if (profile && now - lastSave > 12000) requestSave();

    requestAnimationFrame(loop);
  }

  // Boot
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
