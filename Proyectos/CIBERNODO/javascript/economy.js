/* CiberNodo — Economía y recursos */
(function () {
  "use strict";

  var MONEY_RATE_PER_NODE = 0.8;   // $ por segundo por nodo de recurso nivel 1
  var BITS_RATE_PER_NODE = 0.15;

  function tickResources(profile, network, now) {
    now = now || Date.now();
    if (!profile) return profile;
    var last = profile.lastResourceTick || now;
    var dt = Math.min(120, (now - last) / 1000); // máx 2 min offline para prototipo
    if (dt < 0.5) return profile;

    var moneyGen = 0;
    var bitsGen = 0;
    if (network && network.nodes) {
      network.nodes.forEach(function (n) {
        if (n.owner !== "player" || n.type !== "resource") return;
        if (n.buildEnd && n.buildEnd > now) return; // aún construyendo
        var lvl = n.level || 1;
        moneyGen += MONEY_RATE_PER_NODE * lvl;
        bitsGen += BITS_RATE_PER_NODE * lvl * 0.6;
      });
    }
    // Generación base mínima
    moneyGen += 0.25;
    bitsGen += 0.04;

    var moneyCap = profile.moneyCap || 10000;
    var bitsCap = profile.bitsCap || 2000;
    if (profile.testMode) {
      moneyCap = 999999;
      bitsCap = 999999;
    }

    profile.money = Math.min(moneyCap, (profile.money || 0) + moneyGen * dt);
    profile.bits = Math.min(bitsCap, (profile.bits || 0) + bitsGen * dt);
    profile.lastResourceTick = now;
    return profile;
  }

  function canAfford(profile, costMoney, costBits) {
    if (profile && profile.testMode) return true;
    return (profile.money || 0) >= (costMoney || 0) && (profile.bits || 0) >= (costBits || 0);
  }

  function spend(profile, costMoney, costBits) {
    if (!profile) return false;
    if (profile.testMode) return true;
    if (!canAfford(profile, costMoney, costBits)) return false;
    profile.money = Math.max(0, (profile.money || 0) - (costMoney || 0));
    profile.bits = Math.max(0, (profile.bits || 0) - (costBits || 0));
    return true;
  }

  function buildCost(type, level) {
    level = level || 1;
    var base = { empty: 80, resource: 120, defense: 150, program: 180 };
    var c = (base[type] || 100) * level;
    return { money: Math.round(c), bits: type === "program" ? 8 * level : 0 };
  }

  function upgradeCost(node) {
    var lvl = (node.level || 1) + 1;
    var base = buildCost(node.type, lvl);
    return { money: Math.round(base.money * 1.4), bits: Math.round(base.bits * 1.3) };
  }

  function buildTimeMs(type, level, testMode, speedBuild) {
    var base = { empty: 6000, resource: 9000, defense: 11000, program: 13000 };
    var t = (base[type] || 8000) * (1 + ((level || 1) - 1) * 0.25);
    if (testMode || speedBuild) t = Math.min(t, 1500);
    return Math.round(t);
  }

  window.CiberEconomy = {
    tickResources: tickResources,
    canAfford: canAfford,
    spend: spend,
    buildCost: buildCost,
    upgradeCost: upgradeCost,
    buildTimeMs: buildTimeMs
  };
})();
