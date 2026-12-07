// Coin race (only in a room): orange coins around the plaza, the same ones for everyone (seeded by the room
// code and the round). Whoever touches one first gets it; when they're all taken, the round's winner is
// announced and a new round starts. Each player sends which coins they took this round (4 numbers of
// 5 bits each); everyone counts the same way, so no extra messages are needed.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class CoinRush {
  constructor(world, code) {
    this.world = world;
    this.code = code;
    this.seedBase = [...code].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const C = CONFIG.rush, K = CONFIG.coins;
    this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(K.radius * 1.25, K.radius * 1.25, K.thick * 1.3, 14).rotateX(Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: C.color, emissive: C.emissive, flatShading: true }), C.count);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'coinRush';
    this.round = 0;
    this.mine = 0; // bitmask of coins I took this round
    this.over = 0; // s until the next round (after everything was taken)
    this.time = 0;
    this.layout();
  }

  layout() {
    const C = CONFIG.rush;
    const rnd = mulberry32(this.seedBase + this.round * 7919);
    this.coins = [];
    for (let tries = 0; this.coins.length < C.count && tries < 2000; tries++) {
      const a = rnd() * Math.PI * 2, r = C.radius[0] + rnd() * (C.radius[1] - C.radius[0]);
      const x = C.center[0] + Math.cos(a) * r, z = C.center[1] + Math.sin(a) * r;
      if (this.world.blocked(x, z, 0.8) || this.coins.some((c) => Math.hypot(c.x - x, c.z - z) < 8)) continue;
      this.coins.push({ x, z, y: this.world.groundAt(x, z, CONFIG.ground.layers.road) + CONFIG.coins.height });
    }
    this.mine = 0;
  }

  // the state numbers to send: [round, mask 0-4, mask 5-9, mask 10-14, mask 15-19]
  stateBits() {
    return [this.round, ...[0, 1, 2, 3].map((k) => (this.mine >> (k * 5)) & 31)];
  }

  // others: [{name, round, mask}]; returns {took: n coins I just took, banner text}
  update(dt, circles, others) {
    const C = CONFIG.rush;
    this.time += dt;
    // a friend is already on a later round: catch up
    const ahead = others.reduce((m, o) => Math.max(m, o.round), this.round);
    if (ahead > this.round) { this.round = ahead; this.over = 0; this.layout(); }
    const theirs = others.filter((o) => o.round === this.round);
    const takenBy = (i) => !!(this.mine & (1 << i)) || theirs.some((o) => o.mask & (1 << i));
    let took = 0;
    if (this.over <= 0) {
      this.coins.forEach((c, i) => {
        if (takenBy(i)) return;
        for (const k of circles) {
          if (Math.hypot(k.x - c.x, k.z - c.z) < k.r + CONFIG.coins.radius * 1.3) { this.mine |= 1 << i; took++; break; }
        }
      });
    }
    // draw
    const q = new THREE.Quaternion().setFromAxisAngle(_up, this.time * 4);
    this.coins.forEach((c, i) => {
      if (this.over > 0 || takenBy(i)) { this.mesh.setMatrixAt(i, ZERO); return; }
      _m.compose(_p.set(c.x, c.y + Math.sin(this.time * 3 + i) * 0.12, c.z), q, _s.setScalar(1));
      this.mesh.setMatrixAt(i, _m);
    });
    for (let i = this.coins.length; i < C.count; i++) this.mesh.setMatrixAt(i, ZERO);
    this.mesh.instanceMatrix.needsUpdate = true;

    // scores this round
    const count = (m) => { let n = 0; for (let x = m; x; x &= x - 1) n++; return n; };
    const scores = [{ name: 'vos', n: count(this.mine) }, ...theirs.map((o) => ({ name: o.name, n: count(o.mask) }))].sort((a, b) => b.n - a.n);
    const left = this.coins.filter((c, i) => !takenBy(i)).length;
    let winner = null;
    if (left === 0 && this.over <= 0) { this.over = C.nextRound; winner = scores[0]; }
    if (this.over > 0) {
      this.over -= dt;
      if (this.over <= 0) { this.round++; this.layout(); }
    }
    const banner = this.over > 0 ? `Próxima carrera de monedas en ${Math.ceil(this.over)} s`
      : `Carrera de monedas · quedan ${left} · ${scores.slice(0, 4).map((s) => `${s.name} ${s.n}`).join(' · ')}`;
    return { took, banner, winner, pins: this.coins.filter((c, i) => this.over <= 0 && !takenBy(i)) };
  }
}

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
