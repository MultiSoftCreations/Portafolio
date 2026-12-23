/* SPACE STRIKE — Eventos de temporada (Halloween/Día de Muertos y Navidad)
 *
 * Patrón del primer evento (Halloween + Día de Muertos, oct–nov 2026):
 * skins temáticas por nave + una nave especial exclusiva, todo desbloqueable
 * con códigos de Recompensas (skin_<id> / ship_<id>), permanentes una vez
 * canjeados.
 *
 * Navidad (segundo evento, decisión de Ric el 23 dic 2026): las skins NOEL
 * se REGALAN a todos los jugadores durante el evento, sin códigos. Al entrar
 * al menú, al hangar o a Recompensas en temporada se agregan a la colección
 * guardada (spaceStrikeOwnedSkins) sin borrar ninguna skin ya comprada o
 * desbloqueada, y se quedan para siempre también al terminar el evento.
 * La nave especial NOEL ★★ sigue desbloqueándose con código de evento.
 *
 * Día de Reyes Magos (tercer evento, 2-9 ene): nave exclusiva ESTRELLA DE
 * BELÉN ★★ (ship_belen) + 12 skins reyes_<nave>, todo con códigos de
 * Recompensas validados en la base de datos (nunca en el código de la página).
 * TRANSICIÓN CON NAVIDAD: del 2 al 6 ene ambos eventos conviven; el banner
 * muestra Reyes (prioridad mayor) pero las skins NOEL se siguen regalando
 * hasta el 6 ene inclusive. Del 7 al 9 ene solo queda Reyes. Halloween
 * (1 oct-2 nov) y Navidad (1 dic-6 ene) no cambian de fechas.
 *
 * Activación automática por fecha. Para probar o forzar un evento fuera de
 * fecha: ?evento=reyes | ?evento=navidad | ?evento=halloween | ?evento=off, o
 * localStorage "ssSeasonalEventOverride" con esos valores ("auto" = fecha).
 * Fuera de temporada el evento se apaga solo: banner y decoración desaparecen,
 * pero las skins/naves ya canjeadas se quedan para siempre.
 */
(function () {
    "use strict";

    var EVENTS = {
        halloween: {
            id: "halloween",
            name: "HALLOWEEN / DÍA DE MUERTOS",
            icon: "🎃",
            start: [10, 1],   /* 1 de octubre */
            end: [11, 2],     /* 2 de noviembre */
            datesLabel: "1 oct – 2 nov",
            skinEvents: ["horror_pack", "dia_muertos"],
            shipId: "cempasuchil",
            shipName: "CEMPASÚCHIL ETERNO ★★",
            desc: "Skins de horror y de ofrenda + la nave CEMPASÚCHIL ETERNO. Canjea un código de evento en Recompensas y equípalas en NAVES.",
            accent: "#fb923c",
            accent2: "#a78bfa",
            particle: "ember",
            priority: 1
        },
        navidad: {
            id: "navidad",
            name: "NAVIDAD",
            icon: "🎄",
            start: [12, 1],   /* 1 de diciembre */
            end: [1, 6],      /* 6 de enero (cruza el año) */
            datesLabel: "1 dic – 6 ene",
            skinEvents: ["navidad"],
            freeSkins: true,
            shipId: "noel",
            shipName: "NOEL ★★",
            desc: "🎁 ¡REGALO DE NAVIDAD! Todas las skins NOEL son GRATIS para todos durante el evento, sin códigos: ya quedaron desbloqueadas en tu colección y se quedan para siempre, también al terminar el evento. Equípalas en NAVES. La nave especial NOEL ★★ sigue con código de evento en Recompensas.",
            accent: "#ff6b6b",
            accent2: "#4ade80",
            particle: "snow",
            priority: 1
        },
        reyes: {
            id: "reyes",
            name: "DÍA DE REYES MAGOS",
            icon: "👑",
            start: [1, 2],    /* 2 de enero */
            end: [1, 9],      /* 9 de enero (el 6 es el Día de Reyes) */
            datesLabel: "2 ene – 9 ene",
            skinEvents: ["reyes_magos"],
            shipId: "belen",
            shipName: "ESTRELLA DE BELÉN ★★",
            desc: "👑 ¡Llegaron los Reyes Magos! Nave exclusiva ESTRELLA DE BELÉN ★★ con disparo triple LOS TRES DONES y 12 skins de Reyes (Melchor, Gaspar y Baltazar), todo con código de evento en Recompensas y permanente. Del 2 al 6 ene convive con Navidad: las skins NOEL siguen GRATIS hasta el 6; del 7 al 9 solo Reyes.",
            accent: "#f5c542",
            accent2: "#a78bfa",
            particle: "stars",
            priority: 2
        }
    };

    function inRange(date, ev) {
        var m = date.getMonth() + 1;
        var d = date.getDate();
        var cur = m * 100 + d;
        var s = ev.start[0] * 100 + ev.start[1];
        var e = ev.end[0] * 100 + ev.end[1];
        if (s <= e) return cur >= s && cur <= e;
        return cur >= s || cur <= e; /* rango que cruza el año (Navidad) */
    }

    function override() {
        try {
            var q = new URLSearchParams(location.search).get("evento");
            if (q) return String(q).toLowerCase();
        } catch (e) {}
        try {
            return String(localStorage.getItem("ssSeasonalEventOverride") || "").toLowerCase();
        } catch (e2) {
            return "";
        }
    }

    /* Todos los eventos activos en la fecha, por prioridad (banner).
     * En el solape 2-6 ene: [reyes, navidad]. */
    function activeEvents(date) {
        var ov = override();
        if (ov === "off" || ov === "ninguno") return [];
        if (ov && EVENTS[ov]) return [EVENTS[ov]];
        var now = date || new Date();
        return Object.keys(EVENTS)
            .map(function (id) { return EVENTS[id]; })
            .filter(function (ev) { return inRange(now, ev); })
            .sort(function (a, b) { return (b.priority || 0) - (a.priority || 0); });
    }

    function activeEvent(date) {
        var list = activeEvents(date);
        return list.length ? list[0] : null;
    }

    /* Regalo de temporada: agrega las skins del evento a la colección
     * guardada. Solo agrega: nunca quita skins compradas/desbloqueadas ni
     * toca la equipada. Idempotente; fuera de evento no regala nada y lo ya
     * regalado permanece en la colección para siempre. */
    function grantFreeSkins(ev) {
        if (!ev) {
            /* Sin evento explícito: regala de TODO evento gratis activo,
             * aunque el banner muestre otro de mayor prioridad (2-6 ene:
             * banner Reyes, regalo NOEL sigue hasta el 6). */
            var all = [];
            activeEvents().forEach(function (e) {
                if (e.freeSkins) all = all.concat(grantFreeSkins(e));
            });
            return all;
        }
        if (!ev.freeSkins) return [];
        var skinsApi = window.SpaceStrikeSkins;
        if (!skinsApi || !skinsApi.catalog) return [];
        var owned;
        if (skinsApi.loadOwned) {
            owned = skinsApi.loadOwned().slice();
        } else {
            try { owned = JSON.parse(localStorage.getItem("spaceStrikeOwnedSkins") || "[]"); }
            catch (e) { owned = []; }
            if (!Array.isArray(owned)) owned = [];
        }
        var granted = [];
        Object.keys(skinsApi.catalog).forEach(function (id) {
            var skin = skinsApi.catalog[id];
            if (skin && ev.skinEvents.indexOf(skin.event) >= 0 && owned.indexOf(id) < 0) {
                owned.push(id);
                granted.push(id);
            }
        });
        if (granted.length) {
            try { localStorage.setItem("spaceStrikeOwnedSkins", JSON.stringify(owned)); } catch (e2) {}
            try {
                if (window.SpaceStrikeAuth && window.SpaceStrikeAuth.pushCloud) {
                    window.SpaceStrikeAuth.pushCloud();
                }
            } catch (e3) {}
        }
        return granted;
    }

    function skinInActiveEvent(skin) {
        if (!skin) return false;
        return activeEvents().some(function (ev) {
            return ev.skinEvents.indexOf(skin.event) >= 0;
        });
    }

    /* ¿La skin se está regalando ahora? (evento gratis activo que la incluye) */
    function skinGiftFree(skin) {
        if (!skin) return false;
        return activeEvents().some(function (ev) {
            return ev.freeSkins && ev.skinEvents.indexOf(skin.event) >= 0;
        });
    }

    function rootPrefix() {
        return /\/html\//i.test(location.pathname || "") ? "../" : "";
    }

    function injectStyle(ev) {
        if (document.getElementById("ss-seasonal-style")) return;
        var st = document.createElement("style");
        st.id = "ss-seasonal-style";
        st.textContent =
            ".ss-seasonal-banner{margin:10px auto 4px;max-width:440px;width:calc(100% - 24px);box-sizing:border-box;" +
            "border:1px solid " + ev.accent + ";border-radius:12px;padding:12px 14px;text-align:center;" +
            "background:linear-gradient(135deg,rgba(10,10,24,.92),rgba(24,12,20,.92));" +
            "box-shadow:0 0 18px " + ev.accent + "44;position:relative;z-index:6;}" +
            ".ss-seasonal-title{font-weight:900;letter-spacing:3px;font-size:15px;color:" + ev.accent + ";}" +
            ".ss-seasonal-dates{font-size:10px;letter-spacing:2px;color:" + ev.accent2 + ";margin-top:2px;}" +
            ".ss-seasonal-desc{font-size:11.5px;line-height:1.45;color:rgba(235,232,255,.85);margin:8px 0;}" +
            ".ss-seasonal-actions{display:flex;gap:8px;justify-content:center;flex-wrap:wrap;}" +
            ".ss-seasonal-actions a{font-size:11px;font-weight:800;letter-spacing:1px;text-decoration:none;" +
            "color:#0b0b16;background:linear-gradient(90deg," + ev.accent + "," + ev.accent2 + ");" +
            "padding:8px 14px;border-radius:8px;}" +
            ".ss-seasonal-particles{position:fixed;inset:0;pointer-events:none;z-index:4;overflow:hidden;}" +
            ".ss-seasonal-particles i{position:absolute;top:-12px;border-radius:50%;display:block;" +
            "animation:ss-fall linear infinite;}" +
            "@keyframes ss-fall{to{transform:translateY(110vh) translateX(24px);}}" +
            "body.ss-event-" + ev.id + "::before{content:'';position:fixed;top:0;left:0;right:0;height:6px;z-index:50;" +
            "background:repeating-linear-gradient(90deg," + ev.accent + " 0 26px," + ev.accent2 + " 26px 52px,#ffd56a 52px 78px);}";
        document.head.appendChild(st);
    }

    function particles(ev) {
        if (document.querySelector(".ss-seasonal-particles")) return;
        var box = document.createElement("div");
        box.className = "ss-seasonal-particles";
        box.setAttribute("aria-hidden", "true");
        var n = ev.particle === "snow" ? 46 : ev.particle === "stars" ? 40 : 30;
        for (var i = 0; i < n; i++) {
            var flake = document.createElement("i");
            var size = 2 + Math.random() * 4;
            flake.style.left = Math.random() * 100 + "vw";
            flake.style.width = size + "px";
            flake.style.height = size + "px";
            flake.style.opacity = String(0.35 + Math.random() * 0.55);
            flake.style.background = ev.particle === "snow" ? "#ffffff"
                : ev.particle === "stars" ? (Math.random() < 0.6 ? "#ffd56a" : "#c4b5ff")
                : (Math.random() < 0.5 ? "#fb923c" : "#a78bfa");
            if (ev.particle === "stars") flake.style.boxShadow = "0 0 8px #ffd56a";
            flake.style.animationDuration = 6 + Math.random() * 8 + "s";
            flake.style.animationDelay = -Math.random() * 10 + "s";
            box.appendChild(flake);
        }
        document.body.appendChild(box);
    }

    function decorate() {
        var ev = activeEvent();
        if (!ev || !document.body) return null;
        document.body.classList.add("ss-event-" + ev.id);
        injectStyle(ev);
        particles(ev);
        var host = document.getElementById("seasonalBanner");
        if (!host) {
            host = document.createElement("div");
            host.id = "seasonalBanner";
            var main = document.querySelector("main") || document.body;
            main.insertBefore(host, main.firstChild);
        }
        var pre = rootPrefix();
        host.className = "ss-seasonal-banner";
        host.innerHTML =
            '<div class="ss-seasonal-title">' + ev.icon + " EVENTO DE " + ev.name + " " + ev.icon + "</div>" +
            '<div class="ss-seasonal-dates">' + ev.datesLabel.toUpperCase() + " · NAVE ESPECIAL: " + ev.shipName + "</div>" +
            '<p class="ss-seasonal-desc">' + ev.desc + "</p>" +
            '<div class="ss-seasonal-actions">' +
            '<a href="' + pre + 'html/hangar.html">' + (ev.freeSkins ? "🎁 EQUIPAR SKINS GRATIS" : "◈ VER NAVES Y SKINS") + "</a>" +
            '<a href="' + pre + 'html/rewards.html">' + (ev.freeSkins ? "◇ NAVE " + ev.shipName + " CON CÓDIGO" : "◇ CANJEAR CÓDIGO") + "</a>" +
            "</div>";
        return ev;
    }

    window.SpaceStrikeSeasonal = {
        events: EVENTS,
        active: activeEvent,
        activeAll: activeEvents,
        isActive: function (id) {
            return activeEvents().some(function (ev) { return ev.id === id; });
        },
        skinInActiveEvent: skinInActiveEvent,
        skinGiftFree: skinGiftFree,
        grantFreeSkins: grantFreeSkins,
        lastGranted: [],
        setOverride: function (v) {
            try {
                if (!v || v === "auto") localStorage.removeItem("ssSeasonalEventOverride");
                else localStorage.setItem("ssSeasonalEventOverride", String(v).toLowerCase());
            } catch (e) {}
        },
        decorate: decorate
    };

    /* Otorgar el regalo de inmediato al cargar (antes de que el hangar
     * dibuje las skins), no solo al pintar el banner. */
    window.SpaceStrikeSeasonal.lastGranted = grantFreeSkins();

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", decorate);
    } else {
        decorate();
    }
})();
