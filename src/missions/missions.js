// Missions. Townspeople with a yellow "!" over their head ask for:
//   taxi      "¡Llevame a …!"  pick them up in any vehicle (not a bike), drop them at the yellow beacon
//   delivery  "¿Me llevás este paquete a …?"  carry a box to the beacon (walking or driving)
// and driving a colectivo offers a route: stop at each beacon in turn.
// One mission at a time; the reward is coins. Everything here is local to this player.
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { pointInPoly } from '../world/builder.js';

export class Missions {
  // hooks: {award(n, text), toast(text), sound: {reward, pop}}
  constructor(city, spots, npcs, hooks) {
    this.city = city;
    this.npcs = npcs;
    this.hooks = hooks;
    this.group = new THREE.Group();
    this.group.name = 'missions';
    this.places = namedPlaces(city, spots);
    this.streets = city.streets.filter((s) => s.name && /^(primary|secondary|tertiary|residential|unclassified|living_street)$/.test(s.kind));
    this.givers = []; // {p (Pedestrian), type, name, dest, marker}
    this.active = null; // {type, name, dest: {x, z, label}, stage, ...}
    this.offer = null; // giver being talked to
    this.check = 0;
    this.busOffered = false;

    // beacon: a tall see-through light column with a ring on the ground
    const B = CONFIG.missions.beacon;
    const mat = new THREE.MeshBasicMaterial({ color: B.color, transparent: true, opacity: B.opacity, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.beacon = new THREE.Group();
    const col = new THREE.Mesh(new THREE.CylinderGeometry(B.radius, B.radius, B.height, 20, 1, true), mat);
    col.position.y = B.height / 2;
    const ring = new THREE.Mesh(new THREE.RingGeometry(B.radius * 0.8, B.radius, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: B.color, transparent: true, opacity: 0.7, depthWrite: false }));
    ring.position.y = 0.2;
    this.beacon.add(col, ring);
    this.ring = ring;
    this.beacon.visible = false;
    this.group.add(this.beacon);

    // the package you carry on deliveries
    this.box = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.3, 0.32), new THREE.MeshLambertMaterial({ color: '#B98A4E' }));
    this.box.position.set(0, 1.05, 0.32);

    this.ui = {
      banner: document.getElementById('mission'),
      text: document.querySelector('#mission .m-text'),
      offer: document.getElementById('mission-offer'),
      offerText: document.querySelector('#mission-offer .m-text'),
    };
    document.querySelector('#mission .m-cancel').addEventListener('click', (e) => { e.stopPropagation(); this.cancel(); });
    document.querySelector('#mission-offer .m-yes').addEventListener('click', (e) => { e.stopPropagation(); this.accept(); });
    document.querySelector('#mission-offer .m-no').addEventListener('click', (e) => { e.stopPropagation(); this.decline(); });
  }

  // ------------------------------------------------------------- per frame
  // ctx: {state, player, vehicle, ok (accept key)}; returns pins for the mini-map
  update(dt, ctx) {
    const M = CONFIG.missions;
    this.time = (this.time || 0) + dt;
    const me = ctx.state === 'driving' && ctx.vehicle ? ctx.vehicle.pos : ctx.player.pos;
    const speed = ctx.state === 'driving' && ctx.vehicle ? Math.abs(ctx.vehicle.speed) : 0;

    // keep a couple of townspeople with a "!" around
    this.check -= dt;
    if (this.check <= 0) { this.check = 1.5; this.refreshGivers(me); }
    for (const g of this.givers) {
      g.marker.position.set(g.p.pos.x, g.p.y + 2.35 * g.p.scale + Math.sin(this.time * 4) * 0.08, g.p.pos.z);
    }

    // talk: walk up to someone with a "!" (or pull up next to them in a vehicle)
    if (!this.active && !ctx.racing) {
      let near = null;
      for (const g of this.givers) {
        const d = Math.hypot(g.p.pos.x - me.x, g.p.pos.z - me.z);
        if (d < (ctx.state === 'driving' ? M.pickupReach : M.talkReach) && speed < M.stopSpeed) near = g;
      }
      // driving a colectivo: offer a route (once per time you get in)
      if (ctx.state === 'driving' && ctx.vehicle?.kind === 'bus') {
        if (!this.busOffered && speed < M.stopSpeed) { this.busOffered = true; near = this.busOffer(me); }
      } else this.busOffered = false;
      if (near !== this.offer && (near || this.offer?.type !== 'bus')) this.showOffer(near);
      if (this.offer && ctx.ok) this.accept();
    } else this.showOffer(null);

    const A = this.active;
    if (!A) { this.beacon.visible = false; return this.pins(); }
    this.ring.material.opacity = 0.45 + 0.3 * Math.sin(this.time * 5);
    if (A.type === 'taxi') this.updateTaxi(A, ctx, me, speed);
    else if (A.type === 'delivery') this.updateDelivery(A, ctx, me);
    else if (A.type === 'bus') this.updateBus(A, ctx, me, speed, dt);
    if (this.active) {
      const d = Math.hypot(A.dest.x - me.x, A.dest.z - me.z);
      this.ui.text.textContent = `${A.icon} ${A.text()} · ${Math.round(d)} m`;
    }
    return this.pins();
  }

  pins() {
    const out = this.givers.map((g) => ({ x: g.p.pos.x, z: g.p.pos.z, icon: '❗', edge: false }));
    if (this.active) out.push({ x: this.active.dest.x, z: this.active.dest.z, icon: '🏁', edge: true });
    return out;
  }

  refreshGivers(me) {
    const M = CONFIG.missions;
    // drop givers that left, got knocked over or ran off
    this.givers = this.givers.filter((g) => {
      const ok = g.p.active && g.p.giver === g && !g.p.knocked && g.p.mode !== 'flee'
        && Math.hypot(g.p.pos.x - me.x, g.p.pos.z - me.z) < M.giverRadius[1] * 1.6;
      if (!ok) this.dropGiver(g);
      return ok;
    });
    if (this.active || this.givers.length >= M.givers || !this.npcs) return;
    const cands = this.npcs.people.filter((p) => p.active && !p.giver && !p.keep && !p.knocked && p.mode !== 'flee' && !p.act
      && (() => { const d = Math.hypot(p.pos.x - me.x, p.pos.z - me.z); return d > M.giverRadius[0] && d < M.giverRadius[1]; })());
    if (!cands.length) return;
    const p = cands[Math.floor(Math.random() * cands.length)];
    const type = Math.random() < 0.6 ? 'taxi' : 'delivery';
    const dest = this.destination(p.pos);
    if (!dest) return;
    const g = { p, type, dest, name: M.names[Math.floor(Math.random() * M.names.length)], marker: markerSprite() };
    p.giver = g;
    this.group.add(g.marker);
    this.givers.push(g);
  }

  dropGiver(g) {
    this.group.remove(g.marker);
    if (g.p.giver === g) g.p.giver = null;
  }

  // a named place or a point on a named street, a fair distance from (x, z)
  destination(from) {
    const [d0, d1] = CONFIG.missions.destDistance;
    const ok = (x, z) => { const d = Math.hypot(x - from.x, z - from.z); return d > d0 && d < d1; };
    const places = this.places.filter((q) => ok(q.x, q.z));
    if (places.length && Math.random() < 0.45) return places[Math.floor(Math.random() * places.length)];
    for (let t = 0; t < 40; t++) {
      const s = this.streets[Math.floor(Math.random() * this.streets.length)];
      const i = Math.floor(Math.random() * (s.pts.length - 1)), u = Math.random();
      const x = s.pts[i][0] + (s.pts[i + 1][0] - s.pts[i][0]) * u, z = s.pts[i][1] + (s.pts[i + 1][1] - s.pts[i][1]) * u;
      if (ok(x, z)) return { x, z, label: `la calle ${streetName(s.name)}` };
    }
    return places[0] || null;
  }

  // ------------------------------------------------------------- offer / accept
  showOffer(g) {
    this.offer = g;
    document.body.classList.toggle('mission-offer', !!g);
    if (!g) return;
    this.ui.offerText.textContent = g.type === 'taxi' ? `${g.name}: «¡Llevame ${toPlace(g.dest.label)}!»`
      : g.type === 'delivery' ? `${g.name}: «¿Me llevás este paquete ${toPlace(g.dest.label)}?»`
      : 'Colectivo: ¿hacés el recorrido? Pará en cada parada';
    if (g.p) g.p.react('wave', this.hooks.playerPos().x, this.hooks.playerPos().z);
    document.exitPointerLock?.();
    this.hooks.sound.pop();
  }

  accept() {
    const g = this.offer;
    if (!g || this.active) return;
    this.showOffer(null);
    const M = CONFIG.missions;
    if (g.type === 'bus') { this.startBus(g); return; }
    const from = g.p.pos, dist = Math.hypot(g.dest.x - from.x, g.dest.z - from.z);
    const A = { type: g.type, name: g.name, dest: g.dest, p: g.p, colors: g.p.colors, reward: M.reward[g.type] + Math.round(dist / M.perMeters) };
    this.givers = this.givers.filter((q) => q !== g);
    this.group.remove(g.marker);
    g.p.giver = null;
    if (g.type === 'taxi') {
      A.icon = '🚕';
      A.stage = 'pickup'; // pickup -> ride
      A.text = () => (A.stage === 'pickup' ? `Buscá a ${A.name} con un vehículo` : `Llevá a ${A.name} ${toPlace(A.dest.label)}`);
      g.p.keep = true;
      const pp = this.hooks.playerPos();
      if (g.p.react('wait', pp.x, pp.z)) g.p.act.dur = Infinity; // stands there waiting
      this.showBeacon(g.p.pos.x, g.p.pos.z, false);
    } else {
      A.icon = '📦';
      A.text = () => `Llevá el paquete ${toPlace(A.dest.label)}`;
      this.hooks.carry(this.box, true);
      this.showBeacon(A.dest.x, A.dest.z);
      this.hooks.toast(`${A.name} te dio un paquete`);
    }
    this.active = A;
    document.body.classList.add('mission');
  }

  decline() {
    const g = this.offer;
    this.showOffer(null);
    if (g?.type === 'bus') return;
    if (g) { this.givers = this.givers.filter((q) => q !== g); this.dropGiver(g); }
  }

  cancel() {
    const A = this.active;
    if (!A) return;
    if (A.type === 'taxi' && A.p) { A.p.keep = false; if (A.p.act?.name === 'wait') A.p.act = null; }
    if (A.type === 'taxi' && A.stage === 'ride') this.hooks.dropOff(A.colors);
    if (A.type === 'delivery') this.hooks.carry(this.box, false);
    this.finish();
    this.hooks.toast('Misión cancelada');
  }

  finish() {
    this.active = null;
    this.beacon.visible = false;
    document.body.classList.remove('mission');
  }

  showBeacon(x, z, high = true) {
    this.beacon.position.set(x, 0, z);
    this.beacon.scale.set(high ? 1 : 0.6, high ? 1 : 0.15, high ? 1 : 0.6);
    this.beacon.visible = true;
  }

  // ------------------------------------------------------------- mission types
  updateTaxi(A, ctx, me, speed) {
    const M = CONFIG.missions;
    const inVehicle = ctx.state === 'driving' && ctx.vehicle && ctx.vehicle.kind !== 'bike';
    if (A.stage === 'pickup') {
      A.dest = { ...A.dest, x: A.p.pos.x, z: A.p.pos.z, real: A.dest.real || A.dest }; // go to the passenger first
      if (!A.p.active || A.p.knocked || A.p.mode === 'flee') { this.hooks.toast(`${A.name} se fue`); A.p.keep = false; this.finish(); return; }
      if (inVehicle && speed < M.stopSpeed && Math.hypot(A.p.pos.x - me.x, A.p.pos.z - me.z) < M.pickupReach) {
        A.p.keep = false;
        A.p.act = null;
        A.p.active = false; // in the car now
        A.stage = 'ride';
        A.dest = A.dest.real;
        A.kind = ctx.vehicle.kind;
        this.showBeacon(A.dest.x, A.dest.z);
        this.hooks.toast(`¡Subió ${A.name}!`);
        this.hooks.sound.pop();
      }
      return;
    }
    if (Math.hypot(A.dest.x - me.x, A.dest.z - me.z) < M.arriveReach && speed < M.stopSpeed) {
      if (!inVehicle) { if (!A.warned) { A.warned = true; this.hooks.toast(`${A.name} está en el auto: volvé a buscarl@`); } return; }
      this.hooks.dropOff(A.colors);
      const bonus = A.kind === 'taxi' ? M.taxiBonus : 0;
      this.finish();
      this.hooks.award(A.reward + bonus, `¡${A.name} llegó${bonus ? ' (en taxi)' : ''}!`);
      this.hooks.completed?.('taxi');
    }
  }

  updateDelivery(A, ctx, me) {
    if (Math.hypot(A.dest.x - me.x, A.dest.z - me.z) < CONFIG.missions.arriveReach) {
      this.hooks.carry(this.box, false);
      this.finish();
      this.hooks.award(A.reward, '¡Paquete entregado!');
      this.hooks.completed?.('delivery');
    }
  }

  busOffer(me) {
    // stops: road intersections along the way, each a fair distance from the last
    const nodes = this.city.roads?.nodes || [];
    const stops = [];
    let at = me;
    for (let i = 0; i < CONFIG.missions.busStops; i++) {
      const c = nodes.filter(([x, z]) => { const d = Math.hypot(x - at.x, z - at.z); return d > 90 && d < 200 && Math.hypot(x, z) < 450
        && stops.every((s) => Math.hypot(s.x - x, s.z - z) > 80); });
      if (!c.length) break;
      const [x, z] = c[Math.floor(Math.random() * c.length)];
      stops.push({ x, z, label: `la parada ${i + 1}` });
      at = { x, z };
    }
    return stops.length >= 2 ? { type: 'bus', stops } : null;
  }

  startBus(g) {
    const M = CONFIG.missions;
    const A = { type: 'bus', icon: '🚌', stops: g.stops, i: 0, wait: 0, reward: M.reward.bus };
    A.dest = A.stops[0];
    A.text = () => `Recorrido: parada ${A.i + 1} de ${A.stops.length}${A.wait > 0 ? ' · suben pasajeros…' : ''}`;
    this.active = A;
    this.showBeacon(A.dest.x, A.dest.z);
    document.body.classList.add('mission');
  }

  updateBus(A, ctx, me, speed, dt) {
    const M = CONFIG.missions;
    if (ctx.state !== 'driving' || ctx.vehicle?.kind !== 'bus') { this.hooks.toast('Recorrido cancelado: bajaste del colectivo'); this.finish(); return; }
    if (Math.hypot(A.dest.x - me.x, A.dest.z - me.z) < M.arriveReach && speed < M.stopSpeed) {
      A.wait += dt;
      if (A.wait >= M.busStopTime) {
        A.wait = 0;
        A.i++;
        this.hooks.sound.pop();
        if (A.i >= A.stops.length) { this.finish(); this.hooks.award(A.reward, '¡Recorrido completo!'); this.hooks.completed?.('bus'); return; }
        A.dest = A.stops[A.i];
        this.showBeacon(A.dest.x, A.dest.z);
      }
    } else A.wait = 0;
  }
}

// ------------------------------------------------------------- helpers
// "a" + place: "a el parque" -> "al parque"
function toPlace(label) { return label.startsWith('el ') ? `al ${label.slice(3)}` : `a ${label}`; }

function streetName(n) { return n.replace(/^\s*\d+\s*-\s*/, '').trim(); }

function namedPlaces(city, spots) {
  const out = [];
  if (spots?.basilica) out.push({ x: spots.basilica.door.x, z: spots.basilica.door.z, label: 'la Basílica' });
  out.push({ x: CONFIG.paintShop.at[0], z: CONFIG.paintShop.at[1], label: 'el taller de pintura' });
  out.push({ x: 18, z: -18, label: 'la plaza Belgrano' });
  // the biggest park nearby
  let best = null, area = 0;
  for (const a of city.areas) {
    if (a.kind !== 'grass') continue;
    const c = a.pts.reduce((s, p) => [s[0] + p[0] / a.pts.length, s[1] + p[1] / a.pts.length], [0, 0]);
    if (Math.hypot(c[0], c[1]) > 420 || !pointInPoly(c, a.pts)) continue;
    let A = 0;
    for (let i = 0; i < a.pts.length; i++) { const [x0, z0] = a.pts[i], [x1, z1] = a.pts[(i + 1) % a.pts.length]; A += x0 * z1 - x1 * z0; }
    if (Math.abs(A) / 2 > area) { area = Math.abs(A) / 2; best = c; }
  }
  if (best) out.push({ x: best[0], z: best[1], label: 'el parque' });
  return out;
}

let markerMat = null;
function markerSprite() {
  if (!markerMat) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#FFD54A';
    g.beginPath(); g.arc(32, 32, 28, 0, Math.PI * 2); g.fill();
    g.lineWidth = 4; g.strokeStyle = '#7A5A00'; g.stroke();
    g.fillStyle = '#3A2A00';
    g.font = 'bold 44px system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('!', 32, 34);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    markerMat = new THREE.SpriteMaterial({ map: tex, depthWrite: false, fog: false });
  }
  const s = new THREE.Sprite(markerMat);
  s.scale.set(0.6, 0.6, 1);
  s.renderOrder = 2;
  return s;
}
