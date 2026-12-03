/**
 * LifeCode v0.2.0 - Practice editor (multi-lesson)
 */
const STARTERS = {
  1: `# Tu personaje base
# Cambia los valores y pulsa Ejecutar

nombre = "Alex"
edad = 17
cumpleaños = "15/03/2009"
género = "hombre"
pelo = "castaño"
piel = "media"
peinado = "corto"
`,
  2: `# Haz que tu personaje hable
# Usa print() al menos dos veces

print("Hola, soy Alex")
print("Estoy aprendiendo a programar en LifeCode")
`,
  3: `# Pregunta algo al jugador con input()
# Luego responde con print()

nombre_jugador = input("¿Cómo te llamas?")
print("Encantado de conocerte")
print("Bienvenido a mi mundo")
`,
  4: `# Decisiones con if / else
# Cambia el valor de energía y ejecuta

energía = 30

if energía < 50:
    print("Tengo sueño...")
else:
    print("¡Estoy con energía!")
`,
  5: `# Varias opciones con elif
# Prueba cambiando el valor de humor

humor = "triste"

if humor == "feliz":
    print("¡Qué buen día!")
elif humor == "triste":
    print("Necesito un abrazo...")
else:
    print("No sé cómo me siento")
`,
  6: `# Actualiza variables después de una acción

energía = 80
dinero = 50

print("Voy a trabajar...")
energía = energía - 20
dinero = dinero + 30
print("Trabajo terminado")
print("Energía y dinero actualizados")
`,
  7: `# Inventario con listas

inventario = ["manzana", "llave", "libro"]
print("Primer objeto:")
print(inventario[0])
inventario.append("poción")
print("Inventario actualizado")
`,
  8: `# Perfil con diccionario

personaje = {
    "nombre": "Alex",
    "edad": 17,
    "ciudad": "Puebla"
}
print(personaje["nombre"])
print("Perfil cargado")
`,
  9: `# Rutina del día con un bucle

tareas = ["despertar", "comer", "estudiar", "descansar"]
for tarea in tareas:
    print("Ahora toca:")
    print(tarea)
`,
  10: `# Función reutilizable

def saludar(nombre):
    print("Hola,")
    print(nombre)
    print("¡Bienvenido a mi mundo!")

saludar("Alex")
saludar("María")
`
};

const GOALS = {
  1: "Define las 7 variables de tu personaje (nombre, edad, cumpleaños, género, pelo, piel, peinado).",
  2: "Escribe al menos dos print() con mensajes de tu personaje.",
  3: "Usa input() para preguntar algo y print() para responder.",
  4: "Crea una condición if / else que cambie el mensaje según un valor.",
  5: "Usa if / elif / else con al menos tres caminos distintos.",
  6: "Modifica el valor de al menos una variable y muéstralo con print().",
  7: "Crea una lista de inventario y muestra al menos un elemento.",
  8: "Crea un diccionario con datos de una persona y muestra uno.",
  9: "Usa un for o while para repetir acciones (rutina o lista).",
  10: "Define una función con def y llámala al menos una vez."
};

const HELP = {
  1: {
    title: "Ayuda — Variables",
    html: `<p>Define estas variables. Puedes copiar el ejemplo y cambiar los valores:</p>
<div class="code-block">nombre = "Alex"<br>edad = 17<br>cumpleaños = "15/03/2009"<br>género = "hombre"<br>pelo = "castaño"<br>piel = "media"<br>peinado = "corto"</div>
<p><strong>Valores aceptados:</strong></p>
<p>género: hombre, mujer, otro<br>piel: clara, media, oscura<br>pelo: negro, castaño, rubio, pelirrojo, blanco, azul, rosa, verde<br>peinado: corto, largo, recogido, rapado, rizado</p>`
  },
  2: {
    title: "Ayuda — print()",
    html: `<p>Usa print() para mostrar mensajes:</p>
<div class="code-block">print("Hola mundo")<br>print("Segunda línea")</div>
<p>Escribe al menos dos print() y pulsa Ejecutar.</p>`
  },
  3: {
    title: "Ayuda — input()",
    html: `<p>input() pregunta al jugador. La respuesta se guarda en una variable:</p>
<div class="code-block">nombre = input("¿Cómo te llamas?")<br>print("Hola")</div>
<p>En esta versión simulada, input() usa un valor de ejemplo.</p>`
  },
  4: {
    title: "Ayuda — if / else",
    html: `<p>La sangría (espacios al inicio) es importante en Python:</p>
<div class="code-block">if energía &lt; 50:<br>&nbsp;&nbsp;print("Cansado")<br>else:<br>&nbsp;&nbsp;print("Con energía")</div>`
  },
  5: {
    title: "Ayuda — elif",
    html: `<p>Encadena varias condiciones:</p>
<div class="code-block">if x == "a":<br>&nbsp;&nbsp;print("A")<br>elif x == "b":<br>&nbsp;&nbsp;print("B")<br>else:<br>&nbsp;&nbsp;print("Otro")</div>`
  },
  6: {
    title: "Ayuda — Actualizar variables",
    html: `<p>Puedes cambiar el valor después de crearla:</p>
<div class="code-block">energía = 80<br>energía = energía - 20<br>energía -= 10</div>`
  },
  7: {
    title: "Ayuda — Listas",
    html: `<p>Listas entre corchetes. El primer índice es 0:</p>
<div class="code-block">inv = ["a", "b", "c"]<br>print(inv[0])<br>inv.append("d")</div>`
  },
  8: {
    title: "Ayuda — Diccionarios",
    html: `<p>Clave y valor entre llaves:</p>
<div class="code-block">p = {"nombre": "Alex", "edad": 17}<br>print(p["nombre"])</div>`
  },
  9: {
    title: "Ayuda — Bucles",
    html: `<p>for recorre una lista. while repite mientras se cumpla algo:</p>
<div class="code-block">for x in ["a", "b"]:<br>&nbsp;&nbsp;print(x)</div>`
  },
  10: {
    title: "Ayuda — Funciones",
    html: `<p>Define con def y llama por su nombre:</p>
<div class="code-block">def saludar(n):<br>&nbsp;&nbsp;print("Hola", n)<br><br>saludar("Alex")</div>`
  }
};

function getLessonId() {
  const params = new URLSearchParams(location.search);
  const l = parseInt(params.get('l') || '1', 10);
  return (l >= 1 && l <= 10) ? l : 1;
}

document.addEventListener('DOMContentLoaded', () => {
  if (typeof hasAccess === 'function' && !hasAccess()) {
    location.href = 'index.html';
    return;
  }

  const lessonId = getLessonId();
  if (typeof isLessonUnlocked === 'function' && !isLessonUnlocked(lessonId)) {
    location.href = 'lecciones.html';
    return;
  }

  const editor = document.getElementById('code-editor');
  const btnRun = document.getElementById('btn-run');
  const btnHelp = document.getElementById('btn-help');
  const btnComplete = document.getElementById('btn-complete');
  const statusEl = document.getElementById('editor-status');
  const helpModal = document.getElementById('help-modal');
  const closeHelp = document.getElementById('close-help');
  const titleEl = document.getElementById('create-title');
  const goalBox = document.getElementById('goal-box');
  const outputLog = document.getElementById('output-log');

  const lesson = typeof getLesson === 'function' ? getLesson(lessonId) : null;
  titleEl.textContent = lesson ? `L${lessonId} · ${lesson.title}` : `Lección ${lessonId}`;

  if (GOALS[lessonId]) {
    goalBox.style.display = 'block';
    goalBox.innerHTML = `<strong>Objetivo:</strong> ${GOALS[lessonId]}`;
  }

  // Load code: per-lesson storage, fallback to starter
  const storageKey = `lifecode_code_l${lessonId}_v02`;
  let code = null;
  try { code = localStorage.getItem(storageKey); } catch (e) {}
  editor.value = code || STARTERS[lessonId] || STARTERS[1];

  btnComplete.style.display = 'inline-flex';

  function runCode() {
    const codeText = editor.value;
    try { localStorage.setItem(storageKey, codeText); } catch (e) {}

    const { data, errors } = parseCharacterCode(codeText);
    const { clean, warnings } = validateCharacter(data);

    // Always try to render character if lesson 1 or has character vars
    renderCharacter(clean);

    // Simulate print / simple output
    const prints = extractPrints(codeText);
    if (outputLog) {
      if (prints.length) {
        outputLog.innerHTML = prints.map(p => `<div>› ${escapeHtml(p)}</div>`).join('');
      } else {
        outputLog.innerHTML = '';
      }
    }

    if (errors.length > 0) {
      statusEl.textContent = errors[0];
      statusEl.className = 'editor-status error';
      return;
    }
    if (warnings.length > 0 && lessonId === 1) {
      statusEl.textContent = warnings[0];
      statusEl.className = 'editor-status error';
      return;
    }

    // Simple success heuristics per lesson
    const ok = checkLessonGoal(lessonId, codeText, prints, clean);
    if (ok) {
      statusEl.textContent = '¡Bien! Objetivo cumplido. Puedes marcar la lección como completada.';
      statusEl.className = 'editor-status success';
    } else {
      statusEl.textContent = 'Código ejecutado. Revisa el objetivo de la lección.';
      statusEl.className = 'editor-status';
    }
  }

  btnRun.addEventListener('click', runCode);
  editor.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      runCode();
    }
  });

  btnHelp.addEventListener('click', () => {
    const h = HELP[lessonId] || HELP[1];
    document.getElementById('help-title').textContent = h.title;
    document.getElementById('help-body').innerHTML = h.html;
    helpModal.classList.add('open');
  });
  closeHelp.addEventListener('click', () => helpModal.classList.remove('open'));
  helpModal.addEventListener('click', (e) => {
    if (e.target === helpModal) helpModal.classList.remove('open');
  });

  btnComplete.addEventListener('click', () => {
    if (typeof markLessonComplete === 'function') {
      markLessonComplete(lessonId);
      statusEl.textContent = 'Lección marcada como completada. ¡Sigue con la siguiente!';
      statusEl.className = 'editor-status success';
      setTimeout(() => { location.href = 'lecciones.html'; }, 900);
    }
  });

  runCode();
});

function extractPrints(code) {
  const out = [];
  const re = /print\s*\(\s*["']([^"']*)["']\s*\)/g;
  let m;
  while ((m = re.exec(code)) !== null) out.push(m[1]);
  // also print("text", var) rough
  const re2 = /print\s*\(\s*["']([^"']*)["']\s*,/g;
  while ((m = re2.exec(code)) !== null) out.push(m[1]);
  return out;
}

function checkLessonGoal(id, code, prints, charData) {
  const c = code.toLowerCase();
  switch (id) {
    case 1: {
      const keys = ['nombre', 'edad', 'cumpleaños', 'género', 'pelo', 'piel', 'peinado'];
      let n = 0;
      keys.forEach(k => { if (charData[k] !== null && charData[k] !== '' && charData[k] !== 0) n++; });
      return n >= 5;
    }
    case 2: return prints.length >= 2;
    case 3: return c.includes('input(') && prints.length >= 1;
    case 4: return c.includes('if ') && c.includes('else');
    case 5: return c.includes('elif');
    case 6: return (c.includes('+=') || c.includes('-=') || /\w+\s*=\s*\w+\s*[\+\-]/.test(c));
    case 7: return c.includes('[') && c.includes(']');
    case 8: return c.includes('{') && c.includes('}');
    case 9: return c.includes('for ') || c.includes('while ');
    case 10: return c.includes('def ');
    default: return true;
  }
}

function escapeHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}
