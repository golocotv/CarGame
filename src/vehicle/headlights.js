// Headlight glows at the front of a vehicle: a bright core and a soft halo on each side, facing forward.
// Used to flash the lights (and at night). Two small additive meshes per vehicle; hidden when off.
import * as THREE from 'three';
import { CONFIG } from '../config.js';

const CORE = new THREE.CircleGeometry(0.16, 10);
const HALO = new THREE.CircleGeometry(0.55, 14);
CORE.userData.shared = HALO.userData.shared = true;

export class Headlights {
  // size: {length, width, height} of the vehicle; single: one lamp in the middle (motos, bikes)
  constructor(size, single = false) {
    const col = CONFIG.car.lightColors.head;
    this.group = new THREE.Group();
    this.core = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false });
    this.halo = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const y = Math.min(0.75, size.height * 0.45), z = size.length / 2 + 0.04;
    for (const x of single ? [0] : [-1, 1].map((s) => s * (size.width / 2 - 0.3))) {
      const c = new THREE.Mesh(CORE, this.core), h = new THREE.Mesh(HALO, this.halo);
      c.position.set(x, y, z); h.position.set(x, y, z + 0.02);
      this.group.add(c, h);
    }
    // light on the road ahead (at night)
    const D = CONFIG.dayNight.traffic;
    this.beamMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -30 });
    this.beam = new THREE.Mesh(new THREE.PlaneGeometry(D.beamWidth, D.beamLength).rotateX(-Math.PI / 2), this.beamMat);
    this.beam.position.set(0, 0.08, z + D.beamLength / 2);
    this.group.add(this.beam);
    this.group.visible = false;
    this.flashT = 0;
    this.base = 0; // steady level (night)
  }

  flash() { this.flashT = 0.6; }

  update(dt) {
    this.flashT = Math.max(0, this.flashT - dt);
    // two quick blinks
    const blink = this.flashT > 0 && (this.flashT > 0.45 || (this.flashT < 0.3 && this.flashT > 0.15)) ? 1 : 0;
    const level = Math.max(this.base, blink);
    this.group.visible = level > 0.01;
    this.core.opacity = level;
    this.halo.opacity = 0.45 * level;
    this.beam.visible = this.base > 0.05;
    this.beamMat.opacity = CONFIG.dayNight.traffic.beamOpacity * this.base;
  }
}
