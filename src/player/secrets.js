// Hidden things nobody tells you about (see CONFIG.tricks): the moon jump's parachute, the turbo's exhaust
// flames, and little detectors for the secret inputs. Kept out of the tour, hints, goals and album on purpose.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

// a striped light-blue and white parachute with a sun on top; hangs from the shoulders (character group frame)
export function makeParachute() {
  const M = CONFIG.tricks.moon;
  const g = new THREE.Group();
  const canopy = new THREE.SphereGeometry(2.4, 12, 3, 0, Math.PI * 2, 0, Math.PI / 2.3).toNonIndexed();
  const pos = canopy.attributes.position, col = [];
  const a = new THREE.Color(M.colors[0]), b = new THREE.Color(M.colors[1]);
  for (let i = 0; i < pos.count; i += 3) {
    // stripe by the angle of the triangle's middle
    const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    const c = Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * 12) % 2 ? a : b;
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
  }
  canopy.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  canopy.scale(1, 0.6, 1);
  const top = new THREE.Mesh(canopy, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  top.position.y = 3.3;
  const sun = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.08, 10), new THREE.MeshBasicMaterial({ color: M.sun }));
  sun.position.y = 3.3 + 1.42;
  const lineMat = new THREE.MeshBasicMaterial({ color: '#E8E8E8' });
  g.add(top, sun);
  for (const [x, z] of [[-1.6, -1.2], [1.6, -1.2], [-1.6, 1.2], [1.6, 1.2]]) {
    const from = new THREE.Vector3(Math.sign(x) * 0.25, 1.45, 0), to = new THREE.Vector3(x, 3.4, z);
    const len = from.distanceTo(to);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, len, 3), lineMat);
    line.position.copy(from).add(to).multiplyScalar(0.5);
    line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    g.add(line);
  }
  g.visible = false;
  return g;
}

// two exhaust flames behind a vehicle (vehicle object frame: +Z forward); call flicker(t) while shown
export function makeFlames(size) {
  const T = CONFIG.tricks.turbo;
  const g = new THREE.Group();
  const outer = new THREE.ConeGeometry(0.16, 0.9, 6).rotateX(-Math.PI / 2), inner = new THREE.ConeGeometry(0.09, 0.6, 6).rotateX(-Math.PI / 2);
  const mo = new THREE.MeshBasicMaterial({ color: T.flame }), mi = new THREE.MeshBasicMaterial({ color: T.core });
  for (const s of [-1, 1]) {
    const o = new THREE.Mesh(outer, mo), i = new THREE.Mesh(inner, mi);
    o.position.set(s * size.width * 0.25, 0.45, -size.length / 2 - 0.5);
    i.position.set(s * size.width * 0.25, 0.45, -size.length / 2 - 0.35);
    g.add(o, i);
  }
  g.visible = false;
  g.userData.flicker = (t) => { for (const m of g.children) m.scale.set(1, 1, 0.7 + 0.5 * Math.abs(Math.sin(t * 37 + m.position.x * 9))); };
  return g;
}

// remembers the last few inputs and says when they match `pattern` within the time window
export class Sequence {
  constructor(pattern) { this.pattern = pattern; this.got = []; }
  push(step, now) {
    this.got.push({ step, now });
    if (this.got.length > this.pattern.length) this.got.shift();
    const W = CONFIG.tricks.sequenceWindow;
    if (this.got.length === this.pattern.length && this.got.every((g, i) => g.step === this.pattern[i]) && now - this.got[0].now <= W) {
      this.got = [];
      return true;
    }
    return false;
  }
}

// turns the move stick into separate "up" / "down" pushes (keyboard W/S or arrows, or the joystick)
export class StickTaps {
  constructor() { this.last = 0; }
  read(forward) {
    const d = forward > 0.6 ? 1 : forward < -0.6 ? -1 : Math.abs(forward) < 0.3 ? 0 : this.last;
    const fresh = d !== 0 && d !== this.last ? (d > 0 ? 'u' : 'd') : null;
    this.last = d;
    return fresh;
  }
}
