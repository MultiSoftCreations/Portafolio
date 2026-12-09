/**
 * LifeCode v0.2.0 - Character system
 * Parses simple Python-like assignments and renders the character.
 */

const CHARACTER_DEFAULTS = {
  nombre: null,
  edad: null,
  cumpleaños: null,
  género: null,
  pelo: null,
  piel: null,
  peinado: null
};

const SKIN_COLORS = {
  clara: '#f5d0b0',
  media: '#d4a574',
  oscura: '#8d5524'
};

const HAIR_COLORS = {
  negro: '#1a1a1a',
  castaño: '#5c3a21',
  rubio: '#e6c35c',
  pelirrojo: '#c0392b',
  blanco: '#e8e8e8',
  azul: '#3498db',
  rosa: '#e91e8c',
  verde: '#27ae60'
};

const HAIR_STYLES = {
  corto: { height: '22px', top: '-6px', borderRadius: '10px 10px 4px 4px' },
  largo: { height: '48px', top: '-4px', borderRadius: '12px 12px 6px 6px' },
  recogido: { height: '18px', top: '-10px', borderRadius: '50%' },
  rapado: { height: '10px', top: '-2px', borderRadius: '6px 6px 2px 2px' },
  rizado: { height: '28px', top: '-8px', borderRadius: '14px 14px 8px 8px' }
};

const TORSO_COLORS = {
  hombre: '#3b82f6',
  mujer: '#ec4899',
  otro: '#8b5cf6'
};

function parseCharacterCode(code) {
  const result = { ...CHARACTER_DEFAULTS };
  const errors = [];

  const lines = code.split('\n');

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;

    const commentIndex = line.indexOf('#');
    if (commentIndex !== -1) line = line.slice(0, commentIndex).trim();

    // Skip non-assignment lines (print, if, for, def, etc.)
    if (/^(print|if|elif|else|for|while|def|return|input)\b/.test(line)) continue;
    if (line.endsWith(':')) continue;

    const match = line.match(/^([a-záéíóúüñA-ZÁÉÍÓÚÜÑ_]+)\s*=\s*(.+)$/);
    if (!match) continue;

    const key = match[1].toLowerCase();
    let rawValue = match[2].trim();

    // Only store known character keys; ignore others silently
    if (!(key in CHARACTER_DEFAULTS)) continue;

    let value;
    if ((rawValue.startsWith('"') && rawValue.endsWith('"')) ||
        (rawValue.startsWith("'") && rawValue.endsWith("'"))) {
      value = rawValue.slice(1, -1);
    } else if (!isNaN(rawValue) && rawValue !== '') {
      value = Number(rawValue);
    } else {
      value = rawValue;
    }
    result[key] = value;
  }

  return { data: result, errors };
}

function validateCharacter(data) {
  const warnings = [];
  const clean = { ...data };

  if (clean.piel && !SKIN_COLORS[String(clean.piel).toLowerCase()]) {
    warnings.push(`piel: "${clean.piel}" no es válido. Usa: clara, media u oscura.`);
    clean.piel = null;
  } else if (clean.piel) {
    clean.piel = String(clean.piel).toLowerCase();
  }

  if (clean.pelo && !HAIR_COLORS[String(clean.pelo).toLowerCase()]) {
    warnings.push(`pelo: "${clean.pelo}" no es válido. Revisa los colores en la ayuda.`);
    clean.pelo = null;
  } else if (clean.pelo) {
    clean.pelo = String(clean.pelo).toLowerCase();
  }

  if (clean.peinado && !HAIR_STYLES[String(clean.peinado).toLowerCase()]) {
    warnings.push(`peinado: "${clean.peinado}" no es válido. Usa: corto, largo, recogido, rapado o rizado.`);
    clean.peinado = null;
  } else if (clean.peinado) {
    clean.peinado = String(clean.peinado).toLowerCase();
  }

  if (clean.género) {
    clean.género = String(clean.género).toLowerCase();
    if (!['hombre', 'mujer', 'otro'].includes(clean.género)) {
      warnings.push(`género: usa "hombre", "mujer" u "otro".`);
    }
  }

  if (clean.edad !== null && (typeof clean.edad !== 'number' || clean.edad < 0 || clean.edad > 120)) {
    warnings.push(`edad debe ser un número entre 0 y 120.`);
  }

  return { clean, warnings };
}

function renderCharacter(data) {
  const emptyEl = document.getElementById('character-empty');
  const bodyEl = document.getElementById('char-body');
  const infoEl = document.getElementById('character-info');
  const nameEl = document.getElementById('info-nombre');
  const metaEl = document.getElementById('info-meta');
  if (!emptyEl || !bodyEl) return;

  const hasAny = Object.values(data).some(v => v !== null && v !== '' && v !== 0);

  if (!hasAny) {
    emptyEl.style.display = 'block';
    bodyEl.style.display = 'none';
    if (infoEl) infoEl.style.display = 'none';
    return;
  }

  emptyEl.style.display = 'none';
  bodyEl.style.display = 'flex';
  if (infoEl) infoEl.style.display = 'block';

  const head = document.getElementById('char-head');
  const skinColor = data.piel && SKIN_COLORS[data.piel] ? SKIN_COLORS[data.piel] : '#d4a574';
  if (head) head.style.background = skinColor;

  const hair = document.getElementById('char-hair');
  if (hair) {
    if (data.pelo && HAIR_COLORS[data.pelo]) {
      hair.style.display = 'block';
      hair.style.background = HAIR_COLORS[data.pelo];
      const style = data.peinado && HAIR_STYLES[data.peinado] ? HAIR_STYLES[data.peinado] : HAIR_STYLES.corto;
      hair.style.height = style.height;
      hair.style.top = style.top;
      hair.style.borderRadius = style.borderRadius;
    } else {
      hair.style.display = 'none';
    }
  }

  const torso = document.getElementById('char-torso');
  if (torso) {
    const torsoColor = data.género && TORSO_COLORS[data.género] ? TORSO_COLORS[data.género] : '#6366f1';
    torso.style.background = torsoColor;
  }

  if (nameEl) nameEl.textContent = data.nombre || 'Sin nombre';
  if (metaEl) {
    const metaParts = [];
    if (data.edad) metaParts.push(`${data.edad} años`);
    if (data.género) metaParts.push(data.género);
    if (data.cumpleaños) metaParts.push(`🎂 ${data.cumpleaños}`);
    metaEl.textContent = metaParts.length ? metaParts.join(' · ') : 'Completa más datos';
  }
}

function saveCharacter(code) {
  try { localStorage.setItem('lifecode_character_code_v01', code); } catch (e) {}
}

function loadCharacterCode() {
  try { return localStorage.getItem('lifecode_character_code_v01') || null; } catch (e) { return null; }
}
