#!/usr/bin/env node
/* SPACE STRIKE — Bot revisor de naves, skins y eventos.
 * Uso: node tools/revisar-space-strike.js
 * Verifica que cada nave/skin del catálogo tenga imagen existente y distinta,
 * que Navidad cubra toda la flota, que los eventos estén definidos y que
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
global.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
global.location = { pathname: "/index.html", search: "" };
global.document = { readyState: "complete", addEventListener: () => {}, body: null, head: null };
for (const f of ["javascript/ships.js", "javascript/skins.js", "javascript/seasonal-events.js"]) {
    eval(fs.readFileSync(path.join(ROOT, f), "utf8"));
}
const ships = global.SpaceStrikeShips.catalog;
const skins = global.SpaceStrikeSkins.catalog;
const seasonal = global.SpaceStrikeSeasonal;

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
    const has = Object.values(skins).some(s => s.event === "navidad" && (s.ships || []).includes(id) && !s.drone);
    if (has) ok(id + ": tiene skin NOEL");
    else fail(id + ": SIN skin de Navidad");
}

console.log("EVENTOS DE TEMPORADA");
for (const [id, ev] of Object.entries(seasonal.events)) {
    if (!ships[ev.shipId]) fail(id + ": nave especial inexistente " + ev.shipId);
    const n = Object.values(skins).filter(s => ev.skinEvents.includes(s.event)).length;
    ok(id + " · " + ev.datesLabel + " · " + n + " skins · nave " + ev.shipName);
}
const dec23 = seasonal.active(new Date(2026, 11, 23));
const oct31 = seasonal.active(new Date(2026, 9, 31));
const jun15 = seasonal.active(new Date(2026, 5, 15));
if (!dec23 || dec23.id !== "navidad") fail("23 dic debería activar Navidad");
else ok("23 dic activa Navidad");
if (!oct31 || oct31.id !== "halloween") fail("31 oct debería reactivar Halloween");
else ok("31 oct reactiva Halloween/Día de Muertos");
if (jun15) fail("15 jun no debería tener evento");
else ok("fuera de temporada no hay evento");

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

console.log("\nResultado: " + failures + " fallos, " + warnings + " avisos");
process.exit(failures ? 1 : 0);
