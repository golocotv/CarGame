// A player's look: indices into CONFIG.avatar lists (small, safe to store and to send over the network).
import { CONFIG } from '../config.js';

const LISTS = {
  skin: 'skins', hairColor: 'hairColors', hairStyle: 'hairStyles', shirt: 'shirts',
  pants: 'pants', shoes: 'shoes', height: 'heights', car: 'carColors',
};

// Anything (saved data, a network message) -> a valid look. Unknown or bad values fall back to defaults.
export function sanitizeLook(raw) {
  const A = CONFIG.avatar, out = {};
  for (const [key, list] of Object.entries(LISTS)) {
    const v = raw && Number.isInteger(raw[key]) ? raw[key] : A.default[key];
    out[key] = Math.max(0, Math.min(A[list].length - 1, v));
  }
  return out;
}

export function sanitizeName(raw) {
  const s = typeof raw === 'string' ? raw : '';
  // printable characters only, trimmed, limited length
  return s.replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim().slice(0, CONFIG.avatar.nameMax) || 'Jugador';
}

// look -> actual colors/values
export function resolveLook(look) {
  const A = CONFIG.avatar, l = sanitizeLook(look);
  return {
    skin: A.skins[l.skin], hair: A.hairColors[l.hairColor], hairStyle: A.hairStyles[l.hairStyle],
    shirt: A.shirts[l.shirt], pants: A.pants[l.pants], shoes: A.shoes[l.shoes],
    height: A.heights[l.height], car: A.carColors[l.car],
  };
}

export function randomLook() {
  const A = CONFIG.avatar, out = {};
  for (const [key, list] of Object.entries(LISTS)) out[key] = Math.floor(Math.random() * A[list].length);
  return out;
}
