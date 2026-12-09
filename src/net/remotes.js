// Other players: their character and their car, drawn from network snapshots shown a little in the past
// (CONFIG.net.interpDelay) and interpolated, plus a name label. Also gives collision circles for them.
import { emotePose } from '../player/emotes.js';
import { Headlights } from '../vehicle/headlights.js';
import { Bubble } from '../ui/bubble.js';
import { applyCarMods } from '../vehicle/carmods.js';
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Character } from '../player/character.js';
import { CarModel } from '../vehicle/carModel.js';
import { resolveLook } from '../player/look.js';
import { poseBody } from '../player/player.js';
import { vehicleModel, sirenPhase, SEATS, PERSON_HIP } from '../npc/models.js';
import { driveSpec, flipBody } from '../vehicle/car.js';
import { makeParachute, makeFlames } from '../player/secrets.js';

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

// vehicle kinds and paint colors travel as indices into these lists (same on every device)
export const VEHICLE_KINDS = ['own', ...Object.keys(CONFIG.npc.kinds)];
const PAINTS = [...new Set([CONFIG.car.color, ...CONFIG.avatar.carColors, ...Object.values(CONFIG.npc.kinds).flatMap((k) => k.colors), ...CONFIG.shop.paints.map((p) => p.hex)])];
export function paintIndex(hex) { return Math.max(0, PAINTS.indexOf(hex)); }

class RemotePlayer {
  constructor(p) {
    this.id = p.id;
    this.name = p.name;
    this.group = new THREE.Group();
    this.character = new Character(p.look);
    this.ownPaint = paintIndex(resolveLook(p.look).car);
    this.group.add(this.character.group);
    this.parachute = null; // made the first time they use it
    this.size = 1; // giant (secret)
    this.label = makeLabel(p.name);
    this.group.add(this.label);
    this.bubble = new Bubble();
    this.group.add(this.bubble.sprite);
    this.said = 0;
    this.group.visible = false; // until the first snapshot
    this.snaps = [];
    this.ready = false;
    this.circles = [];
    this.prevPos = null;
    this.vehicle = null; // {kind, paint, group, body?, model?, spec}
    this.setVehicle(0, this.ownPaint);
  }

  // what they drive (or their own parked car): rebuilt when it changes
  setVehicle(kindIdx, paintIdx) {
    const kind = VEHICLE_KINDS[Math.max(0, Math.min(VEHICLE_KINDS.length - 1, Math.round(kindIdx)))];
    const paint = PAINTS[Math.max(0, Math.min(PAINTS.length - 1, Math.round(paintIdx)))];
    if (this.vehicle && this.vehicle.kind === kind && this.vehicle.paint === paint) return;
    if (this.vehicle) {
      if (this.character.group.parent !== this.group) this.group.add(this.character.group);
      this.group.remove(this.vehicle.group);
      disposeTree(this.vehicle.group);
    }
    const v = { kind, paint, spec: driveSpec(kind) };
    if (kind === 'own') { v.model = new CarModel(paint); v.group = v.model.group; }
    else { v.group = new THREE.Group(); v.body = vehicleModel(kind, paint); v.group.add(v.body); }
    v.lights = new Headlights(v.spec.size, v.spec.twoWheel);
    (v.body || v.model.body).add(v.lights.group);
    v.flames = makeFlames(v.spec.size); // secret turbo
    v.group.add(v.flames);
    this.group.add(v.group);
    this.vehicle = v;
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
    if (a.d[16] !== b.d[16] || a.d[17] !== b.d[17]) a = b; // switched vehicles: don't blend two different ones
    const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
    const A = a.d, B = b.d;
    const L = (i) => A[i] + (B[i] - A[i]) * k;
    const ang = (i) => A[i] + wrap(B[i] - A[i]) * k;
    const driving = B[0] === 1;
    const passenger = B[0] === 2; // riding in someone's vehicle: [1..3] is that vehicle's position
    this.passenger = passenger;
    this.rideWith = passenger ? Math.round(B[23]) - 1 : -1; // [23]: driver's player id + 1
    this.setVehicle(B[16], B[17]);
    const V = this.vehicle, spec = V.spec;

    // vehicle (always shown: their parked car, or what they drive)
    const vg = V.group;
    vg.position.set(L(6), L(7), L(8));
    vg.rotation.y = ang(9);
    if (V.model) V.model.pose(dt, L(12), L(13), L(10), L(11), 0);
    else {
      let lean = 0;
      if (spec.twoWheel) { // lean from speed and steering, as when driving it yourself
        const yawRate = (L(13) * Math.tan(L(12))) / spec.wheelbase;
        lean = -Math.max(-0.5, Math.min(0.5, Math.atan((L(13) * yawRate) / 9.8)));
      }
      V.body.rotation.set(-L(10), 0, L(11) + lean);
      const siren = V.body.userData.siren;
      if (siren) { const ph = sirenPhase(now); siren.forEach((m, i) => { m.visible = ph === i; }); }
      V.lean = lean;
    }
    // [43], [44]: flips and barrel rolls in the air; [45] bits: 1 giant, 2 parachute, 4 turbo
    flipBody(V.body || V.model.body, L(10), L(11) + (V.lean || 0), ang(43), ang(44), spec.size.height / 2);
    const sec = Math.round(B[45]) | 0;
    V.flames.visible = (sec & 4) !== 0;
    if (V.flames.visible) V.flames.userData.flicker(now);

    // character: walking, knocked over, riding a moto/bike, or hidden inside a car
    const ch = this.character, riding = driving && spec.twoWheel;
    if (riding) {
      if (ch.group.parent !== V.body) {
        V.body.add(ch.group);
        const S = SEATS[V.kind];
        ch.group.position.set(0, S.y - PERSON_HIP * ch.scale, S.z);
        ch.group.rotation.set(0, 0, 0);
        ch.tumble.position.set(0, 0, 0); ch.tumble.rotation.set(0, 0, 0);
        ch.shadow.visible = false;
      }
      this.pedal = (this.pedal || 0) + (Math.abs(L(13)) * dt / 4.5) * Math.PI * 2;
      ch.setPose(V.kind === 'moto' ? { legL: -0.8, legR: -0.8, armL: -1.1, armR: -1.1 }
        : { legL: -1.05 + 0.45 * Math.sin(this.pedal), legR: -1.05 - 0.45 * Math.sin(this.pedal), armL: -1.0, armR: -1.0 });
      ch.rig.rotation.x = SEATS[V.kind].lean;
    } else if (ch.group.parent !== this.group) {
      this.group.add(ch.group);
      ch.shadow.visible = true;
      ch.setPose(null);
      ch.rig.rotation.x = 0;
    }
    const onTrain = passenger && this.rideWith === 99; // [23] = 100: sitting in the trencito (shown sitting)
    ch.group.visible = ((!driving || riding) && !passenger) || onTrain;
    this.character.setHat(Math.max(0, Math.min(CONFIG.shop.hats.length, Math.round(B[20])))); // [20]: hat (0 = none)
    this.character.setExtra(Math.max(0, Math.min(CONFIG.shop.extras.length, Math.round(B[36])))); // [36]: accessory
    if (V.model) applyCarMods(V.model, Math.round(B[37]) & 7); // [37]: their own car's extras
    // [21]: bits: 1 = horn held, 2 = flashing the headlights
    const bits = Math.round(B[21]) | 0;
    this.horn = driving && (bits & 1) !== 0;
    this.spraying = driving && (bits & 4) !== 0;
    if (bits & 2 && !this.flashing) V.lights.flash();
    this.flashing = (bits & 2) !== 0;
    V.lights.update(dt);
    this.driving = driving;
    // emote: [18] = index + 1 into CONFIG.emotes.list (0 = none), [19] = seconds into it
    const emote = !driving && B[18] >= 1 ? CONFIG.emotes.list[Math.round(B[18]) - 1] || null : null;
    this.emote = emote;
    this.emoteT = emote ? L(19) : 0;
    if (!emote) this.slapAt = -1;
    if (onTrain) {
      poseBody(ch, L(1), L(2), L(3), ang(4), { tilt: 0, lift: 0, air: 0 });
      ch.setPose({ legL: -1.45, legR: -1.45, armL: -0.4, armR: -0.4 });
      this.prevPos = null;
    } else if (!driving && !passenger) {
      const x = L(1), z = L(3);
      // knocked over: tilt and lift come straight from the newest snapshot (tumbling can't be interpolated)
      const kb = { tilt: B[14], lift: B[15], air: 0 };
      const flip = ang(41), twirl = ang(42); // [41], [42]: flips and twirls in the air
      poseBody(ch, x, L(2), z, (kb.tilt ? B[4] : ang(4)) + twirl, { ...kb, tilt: kb.tilt + flip });
      const moved = this.prevPos ? Math.hypot(x - this.prevPos.x, z - this.prevPos.z) : 0;
      const chute = (sec & 2) !== 0;
      if (chute && !this.parachute) { this.parachute = makeParachute(); ch.tumble.add(this.parachute); }
      if (this.parachute) this.parachute.visible = chute;
      if (kb.tilt || kb.lift) ch.setPose({ armL: -2.6, armR: -2.6, legL: 0.5, legR: -0.5 });
      else if (Math.abs(flip) > 0.05 || Math.abs(twirl) > 0.05) ch.setPose(CONFIG.tricks.tuckPose);
      else if (chute) ch.setPose({ armL: -2.9, armR: -2.9, armLz: 0.3, armRz: -0.3, legL: -0.25, legR: 0.2 });
      else if (emote) ch.setPose(emotePose(emote, this.emoteT, this.slapAt >= 0 ? this.emoteT - this.slapAt : -1));
      else ch.animate(dt, dt > 0 ? moved / dt : 0, moved);
      this.prevPos = { x, z };
    } else { this.prevPos = null; if (this.parachute) this.parachute.visible = false; }
    // giant: grows and shrinks smoothly
    this.size += (((sec & 1) && !driving && !passenger ? CONFIG.tricks.giant.scale : 1) - this.size) * (1 - Math.exp(-CONFIG.tricks.giant.grow * dt));
    if (Math.abs(this.size - 1) < 0.002) this.size = 1;
    ch.group.scale.setScalar(this.size);

    // label above the head, or above the vehicle
    const lp = driving ? vg.position : { x: L(1), y: L(2), z: L(3) };
    const lh = driving ? spec.size.height + (riding ? 1.2 : 0.7) : passenger ? 2.4 : CONFIG.net.labelHeight * this.size;
    this.label.position.set(lp.x, lp.y + lh, lp.z);
    // [22]: quick-chat phrase + 1 while its bubble is up
    const said = Math.round(B[22]) | 0;
    this.bubble.show(said > 0 && said <= CONFIG.chat.phrases.length ? said - 1 : -1);
    this.bubble.sprite.position.set(lp.x, lp.y + lh + 0.55, lp.z);
    this.newPhrase = said > 0 && said !== this.said;
    this.said = said;
    // races: [24] racing (race + 1), [25] last finished race + 1, [26] its time (tenths), [27] finish counter
    const fin = Math.round(B[27]);
    this.newFinish = this.finishCount !== undefined && fin !== this.finishCount ? { race: Math.round(B[25]) - 1, time: B[26] / 10 } : null;
    this.finishCount = fin;
    // mancha: [33] 0 not playing, 1 playing, 2 has it; [34] last tagged id + 1; [35] tag counter
    this.mancha = Math.round(B[33]); this.mTagged = Math.round(B[34]) - 1; this.mSeq = Math.round(B[35]);
    // team challenge: [38] round, [39] contribution, [40] flag (on the trencito / at the spot)
    this.team = { round: Math.round(B[38]), contrib: Math.max(0, B[39]), flag: B[40] ? 1 : 0 };
    // coin race: [28] round, [29..32] coins taken (5 bits each)
    this.rush = { round: Math.round(B[28]), mask: [29, 30, 31, 32].reduce((m, k, i) => m | ((Math.round(B[k]) & 31) << (i * 5)), 0) };

    // collision circles
    const f = { x: Math.sin(vg.rotation.y), z: Math.cos(vg.rotation.y) };
    const sv = L(13), speed = Math.abs(sv); // signed speed along the heading
    this.circles = spec.collisionCircles.map((o) => ({
      x: vg.position.x + f.x * o, z: vg.position.z + f.z * o, r: spec.collisionRadius, owner: this, type: 'player', speed,
      vx: f.x * sv, vz: f.z * sv,
    }));
    if (!driving && !passenger) this.circles.push({ x: L(1), z: L(3), r: CONFIG.player.radius, owner: this, type: 'player', speed: Math.abs(L(5)) });
    this.ready = true;
    this.group.visible = true;
  }

  dispose() {
    disposeTree(this.group);
  }
}

// dispose meshes, except geometry shared between vehicles (see vehicleModel)
function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
  });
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
