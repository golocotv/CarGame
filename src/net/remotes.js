// Other players: their character and their car, drawn from network snapshots shown a little in the past
// (CONFIG.net.interpDelay) and interpolated, plus a name label. Also gives collision circles for them.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Character } from '../player/character.js';
import { CarModel } from '../vehicle/carModel.js';
import { resolveLook } from '../player/look.js';
import { poseBody } from '../player/player.js';

export class Remotes {
  constructor(scene) {
    this.scene = scene;
    this.list = new Map(); // id -> RemotePlayer
  }

  add(p) {
    this.remove(p.id);
    const r = new RemotePlayer(p);
    this.list.set(p.id, r);
    this.scene.add(r.group);
  }

  remove(id) {
    const r = this.list.get(id);
    if (!r) return;
    this.scene.remove(r.group);
    r.dispose();
    this.list.delete(id);
  }

  clear() { for (const id of [...this.list.keys()]) this.remove(id); }

  push(id, d) { this.list.get(id)?.push(d); }

  update(dt) {
    const now = performance.now() / 1000;
    for (const r of this.list.values()) r.update(dt, now);
  }

  // collision circles {x, z, r, owner, type: 'player', speed} for everyone else
  circles() {
    const out = [];
    for (const r of this.list.values()) if (r.ready) out.push(...r.circles);
    return out;
  }
}

class RemotePlayer {
  constructor(p) {
    this.id = p.id;
    this.name = p.name;
    this.group = new THREE.Group();
    this.character = new Character(p.look);
    this.car = new CarModel(resolveLook(p.look).car);
    this.group.add(this.character.group, this.car.group);
    this.label = makeLabel(p.name);
    this.group.add(this.label);
    this.group.visible = false; // until the first snapshot
    this.snaps = [];
    this.ready = false;
    this.circles = [];
    this.prevPos = null;
  }

  push(d) {
    this.snaps.push({ t: performance.now() / 1000, d });
    if (this.snaps.length > 30) this.snaps.shift();
  }

  update(dt, now) {
    if (!this.snaps.length) return;
    const t = now - CONFIG.net.interpDelay;
    // find the two snapshots around t (or hold the newest)
    let a = this.snaps[0], b = null;
    for (const s of this.snaps) {
      if (s.t <= t) a = s;
      else { b = s; break; }
    }
    if (!b) b = a;
    while (this.snaps.length > 2 && this.snaps[1].t <= t) this.snaps.shift();
    const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
    const A = a.d, B = b.d;
    const L = (i) => A[i] + (B[i] - A[i]) * k;
    const ang = (i) => A[i] + wrap(B[i] - A[i]) * k;
    const driving = B[0] === 1;

    // car (always shown: parked or driven)
    const cg = this.car.group;
    cg.position.set(L(6), L(7), L(8));
    cg.rotation.y = ang(9);
    this.car.pose(dt, L(12), L(13), L(10), L(11), 0);

    // character
    const ch = this.character.group;
    ch.visible = !driving;
    if (!driving) {
      const x = L(1), z = L(3);
      // knocked over: tilt and lift come straight from the newest snapshot (tumbling can't be interpolated)
      const kb = { tilt: B[14], lift: B[15], air: 0 };
      poseBody(this.character, x, L(2), z, kb.tilt ? B[4] : ang(4), kb);
      const moved = this.prevPos ? Math.hypot(x - this.prevPos.x, z - this.prevPos.z) : 0;
      if (kb.tilt || kb.lift) this.character.setPose({ armL: -2.6, armR: -2.6, legL: 0.5, legR: -0.5 });
      else this.character.animate(dt, dt > 0 ? moved / dt : 0, moved);
      this.prevPos = { x, z };
    } else this.prevPos = null;

    // label above the head, or above the car roof
    const lp = driving ? cg.position : { x: L(1), y: L(2), z: L(3) };
    this.label.position.set(lp.x, lp.y + (driving ? CONFIG.car.size.height + 0.7 : CONFIG.net.labelHeight), lp.z);

    // collision circles
    const C = CONFIG.car, f = { x: Math.sin(cg.rotation.y), z: Math.cos(cg.rotation.y) };
    const speed = Math.abs(L(13));
    const sv = L(13); // signed speed along the heading
    this.circles = C.collisionCircles.map((o) => ({
      x: cg.position.x + f.x * o, z: cg.position.z + f.z * o, r: C.collisionRadius, owner: this, type: 'player', speed,
      vx: f.x * sv, vz: f.z * sv,
    }));
    if (!driving) this.circles.push({ x: ch.position.x, z: ch.position.z, r: CONFIG.player.radius, owner: this, type: 'player', speed: Math.abs(L(5)) });
    this.ready = true;
    this.group.visible = true;
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
    });
  }
}

function wrap(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

// name tag: canvas text on a sprite (text is drawn, never parsed as HTML)
function makeLabel(name) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  const font = '600 40px system-ui, sans-serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(name).width) + 32;
  c.width = w; c.height = 60;
  ctx.font = font;
  ctx.fillStyle = 'rgba(20, 28, 36, 0.6)';
  ctx.beginPath();
  ctx.roundRect(0, 0, w, 60, 18);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, 16, 31);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false }));
  const h = 0.4;
  sprite.scale.set((h * w) / 60, h, 1);
  sprite.renderOrder = 2;
  return sprite;
}
