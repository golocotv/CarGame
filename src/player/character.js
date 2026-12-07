// Low-poly person (~250 triangles): one mesh for body+head, one per limb (pivoting at shoulder/hip).
// Faces +Z in local space. Walk/run swing animation driven by distance travelled.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { GeoBuilder, color } from '../world/builder.js';
import { resolveLook } from './look.js';

function part(build) {
  const b = new GeoBuilder();
  build(b);
  return b.build();
}

function hairStyle(b, id, style, hair, accent) {
  if (style === 'bald') return;
  if (style === 'cap') { // cap in the shirt color, brim to the front
    b.box(id, 0, 1.745, -0.005, 0.235, 0.08, 0.245, accent);
    b.box(id, 0, 1.715, 0.17, 0.2, 0.025, 0.13, accent);
    b.box(id, 0, 1.64, -0.11, 0.23, 0.12, 0.04, hair);
    return;
  }
  b.box(id, 0, 1.73, -0.015, 0.23, 0.07, 0.24, hair); // top
  if (style === 'long') {
    b.box(id, 0, 1.5, -0.12, 0.25, 0.4, 0.06, hair); // down the back to the shoulders
    for (const x of [-1, 1]) b.box(id, x * 0.115, 1.6, -0.03, 0.035, 0.22, 0.16, hair); // sides
  } else {
    b.box(id, 0, 1.65, -0.11, 0.23, 0.18, 0.05, hair); // back
  }
}

// tapered 4-sided limb segment from y0 down to y1 (y0 > y1), centered on x/z
function taper(b, x, z, y0, y1, rTop, rBottom, col) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, y0 - y1, 4).rotateY(Math.PI / 4);
  b.geometry(g, new THREE.Matrix4().makeTranslation(x, (y0 + y1) / 2, z), col);
}

// hats sit on a 1.75 m person's head (top of the head at y ≈ 1.75); the rig scales them with the body
function hatGeometry(H) {
  const b = new GeoBuilder(), c = color(H.color);
  const cyl = (r0, r1, h, y, n, col, tiltX = 0) => b.geometry(new THREE.CylinderGeometry(r0, r1, h, n),
    new THREE.Matrix4().makeTranslation(0, y, -0.01).multiply(new THREE.Matrix4().makeRotationX(tiltX)), col);
  if (H.id === 'boina') { // flat beret, tipped back a little
    cyl(0.15, 0.13, 0.06, 1.775, 10, c, -0.15);
    cyl(0.012, 0.012, 0.04, 1.82, 4, c);
  } else if (H.id === 'sombrero') { // wide brim, round crown
    cyl(0.25, 0.25, 0.025, 1.73, 14, c);
    cyl(0.11, 0.13, 0.13, 1.8, 10, c);
    cyl(0.131, 0.131, 0.03, 1.76, 10, color('#3A2615'));
  } else if (H.id === 'galera') { // top hat with a band
    cyl(0.19, 0.19, 0.02, 1.745, 14, c);
    cyl(0.115, 0.115, 0.24, 1.87, 12, c);
    cyl(0.117, 0.117, 0.04, 1.775, 12, color(H.band || '#B8312F'));
  } else if (H.id === 'gorro') { // wool beanie with a pompom
    cyl(0.125, 0.125, 0.12, 1.745, 10, c);
    cyl(0.128, 0.128, 0.04, 1.69, 10, color('#F2F0EA'));
    b.geometry(new THREE.SphereGeometry(0.05, 6, 4), new THREE.Matrix4().makeTranslation(0, 1.83, -0.01), color('#F2F0EA'));
  } else if (H.id === 'cotillon') { // party cone
    b.geometry(new THREE.ConeGeometry(0.09, 0.26, 8), new THREE.Matrix4().makeTranslation(0.03, 1.87, -0.01).multiply(new THREE.Matrix4().makeRotationZ(-0.2)), c);
    b.geometry(new THREE.SphereGeometry(0.035, 6, 4), new THREE.Matrix4().makeTranslation(0.06, 2.0, -0.01), color('#FFD54A'));
  } else if (H.id === 'corona') { // band with five points
    cyl(0.13, 0.12, 0.07, 1.77, 10, c);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      b.geometry(new THREE.ConeGeometry(0.035, 0.09, 4),
        new THREE.Matrix4().makeTranslation(Math.sin(a) * 0.115, 1.845, Math.cos(a) * 0.115 - 0.01), c);
    }
  }
  return b.build();
}

// accessories (one at a time), same scale as the hats
function extraGeometry(E) {
  const b = new GeoBuilder(), id = new THREE.Matrix4(), c = color(E.color || '#222222');
  if (E.id === 'anteojos') {
    const black = color('#141414');
    for (const x of [-0.055, 0.055]) b.box(id, x, 1.665, 0.125, 0.085, 0.055, 0.02, black);
    b.box(id, 0, 1.675, 0.125, 0.04, 0.015, 0.02, black);
    for (const x of [-1, 1]) b.box(id, x * 0.108, 1.67, 0.06, 0.012, 0.015, 0.13, black);
  } else if (E.id === 'bufanda') {
    b.box(id, 0, 1.47, 0, 0.27, 0.08, 0.26, c);
    b.box(id, 0.07, 1.33, 0.14, 0.08, 0.26, 0.04, c);
    b.box(id, 0.07, 1.2, 0.145, 0.085, 0.03, 0.045, color('#F2F0EA'));
  } else if (E.id === 'mochila') {
    b.box(id, 0, 1.2, -0.2, 0.3, 0.36, 0.13, c);
    b.box(id, 0, 1.12, -0.27, 0.22, 0.14, 0.03, color('#C2621C'));
    for (const x of [-0.1, 0.1]) b.box(id, x, 1.25, 0.15, 0.04, 0.4, 0.02, color('#5A3A1A'));
  } else if (E.id === 'camiseta') { // sky-blue and white stripes, front and back
    const sky = color('#74B9E8');
    for (const x of [-0.12, 0, 0.12]) for (const z of [-1, 1]) b.box(id, x, 1.2, z * 0.176, 0.055, 0.5, 0.01, sky);
  } else if (E.id === 'capa') {
    b.geometry(new THREE.BoxGeometry(0.44, 0.8, 0.03), new THREE.Matrix4().makeTranslation(0, 1.06, -0.2).multiply(new THREE.Matrix4().makeRotationX(0.12)), c);
    b.box(id, 0, 1.46, -0.03, 0.3, 0.05, 0.3, c); // collar
  }
  return b.build();
}

export class Character {
  // look: from player/look.js (indices); null = the default look
  constructor(look = null) {
    const C = CONFIG.player;
    const L = resolveLook(look);
    const s = L.height / 1.75; // proportions below are for a 1.75 m person
    this.scale = s;
    const skin = color(L.skin), hair = color(L.hair), jeans = color(L.pants), shoes = color(L.shoes);
    const shirt = color(L.shirt);
    const id = new THREE.Matrix4();
    const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.material = material;
    this.hatN = 0;
    this.extraN = 0;

    this.group = new THREE.Group();
    this.group.name = 'player';
    this.tumble = new THREE.Group(); // knocked over by a car: the body tumbles, the shadow stays on the ground
    this.group.add(this.tumble);
    this.rig = new THREE.Group(); // bobs and leans
    this.tumble.add(this.rig);

    const body = part((b) => {
      taper(b, 0, 0, 1.47, 0.92, 0.27, 0.22, shirt); // torso
      b.box(id, 0, 0.9, 0, 0.36, 0.12, 0.22, jeans); // hips
      b.box(id, 0, 1.52, 0, 0.1, 0.1, 0.1, skin); // neck
      b.box(id, 0, 1.63, 0.01, 0.21, 0.24, 0.22, skin); // head
      b.box(id, 0, 1.62, 0.125, 0.04, 0.05, 0.03, skin); // nose: shows which way it faces
      hairStyle(b, id, L.hairStyle, hair, shirt);
    });
    this.rig.add(new THREE.Mesh(body, material));

    const arm = part((b) => {
      taper(b, 0, 0, 0, -0.3, 0.07, 0.06, shirt); // sleeve
      taper(b, 0, 0, -0.3, -0.58, 0.05, 0.045, skin); // forearm
      b.box(id, 0, -0.63, 0, 0.07, 0.1, 0.08, skin); // hand
    });
    const leg = part((b) => {
      taper(b, 0, 0, 0, -0.82, 0.09, 0.065, jeans);
      b.box(id, 0, -0.85, 0.04, 0.11, 0.07, 0.25, shoes);
    });

    this.limbs = {};
    for (const [name, geo, x, y] of [
      ['armL', arm, -0.24, 1.42], ['armR', arm, 0.24, 1.42],
      ['legL', leg, -0.1, 0.89], ['legR', leg, 0.1, 0.89],
    ]) {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      pivot.add(new THREE.Mesh(geo, material));
      this.rig.add(pivot);
      this.limbs[name] = pivot;
    }
    this.rig.scale.setScalar(s);

    // fake contact shadow
    const S = C.shadow;
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(S.radius, 12).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: S.opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -20 }),
    );
    shadow.position.y = 0.01;
    this.group.add(shadow);
    this.shadow = shadow;

    this.phase = 0;
    this.amount = 0; // 0 idle .. 1 full swing
  }

  // hat number from CONFIG.shop.hats (index + 1; 0 = none)
  setHat(n) {
    if (n === this.hatN) return;
    this.hatN = n;
    if (this.hat) { this.rig.remove(this.hat); this.hat.geometry.dispose(); this.hat = null; }
    const H = CONFIG.shop.hats[n - 1];
    if (!H) return;
    const geo = hatGeometry(H);
    this.hat = new THREE.Mesh(geo, this.material);
    this.rig.add(this.hat);
  }

  // accessory number from CONFIG.shop.extras (index + 1; 0 = none)
  setExtra(n) {
    if (n === this.extraN) return;
    this.extraN = n;
    if (this.extra) { this.rig.remove(this.extra); this.extra.geometry.dispose(); this.extra = null; }
    const E = CONFIG.shop.extras[n - 1];
    if (!E) return;
    this.extra = new THREE.Mesh(extraGeometry(E), this.material);
    this.rig.add(this.extra);
  }

  // fixed limb pose while knocked over ({armL, armR, legL, legR} radians), or null to go back to walking
  setPose(p) {
    this.posed = !!p;
    if (!p) return;
    // optional: armLz/armRz, legLz/legRz (sideways), bob (m up), twist (body turn), lean (forward), radians
    this.limbs.armL.rotation.set(p.armL, 0, p.armLz ?? -0.3);
    this.limbs.armR.rotation.set(p.armR, 0, p.armRz ?? 0.3);
    this.limbs.legL.rotation.set(p.legL, 0, p.legLz ?? -0.15);
    this.limbs.legR.rotation.set(p.legR, 0, p.legRz ?? 0.15);
    this.rig.position.y = p.bob || 0;
    this.rig.rotation.x = p.lean || 0;
    this.rig.rotation.y = p.twist || 0;
  }

  // speed: current ground speed (m/s); dist: meters moved this frame
  animate(dt, speed, dist) {
    if (this.posed) { this.limbs.legL.rotation.z = this.limbs.legR.rotation.z = 0; this.rig.rotation.y = 0; this.posed = false; }
    const C = CONFIG.player;
    const runT = THREE.MathUtils.clamp((speed - C.walkSpeed) / (C.runSpeed - C.walkSpeed), 0, 1);
    const target = speed > 0.05 ? 1 : 0;
    this.amount += (target - this.amount) * Math.min(1, dt * 8);
    // a full leg cycle every stride (runs take longer strides)
    const stride = C.strideLength * (1 + runT * 0.6);
    this.phase += (dist / stride) * Math.PI * 2;

    const swing = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(C.walkSwingDeg, C.runSwingDeg, runT)) * this.amount;
    const sw = Math.sin(this.phase) * swing;
    this.limbs.legL.rotation.x = sw;
    this.limbs.legR.rotation.x = -sw;
    this.limbs.armL.rotation.x = -sw * 0.8;
    this.limbs.armR.rotation.x = sw * 0.8;
    // elbows out a bit when running
    this.limbs.armL.rotation.z = -0.05 - runT * 0.1;
    this.limbs.armR.rotation.z = 0.05 + runT * 0.1;
    this.rig.position.y = Math.abs(Math.cos(this.phase)) * C.bob * (1 + runT) * this.amount;
    this.rig.rotation.x = THREE.MathUtils.degToRad(C.runLeanDeg) * runT * this.amount;
  }
}
