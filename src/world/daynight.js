// Day and night. The time of day comes from the clock (everyone in a room sees the same sky).
// Changes the sun, sky, fog and ambient light; at night: stars, glowing streetlights with pools of light,
// and headlights on traffic (instanced glows + light on the road). ?debug&hour=0..1 freezes the time
// (0 = morning, 0.5 = afternoon, 0.65 = sunset, 0.8 = night).
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class DayNight {
  constructor(scene, { sun, hemi, sky }, lamps) {
    const D = CONFIG.dayNight;
    this.scene = scene; this.sun = sun; this.hemi = hemi; this.sky = sky;
    this.keys = D.keys.map((k) => ({ ...k, top: new THREE.Color(k.top), horizon: new THREE.Color(k.horizon), sunColor: new THREE.Color(k.sunColor), hemiSky: new THREE.Color(k.hemiSky) }));
    const p = new URLSearchParams(location.search);
    this.fixed = p.has('debug') && p.has('hour') ? Math.max(0, Math.min(1, Number(p.get('hour')) || 0)) : null;
    this.night = 0;
    this.skyTimer = 0;
    this.top = new THREE.Color(); this.horizon = new THREE.Color();

    // stars: points on the upper half of the sky dome (they move with it)
    const n = D.stars, pos = new Float32Array(n * 3), r = CONFIG.sky.radius * 0.95;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, y = 0.08 + Math.random() * 0.92, h = Math.sqrt(1 - y * y);
      pos.set([Math.cos(a) * h * r, y * r, Math.sin(a) * h * r], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: '#FFFFFF', size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(sg, this.starMat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -1;
    sky.add(this.stars);

    // streetlights: a glowing globe and a warm pool of light on the ground under each one
    const L = D.lamp, h = CONFIG.props.lampHeight + 0.4;
    this.globeMat = new THREE.MeshBasicMaterial({ color: L.color, transparent: true, opacity: 0, depthWrite: false, fog: false });
    this.poolMat = new THREE.MeshBasicMaterial({ color: L.color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -30 });
    this.globes = new THREE.InstancedMesh(new THREE.SphereGeometry(L.glow, 10, 6), this.globeMat, Math.max(1, lamps.length));
    this.pools = new THREE.InstancedMesh(new THREE.CircleGeometry(L.pool, 18).rotateX(-Math.PI / 2), this.poolMat, Math.max(1, lamps.length));
    const m = new THREE.Matrix4();
    lamps.forEach(([x, z], i) => {
      this.globes.setMatrixAt(i, m.makeTranslation(x, h, z));
      this.pools.setMatrixAt(i, m.makeTranslation(x, CONFIG.dayNight.lamp.poolY, z)); // above curbs and plaza paving
    });
    for (const o of [this.globes, this.pools]) { o.count = lamps.length; o.computeBoundingSphere(); o.visible = false; scene.add(o); }

    // traffic headlights (instanced, filled every frame at night)
    const H = D.traffic;
    this.headMat = new THREE.MeshBasicMaterial({ color: CONFIG.car.lightColors.head, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    this.beamMat = new THREE.MeshBasicMaterial({ color: CONFIG.car.lightColors.head, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -30 });
    this.heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 5), this.headMat, H.max * 2);
    this.beams = new THREE.InstancedMesh(new THREE.PlaneGeometry(H.beamWidth, H.beamLength).rotateX(-Math.PI / 2), this.beamMat, H.max);
    for (const o of [this.heads, this.beams]) { o.frustumCulled = false; o.count = 0; o.visible = false; scene.add(o); }
  }

  // 0..1 through the day cycle (0 = morning)
  get phase() {
    if (this.fixed !== null) return this.fixed;
    return ((Date.now() / 1000) / (CONFIG.dayNight.cycleMin * 60) + CONFIG.dayNight.offset) % 1;
  }

  update(dt, camera, vehicles = []) {
    const t = this.phase, K = this.keys;
    let i = 0;
    while (i < K.length - 1 && K[i + 1].t <= t) i++;
    const a = K[i], b = K[Math.min(i + 1, K.length - 1)];
    const u = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    const lerp = (x, y) => x + (y - x) * u;
    this.night = lerp(a.night, b.night);

    // sun across the sky (east in the morning, west in the evening); a dim bluish moon at night
    const D = CONFIG.dayNight, dayT = Math.min(1, t / D.sunsetAt);
    const el = THREE.MathUtils.degToRad(Math.max(D.minElevation, Math.sin(dayT * Math.PI) * D.maxElevation));
    const az = THREE.MathUtils.degToRad(D.sunriseAz + (D.sunsetAz - D.sunriseAz) * dayT);
    this.sun.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    this.sun.intensity = lerp(a.sun, b.sun);
    this.sun.color.copy(a.sunColor).lerp(b.sunColor, u);
    this.hemi.intensity = lerp(a.hemi, b.hemi);
    this.hemi.color.copy(a.hemiSky).lerp(b.hemiSky, u);
    this.top.copy(a.top).lerp(b.top, u);
    this.horizon.copy(a.horizon).lerp(b.horizon, u);
    this.scene.background.copy(this.horizon);
    this.scene.fog.color.copy(this.horizon);
    this.skyTimer -= dt;
    if (this.skyTimer <= 0) { this.skyTimer = 0.5; this.paintSky(); }

    const n = this.night;
    this.starMat.opacity = Math.max(0, n * 1.2 - 0.2);
    this.stars.visible = n > 0.05;
    for (const o of [this.globes, this.pools]) o.visible = n > 0.05;
    this.globeMat.opacity = Math.min(1, n * 1.5);
    this.poolMat.opacity = D.lamp.poolOpacity * n;

    // traffic headlights
    const H = D.traffic;
    this.heads.visible = this.beams.visible = n > 0.05;
    if (n <= 0.05) return;
    this.headMat.opacity = Math.min(1, n * 1.4);
    this.beamMat.opacity = H.beamOpacity * n;
    let k = 0, j = 0;
    const cx = camera.position.x, cz = camera.position.z;
    for (const v of vehicles) {
      if (!v.active || j >= H.max || Math.abs(v.x - cx) > H.range || Math.abs(v.z - cz) > H.range) continue;
      const f = { x: Math.sin(v.heading), z: Math.cos(v.heading) }, l = { x: f.z, z: -f.x };
      const half = v.K.length / 2 + 0.05, y = v.y + Math.min(0.75, v.K.height * 0.45);
      const sides = v.kind === 'moto' || v.kind === 'bike' ? [0] : [-1, 1];
      for (const s of sides) {
        const w = s * (v.K.width / 2 - 0.3);
        _m.makeTranslation(v.x + f.x * half + l.x * w, y, v.z + f.z * half + l.z * w);
        this.heads.setMatrixAt(k++, _m);
      }
      _m.makeRotationY(v.heading).setPosition(v.x + f.x * (half + H.beamLength / 2), v.y + 0.08, v.z + f.z * (half + H.beamLength / 2));
      this.beams.setMatrixAt(j++, _m);
    }
    this.heads.count = k; this.beams.count = j;
    this.heads.instanceMatrix.needsUpdate = this.beams.instanceMatrix.needsUpdate = true;
  }

  paintSky() {
    const geo = this.sky.geometry, pos = geo.attributes.position, col = geo.attributes.color, S = CONFIG.sky;
    for (let i = 0; i < pos.count; i++) {
      const k = Math.pow(Math.max(pos.getY(i) / S.radius, 0), S.exponent);
      _c.copy(this.horizon).lerp(this.top, k);
      col.setXYZ(i, _c.r, _c.g, _c.b);
    }
    col.needsUpdate = true;
  }
}

const _m = new THREE.Matrix4(), _c = new THREE.Color();
