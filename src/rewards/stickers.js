// Stickers (figuritas): 12 floating cards hidden around town. Touch one (walking or driving) to stick it in
// your album; the album (📒 / B) shows the ones you have and a hint for each missing one. Saved per device.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { pointInPoly } from '../world/builder.js';

export class Stickers {
  // places: {basilicaBack, monument, fireStation, paintShop, trainStop, park, far: [..]} -> {x, z}
  constructor(world, places, wallet) {
    this.wallet = wallet;
    this.group = new THREE.Group();
    this.group.name = 'stickers';
    this.items = [];
    let far = 0;
    for (const s of CONFIG.stickers.list) {
      const at = s.at === 'far' ? places.far[far++] : places[s.at];
      const item = { ...s, x: at?.x, z: at?.z, y: at ? world.groundAt(at.x, at.z, CONFIG.ground.layers.road) + 1.3 : 0, sprite: null };
      if (at && s.at !== 'tower') {
        item.sprite = new THREE.Sprite(cardMaterial(s.icon));
        item.sprite.scale.set(0.9, 0.9, 1);
        item.sprite.position.set(item.x, item.y, item.z);
        this.group.add(item.sprite);
      }
      this.items.push(item);
    }
    this.time = 0;
    this.el = document.getElementById('album');
    this.render();
  }

  has(id) { return this.wallet.stickers.has(id); }
  get count() { return this.items.filter((s) => this.has(s.id)).length; }

  // circles: what can touch a card; me: {x, z} for showing only nearby cards. Returns the stickers found now.
  update(dt, circles, me) {
    this.time += dt;
    const found = [];
    for (const s of this.items) {
      if (!s.sprite) continue;
      const near = Math.abs(s.x - me.x) < 90 && Math.abs(s.z - me.z) < 90;
      s.sprite.visible = near && !this.has(s.id);
      if (!s.sprite.visible) continue;
      s.sprite.position.y = s.y + Math.sin(this.time * 2 + s.x) * 0.15;
      if (circles.some((c) => Math.hypot(c.x - s.x, c.z - s.z) < c.r + CONFIG.stickers.reach)) { this.take(s); found.push(s); }
    }
    return found;
  }

  // going up the tower finds the "campanas" sticker
  takeId(id) {
    const s = this.items.find((q) => q.id === id);
    if (!s || this.has(id)) return null;
    this.take(s);
    return s;
  }

  take(s) {
    this.wallet.stickers.add(s.id);
    this.wallet.save();
    this.render();
  }

  render() {
    const n = this.count, all = this.items.length;
    this.el.querySelector('.a-title').textContent = `Álbum de figuritas · ${n}/${all}`;
    const grid = this.el.querySelector('.a-grid');
    grid.textContent = '';
    for (const s of this.items) {
      const card = document.createElement('div');
      const got = this.has(s.id);
      card.className = got ? 'a-card got' : 'a-card';
      const icon = document.createElement('div');
      icon.className = 'a-icon';
      icon.textContent = got ? s.icon : '?';
      const name = document.createElement('div');
      name.className = 'a-name';
      name.textContent = got ? s.name : s.hint;
      card.append(icon, name);
      grid.appendChild(card);
    }
  }
}

// where the stickers go
export function stickerPlaces(city, world, spots, train) {
  const free = (p, r = 0.8) => p && !world.blocked(p.x, p.z, r);
  const nudge = (p) => { // move off anything solid
    if (!p || free(p)) return p;
    for (let k = 1; k < 12; k++) for (let a = 0; a < 6.28; a += 0.8) {
      const q = { x: p.x + Math.cos(a) * k, z: p.z + Math.sin(a) * k };
      if (free(q)) return q;
    }
    return p;
  };
  const out = {};
  const B = spots.basilica, lm = city.landmarks.basilica;
  if (B && lm) out.basilicaBack = nudge({ x: lm.center[0] - B.door.out.x * (lm.length / 2 + 6), z: lm.center[1] - B.door.out.z * (lm.length / 2 + 6) });
  out.monument = nudge({ x: city.landmarks.monument.pos[0] + 7, z: city.landmarks.monument.pos[1] + 3 });
  if (spots.fireStation) { const w = spots.fireStation.world(8.5, 0, 6.5); out.fireStation = nudge({ x: w[0], z: w[2] }); }
  if (spots.paintShop) out.paintShop = { x: CONFIG.paintShop.at[0], z: CONFIG.paintShop.at[1] };
  if (train) { const p = train.pointAt(train.sStop + 18), f = { x: Math.sin(p.h), z: Math.cos(p.h) }; out.trainStop = nudge({ x: p.x - f.z * 3.5, z: p.z + f.x * 3.5 }); }
  // the biggest park nearby
  let best = null, area = 0;
  for (const a of city.areas) {
    if (a.kind !== 'grass') continue;
    const c = a.pts.reduce((s, p) => [s[0] + p[0] / a.pts.length, s[1] + p[1] / a.pts.length], [0, 0]);
    if (Math.hypot(c[0], c[1]) > 420 || !pointInPoly(c, a.pts)) continue;
    let A = 0;
    for (let i = 0; i < a.pts.length; i++) { const [x0, z0] = a.pts[i], [x1, z1] = a.pts[(i + 1) % a.pts.length]; A += x0 * z1 - x1 * z0; }
    if (Math.abs(A) / 2 > area) { area = Math.abs(A) / 2; best = { x: c[0], z: c[1] }; }
  }
  out.park = nudge(best);
  // far ones: sidewalk spots 250-420 m out, spread around (same for everyone)
  const W = city.walk?.nodes || [], far = [];
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.4, tx = Math.cos(a) * 340, tz = Math.sin(a) * 340;
    let bn = null, bd = Infinity;
    for (const [x, z] of W) { const d = Math.hypot(x - tx, z - tz); if (d < bd && Math.hypot(x, z) < 420) { bd = d; bn = { x, z }; } }
    far.push(nudge(bn));
  }
  out.far = far;
  return out;
}

const cache = new Map();
function cardMaterial(icon) {
  if (cache.has(icon)) return cache.get(icon);
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#FFF8E1';
  g.strokeStyle = '#E8A317';
  g.lineWidth = 10;
  g.beginPath(); g.roundRect(8, 8, 112, 112, 18); g.fill(); g.stroke();
  g.font = '72px system-ui, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(icon, 64, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({ map: tex, fog: false });
  cache.set(icon, m);
  return m;
}
