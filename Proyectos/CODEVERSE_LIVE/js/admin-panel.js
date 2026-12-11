// CODEVERSE — Panel de administración
// MultiSoftCreations

import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  collection,
  query,
  where,
  getDocs,
  limit,
  serverTimestamp,
  deleteDoc
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";
import { db } from "./firebase-config.js";
import {
  onUserChanged,
  isAdmin,
  logout,
  generateAICode,
  listAICodes,
  getCurrentUser
} from "./auth.js";
import { defaultSiteAccess, clearSiteAccessCache } from "./site-access.js";

function $(id) {
  return document.getElementById(id);
}

function setStatus(msg, ok) {
  const el = $("admin-status");
  if (!el) return;
  el.textContent = msg || "";
  el.className = "admin-status" + (ok === true ? " is-ok" : ok === false ? " is-bad" : "");
}


const COURSE_LESSON_COUNTS = {
  html: 100, css: 100, js: 100, python: 100,
  "html-int": 100, "css-int": 100, "js-int": 100, "python-int": 100
};

const COURSE_FOLDER = {
  html: "HTML", css: "CSS", js: "JS", python: "Python",
  "html-int": "HTML2", "css-int": "CSS2", "js-int": "JS2", "python-int": "Python2"
};

window.__lockedLessons = {};
window.__lessonIdCache = {};

async function fetchLessonIds(courseId) {
  if (window.__lessonIdCache[courseId]) return window.__lessonIdCache[courseId];
  const folder = COURSE_FOLDER[courseId] || courseId;
  const url = `Cursos/${folder}/course.json?t=${Date.now()}`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error("No se pudo cargar " + courseId);
  const data = await res.json();
  const ids = (data.lessons || []).map((l) => l.id);
  window.__lessonIdCache[courseId] = ids;
  return ids;
}

function fillLessonNumbers() {
  const courseId = $("f-lesson-course")?.value || "html";
  const sel = $("f-lesson-num");
  if (!sel) return;
  const n = COURSE_LESSON_COUNTS[courseId] || 100;
  sel.innerHTML = "";
  for (let i = 1; i <= n; i++) {
    const opt = document.createElement("option");
    opt.value = String(i);
    opt.textContent = "Lección " + i;
    sel.appendChild(opt);
  }
}

function renderLockedLessons() {
  const box = $("locked-lessons-list");
  if (!box) return;
  const data = window.__lockedLessons || {};
  const rows = [];
  for (const [cid, list] of Object.entries(data)) {
    if (!Array.isArray(list)) continue;
    list.forEach((lid) => {
      rows.push(`<div class="admin-row">
        <span class="mono">${cid} · ${lid}</span>
        <button type="button" class="btn btn--sm btn--ghost" data-unlock="${cid}::${lid}">Quitar</button>
      </div>`);
    });
  }
  box.innerHTML = rows.length ? rows.join("") : "<p class='muted small'>Ninguna lección bloqueada individualmente.</p>";
  box.querySelectorAll("[data-unlock]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [cid, lid] = btn.getAttribute("data-unlock").split("::");
      if (!window.__lockedLessons[cid]) return;
      window.__lockedLessons[cid] = window.__lockedLessons[cid].filter((x) => x !== lid);
      if (!window.__lockedLessons[cid].length) delete window.__lockedLessons[cid];
      $("f-lockedLessons").value = JSON.stringify(window.__lockedLessons);
      renderLockedLessons();
    });
  });
}

async function addLockedLesson() {
  const courseId = $("f-lesson-course").value;
  const num = Number($("f-lesson-num").value) || 1;
  const ids = await fetchLessonIds(courseId);
  const lessonId = ids[num - 1];
  if (!lessonId) throw new Error("Lección fuera de rango");
  if (!window.__lockedLessons[courseId]) window.__lockedLessons[courseId] = [];
  if (!window.__lockedLessons[courseId].includes(lessonId)) {
    window.__lockedLessons[courseId].push(lessonId);
  }
  $("f-lockedLessons").value = JSON.stringify(window.__lockedLessons);
  renderLockedLessons();
  setStatus(`Bloqueo añadido: ${courseId} · #${num} (${lessonId})`, true);
}


function accordionBind() {
  document.querySelectorAll("[data-acc-btn]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-acc-btn");
      const panel = document.querySelector(`[data-acc-panel="${id}"]`);
      const open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", open ? "false" : "true");
      if (panel) panel.hidden = open;
    });
  });
}

async function loadAccessForm() {
  const snap = await getDoc(doc(db, "config", "siteAccess"));
  const data = snap.exists() ? { ...defaultSiteAccess(), ...snap.data() } : defaultSiteAccess();
  $("f-globalLock").checked = !!data.globalLock;
  $("f-globalMessage").value = data.globalMessage || "";
  $("f-lockCourses").checked = !!data.lockCourses;
  $("f-lockCoursesMessage").value = data.lockCoursesMessage || "";
  const lockedSet = new Set((data.lockedCourseIds || []).map((x) => String(x).toLowerCase()));
  document.querySelectorAll("#f-lockedCourseIds input[type=checkbox]").forEach((cb) => {
    cb.checked = lockedSet.has(cb.value);
  });
  window.__lockedLessons = data.lockedLessons && typeof data.lockedLessons === "object" ? data.lockedLessons : {};
  $("f-lockedLessons").value = JSON.stringify(window.__lockedLessons);
  if (typeof renderLockedLessons === "function") renderLockedLessons();
  if (typeof fillLessonNumbers === "function") fillLessonNumbers();
  $("f-lockMiniEditor").checked = !!data.lockMiniEditor;
  $("f-lockLiveEditor").checked = !!data.lockLiveEditor;
  $("f-editorsMessage").value = data.editorsMessage || "";
  $("access-meta").textContent = data.updatedBy
    ? `Último cambio: ${data.updatedBy}${data.updatedAt?.toDate ? " · " + data.updatedAt.toDate().toLocaleString() : ""}`
    : "Aún no hay configuración guardada (se usarán valores por defecto).";
}

async function saveAccessForm() {
  const user = getCurrentUser();
  if (!user || !isAdmin(user)) throw new Error("No admin");

  const lockedLessons = window.__lockedLessons && typeof window.__lockedLessons === "object"
    ? window.__lockedLessons
    : {};

  const lockedCourseIds = Array.from(document.querySelectorAll("#f-lockedCourseIds input[type=checkbox]:checked"))
    .map((cb) => cb.value.trim().toLowerCase())
    .filter(Boolean);

  const payload = {
    globalLock: !!$("f-globalLock").checked,
    globalMessage: $("f-globalMessage").value.trim(),
    lockCourses: !!$("f-lockCourses").checked,
    lockCoursesMessage: $("f-lockCoursesMessage").value.trim(),
    lockedCourseIds,
    lockedLessons,
    lockMiniEditor: !!$("f-lockMiniEditor").checked,
    lockLiveEditor: !!$("f-lockLiveEditor").checked,
    editorsMessage: $("f-editorsMessage").value.trim(),
    updatedAt: serverTimestamp(),
    updatedBy: user.email || user.uid
  };

  await setDoc(doc(db, "config", "siteAccess"), payload, { merge: true });
  clearSiteAccessCache();
  await loadAccessForm();
}

async function refreshCodes() {
  const list = $("ai-codes-list");
  list.innerHTML = "<p class='muted'>Cargando…</p>";
  try {
    const codes = await listAICodes(30);
    if (!codes.length) {
      list.innerHTML = "<p class='muted'>No hay códigos todavía.</p>";
      return;
    }
    list.innerHTML = codes
      .map((c) => {
        const exp = c.expiresAt?.toDate ? c.expiresAt.toDate().toLocaleString() : "—";
        const used = c.used ? "Usado" : "Disponible";
        return `<div class="admin-row">
          <div>
            <strong class="mono">${c.code || c.id}</strong>
            <span class="muted"> · ${c.label || "IA"} · ${used}</span>
            <div class="muted small">Expira: ${exp}</div>
          </div>
          <button type="button" class="btn btn--sm btn--ghost" data-del-code="${c.id}">Eliminar</button>
        </div>`;
      })
      .join("");
  } catch (err) {
    list.innerHTML = `<p class="is-bad">${err.message}</p>`;
  }
}

async function createCode() {
  const label = $("ai-label").value.trim() || "IA";
  const hours = Number($("ai-hours").value) || 72;
  const result = await generateAICode(label, hours);
  $("ai-last-code").textContent = `Código creado: ${result.code}`;
  await refreshCodes();
}

async function findUser() {
  const email = ($("user-email").value || "").trim().toLowerCase();
  if (!email) throw new Error("Escribe un correo");
  const q = query(collection(db, "users"), where("email", "==", email), limit(5));
  const snap = await getDocs(q);
  const box = $("user-result");
  if (snap.empty) {
    box.innerHTML = "<p class='muted'>No se encontró usuario con ese correo (debe haber iniciado sesión al menos una vez).</p>";
    return;
  }
  box.innerHTML = snap.docs
    .map((d) => {
      const u = d.data();
      return `<div class="admin-row" data-uid="${d.id}">
        <div>
          <strong>${u.email || d.id}</strong>
          <div class="muted small">uid: ${d.id}</div>
          <div class="muted small">Estado: <span class="mono">${u.status || "active"}</span></div>
          <div class="muted small">Motivo: ${u.blockReason || "—"}</div>
        </div>
        <div class="admin-row__actions">
          <button type="button" class="btn btn--sm btn--ghost" data-user-status="active" data-uid="${d.id}">Activar</button>
          <button type="button" class="btn btn--sm btn--ghost" data-user-status="suspended" data-uid="${d.id}">Suspender</button>
          <button type="button" class="btn btn--sm btn--ghost" data-user-status="banned" data-uid="${d.id}">Bloquear</button>
        </div>
      </div>`;
    })
    .join("");
}

async function setUserStatus(uid, status) {
  const reason = ($("user-reason").value || "").trim();
  await updateDoc(doc(db, "users", uid), {
    status,
    blockReason: reason || null,
    statusUpdatedAt: serverTimestamp(),
    statusUpdatedBy: getCurrentUser()?.email || null
  });
  setStatus(`Usuario ${uid.slice(0, 6)}… → ${status}`, true);
  await findUser();
}

function showApp(user) {
  $("admin-gate").hidden = true;
  $("admin-app").hidden = false;
  $("admin-user").textContent = user.email || user.uid;
  loadAccessForm().catch((e) => setStatus(e.message, false));
  refreshCodes().catch(() => {});
}

function showGate(msg) {
  $("admin-gate").hidden = false;
  $("admin-app").hidden = true;
  $("admin-gate-msg").textContent = msg || "Solo administradores.";
}

function bind() {
  accordionBind();

  $("f-lesson-course")?.addEventListener("change", () => fillLessonNumbers());
  $("btn-add-locked-lesson")?.addEventListener("click", async () => {
    try { await addLockedLesson(); } catch (e) { setStatus(e.message || "Error", false); }
  });
  $("btn-save-access")?.addEventListener("click", async () => {
    try {
      setStatus("Guardando…");
      await saveAccessForm();
      setStatus("Configuración de acceso guardada en la nube.", true);
    } catch (err) {
      setStatus(err.message || "Error al guardar", false);
    }
  });

  $("btn-reload-access")?.addEventListener("click", () => {
    loadAccessForm().then(() => setStatus("Recargado.", true)).catch((e) => setStatus(e.message, false));
  });

  $("btn-ai-create")?.addEventListener("click", async () => {
    try {
      setStatus("Generando código…");
      await createCode();
      setStatus("Código IA creado.", true);
    } catch (err) {
      setStatus(err.message, false);
    }
  });

  $("btn-ai-refresh")?.addEventListener("click", () => refreshCodes());

  $("ai-codes-list")?.addEventListener("click", async (e) => {
    const id = e.target.getAttribute("data-del-code");
    if (!id) return;
    if (!confirm("¿Eliminar este código?")) return;
    try {
      await deleteDoc(doc(db, "ai_access_codes", id));
      await refreshCodes();
      setStatus("Código eliminado.", true);
    } catch (err) {
      setStatus(err.message, false);
    }
  });

  $("btn-user-find")?.addEventListener("click", async () => {
    try {
      await findUser();
    } catch (err) {
      setStatus(err.message, false);
    }
  });

  $("user-result")?.addEventListener("click", async (e) => {
    const status = e.target.getAttribute("data-user-status");
    const uid = e.target.getAttribute("data-uid");
    if (!status || !uid) return;
    try {
      await setUserStatus(uid, status);
    } catch (err) {
      setStatus(err.message, false);
    }
  });

  $("btn-admin-logout")?.addEventListener("click", async () => {
    await logout();
    window.location.href = "login.html?redirect=admin.html";
  });
}

onUserChanged((user) => {
  if (!user) {
    window.location.replace("login.html?redirect=admin.html");
    return;
  }
  if (!isAdmin(user)) {
    showGate("Tu cuenta no tiene permisos de administrador.");
    return;
  }
  showApp(user);
});

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bind);
} else {
  bind();
}
