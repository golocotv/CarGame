// Lobby: pick a name, look, clothes and car color (live 3D preview), then play alone, create a room or join one.
// Resolves with {name, look, net} where net is a connected Net (or null when playing alone).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Character } from '../player/character.js';
import { CarModel } from '../vehicle/carModel.js';
import { sanitizeLook, sanitizeName, randomLook, resolveLook } from '../player/look.js';
import { Net } from '../net/net.js';

const ROWS = [
  ['skin', 'Piel', 'skins'],
  ['hairStyle', 'Pelo', 'hairStyles', 'hairStyleNames'],
  ['hairColor', 'Color de pelo', 'hairColors'],
  ['shirt', 'Remera', 'shirts'],
  ['pants', 'Pantalón', 'pants'],
  ['shoes', 'Zapatillas', 'shoes'],
  ['height', 'Altura', 'heights', 'heightNames'],
  ['car', 'Auto', 'carColors'],
];

export function loadSaved() {
  try {
    const raw = JSON.parse(localStorage.getItem(CONFIG.avatar.storageKey) || 'null');
    return { name: sanitizeName(raw?.name), look: sanitizeLook(raw?.look) };
  } catch {
    return { name: 'Jugador', look: sanitizeLook(null) };
  }
}

// the paint shop repainted your own car: keep that color in the saved look
export function rememberCarColor(hex) {
  const i = CONFIG.avatar.carColors.indexOf(hex);
  if (i < 0) return;
  const saved = loadSaved();
  save(saved.name, { ...saved.look, car: i });
}

function save(name, look) {
  try { localStorage.setItem(CONFIG.avatar.storageKey, JSON.stringify({ name, look })); } catch { /* private mode: fine */ }
}

export class Lobby {
  constructor() {
    const saved = loadSaved();
    this.name = saved.name;
    this.look = saved.look;
    this.el = document.getElementById('lobby');
    this.build();
    this.initPreview();
  }

  show() {
    this.el.classList.add('open');
    this.running = true;
    const loop = () => { if (!this.running) return; this.renderPreview(); requestAnimationFrame(loop); };
    loop();
    return new Promise((resolve) => { this.resolve = resolve; });
  }

  // ------------------------------------------------------------ DOM
  build() {
    const A = CONFIG.avatar;
    const panel = this.el.querySelector('.lb-rows');
    const nameInput = this.el.querySelector('#lb-name');
    nameInput.maxLength = A.nameMax;
    nameInput.value = this.name;
    nameInput.addEventListener('input', () => { this.name = sanitizeName(nameInput.value); save(this.name, this.look); });

    this.buttons = {};
    for (const [key, label, list, names] of ROWS) {
      const row = document.createElement('div');
      row.className = 'lb-row';
      const title = document.createElement('span');
      title.className = 'lb-label';
      title.textContent = label;
      row.appendChild(title);
      const opts = document.createElement('div');
      opts.className = 'lb-opts';
      this.buttons[key] = A[list].map((value, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        if (names) { b.className = 'lb-chip'; b.textContent = A[names][i]; } else { b.className = 'lb-swatch'; b.style.background = value; b.setAttribute('aria-label', `${label} ${i + 1}`); }
        b.addEventListener('click', () => this.set(key, i));
        opts.appendChild(b);
        return b;
      });
      row.appendChild(opts);
      panel.appendChild(row);
    }
    this.refreshButtons();

    this.el.querySelector('#lb-random').addEventListener('click', () => {
      this.look = randomLook();
      this.changed();
    });
    const code = this.el.querySelector('#lb-code');
    const fromUrl = new URLSearchParams(location.search).get('sala');
    if (fromUrl) code.value = fromUrl.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CONFIG.net.codeLength);
    code.maxLength = CONFIG.net.codeLength;
    code.addEventListener('input', () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); });

    this.el.querySelector('#lb-solo').addEventListener('click', () => this.finish(null));
    this.el.querySelector('#lb-host').addEventListener('click', () => this.connect(() => Net.host(this.name, this.look), 'Creando sala…'));
    this.el.querySelector('#lb-join').addEventListener('click', () => {
      const c = code.value.toUpperCase().replace(/[^A-Z]/g, ''); // however it was typed or pasted
      if (c.length !== CONFIG.net.codeLength) { this.status(`El código tiene ${CONFIG.net.codeLength} letras`); return; }
      this.connect(() => Net.join(c, this.name, this.look), `Entrando a la sala ${c}…`);
    });
  }

  set(key, i) {
    this.look[key] = i;
    this.changed();
  }

  changed() {
    this.look = sanitizeLook(this.look);
    save(this.name, this.look);
    this.refreshButtons();
    this.rebuildModel();
  }

  refreshButtons() {
    for (const [key, list] of Object.entries(this.buttons)) list.forEach((b, i) => b.classList.toggle('sel', i === this.look[key]));
  }

  status(text) {
    this.el.querySelector('#lb-status').textContent = text;
  }

  async connect(make, text) {
    if (this.busy) return;
    this.busy = true;
    this.el.classList.add('busy');
    this.status(text);
    try {
      this.finish(await make());
    } catch (err) {
      this.status(err.message || 'Error de conexión');
    } finally {
      this.busy = false;
      this.el.classList.remove('busy');
    }
  }

  finish(net) {
    save(this.name, this.look);
    this.running = false;
    this.el.classList.remove('open');
    this.disposePreview();
    this.resolve({ name: this.name, look: { ...this.look }, net });
  }

  // ------------------------------------------------------------ 3D preview
  initPreview() {
    const canvas = this.el.querySelector('#lb-preview');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    const L = CONFIG.lighting;
    this.scene.add(new THREE.HemisphereLight(L.hemiSky, L.hemiGround, L.hemiIntensity));
    const sun = new THREE.DirectionalLight(L.sunColor, L.sunIntensity);
    sun.position.set(0.6, 1, 0.8);
    this.scene.add(sun);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(4.5, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: CONFIG.palette.plaza }));
    this.scene.add(ground);
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    this.turn = new THREE.Group();
    this.scene.add(this.turn);
    this.rebuildModel();
    // drag to spin
    let dragX = null;
    canvas.addEventListener('pointerdown', (e) => { dragX = e.clientX; this.spinHold = true; });
    addEventListener('pointerup', () => { dragX = null; this.spinHold = false; });
    canvas.addEventListener('pointermove', (e) => { if (dragX !== null) { this.turn.rotation.y += (e.clientX - dragX) * 0.012; dragX = e.clientX; } });
  }

  rebuildModel() {
    for (const c of [...this.turn.children]) { this.turn.remove(c); c.traverse((o) => o.geometry?.dispose()); }
    const person = new Character(this.look);
    this.turn.add(person.group);
    const car = new CarModel(resolveLook(this.look).car);
    car.group.position.set(-1.7, 0, -3.2);
    car.group.rotation.y = 0.9;
    this.turn.add(car.group);
  }

  renderPreview() {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.floor(w * this.renderer.getPixelRatio())) this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.position.set(0.6, 2.0, 7.6);
    this.camera.lookAt(-0.5, 0.9, -0.8);
    this.camera.updateProjectionMatrix();
    if (!this.spinHold) this.turn.rotation.y += 0.006;
    this.renderer.render(this.scene, this.camera);
  }

  disposePreview() {
    this.turn.traverse((o) => o.geometry?.dispose());
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
