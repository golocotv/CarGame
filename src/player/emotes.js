// Emotes: wave, dance, clap, high five. Limb poses for players (Character.setPose) and townspeople
// (PeopleMeshes pose), plus the little star burst when two hands meet.
// Character arms: armL is on the body's right (−X), armR on its left (+X); rotation.x < 0 raises an arm forward/up,
// rotation.z swings it sideways (armL: − = out, armR: + = out).
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export const EMOTES = () => CONFIG.emotes.list; // index + 1 travels over the network (0 = none)

// player / remote player pose at time t (s) into the emote; slapAge: s since the high five landed (−1 = not yet)
export function emotePose(name, t, slapAge = -1) {
  const p = { armL: 0, armR: 0, armLz: -0.08, armRz: 0.08, legL: 0, legR: 0, bob: 0, twist: 0 };
  if (name === 'wave') { // right hand up, waving side to side
    p.armL = -2.75;
    p.armLz = -0.35 + 0.35 * Math.sin(t * 9);
  } else if (name === 'dance') { // four silly moves in a row
    const len = CONFIG.emotes.danceMove, m = Math.floor(t / len) % 4, u = t - Math.floor(t / len) * len;
    if (m === 0) { // disco: point up, point down, other arm, hips swinging
      const k = Math.max(-1, Math.min(1, Math.sin(u * Math.PI * 4) * 3));
      p.armL = k > 0 ? -2.95 : -0.35; p.armLz = k > 0 ? -0.55 : -0.25;
      p.armR = k > 0 ? -0.35 : -2.95; p.armRz = k > 0 ? 0.25 : 0.55;
      p.twist = 0.35 * k; p.bob = 0.05 * Math.abs(k);
      p.legL = 0.15 * k; p.legR = -0.15 * k;
    } else if (m === 1) { // chicken: flap the wings, bob the body, peck forward
      const f = 0.5 + 0.5 * Math.sin(u * 16);
      p.armL = p.armR = -0.25;
      p.armLz = -(0.15 + 1.1 * f); p.armRz = 0.15 + 1.1 * f;
      p.lean = 0.25 + 0.15 * Math.sin(u * 8);
      p.legL = 0.35 * Math.sin(u * 8); p.legR = -0.35 * Math.sin(u * 8);
      p.bob = 0.04 * f;
    } else if (m === 2) { // spin with the arms out
      p.twist = (u / len) * Math.PI * 2;
      p.armL = p.armR = -0.2; p.armLz = -1.45; p.armRz = 1.45;
      p.bob = 0.05 * Math.abs(Math.sin(u * 8));
    } else { // jumping jacks
      const j = 0.5 - 0.5 * Math.cos(u * Math.PI * 2 * 1.75);
      p.armLz = -(0.15 + 2.7 * j); p.armRz = 0.15 + 2.7 * j;
      p.legLz = -0.12 - 0.35 * j; p.legRz = 0.12 + 0.35 * j;
      p.bob = 0.2 * Math.abs(Math.sin(u * Math.PI * 1.75));
    }
  } else if (name === 'clap') { // hands in front, meeting
    const k = 0.5 + 0.5 * Math.sin(t * 14);
    p.armL = p.armR = -1.25;
    p.armLz = 0.12 + 0.26 * k; p.armRz = -p.armLz;
  } else if (name === 'five') { // right hand up and forward, slightly inward; pushes forward at the slap
    const push = slapAge >= 0 && slapAge < 0.25 ? Math.sin((slapAge / 0.25) * Math.PI) * 0.5 : 0;
    p.armL = -2.45 + push;
    p.armLz = 0.22;
    p.armR = -0.2;
  }
  return p;
}

// townspeople (instanced: arms only rotate forward/back; pose.armR is their right arm)
export function npcEmotePose(act, out) {
  const t = Math.max(0, act.t);
  out.legL = out.legR = 0; out.lean = 0; out.armL = 0; out.armR = 0;
  if (act.t < 0) return out; // about to react: just stand and look
  if (act.name === 'wave') out.armR = -2.7 + 0.3 * Math.sin(t * 9);
  else if (act.name === 'dance') { // arms up, waving them, swaying
    const s = Math.sin(t * 7);
    out.armL = -2.6 + 0.5 * s; out.armR = -2.6 - 0.5 * s;
    out.legL = 0.25 * s; out.legR = -0.25 * s;
    out.lean = 0.12 * Math.sin(t * 3.5);
  }
  else if (act.name === 'clap') out.armL = out.armR = -1.3 + 0.15 * Math.sin(t * 14);
  else if (act.name === 'five') {
    const age = act.slap >= 0 ? act.t - act.slap : -1;
    out.armR = -2.45 + (age >= 0 && age < 0.25 ? Math.sin((age / 0.25) * Math.PI) * 0.5 : 0);
  }
  return out;
}

// star burst where two hands meet
export class Burst {
  constructor(col = CONFIG.emotes.burst.color) {
    const B = CONFIG.emotes.burst;
    this.mesh = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: col }), B.count);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.dirs = [];
    for (let i = 0; i < B.count; i++) {
      const a = (i / B.count) * Math.PI * 2, up = 0.3 + 0.7 * ((i * 0.618) % 1);
      this.dirs.push(new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize());
    }
    this.at = new THREE.Vector3();
    this.t = 0;
  }

  fire(x, y, z) {
    this.at.set(x, y, z);
    this.t = 0;
    this.mesh.visible = true;
  }

  update(dt) {
    if (!this.mesh.visible) return;
    const B = CONFIG.emotes.burst;
    this.t += dt;
    const k = this.t / B.time;
    if (k >= 1) { this.mesh.visible = false; return; }
    for (let i = 0; i < B.count; i++) {
      _p.copy(this.dirs[i]).multiplyScalar(B.speed * this.t).add(this.at);
      _m.compose(_p, _q.setFromAxisAngle(this.dirs[i], this.t * 8), _s.setScalar(B.size * (1 - k * k)));
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const _p = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
