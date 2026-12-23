#!/usr/bin/env node
/* SPACE STRIKE — Bot revisor de naves, skins y eventos.
 * Uso: node tools/revisar-space-strike.js
 * Verifica que cada nave/skin del catálogo tenga imagen existente y distinta,
 * que Navidad y Reyes cubran toda la flota, que los eventos estén definidos,
 * la transición Navidad->Reyes (solape 2-6 ene), los premios de código
 * (ship_belen / skin_reyes_*) y que
 * game.js cargue el sprite de cada nave. Sale con código 1 si algo falla.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.dirname(__dirname);
let failures = 0;
let warnings = 0;
function fail(msg) { failures++; console.log("  ✗ " + msg); }
function warn(msg) { warnings++; console.log("  ⚠ " + msg); }
function ok(msg) { console.log("  ✓ " + msg); }

/* Cargar catálogos con stubs mínimos de navegador */
global.window = global;
const store = { spaceStrikeOwnedSkins: JSON.stringify(["horror_jason"]) };
global.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
global.location = { pathname: "/index.html", search: "?evento=off" }; /* sin regalo al cargar: se prueba explícito abajo */
global.document = { readyState: "complete", addEventListener: () => {}, body: null, head: null };
for (const f of ["javascript/ships.js", "javascript/skins.js", "javascript/seasonal-events.js", "javascript/reward-codes.js"]) {
    eval(fs.readFileSync(path.join(ROOT, f), "utf8"));
}
const ships = global.SpaceStrikeShips.catalog;
const skins = global.SpaceStrikeSkins.catalog;
const seasonal = global.SpaceStrikeSeasonal;
global.location.search = ""; /* fechas reales para las pruebas de temporada */

function resolveSprite(sprite) {
    /* los sprites del catálogo son relativos a html/ ("../img/...") */
    return path.normalize(path.join(ROOT, "html", sprite));
}
function hashFile(p) {
    return crypto.createHash("md5").update(fs.readFileSync(p)).digest("hex");
}

console.log("NAVES (" + Object.keys(ships).length + ")");
const shipHashes = {};
for (const [id, ship] of Object.entries(ships)) {
    const p = resolveSprite(ship.sprite);
    if (!fs.existsSync(p)) { fail(id + ": falta imagen " + ship.sprite); continue; }
    shipHashes[id] = hashFile(p);
    const unlock = ship.free ? "gratis" : ship.premium ? "premium" : ship.codeOnly ? "código" : ship.cost + " monedas";
    ok(id + " · " + ship.name + " · " + unlock + " · " + ship.sprite);
}

console.log("SKINS (" + Object.keys(skins).length + ")");
const byEvent = {};
for (const [id, skin] of Object.entries(skins)) {
    byEvent[skin.event] = (byEvent[skin.event] || 0) + 1;
    const p = resolveSprite(skin.sprite);
    if (!fs.existsSync(p)) { fail(id + ": falta imagen " + skin.sprite); continue; }
    for (const shipId of skin.ships || []) {
        if (!ships[shipId]) fail(id + ": monta en nave inexistente " + shipId);
    }
    /* una skin no debe verse igual que la nave base que la monta */
    const baseId = (skin.ships || [])[0];
    if (baseId && shipHashes[baseId] && hashFile(p) === shipHashes[baseId]) {
        fail(id + ": su imagen es idéntica a la nave base " + baseId + " (skin sin arte)");
    }
}
for (const [ev, n] of Object.entries(byEvent)) ok("evento " + ev + ": " + n + " skins");

console.log("COBERTURA NAVIDAD");
for (const id of Object.keys(ships)) {
    if (id === "noel") { ok("noel: es la nave especial de Navidad (no necesita skin)"); continue; }
    if (id === "belen") { ok("belen: nave de Reyes posterior a Navidad (no necesita skin NOEL)"); continue; }
    const has = Object.values(skins).some(s => s.event === "navidad" && (s.ships || []).includes(id) && !s.drone);
    if (has) ok(id + ": tiene skin NOEL");
    else fail(id + ": SIN skin de Navidad");
}

console.log("COBERTURA REYES MAGOS");
for (const id of Object.keys(ships)) {
    if (id === "belen") { ok("belen: es la nave especial de Reyes (no necesita skin)"); continue; }
    const skin = skins["reyes_" + id];
    if (skin && skin.event === "reyes_magos" && (skin.ships || []).includes(id)) ok(id + ": tiene skin de Reyes (skin_reyes_" + id + ")");
    else fail(id + ": SIN skin de Reyes reyes_" + id);
}
const belen = ships.belen;
if (belen && belen.codeOnly && belen.specialStats && belen.specialStats.tripleCannon)
    ok("belen: ESTRELLA DE BELÉN con código + disparo triple LOS TRES DONES");
else fail("belen: falta nave exclusiva de Reyes con tripleCannon");
if (belen && belen.speed === 445 && belen.fireRate === 155 && belen.maxHealth === 4 && belen.damageBonus === 1 && belen.specialStats.shieldMax === 1)
    ok("belen: balance 445 vel · 155 cadencia · 4 casco · +1 daño · escudo 1");
else fail("belen: balance distinto al diseñado");

console.log("EVENTOS DE TEMPORADA");
for (const [id, ev] of Object.entries(seasonal.events)) {
    if (!ships[ev.shipId]) fail(id + ": nave especial inexistente " + ev.shipId);
    const n = Object.values(skins).filter(s => ev.skinEvents.includes(s.event)).length;
    ok(id + " · " + ev.datesLabel + " · " + n + " skins · nave " + ev.shipName);
}
const dec23 = seasonal.active(new Date(2026, 11, 23));
const oct31 = seasonal.active(new Date(2026, 9, 31));
const jun15 = seasonal.active(new Date(2026, 5, 15));
const ene6 = seasonal.activeAll(new Date(2027, 0, 6));
const ene8 = seasonal.active(new Date(2027, 0, 8));
const ene10 = seasonal.active(new Date(2027, 0, 10));
const ene1 = seasonal.active(new Date(2027, 0, 1));
if (!dec23 || dec23.id !== "navidad") fail("23 dic debería activar Navidad");
else ok("23 dic activa Navidad");
if (!oct31 || oct31.id !== "halloween") fail("31 oct debería reactivar Halloween");
else ok("31 oct reactiva Halloween/Día de Muertos");
if (jun15) fail("15 jun no debería tener evento");
else ok("fuera de temporada no hay evento");
if (ene6.length === 2 && ene6[0].id === "reyes" && ene6[1].id === "navidad")
    ok("6 ene (Día de Reyes): banner Reyes + Navidad aún activa (transición 2-6 ene)");
else fail("6 ene debería tener Reyes (prioridad) y Navidad activos: " + ene6.map(e => e.id));
if (ene8 && ene8.id === "reyes") ok("8 ene solo Reyes (Navidad ya cerró el 6)");
else fail("8 ene debería activar solo Reyes");
if (ene10) fail("10 ene no debería tener evento (Reyes cierra el 9)");
else ok("10 ene sin evento (Reyes 2-9 ene)");
if (ene1 && ene1.id === "navidad") ok("1 ene sigue Navidad (Reyes abre el 2)");
else fail("1 ene debería seguir Navidad");

console.log("CARGA DE SPRITES EN game.js");
const game = fs.readFileSync(path.join(ROOT, "javascript/game.js"), "utf8");
for (const id of Object.keys(ships)) {
    if (game.includes('loadShipSprite("' + id + '"')) ok(id + ": sprite cargado en el juego");
    else fail(id + ": game.js nunca carga su sprite (cae al dibujo geométrico)");
}

console.log("IMÁGENES HUÉRFANAS / DUPLICADAS");
const seen = {};
(function walk(dir) {
    for (const name of fs.readdirSync(dir)) {
        const p = path.join(dir, name);
        if (fs.statSync(p).isDirectory()) walk(p);
        else if (/\.(png|svg)$/i.test(name)) {
            const h = hashFile(p);
            if (seen[h]) warn("duplicada: " + path.relative(ROOT, p) + " = " + seen[h]);
            else seen[h] = path.relative(ROOT, p);
        }
    }
})(path.join(ROOT, "img"));

console.log("REGALO DE NAVIDAD (skins gratis sin código)");
const navidadIds = Object.values(skins).filter(s => s.event === "navidad").map(s => s.id);
const granted = seasonal.grantFreeSkins(seasonal.events.navidad);
const ownedAfter = JSON.parse(store.spaceStrikeOwnedSkins);
if (granted.length === navidadIds.length && navidadIds.every(id => ownedAfter.includes(id)))
    ok("regala las " + navidadIds.length + " skins NOEL a la colección");
else fail("regalo incompleto: otorgó " + granted.length + " de " + navidadIds.length);
if (ownedAfter.includes("horror_jason")) ok("conserva las skins ya desbloqueadas (horror_jason)");
else fail("el regalo borró una skin ya desbloqueada");
const again = seasonal.grantFreeSkins(seasonal.events.navidad);
if (again.length === 0 && JSON.parse(store.spaceStrikeOwnedSkins).length === ownedAfter.length)
    ok("segunda visita no duplica ni quita nada");
else fail("el regalo no es idempotente");
const halloweenGranted = seasonal.grantFreeSkins(seasonal.events.halloween);
if (halloweenGranted.length === 0) ok("Halloween sigue con código (no regala skins)");
else fail("Halloween regaló skins sin deber");
if (seasonal.events.navidad.freeSkins && /GRATIS|REGALO/.test(seasonal.events.navidad.desc))
    ok("el banner anuncia el regalo gratis sin códigos");
else fail("el banner de Navidad no anuncia el regalo");

console.log("PREMIOS DE CÓDIGO REYES (validados en base de datos, no en la página)");
const rewards = global.SpaceStrikeRewards;
const rSkin = rewards.applyReward("skin_reyes_tank");
if (rSkin.ok && rSkin.skin === "reyes_tank") ok("premio skin_reyes_tank desbloquea TANQUE BALTAZAR");
else fail("premio skin_reyes_tank falló: " + JSON.stringify(rSkin));
const rShip = rewards.applyReward("ship_belen");
if (rShip.ok && global.SpaceStrikeShips.owns("belen")) ok("premio ship_belen desbloquea ESTRELLA DE BELÉN");
else fail("premio ship_belen falló: " + JSON.stringify(rShip));
const rBad = rewards.applyReward("skin_reyes_inexistente");
if (!rBad.ok) ok("premio desconocido se rechaza sin romper nada");
else fail("premio desconocido debería rechazarse");
const reyesGranted = seasonal.grantFreeSkins(seasonal.events.reyes);
if (reyesGranted.length === 0) ok("Reyes no regala skins: todo con código");
else fail("Reyes regaló skins sin deber");

console.log("\nResultado: " + failures + " fallos, " + warnings + " avisos");
process.exit(failures ? 1 : 0);
