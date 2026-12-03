/**
 * LifeCode v0.2.0 - Lessons progress (localStorage)
 */
const PROGRESS_KEY = 'lifecode_progress_v02';

const LESSONS = [
  { id: 1, title: 'Variables', subtitle: 'Tu personaje base', file: 'leccion1.html', practice: 'crear.html?l=1' },
  { id: 2, title: 'print()', subtitle: 'Hacer que hable', file: 'leccion2.html', practice: 'crear.html?l=2' },
  { id: 3, title: 'input()', subtitle: 'Escuchar al jugador', file: 'leccion3.html', practice: 'crear.html?l=3' },
  { id: 4, title: 'if / else', subtitle: 'Decisiones simples', file: 'leccion4.html', practice: 'crear.html?l=4' },
  { id: 5, title: 'elif', subtitle: 'Varias opciones', file: 'leccion5.html', practice: 'crear.html?l=5' },
  { id: 6, title: 'Actualizar variables', subtitle: 'Energía, dinero y humor', file: 'leccion6.html', practice: 'crear.html?l=6' },
  { id: 7, title: 'Listas', subtitle: 'Inventario', file: 'leccion7.html', practice: 'crear.html?l=7' },
  { id: 8, title: 'Diccionarios', subtitle: 'Perfiles y personas', file: 'leccion8.html', practice: 'crear.html?l=8' },
  { id: 9, title: 'Bucles', subtitle: 'Rutinas del día', file: 'leccion9.html', practice: 'crear.html?l=9' },
  { id: 10, title: 'Funciones', subtitle: 'Acciones reutilizables', file: 'leccion10.html', practice: 'crear.html?l=10' }
];

function loadProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return { completed: [], current: 1 };
    const data = JSON.parse(raw);
    return {
      completed: Array.isArray(data.completed) ? data.completed : [],
      current: data.current || 1
    };
  } catch (e) {
    return { completed: [], current: 1 };
  }
}

function saveProgress(progress) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch (e) {}
}

function isLessonUnlocked(lessonId) {
  if (lessonId === 1) return true;
  const p = loadProgress();
  return p.completed.includes(lessonId - 1) || p.completed.includes(lessonId);
}

function isLessonCompleted(lessonId) {
  return loadProgress().completed.includes(lessonId);
}

function markLessonComplete(lessonId) {
  const p = loadProgress();
  if (!p.completed.includes(lessonId)) {
    p.completed.push(lessonId);
    p.completed.sort((a, b) => a - b);
  }
  if (p.current < lessonId + 1) p.current = Math.min(lessonId + 1, 10);
  saveProgress(p);
  return p;
}

function getLesson(id) {
  return LESSONS.find(l => l.id === Number(id)) || null;
}
