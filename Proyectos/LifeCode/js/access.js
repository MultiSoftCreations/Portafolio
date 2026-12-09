/**
 * LifeCode v0.2.0 - Early access gate
 * Simple client-side gate. Not real security, just limited access.
 */
const ACCESS_KEY = 'lifecode_access_v02';
const ACCESS_CODE = 'LIFECODE'; // Código de acceso anticipado

function hasAccess() {
  try {
    return localStorage.getItem(ACCESS_KEY) === 'granted';
  } catch (e) {
    return false;
  }
}

function grantAccess() {
  try {
    localStorage.setItem(ACCESS_KEY, 'granted');
  } catch (e) {}
}

function checkAccessOrRedirect() {
  if (hasAccess()) return true;
  // Allow the gate page itself
  const page = (location.pathname.split('/').pop() || '').toLowerCase();
  if (page === 'index.html' || page === '' || page === 'acceso.html') return false;
  location.href = 'index.html';
  return false;
}

function initAccessGate() {
  const form = document.getElementById('access-form');
  const input = document.getElementById('access-code');
  const error = document.getElementById('access-error');
  if (!form || !input) return;

  // Already has access → go to lessons
  if (hasAccess()) {
    location.href = 'lecciones.html';
    return;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = (input.value || '').trim().toUpperCase();
    if (value === ACCESS_CODE) {
      grantAccess();
      location.href = 'lecciones.html';
    } else {
      if (error) {
        error.textContent = 'Código incorrecto. Intenta de nuevo.';
        error.style.display = 'block';
      }
      input.focus();
    }
  });
}
