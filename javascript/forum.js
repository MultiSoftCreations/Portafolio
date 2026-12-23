/**
 * Foro interno por departamentos — MultiSoftCreations
 * Privacidad: solo se cargan datos de los departamentos del usuario.
 * Comunicación inter-departamento por etiquetas (@dept), no por persona.
 */
import {
  db,
  auth,
  collection,
  addDoc,
  getDocs,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  increment,
  query,
  orderBy,
  where,
  serverTimestamp,
  limit,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  isAdminEmail,
} from "./firebase.js";

const DEPTS = [
  { id: "codigo", label: "Código" },
  { id: "diseno", label: "Diseño" },
  { id: "marketing", label: "Marketing" },
  { id: "seguridad", label: "Seguridad" },
];

const TOPIC_TAGS = ["#bug", "#idea", "#aprobacion", "#urgente", "#reporte", "#decision"];

const STATE = {
  user: null,
  profile: null,
  isAdmin: false,
  myDepts: [],
  currentDept: null,
  currentTab: "inbox",
  currentThreadId: null,
  selectedTargetDepts: new Set(),
  selectedTopics: new Set(),
  adminSelectedDepts: new Set(),
};

// ---------- Helpers ----------
function $(id) {
  return document.getElementById(id);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function maskEmail(email) {
  if (!email || !email.includes("@")) return "—";
  const [local, domain] = email.split("@");
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${"*".repeat(Math.max(3, local.length - 2))}@${domain}`;
}

function formatDate(ts) {
  if (!ts) return "—";
  try {
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return "—";
  }
}

function deptLabel(id) {
  return DEPTS.find((d) => d.id === id)?.label || id;
}

function show(el) {
  if (el) el.classList.remove("hidden");
}
function hide(el) {
  if (el) el.classList.add("hidden");
}

function setStatus(el, msg, type) {
  if (!el) return;
  el.textContent = msg || "";
  el.className = "form-status " + (type || "");
  el.hidden = !msg;
}

// ---------- Auth & profile ----------
async function loadProfile(uid) {
  const ref = doc(db, "perfiles", uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    return { username: null, departments: [], rango: "usuario" };
  }
  const data = snap.data();
  return {
    username: data.username || null,
    departments: Array.isArray(data.departments) ? data.departments : [],
    rango: data.rango || "usuario",
    email: data.email || null,
  };
}

function computeMyDepts(profile, isAdmin) {
  if (isAdmin) return DEPTS.map((d) => d.id);
  return (profile.departments || []).filter((id) => DEPTS.some((d) => d.id === id));
}

// ---------- UI: gate ----------
function showGate(which) {
  hide($("gate-loading"));
  hide($("gate-nologin"));
  hide($("gate-nodept"));
  hide($("foro-app"));
  if (which === "loading") show($("gate-loading"));
  else if (which === "nologin") show($("gate-nologin"));
  else if (which === "nodept") show($("gate-nodept"));
  else if (which === "app") {
    hide($("foro-gate"));
    show($("foro-app"));
  }
}

// ---------- Sidebar departments ----------
function renderDeptList() {
  const list = $("dept-list");
  if (!list) return;
  list.innerHTML = "";
  STATE.myDepts.forEach((id) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "dept-btn" + (STATE.currentDept === id ? " is-active" : "");
    btn.dataset.dept = id;
    btn.innerHTML = `<span>${escapeHtml(deptLabel(id))}</span><span class="badge-unread hidden" data-unread="${id}">0</span>`;
    btn.addEventListener("click", () => selectDept(id));
    list.appendChild(btn);
  });
}

function selectDept(id) {
  STATE.currentDept = id;
  STATE.currentThreadId = null;
  STATE.currentTab = "inbox";
  renderDeptList();
  $("current-dept-title").textContent = deptLabel(id);
  document.querySelectorAll(".foro-tab").forEach((t) => {
    t.classList.toggle("is-active", t.dataset.tab === "inbox");
  });
  showListView();
  loadCurrentView();
  if (STATE.isAdmin) show($("admin-dept-section"));
  else hide($("admin-dept-section"));
}

// ---------- Tabs ----------
function setupTabs() {
  document.querySelectorAll(".foro-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      STATE.currentTab = tab.dataset.tab;
      document.querySelectorAll(".foro-tab").forEach((t) => t.classList.toggle("is-active", t === tab));
      showListView();
      loadCurrentView();
    });
  });
}

function showListView() {
  show($("view-list"));
  hide($("view-thread"));
  hide($("view-new"));
  if (STATE.currentTab === "members") {
    hide($("thread-list"));
    show($("members-panel"));
  } else {
    show($("thread-list"));
    hide($("members-panel"));
  }
}

// ---------- Threads ----------
async function loadCurrentView() {
  if (!STATE.currentDept) return;
  if (STATE.currentTab === "members") {
    await loadMembers();
    return;
  }
  await loadThreads();
}

async function loadThreads() {
  const list = $("thread-list");
  if (!list) return;
  list.innerHTML = "<p class='foro-loading'>Cargando hilos…</p>";

  try {
    const dept = STATE.currentDept;
    let threads = [];

    // Hilos donde este dept es origen o destino
    // Sin orderBy del servidor: así no se necesita índice compuesto.
    // El orden por actividad se hace abajo, en el cliente.
    const qOrigin = query(
      collection(db, "forum_threads"),
      where("originDept", "==", dept),
      limit(100)
    );
    const qTarget = query(
      collection(db, "forum_threads"),
      where("targetDepts", "array-contains", dept),
      limit(100)
    );

    const [snapO, snapT] = await Promise.all([getDocs(qOrigin), getDocs(qTarget)]);
    const map = new Map();
    snapO.forEach((s) => map.set(s.id, { id: s.id, ...s.data() }));
    snapT.forEach((s) => map.set(s.id, { id: s.id, ...s.data() }));

    threads = Array.from(map.values()).sort((a, b) => {
      const ta = a.lastActivity?.toMillis?.() || 0;
      const tb = b.lastActivity?.toMillis?.() || 0;
      return tb - ta;
    });

    // Filtrar por pestaña
    if (STATE.currentTab === "inbox") {
      // Bandeja: mensajes que OTROS depts enviaron a este (target contiene mi dept y origin != mi dept)
      threads = threads.filter((t) => t.originDept !== dept && (t.targetDepts || []).includes(dept));
    } else {
      // Internos: origin == mi dept (aunque también tengan targets)
      threads = threads.filter((t) => t.originDept === dept);
    }

    if (threads.length === 0) {
      list.innerHTML = `<p class="foro-empty">${
        STATE.currentTab === "inbox"
          ? "No hay mensajes en la bandeja de entrada."
          : "No hay hilos internos todavía. Crea el primero."
      }</p>`;
      return;
    }

    list.innerHTML = "";
    threads.forEach((t) => list.appendChild(renderThreadCard(t)));
  } catch (err) {
    console.error(err);
    list.innerHTML =
      "<p class='foro-empty'>No se pudieron cargar los hilos. Revisa permisos y reglas de la base.</p>";
  }
}

function renderThreadCard(t) {
  const card = document.createElement("article");
  card.className = "thread-card";
  card.dataset.id = t.id;

  const status = t.status || "abierto";
  const targets = (t.targetDepts || []).map((d) => deptLabel(d)).join(", ");
  const tags = (t.tags || []).map((tg) => `<span class="badge-tag">${escapeHtml(tg)}</span>`).join(" ");

  let originInfo = "";
  if (t.originDept !== STATE.currentDept) {
    originInfo = `<span class="badge-tag dept">Viene de: ${escapeHtml(deptLabel(t.originDept))}</span>`;
  }

  card.innerHTML = `
    <div class="thread-card-top">
      <span class="thread-title">${escapeHtml(t.title || "Sin título")}</span>
      <span class="badge-status ${escapeHtml(status)}">${escapeHtml(status.replace("_", " "))}</span>
    </div>
    <div class="thread-meta">
      ${originInfo}
      ${targets ? `<span>→ ${escapeHtml(targets)}</span>` : ""}
      <span>${formatDate(t.lastActivity || t.createdAt)}</span>
      ${tags}
    </div>
  `;

  card.addEventListener("click", () => openThread(t.id));
  return card;
}

// ---------- Open thread & messages ----------
async function openThread(threadId) {
  STATE.currentThreadId = threadId;
  hide($("view-list"));
  hide($("view-new"));
  show($("view-thread"));

  const header = $("thread-header");
  const msgList = $("messages-list");
  header.innerHTML = "<p class='foro-loading'>Cargando…</p>";
  msgList.innerHTML = "";

  try {
    const tRef = doc(db, "forum_threads", threadId);
    const tSnap = await getDoc(tRef);
    if (!tSnap.exists()) {
      header.innerHTML = "<p>Hilo no encontrado.</p>";
      return;
    }
    const t = { id: tSnap.id, ...tSnap.data() };

    // Seguridad cliente: solo si mi dept está involucrado o soy admin
    const involved =
      STATE.isAdmin ||
      t.originDept === STATE.currentDept ||
      (t.targetDepts || []).includes(STATE.currentDept);
    if (!involved) {
      header.innerHTML = "<p>No tienes acceso a este hilo.</p>";
      return;
    }

    const canChangeStatus =
      STATE.isAdmin ||
      t.createdBy === STATE.user.uid ||
      (t.targetDepts || []).includes(STATE.currentDept);

    header.innerHTML = `
      <h2>${escapeHtml(t.title)}</h2>
      <div class="thread-meta">
        <span class="badge-status ${escapeHtml(t.status || "abierto")}">${escapeHtml((t.status || "abierto").replace("_", " "))}</span>
        <span>Origen: ${escapeHtml(deptLabel(t.originDept))}</span>
        ${(t.targetDepts || []).length ? `<span>→ ${(t.targetDepts || []).map(deptLabel).map(escapeHtml).join(", ")}</span>` : ""}
        <span>${formatDate(t.createdAt)}</span>
      </div>
    `;

    $("status-select").value = t.status || "abierto";
    $("status-select").disabled = !canChangeStatus || t.status === "cerrado";
    $("reply-form").querySelector("textarea").disabled = t.status === "cerrado";
    $("reply-form").querySelector('button[type="submit"]').disabled = t.status === "cerrado";

    // Mensajes
    const mq = query(
      collection(db, "forum_threads", threadId, "messages"),
      orderBy("createdAt", "asc"),
      limit(200)
    );
    const mSnap = await getDocs(mq);
    msgList.innerHTML = "";
    if (mSnap.empty) {
      msgList.innerHTML = "<p class='foro-empty'>Sin mensajes todavía.</p>";
    } else {
      mSnap.forEach((ms) => {
        msgList.appendChild(renderMessage(ms.id, ms.data(), t));
      });
    }

    // Marcar lectura (best-effort)
    try {
      await setDoc(
        doc(db, "perfiles", STATE.user.uid, "forum_reads", threadId),
        { lastReadAt: serverTimestamp() },
        { merge: true }
      );
    } catch (_) {}
    refreshUnreadBadges();
  } catch (err) {
    console.error(err);
    header.innerHTML = "<p>Error al cargar el hilo.</p>";
  }
}

function renderMessage(id, data, thread) {
  const el = document.createElement("article");
  el.className = "message-item" + (data.authorUid === STATE.user.uid ? " is-own" : "");

  // Visibilidad del autor:
  // - Si soy del mismo dept de origen o admin → veo username
  // - Si es inter-dept y no soy admin ni del origen → solo veo el departamento de origen
  const sameDeptAsAuthor = data.authorDept === STATE.currentDept;
  const showPerson =
    STATE.isAdmin || data.authorUid === STATE.user.uid || sameDeptAsAuthor;

  let authorHtml;
  if (showPerson && data.authorUsername) {
    authorHtml = `<span class="message-author">@${escapeHtml(data.authorUsername)}</span>`;
  } else {
    authorHtml = `<span class="message-author dept-only">${escapeHtml(deptLabel(data.authorDept || thread.originDept))}</span>`;
  }

  el.innerHTML = `
    <div class="message-head">
      ${authorHtml}
      <span class="message-time">${formatDate(data.createdAt)}</span>
    </div>
    <div class="message-body">${escapeHtml(data.text)}</div>
  `;
  return el;
}

// ---------- New thread ----------
function openNewThread() {
  STATE.selectedTargetDepts.clear();
  STATE.selectedTopics.clear();
  hide($("view-list"));
  hide($("view-thread"));
  show($("view-new"));
  renderDeptChips();
  renderTopicChips();
  $("new-thread-form").reset();
}

function renderDeptChips() {
  const box = $("dept-chips");
  if (!box) return;
  box.innerHTML = "";
  DEPTS.filter((d) => d.id !== STATE.currentDept).forEach((d) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tag-chip dept-chip" + (STATE.selectedTargetDepts.has(d.id) ? " is-selected" : "");
    chip.textContent = "@" + d.label.toLowerCase();
    chip.addEventListener("click", () => {
      if (STATE.selectedTargetDepts.has(d.id)) STATE.selectedTargetDepts.delete(d.id);
      else STATE.selectedTargetDepts.add(d.id);
      renderDeptChips();
    });
    box.appendChild(chip);
  });
}

function renderTopicChips() {
  const box = $("topic-chips");
  if (!box) return;
  box.innerHTML = "";
  TOPIC_TAGS.forEach((tg) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tag-chip" + (STATE.selectedTopics.has(tg) ? " is-selected" : "");
    chip.textContent = tg;
    chip.addEventListener("click", () => {
      if (STATE.selectedTopics.has(tg)) STATE.selectedTopics.delete(tg);
      else STATE.selectedTopics.add(tg);
      renderTopicChips();
    });
    box.appendChild(chip);
  });
}

async function submitNewThread(e) {
  e.preventDefault();
  const form = e.target;
  const title = form.title.value.trim();
  const body = form.body.value.trim();
  if (!title || !body || !STATE.currentDept || !STATE.user) return;

  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;

  try {
    const targetDepts = Array.from(STATE.selectedTargetDepts);
    const tags = Array.from(STATE.selectedTopics);

    const threadRef = await addDoc(collection(db, "forum_threads"), {
      title,
      originDept: STATE.currentDept,
      targetDepts,
      tags,
      status: "abierto",
      createdBy: STATE.user.uid,
      createdAt: serverTimestamp(),
      lastActivity: serverTimestamp(),
      messageCount: 1,
    });

    await addDoc(collection(db, "forum_threads", threadRef.id, "messages"), {
      text: body,
      authorUid: STATE.user.uid,
      authorUsername: STATE.profile.username || "usuario",
      authorDept: STATE.currentDept,
      createdAt: serverTimestamp(),
    });

    openThread(threadRef.id);
  } catch (err) {
    console.error(err);
    alert("No se pudo crear el hilo. Revisa permisos.");
  } finally {
    btn.disabled = false;
  }
}

// ---------- Reply ----------
async function submitReply(e) {
  e.preventDefault();
  const form = e.target;
  const text = form.text.value.trim();
  if (!text || !STATE.currentThreadId || !STATE.user) return;

  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;

  try {
    await addDoc(collection(db, "forum_threads", STATE.currentThreadId, "messages"), {
      text,
      authorUid: STATE.user.uid,
      authorUsername: STATE.profile.username || "usuario",
      authorDept: STATE.currentDept,
      createdAt: serverTimestamp(),
    });

    await updateDoc(doc(db, "forum_threads", STATE.currentThreadId), {
      lastActivity: serverTimestamp(),
      messageCount: increment(1),
    });

    form.reset();
    openThread(STATE.currentThreadId);
  } catch (err) {
    console.error(err);
    alert("No se pudo enviar la respuesta.");
  } finally {
    btn.disabled = false;
  }
}

// ---------- Status change ----------
async function onStatusChange() {
  const sel = $("status-select");
  if (!sel || !STATE.currentThreadId) return;
  const newStatus = sel.value;
  try {
    await updateDoc(doc(db, "forum_threads", STATE.currentThreadId), {
      status: newStatus,
      lastActivity: serverTimestamp(),
    });
    openThread(STATE.currentThreadId);
  } catch (err) {
    console.error(err);
    alert("No se pudo cambiar el estado.");
  }
}

// ---------- Members (solo del dept actual) ----------
async function loadMembers() {
  const list = $("members-list");
  if (!list) return;
  list.innerHTML = "<p class='foro-loading'>Cargando miembros…</p>";

  try {
    // Miembros desde dept_members: colección separada legible solo
    // por ese departamento y el admin. Perfiles no se abre a nadie.
    const q = query(
      collection(db, "dept_members"),
      where("dept", "==", STATE.currentDept),
      limit(50)
    );
    const snap = await getDocs(q);
    if (snap.empty) {
      list.innerHTML = "<p class='foro-empty'>Ningún miembro asignado todavía.</p>";
      return;
    }
    list.innerHTML = "";
    snap.forEach((s) => {
      const d = s.data();
      const item = document.createElement("div");
      item.className = "member-item";
      item.innerHTML = `
        <span class="uname">@${escapeHtml(d.username || "usuario")}</span>
      `;
      list.appendChild(item);
    });
  } catch (err) {
    console.error(err);
    list.innerHTML =
      "<p class='foro-empty'>No se pudo cargar la lista de miembros (permisos).</p>";
  }
}


// ---------- dept_members (lista de miembros por departamento) ----------
async function syncOwnDeptMembers() {
  // Cada quien registra su propia ficha solo en sus departamentos.
  // El admin no se registra en todos: solo en los de su perfil.
  const own = (STATE.profile.departments || []).filter((id) =>
    DEPTS.some((d) => d.id === id)
  );
  await Promise.all(
    own.map((dept) =>
      setDoc(
        doc(db, "dept_members", `${dept}_${STATE.user.uid}`),
        { dept, uid: STATE.user.uid, username: STATE.profile.username || "usuario" },
        { merge: true }
      ).catch(() => {})
    )
  );
}

async function syncDeptMembersFor(uid, username, depts) {
  await Promise.all(
    DEPTS.map(async (d) => {
      const ref = doc(db, "dept_members", `${d.id}_${uid}`);
      if (depts.includes(d.id)) {
        await setDoc(ref, { dept: d.id, uid, username: username || "usuario" }, { merge: true });
      } else {
        await deleteDoc(ref).catch(() => {});
      }
    })
  );
}

// ---------- Contadores de no leídos ----------
async function refreshUnreadBadges() {
  try {
    const readsSnap = await getDocs(
      collection(db, "perfiles", STATE.user.uid, "forum_reads")
    );
    const lastRead = new Map();
    readsSnap.forEach((r) => {
      lastRead.set(r.id, r.data().lastReadAt?.toMillis?.() || 0);
    });

    for (const dept of STATE.myDepts) {
      const snap = await getDocs(
        query(
          collection(db, "forum_threads"),
          where("targetDepts", "array-contains", dept),
          limit(100)
        )
      );
      let count = 0;
      snap.forEach((t) => {
        const d = t.data();
        if (d.originDept === dept) return;
        if (d.createdBy === STATE.user.uid) return;
        const activity = d.lastActivity?.toMillis?.() || 0;
        if (activity > (lastRead.get(t.id) || 0)) count += 1;
      });
      const badge = document.querySelector(`[data-unread="${dept}"]`);
      if (badge) {
        badge.textContent = String(count);
        badge.classList.toggle("hidden", count === 0);
      }
      if (dept === STATE.currentDept) {
        const inboxBadge = $("inbox-unread");
        if (inboxBadge) {
          inboxBadge.textContent = String(count);
          inboxBadge.classList.toggle("hidden", count === 0);
        }
      }
    }
  } catch (err) {
    console.error(err);
  }
}

// ---------- Admin: assign departments ----------
function renderAdminDeptChips() {
  const box = $("admin-dept-chips");
  if (!box) return;
  box.innerHTML = "";
  DEPTS.forEach((d) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "tag-chip dept-chip" + (STATE.adminSelectedDepts.has(d.id) ? " is-selected" : "");
    chip.textContent = d.label;
    chip.addEventListener("click", () => {
      if (STATE.adminSelectedDepts.has(d.id)) STATE.adminSelectedDepts.delete(d.id);
      else STATE.adminSelectedDepts.add(d.id);
      renderAdminDeptChips();
    });
    box.appendChild(chip);
  });
}

async function submitAssign(e) {
  e.preventDefault();
  if (!STATE.isAdmin) return;
  const form = e.target;
  const username = String(form.username.value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "");
  const statusEl = $("admin-assign-status");

  if (!username || username.length < 3) {
    setStatus(statusEl, "Usuario inválido.", "error");
    return;
  }

  setStatus(statusEl, "Buscando…", "");
  try {
    const unameRef = doc(db, "usernames", username);
    const unameSnap = await getDoc(unameRef);
    if (!unameSnap.exists()) {
      setStatus(statusEl, "No existe ese nombre de usuario.", "error");
      return;
    }
    const uid = unameSnap.data().uid;
    if (!uid) {
      setStatus(statusEl, "Usuario sin uid asociado.", "error");
      return;
    }

    const depts = Array.from(STATE.adminSelectedDepts);
    await updateDoc(doc(db, "perfiles", uid), {
      departments: depts,
    });
    await syncDeptMembersFor(uid, username, depts);

    setStatus(statusEl, `Asignado: @${username} → ${depts.map(deptLabel).join(", ") || "(ninguno)"}`, "ok");
    STATE.adminSelectedDepts.clear();
    renderAdminDeptChips();
    form.reset();
  } catch (err) {
    console.error(err);
    setStatus(statusEl, "Error al guardar. Revisa reglas de Firestore.", "error");
  }
}

// ---------- Login form ----------
function setupLogin() {
  const form = $("foro-login-form");
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const status = $("foro-login-status");
    setStatus(status, "Verificando…", "");
    const email = form.email.value.trim();
    const password = form.password.value;
    const passInput = form.querySelector('input[type="password"]');
    try {
      await new Promise((r) => setTimeout(r, 800));
      await signInWithEmailAndPassword(auth, email, password);
      if (passInput) passInput.value = "";
      setStatus(status, "", "");
    } catch (err) {
      console.error(err);
      if (passInput) passInput.value = "";
      setStatus(status, "No se pudo iniciar sesión.", "error");
    }
  });
}

// ---------- Init ----------
function setupEvents() {
  setupTabs();
  setupLogin();

  $("btn-new-thread")?.addEventListener("click", openNewThread);
  $("btn-back-list")?.addEventListener("click", () => {
    STATE.currentThreadId = null;
    showListView();
    loadCurrentView();
  });
  $("btn-back-from-new")?.addEventListener("click", () => {
    showListView();
    loadCurrentView();
  });
  $("new-thread-form")?.addEventListener("submit", submitNewThread);
  $("reply-form")?.addEventListener("submit", submitReply);
  $("status-select")?.addEventListener("change", onStatusChange);
  $("foro-logout")?.addEventListener("click", () => signOut(auth));
  $("admin-assign-form")?.addEventListener("submit", submitAssign);

  renderAdminDeptChips();
}

onAuthStateChanged(auth, async (user) => {
  showGate("loading");
  if (!user) {
    STATE.user = null;
    STATE.profile = null;
    STATE.isAdmin = false;
    STATE.myDepts = [];
    showGate("nologin");
    return;
  }

  try {
    STATE.user = user;
    STATE.isAdmin = isAdminEmail(user.email);
    STATE.profile = await loadProfile(user.uid);
    // Asegurar email en perfil para enmascarar
    if (!STATE.profile.email) STATE.profile.email = user.email;

    STATE.myDepts = computeMyDepts(STATE.profile, STATE.isAdmin);

    if (STATE.myDepts.length === 0) {
      showGate("nodept");
      return;
    }

    // UI
    $("sidebar-uname").textContent = STATE.profile.username
      ? `@${STATE.profile.username}`
      : maskEmail(user.email);

    showGate("app");
    renderDeptList();
    await syncOwnDeptMembers();
    selectDept(STATE.myDepts[0]);
    refreshUnreadBadges();
  } catch (err) {
    console.error(err);
    showGate("nologin");
  }
});

setupEvents();
