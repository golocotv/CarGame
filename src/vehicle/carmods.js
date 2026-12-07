// Extras for your own car, bought at the paint shop: spoiler, racing stripes, neon underglow.
// mods: bitmask (CONFIG.shop.carMods[].bit). Built on CarModel's body group; friends see them too.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color } from '../world/builder.js';

export function applyCarMods(model, mods) {
  if (model.modsBits === mods) return;
  model.modsBits = mods;
  if (model.mods) { model.body.remove(model.mods); model.mods.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); model.mods = null; }
  if (!mods) return;
  const C = CONFIG.car, { length: L, width: W, height: H } = C.size, hl = L / 2;
  const g = new THREE.Group(), id = new THREE.Matrix4();
  const M = Object.fromEntries(CONFIG.shop.carMods.map((m) => [m.id, m]));
  const solid = new GeoBuilder();
  if (mods & M.aleron.bit) {
    const black = color('#1E1E1E');
    for (const x of [-0.5, 0.5]) solid.box(id, x, 1.0, -hl + 0.32, 0.06, 0.24, 0.08, black);
    solid.box(id, 0, 1.14, -hl + 0.28, W * 0.92, 0.05, 0.32, black);
    for (const x of [-1, 1]) solid.box(id, x * W * 0.46, 1.1, -hl + 0.28, 0.03, 0.14, 0.34, black);
  }
  if (mods & M.franjas.bit) {
    const white = color('#F5F3EE');
    for (const x of [-0.17, 0.17]) {
      solid.box(id, x, 0.885, (0.95 + hl) / 2, 0.12, 0.012, hl - 0.95, white); // hood
      solid.box(id, x, H + 0.045, -0.3, 0.12, 0.012, 1.2, white); // roof
      solid.box(id, x, 0.885, (-hl - 1.25) / 2, 0.12, 0.012, hl - 1.25, white); // trunk
      solid.box(id, x, 0.6, hl + 0.075, 0.12, 0.5, 0.012, white); // front
    }
  }
  if (solid.triangleCount) g.add(new THREE.Mesh(solid.build(), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  if (mods & M.neon.bit) {
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.5, L + 0.3).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: M.neon.color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending,
        polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -30 }));
    glow.position.y = 0.07;
    g.add(glow);
    const strip = new GeoBuilder();
    for (const x of [-1, 1]) strip.box(id, x * (W / 2 - 0.05), 0.28, 0, 0.04, 0.04, L - 0.6, color(M.neon.color));
    g.add(new THREE.Mesh(strip.build(), new THREE.MeshBasicMaterial({ vertexColors: true })));
  }
  model.body.add(g);
  model.mods = g;
}
