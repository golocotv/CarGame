// Puffs of tire smoke / dust (drifting, landing a jump). One instanced mesh; each puff grows and fades out.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class Smoke {
  constructor() {
    const S = CONFIG.ramps.smoke;
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 0),
      new THREE.MeshBasicMaterial({ color: S.color, transparent: true, opacity: 0.45, depthWrite: false }), S.puffs);
    this.mesh.frustumCulled = false;
    this.puffs = Array.from({ length: S.puffs }, () => ({ t: 1, life: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), size: 1 }));
    this.next = 0;
  }

  emit(x, y, z, n = 1, size = 1, spread = 0.6) {
    for (let i = 0; i < n; i++) {
      const p = this.puffs[this.next];
      this.next = (this.next + 1) % this.puffs.length;
      p.t = 0; p.life = 0.7 + Math.random() * 0.5; p.size = size * (0.7 + Math.random() * 0.6);
      p.p.set(x + (Math.random() - 0.5) * spread, y, z + (Math.random() - 0.5) * spread);
      p.v.set((Math.random() - 0.5) * 1.5, 0.8 + Math.random() * 0.8, (Math.random() - 0.5) * 1.5);
    }
  }

  update(dt) {
    let any = false;
    this.puffs.forEach((p, i) => {
      if (p.t >= p.life) { this.mesh.setMatrixAt(i, ZERO); return; }
      any = true;
      p.t += dt;
      p.p.addScaledVector(p.v, dt);
      const k = p.t / p.life, s = p.size * (0.4 + k * 1.4) * (1 - k * k);
      _m.compose(p.p, _q, _s.setScalar(Math.max(0.01, s)));
      this.mesh.setMatrixAt(i, _m);
    });
    this.mesh.visible = any;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
