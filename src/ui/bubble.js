// Speech bubble sprite over a head (quick chat). Text comes only from CONFIG.chat.phrases, never typed,
// so nothing a player writes is ever shown to others. Textures are made once per phrase.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const cache = new Map();

function material(i) {
  if (cache.has(i)) return cache.get(i);
  const text = CONFIG.chat.phrases[i] || '';
  const c = document.createElement('canvas'), ctx = c.getContext('2d');
  const font = '700 44px system-ui, sans-serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 44, h = 84;
  c.width = w; c.height = h;
  ctx.font = font;
  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = 'rgba(20, 28, 36, 0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(2, 2, w - 4, h - 22, 26);
  ctx.moveTo(w / 2 - 12, h - 21); ctx.lineTo(w / 2, h - 3); ctx.lineTo(w / 2 + 12, h - 21);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#1E2A36';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillText(text, w / 2, (h - 20) / 2 + 3);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = { mat: new THREE.SpriteMaterial({ map: tex, depthWrite: false, depthTest: false, fog: false }), aspect: w / h };
  cache.set(i, m);
  return m;
}

export class Bubble {
  constructor() {
    this.sprite = new THREE.Sprite();
    this.sprite.visible = false;
    this.sprite.renderOrder = 3;
    this.phrase = -1;
  }

  // phrase index, or -1 to hide
  show(i) {
    if (i === this.phrase) return;
    this.phrase = i;
    if (i < 0) { this.sprite.visible = false; return; }
    const m = material(i), H = CONFIG.chat.bubbleHeight;
    this.sprite.material = m.mat;
    this.sprite.scale.set(H * m.aspect, H, 1);
    this.sprite.visible = true;
  }
}
