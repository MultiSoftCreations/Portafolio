/**
 * Panel admin — solicitudes + asignación de rangos
 */
import {
  db,
  auth,
  collection,
  getDocs,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  arrayUnion,
  increment,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  isAdminEmail,
  RANGOS,
  rangoLabel,
} from "./firebase.js?v=20261230-1";

const loginView = document.getElementById("login-view");
const panelView = document.getElementById("panel-view");
const loginForm = document.getElementById("login-form");
const loginStatus = document.getElementById("login-status");
const listEl = document.getElementById("solicitudes-list");
const ranksEl = document.getElementById("ranks-list");
const logoutBtn = document.getElementById("logout-btn");

function showLogin() {
  if (loginView) loginView.hidden = false;
  if (panelView) panelView.hidden = true;
  if (logoutBtn) logoutBtn.hidden = true;
}

function showPanel() {
  if (loginView) loginView.hidden = true;
  if (panelView) panelView.hidden = false;
  if (logoutBtn) logoutBtn.hidden = false;
  loadSolicitudes();
  loadRanks();
}

function setLoginStatus(msg, isError) {
  if (!loginStatus) return;
  loginStatus.textContent = msg || "";
  loginStatus.className = "form-status " + (isError ? "error" : "ok");
  loginStatus.hidden = !msg;
}

if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    setLoginStatus("Verificando…");
    const email = loginForm.email.value.trim();
    const password = loginForm.password.value;
    const passInput = loginForm.querySelector('input[type="password"]');
    try {
      // Anti fuerza bruta básica + no dejar la contraseña en el DOM tras el intento
      await new Promise((r) => setTimeout(r, 1000));
      const cred = await signInWithEmailAndPassword(auth, email, password);
      if (passInput) passInput.value = "";
      if (!isAdminEmail(cred.user.email)) {
        await signOut(auth);
        setLoginStatus(
          "Esta cuenta no tiene permiso de administrador.",
          true
        );
      } else {
        setLoginStatus("");
      }
    } catch (err) {
      console.error(err);
      if (passInput) passInput.value = "";
      setLoginStatus("No se pudo iniciar sesión. Revisa correo y contraseña.", true);
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener("click", () => signOut(auth));
}

onAuthStateChanged(auth, (user) => {
  if (user && isAdminEmail(user.email)) showPanel();
  else {
    if (user && !isAdminEmail(user.email)) {
      signOut(auth);
    }
    showLogin();
  }
});

function formatDate(ts) {
  if (!ts) return "—";
  try {
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return "—";
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function loadSolicitudes() {
  if (!listEl) return;
  listEl.innerHTML = "<p class='loading-msg'>Cargando…</p>";
  try {
    const q = query(collection(db, "solicitudes"), orderBy("createdAt", "desc"));
    const snap = await getDocs(q);
    if (snap.empty) {
      listEl.innerHTML = "<p class='empty-msg'>No hay solicitudes todavía.</p>";
      return;
    }
    listEl.innerHTML = "";
    snap.forEach((docSnap) => {
      listEl.appendChild(renderCard(docSnap.id, docSnap.data()));
    });
  } catch (err) {
    console.error(err);
    listEl.innerHTML =
      "<p class='empty-msg'>Error al cargar. No se pudieron cargar los datos. Comprueba la sesión y las reglas de seguridad.</p>";
  }
}

function renderCard(id, data) {
  const card = document.createElement("article");
  card.className = "admin-card" + (data.leido ? " is-read" : "");
  const respuestas = Array.isArray(data.respuestas) ? data.respuestas : [];

  card.innerHTML = `
    <div class="admin-card-head">
      <div>
        <strong>${escapeHtml(data.nombre || "Sin nombre")}</strong>
        <span class="admin-meta">${formatDate(data.createdAt)}</span>
      </div>
      <div class="admin-badges">
        ${data.leido ? '<span class="badge badge-status released">Leído</span>' : '<span class="badge badge-status early_access">Nuevo</span>'}
        <span class="badge badge-category">${escapeHtml(data.motivo || "consulta")}</span>
      </div>
    </div>
    <p class="admin-msg">${escapeHtml(data.mensaje || "")}</p>
    <p class="admin-contact">
      ${data.email ? "Correo: " + escapeHtml(data.email) : "Sin correo"} · ${data.telefono ? "Tel: " + escapeHtml(data.telefono) + " ·" : ""}
      Medio: ${escapeHtml(data.medio || "—")} ·
      👍 ${Number(data.likes) || 0}
    </p>
    <div class="admin-replies" data-replies></div>
    <div class="admin-actions">
      <button type="button" class="btn btn-secondary btn-sm" data-action="like">👍 Me gusta</button>
      <button type="button" class="btn btn-secondary btn-sm" data-action="toggle-read">${data.leido ? "Marcar no leído" : "Marcar leído"}</button>
      <button type="button" class="btn btn-secondary btn-sm" data-action="delete">Eliminar</button>
    </div>
    <form class="reply-form" data-reply>
      <textarea name="respuesta" rows="2" placeholder="Escribe una respuesta…" required maxlength="2000"></textarea>
      <button type="submit" class="btn btn-primary btn-sm">Responder</button>
    </form>
  `;

  const repliesEl = card.querySelector("[data-replies]");
  respuestas.forEach((r, idx) => {
    const div = document.createElement("div");
    div.className = "admin-reply";
    div.innerHTML = `
      <p>${escapeHtml(r.texto || "")}</p>
      <div class="admin-reply-meta">
        <span>${escapeHtml(r.autor || "admin")} · ${formatDate(r.createdAt)}</span>
        <button type="button" class="btn-link" data-like-reply="${idx}">👍 ${Number(r.likes) || 0}</button>
      </div>
    `;
    repliesEl.appendChild(div);
  });

  card.querySelector('[data-action="like"]').addEventListener("click", async () => {
    try {
      await updateDoc(doc(db, "solicitudes", id), { likes: increment(1) });
      loadSolicitudes();
    } catch (e) {
      console.error(e);
    }
  });

  card.querySelector('[data-action="toggle-read"]').addEventListener("click", async () => {
    try {
      await updateDoc(doc(db, "solicitudes", id), { leido: !data.leido });
      loadSolicitudes();
    } catch (e) {
      console.error(e);
    }
  });

  card.querySelector('[data-action="delete"]').addEventListener("click", async () => {
    if (!confirm("¿Eliminar esta solicitud?")) return;
    try {
      await deleteDoc(doc(db, "solicitudes", id));
      loadSolicitudes();
    } catch (e) {
      console.error(e);
    }
  });

  card.querySelectorAll("[data-like-reply]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.likeReply);
      const next = respuestas.map((r, i) =>
        i === idx ? { ...r, likes: (Number(r.likes) || 0) + 1 } : r
      );
      try {
        await updateDoc(doc(db, "solicitudes", id), { respuestas: next });
        loadSolicitudes();
      } catch (e) {
        console.error(e);
      }
    });
  });

  card.querySelector("[data-reply]").addEventListener("submit", async (e) => {
    e.preventDefault();
    const texto = e.target.respuesta.value.trim();
    if (!texto) return;
    try {
      await updateDoc(doc(db, "solicitudes", id), {
        respuestas: arrayUnion({
          texto,
          autor: "Ricardo",
          createdAt: new Date().toISOString(),
          likes: 0,
        }),
        leido: true,
      });
      e.target.reset();
      loadSolicitudes();
    } catch (err) {
      console.error(err);
      alert("No se pudo guardar la respuesta.");
    }
  });

  return card;
}

const FORUM_DEPTS = [
  { id: "codigo", label: "Código" },
  { id: "diseno", label: "Diseño" },
  { id: "marketing", label: "Marketing" },
  { id: "seguridad", label: "Seguridad" },
];

// visibleUids de un hilo según dept_members; el autor siempre va.
async function computeVisibleUidsAdmin(thread) {
  const depts = [thread.originDept, ...(thread.targetDepts || [])].filter(Boolean);
  const uids = new Set();
  let failed = false;
  await Promise.all(
    [...new Set(depts)].map(async (dept) => {
      try {
        const snap = await getDocs(
          query(collection(db, "dept_members"), where("dept", "==", dept))
        );
        snap.forEach((m) => {
          if (m.data().uid) uids.add(m.data().uid);
        });
      } catch (_) {
        failed = true;
      }
    })
  );
  if (failed) return null;
  if (thread.createdBy) uids.add(thread.createdBy);
  return Array.from(uids).sort();
}

// Tras cambiar asignaciones, actualiza visibleUids de los hilos
// de los departamentos tocados.
async function resyncVisibleUidsAdmin(deptIds) {
  if (!deptIds.length) return;
  try {
    const snap = await getDocs(collection(db, "forum_threads"));
    for (const t of snap.docs) {
      const data = t.data();
      const involved = [data.originDept, ...(data.targetDepts || [])];
      if (!involved.some((d) => deptIds.includes(d))) continue;
      const correct = await computeVisibleUidsAdmin(data);
      const current = [...(data.visibleUids || [])].sort();
      const same =
        !correct ||
        (current.length === correct.length &&
          current.every((v, i) => v === correct[i]));
      if (!same) {
        await updateDoc(doc(db, "forum_threads", t.id), {
          visibleUids: correct,
        }).catch(() => {});
      }
    }
  } catch (e) {
    console.error(e);
  }
}

async function loadRanks() {
  if (!ranksEl) return;
  ranksEl.innerHTML = "<p class='loading-msg'>Cargando perfiles…</p>";
  try {
    const snap = await getDocs(collection(db, "perfiles"));
    if (snap.empty) {
      ranksEl.innerHTML =
        "<p class='empty-msg'>Aún no hay perfiles. Se crean cuando alguien se registra para comentar.</p>";
      return;
    }
    ranksEl.innerHTML = "";
    const opts = RANGOS.map(
      (r) => `<option value="${r.id}">${r.label}</option>`
    ).join("");

    snap.forEach((d) => {
      const data = d.data();
      const currentDepts = Array.isArray(data.departments) ? data.departments : [];
      const deptChecks = FORUM_DEPTS.map(
        (dep) =>
          `<label style="display:inline-flex;align-items:center;gap:0.25rem;margin-right:0.6rem;font-size:0.8rem;">
            <input type="checkbox" data-dept="${dep.id}" ${currentDepts.includes(dep.id) ? "checked" : ""}>
            ${dep.label}
          </label>`
      ).join("");

      const row = document.createElement("div");
      row.className = "admin-card rank-row";
      row.innerHTML = `
        <div class="admin-card-head">
          <div>
            <strong>${escapeHtml(data.displayName || data.username || "Sin nombre")}</strong>
            <span class="admin-meta">${escapeHtml(data.email || d.id)}</span>
            ${data.username ? `<span class="admin-meta">@${escapeHtml(data.username)}</span>` : ""}
          </div>
          <span class="badge badge-category">${escapeHtml(rangoLabel(data.rango || "usuario"))}</span>
        </div>
        <div class="admin-actions" style="flex-wrap:wrap;gap:0.75rem;">
          <label class="rank-select-label">
            Asignar rango
            <select data-rank-select>
              ${opts}
            </select>
          </label>
          <div style="flex:1 1 100%;margin-top:0.35rem;">
            <span style="font-size:0.8rem;color:var(--text-muted);display:block;margin-bottom:0.35rem;">Departamentos del foro</span>
            ${deptChecks}
          </div>
          <button type="button" class="btn btn-primary btn-sm" data-save-rank>Guardar</button>
        </div>
      `;
      const sel = row.querySelector("[data-rank-select]");
      sel.value = data.rango || "usuario";
      row.querySelector("[data-save-rank]").onclick = async () => {
        try {
          const depts = Array.from(row.querySelectorAll("[data-dept]:checked")).map(
            (el) => el.getAttribute("data-dept")
          );
          await setDoc(
            doc(db, "perfiles", d.id),
            {
              displayName: data.displayName || "Usuario",
              email: data.email || null,
              rango: sel.value,
              departments: depts,
              updatedAt: new Date().toISOString(),
            },
            { merge: true }
          );
          // Sincronizar la lista de miembros por departamento
          // (dept_members con nombre, dept_roster solo uid+dept)
          await Promise.all(
            FORUM_DEPTS.flatMap((dep) => {
              const memberRef = doc(db, "dept_members", `${dep.id}_${d.id}`);
              const rosterRef = doc(db, "dept_roster", `${dep.id}_${d.id}`);
              if (depts.includes(dep.id)) {
                return [
                  setDoc(
                    memberRef,
                    {
                      dept: dep.id,
                      uid: d.id,
                      username: data.username || null,
                      displayName:
                        data.displayName || data.nombre || data.username || null,
                    },
                    { merge: true }
                  ),
                  setDoc(rosterRef, { dept: dep.id, uid: d.id }, { merge: true }),
                ];
              }
              return [
                deleteDoc(memberRef).catch(() => {}),
                deleteDoc(rosterRef).catch(() => {}),
              ];
            })
          );
          // Que los hilos de esos departamentos se vean según la
          // nueva asignación.
          const changedDepts = FORUM_DEPTS.map((dep) => dep.id).filter(
            (id) => currentDepts.includes(id) !== depts.includes(id)
          );
          await resyncVisibleUidsAdmin(changedDepts);
          loadRanks();
        } catch (e) {
          console.error(e);
          alert("No se pudo guardar. Revisa reglas y ADMIN_EMAILS.");
        }
      };
      ranksEl.appendChild(row);
    });
  } catch (e) {
    console.error(e);
    ranksEl.innerHTML = "<p class='empty-msg'>Error al cargar perfiles.</p>";
  }
}
