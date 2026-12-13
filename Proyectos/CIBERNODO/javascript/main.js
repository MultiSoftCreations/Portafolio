/* CiberNodo v0.2 — Main: puertos, paquetes, paleta oscura */
(function () {
  "use strict";

  var canvas, ctx;
  var W = 0, H = 0;
  var dpr = Math.min(window.devicePixelRatio || 1, 2.5);

  var cam = { x: 0, y: 0, zoom: 1 };
  var dragging = false;
  var dragNode = null;
  var lastTouch = null;
  var linkFrom = null;

  var mode = "build";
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

  function init() {
    canvas = document.getElementById("gameCanvas");
    if (!canvas) return;
    ctx = canvas.getContext("2d");
    resize();
    window.addEventListener("resize", resize);

    canvas.addEventListener("mousedown", onPointerDown);
    canvas.addEventListener("mousemove", onPointerMove);
    canvas.addEventListener("mouseup", onPointerUp);
    canvas.addEventListener("mouseleave", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd);

    bindUI();

    window.__onCiberAuthChange = function (u) {
      updateAuthUI(u);
      var modal = document.getElementById("authModal");
      if (modal) modal.classList.remove("open");

      if (u) {
        CiberAuth.pullProfile().then(function (p) {
          profile = p || CiberAuth.getProfile();
          if (!profile) {
            profile = {
              uid: u.uid, email: u.email || "", displayName: u.displayName || "Operador",
              money: 500, bits: 50, moneyCap: 10000, bitsCap: 2000, wanted: 0, coreLevel: 1,
              network: null, lastResourceTick: Date.now(), testMode: false, version: 1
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
            ? "Sesión OK (modo local: revisa reglas Firestore CIBERNODO)"
            : "Red v0.2 lista. Conecta por puertos.");
          requestSave();
          updateHUD();
          updateWarnings();
        }).catch(function () {
          profile = {
            uid: u.uid, email: u.email || "", displayName: u.displayName || "Operador",
            money: 500, bits: 50, moneyCap: 10000, bitsCap: 2000, wanted: 0, coreLevel: 1,
            network: null, lastResourceTick: Date.now(), testMode: false, version: 1, _localOnly: true
          };
          network = CiberNetwork.createEmptyNetwork(1);
          CiberNetwork.calcPower(network);
          generateAITargets();
          showMsg("Sesión OK (modo local)");
          updateHUD();
        });
      } else {
        profile = null;
        network = null;
      }
    };

    CiberAuth.init();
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

  function screenToWorld(sx, sy) {
    return { x: (sx - W / 2) / cam.zoom + cam.x, y: (sy - H / 2) / cam.zoom + cam.y };
  }

  function worldToScreen(wx, wy) {
    return { x: (wx - cam.x) * cam.zoom + W / 2, y: (wy - cam.y) * cam.zoom + H / 2 };
  }

  function onPointerDown(e) {
    var rect = canvas.getBoundingClientRect();
    handleDown(e.clientX - rect.left, e.clientY - rect.top);
  }
  function onPointerMove(e) {
    var rect = canvas.getBoundingClientRect();
    handleMove(e.clientX - rect.left, e.clientY - rect.top);
  }
  function onPointerUp() { handleUp(); }

  function onWheel(e) {
    e.preventDefault();
    cam.zoom = Math.max(0.35, Math.min(2.8, cam.zoom * (e.deltaY > 0 ? 0.9 : 1.1)));
  }

  function onTouchStart(e) {
    e.preventDefault();
    if (e.touches.length === 1) {
      var t = e.touches[0];
      var rect = canvas.getBoundingClientRect();
      handleDown(t.clientX - rect.left, t.clientY - rect.top);
      lastTouch = { x: t.clientX, y: t.clientY };
    } else if (e.touches.length === 2) {
      var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      lastTouch = { pinch: d, zoom: cam.zoom };
    }
  }

  function onTouchMove(e) {
    e.preventDefault();
    if (e.touches.length === 1 && lastTouch && !lastTouch.pinch) {
      var t = e.touches[0];
      var rect = canvas.getBoundingClientRect();
      handleMove(t.clientX - rect.left, t.clientY - rect.top);
      if (dragging && !dragNode) {
        cam.x -= (t.clientX - lastTouch.x) / cam.zoom;
        cam.y -= (t.clientY - lastTouch.y) / cam.zoom;
        lastTouch = { x: t.clientX, y: t.clientY };
      }
    } else if (e.touches.length === 2 && lastTouch && lastTouch.pinch) {
      var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      cam.zoom = Math.max(0.35, Math.min(2.8, lastTouch.zoom * (d / lastTouch.pinch)));
    }
  }

  function onTouchEnd(e) {
    if (e.touches.length === 0) handleUp();
  }

  function hitNode(wx, wy, net) {
    if (!net) return null;
    var best = null, bestD = 9999;
    net.nodes.forEach(function (n) {
      var r = (CiberNetwork.NODE_TYPES[n.type] || {}).radius || 16;
      var d = Math.hypot(n.x - wx, n.y - wy);
      if (d < r + 8 && d < bestD) { bestD = d; best = n; }
    });
    return best;
  }

  function handleDown(sx, sy) {
    var w = screenToWorld(sx, sy);
    var net = mode === "attack" && attackState ? attackState.net : network;
    var node = hitNode(w.x, w.y, net);
    dragging = true;

    if (linkFrom && mode === "build" && node) {
      var res = CiberNetwork.addLink(network, linkFrom, node.id);
      if (res.ok) {
        showMsg("Conexión creada");
        // Advertencia acceso→núcleo
        var a = CiberNetwork.findNode(network, linkFrom);
        var b = node;
        if ((a && a.type === "access" && b.id === "core") || (b.type === "access" && linkFrom === "core")) {
          showMsg("⚠ Acceso directo al núcleo — muy vulnerable", 4000);
        }
        requestSave();
        updateWarnings();
      } else {
        showMsg(res.error || "No se pudo conectar");
      }
      linkFrom = null;
      dragging = false;
      return;
    }

    if (mode === "build" && node) {
      selectedNode = node;
      dragNode = node;
      updateNodePanel();
    } else if (mode === "attack" && attackState) {
      selectedNode = node;
      if (node && CiberAttack.canDeployOn(attackState, node.id)) {
        var def = CiberPrograms.getById(selectedProgram);
        if (def) {
          var inst = CiberPrograms.createInstance(def, 1);
          var cost = inst.cost;
          if (profile && (profile.testMode || (profile.money || 0) >= cost)) {
            if (!profile.testMode) profile.money -= cost;
            var r = CiberAttack.deployProgram(attackState, inst, node.id);
            if (r.ok) showMsg(inst.name + " en ruta");
            else showMsg(r.error || "No");
          } else showMsg("Sin fondos ($" + cost + ")");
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
      dragNode.x = w.x;
      dragNode.y = w.y;
    }
  }

  function handleUp() {
    dragging = false;
    dragNode = null;
    if (mode === "build") requestSave();
  }

  function bindUI() {
    document.getElementById("btnLogin").onclick = function () {
      document.getElementById("authModal").classList.add("open");
    };
    document.getElementById("btnLogout").onclick = function () { CiberAuth.signOut(); };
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
      updateWarnings();
    };

    document.getElementById("btnAddAntivirus").onclick = function () { addNodeOfType("antivirus"); };
    document.getElementById("btnAddTurret").onclick = function () { addNodeOfType("turret"); };
    document.getElementById("btnAddCompiler").onclick = function () { addNodeOfType("compiler"); };
    document.getElementById("btnAddVault").onclick = function () { addNodeOfType("vault"); };
    document.getElementById("btnAddResource").onclick = function () { addNodeOfType("resource"); };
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
    }).catch(function (e) { showMsg("Login: " + (e.message || e)); });
  }

  function doEmailRegister() {
    var email = document.getElementById("authEmail").value.trim();
    var pass = document.getElementById("authPass").value;
    CiberAuth.registerEmail(email, pass).then(function () {
      document.getElementById("authModal").classList.remove("open");
    }).catch(function (e) { showMsg("Registro: " + (e.message || e)); });
  }

  function updateAuthUI(u) {
    var logged = !!u;
    document.getElementById("btnLogin").style.display = logged ? "none" : "inline-flex";
    document.getElementById("btnLogout").style.display = logged ? "inline-flex" : "none";
    document.getElementById("userLabel").textContent = logged
      ? (u.displayName || u.email || "Operador") : "Sin sesión";
  }

  function addNodeOfType(type) {
    if (!network || !profile) return;
    if (!CiberNetwork.canAddNode(network)) return showMsg("Límite de nodos del núcleo");
    var cost = CiberEconomy.buildCost(type === "antivirus" ? "defense" : type === "turret" ? "defense" : type === "compiler" ? "program" : type, 1);
    if (type === "vault") cost = { money: 160, bits: 12 };
    if (type === "antivirus") cost = { money: 140, bits: 5 };
    if (!CiberEconomy.canAfford(profile, cost.money, cost.bits)) {
      return showMsg("Fondos insuficientes ($" + cost.money + ")");
    }
    CiberEconomy.spend(profile, cost.money, cost.bits);
    var n = CiberNetwork.addNode(network, type, cam.x + (Math.random() - 0.5) * 80, cam.y + (Math.random() - 0.5) * 80);
    if (n) {
      var t = CiberEconomy.buildTimeMs(type === "antivirus" ? "defense" : "empty", 1, profile.testMode, profile.speedBuild);
      n.buildEnd = Date.now() + t;
      selectedNode = n;
      CiberNetwork.calcPower(network);
      updateNodePanel();
      updateHUD();
      requestSave();
      showMsg((CiberNetwork.NODE_TYPES[type] || {}).name + " en construcción — conéctalo");
    }
  }

  function startLinkMode() {
    if (!selectedNode) return showMsg("Selecciona un nodo primero");
    linkFrom = selectedNode.id;
    var free = CiberNetwork.freePorts(network, linkFrom);
    showMsg("Toca destino (" + free + " puertos libres en origen)");
  }

  function upgradeSelected() {
    if (!selectedNode || !profile || !network) return;
    if (selectedNode.type === "access") return showMsg("No se puede mejorar un acceso");
    if (selectedNode.type === "core") {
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
      showMsg("Núcleo nivel " + next + " (" + CiberNetwork.portsOf(selectedNode) + " puertos)");
      requestSave();
      updateHUD();
      return;
    }
    var costU = CiberEconomy.upgradeCost({ type: selectedNode.type === "turret" ? "defense" : selectedNode.type, level: selectedNode.level || 1 });
    if (!CiberEconomy.canAfford(profile, costU.money, costU.bits)) return showMsg("Fondos insuficientes");
    CiberEconomy.spend(profile, costU.money, costU.bits);
    selectedNode.level = (selectedNode.level || 1) + 1;
    selectedNode.maxHp = 45 + selectedNode.level * 15;
    selectedNode.hp = selectedNode.maxHp;
    var t = CiberEconomy.buildTimeMs("empty", selectedNode.level, profile.testMode, profile.speedBuild);
    selectedNode.buildEnd = Date.now() + t;
    CiberNetwork.calcPower(network);
    updateNodePanel();
    updateHUD();
    requestSave();
    showMsg("Nivel " + selectedNode.level + " · puertos " + CiberNetwork.portsOf(selectedNode));
  }

  function deleteSelected() {
    if (!selectedNode || selectedNode.id === "core" || selectedNode.type === "access") {
      return showMsg("No se puede eliminar");
    }
    if (CiberNetwork.removeNode(network, selectedNode.id)) {
      selectedNode = null;
      CiberNetwork.calcPower(network);
      updateNodePanel();
      updateWarnings();
      requestSave();
      showMsg("Nodo eliminado");
    }
  }

  function updateNodePanel() {
    var el = document.getElementById("nodeInfo");
    if (!selectedNode) {
      el.innerHTML = "<p>Toca un nodo. Usa Conectar respetando puertos.</p>";
      return;
    }
    var n = selectedNode;
    var building = n.buildEnd && n.buildEnd > Date.now();
    var left = building ? Math.ceil((n.buildEnd - Date.now()) / 1000) + "s" : "Listo";
    var used = CiberNetwork.usedPorts(network, n.id);
    var maxP = CiberNetwork.portsOf(n);
    el.innerHTML =
      "<strong>" + (CiberNetwork.NODE_TYPES[n.type] || {}).name + "</strong> · Nv " + (n.level || 1) +
      "<br>Puertos: " + used + "/" + maxP + " · " + left +
      (n.charge ? "<br>Carga def: " + Math.floor(n.charge) : "");
  }

  function updateWarnings() {
    var el = document.getElementById("warnInfo");
    if (!el || !network) return;
    var warns = CiberNetwork.accessWarnings(network);
    if (!warns.length) {
      el.textContent = "";
      return;
    }
    el.textContent = warns.map(function (w) { return "⚠ " + w.msg; }).join(" · ");
  }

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
    var access = ai.net.nodes.find(function (n) { return n.type === "access"; });
    attackState = CiberAttack.createAttackState(ai.net, access ? access.id : null);
    mode = "attack";
    setTab("attack");
    document.getElementById("attackPanel").style.display = "flex";
    document.getElementById("buildPanel").style.display = "none";
    document.getElementById("worldPanel").style.display = "none";
    cam.x = 0; cam.y = 0; cam.zoom = 1;
    showMsg("Ataque: avanza nodo por nodo por las rutas");
    updateAttackPanel();
  }

  function updateAttackPanel() {
    if (!attackState) return;
    var t = CiberAttack.getTimeLeft(attackState);
    var s = CiberAttack.getSecurityLeft(attackState);
    document.getElementById("attackTimer").textContent =
      "Reinicio " + Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0") + " · Seg " + s + "s";
    document.getElementById("attackLoot").textContent =
      "Botín: $" + Math.round(attackState.lootMoney) + " · ₿" + Math.round(attackState.lootBits) +
      " · Infectados " + attackState.nodesInfected;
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
    if (won) profile.wanted = Math.min(100, (profile.wanted || 0) + 8 + attackState.net.coreLevel * 3);
    else profile.wanted = Math.max(0, (profile.wanted || 0) - 2);
    showMsg((won ? "Victoria" : "Retirada") + ": +$" + m + " +₿" + b);
    attackState = null;
    mode = "world";
    setTab("world");
    renderWorldList();
    updateHUD();
    requestSave();
  }

  function requestSave() {
    if (!profile || !network) return;
    var now = Date.now();
    if (now - lastSave < 2000) return;
    lastSave = now;
    profile.network = CiberNetwork.serialize(network);
    profile.money = Math.round(profile.money * 100) / 100;
    profile.bits = Math.round(profile.bits * 100) / 100;
    CiberAuth.saveProfile(profile);
  }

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

  function drawGrid() {
    ctx.save();
    ctx.strokeStyle = "rgba(41,121,255,0.06)";
    ctx.lineWidth = 1;
    var step = 40 * cam.zoom;
    if (step < 12) step = 12;
    var ox = ((W / 2 - cam.x * cam.zoom) % step + step) % step;
    var oy = ((H / 2 - cam.y * cam.zoom) % step + step) % step;
    for (var x = ox; x < W; x += step) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (var y = oy; y < H; y += step) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.restore();
  }

  function drawNetwork(net, isAttack) {
    if (!net) return;

    // Links
    net.links.forEach(function (L) {
      var a = CiberNetwork.findNode(net, L.a);
      var b = CiberNetwork.findNode(net, L.b);
      if (!a || !b) return;
      var sa = worldToScreen(a.x, a.y);
      var sb = worldToScreen(b.x, b.y);
      ctx.beginPath();
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
      var infectedLink = a.infected || b.infected;
      ctx.strokeStyle = infectedLink ? "rgba(229,57,53,0.55)" : "rgba(41,121,255,0.45)";
      ctx.lineWidth = 1.8 * cam.zoom;
      ctx.stroke();
    });

    // Packets (ataque)
    if (isAttack && attackState && attackState.packets) {
      attackState.packets.forEach(function (p) {
        var fx = p.fx, fy = p.fy, tx = p.tx, ty = p.ty;
        var from = CiberNetwork.findNode(net, p.from);
        var to = CiberNetwork.findNode(net, p.to);
        if (from) { fx = from.x; fy = from.y; }
        if (to) { tx = to.x; ty = to.y; }
        var t = p.progress;
        var x = fx + (tx - fx) * t;
        var y = fy + (ty - fy) * t;
        var s = worldToScreen(x, y);
        ctx.beginPath();
        ctx.arc(s.x, s.y, 3.5 * cam.zoom, 0, Math.PI * 2);
        ctx.fillStyle = "#69f0ae";
        ctx.fill();
      });
    }

    // Nodes
    net.nodes.forEach(function (n) {
      var s = worldToScreen(n.x, n.y);
      var typeInfo = CiberNetwork.NODE_TYPES[n.type] || CiberNetwork.NODE_TYPES.empty;
      var r = typeInfo.radius * cam.zoom;
      var color = typeInfo.color;
      if (isAttack && n.infected) color = "#e53935";
      else if (n.type === "access") color = "#e53935";

      ctx.beginPath();
      ctx.arc(s.x + 2, s.y + 3, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = (selectedNode && selectedNode.id === n.id ? 3 : 1.5) * cam.zoom;
      ctx.strokeStyle = selectedNode && selectedNode.id === n.id ? "#fff" : "rgba(255,255,255,0.35)";
      ctx.stroke();

      // Carga defensiva
      if ((n.charge || 0) > 5 && !n.infected) {
        var pct = Math.min(1, n.charge / (n.maxCharge || 80));
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 4, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        ctx.strokeStyle = "rgba(105,240,174,0.85)";
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }

      // Progreso captura
      if (isAttack && n.captureProgress > 0 && !n.infected) {
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 6, -Math.PI / 2, -Math.PI / 2 + (n.captureProgress / 100) * Math.PI * 2);
        ctx.strokeStyle = "#e53935";
        ctx.lineWidth = 3;
        ctx.stroke();
      }

      if (n.buildEnd && n.buildEnd > Date.now()) {
        var bp = 1 - (n.buildEnd - Date.now()) / 15000;
        bp = Math.max(0, Math.min(1, bp));
        ctx.beginPath();
        ctx.arc(s.x, s.y, r + 5, -Math.PI / 2, -Math.PI / 2 + bp * Math.PI * 2);
        ctx.strokeStyle = "#ffd54f";
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      if (cam.zoom > 0.55) {
        ctx.fillStyle = "#cfd8dc";
        ctx.font = Math.max(9, 10 * cam.zoom) + "px system-ui,sans-serif";
        ctx.textAlign = "center";
        var label = n.type === "core" ? "NÚCLEO" : (n.type === "access" ? "ACCESO" : "");
        if (label) ctx.fillText(label, s.x, s.y + r + 11 * cam.zoom);
      }
    });
  }

  function loop() {
    var now = Date.now();
    var dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;

    if (profile && network && mode !== "attack") {
      CiberEconomy.tickResources(profile, network, now);
    }

    if (attackState && attackState.status === "running") {
      CiberAttack.tickDt(attackState, dt);
      updateAttackPanel();
      if (attackState.status !== "running") {
        setTimeout(endAttack, 1400);
      }
    }

    // Fondo oscuro
    ctx.fillStyle = "#0a0e14";
    ctx.fillRect(0, 0, W, H);
    drawGrid();

    if (mode === "attack" && attackState) {
      drawNetwork(attackState.net, true);
    } else if (network) {
      drawNetwork(network, false);
    } else {
      ctx.fillStyle = "#7a8a9a";
      ctx.font = "16px system-ui,sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Inicia sesión para operar tu red", W / 2, H / 2);
    }

    if (message && now < messageTimer) {
      ctx.fillStyle = "rgba(10,14,20,0.88)";
      ctx.font = "14px system-ui,sans-serif";
      var tw = ctx.measureText(message).width + 28;
      ctx.fillRect(W / 2 - tw / 2, 18, tw, 34);
      ctx.strokeStyle = "rgba(41,121,255,0.4)";
      ctx.strokeRect(W / 2 - tw / 2, 18, tw, 34);
      ctx.fillStyle = "#e8eef5";
      ctx.textAlign = "center";
      ctx.fillText(message, W / 2, 40);
    }

    updateHUD();
    if (mode === "build" && selectedNode) updateNodePanel();

    if (profile && now - lastSave > 12000) requestSave();
    requestAnimationFrame(loop);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
