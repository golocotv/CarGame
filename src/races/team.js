// Team challenges in a room ("Desafío del grupo"): everyone gets the same challenge (seeded by the room code
// and the round) and works on it together. Each player sends [round, their contribution, a yes/no flag];
// everyone adds them up the same way, so no extra messages are needed. When it's done, everyone gets coins
// and the next challenge comes after a short pause.
//   fire   put out a big fire together (seconds of water, all hoses added up)
//   coins  collect coins as a team
//   fives  high fives between friends
//   train  everyone on the trencito at the same time
//   meet   everyone at the same spot at the same time
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Fires } from '../world/firestation.js';

export class TeamChallenge {
  constructor(city, world, code) {
    this.city = city;
    this.world = world;
    this.seedBase = [...code].reduce((h, ch) => (h * 33 + ch.charCodeAt(0)) >>> 0, 11);
    this.round = 0;
    this.mine = 0; // my contribution this round
    this.flag = 0;
    this.pause = 0; // s until the next challenge
    this.fire = new Fires(city); // the shared fire (drawn only for 'fire')
    const T = CONFIG.team;
    this.spotMark = new THREE.Mesh(new THREE.CylinderGeometry(T.meetRadius, T.meetRadius, 40, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: T.meetColor, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.spotMark.visible = false;
    this.group = new THREE.Group();
    this.group.add(this.fire.group, this.spotMark);
    this.setup();
  }

  setup() {
    const T = CONFIG.team, rnd = mulberry32(this.seedBase + this.round * 104729);
    this.kind = T.kinds[Math.floor(rnd() * T.kinds.length)];
    this.mine = 0; this.flag = 0;
    this.fire.stop();
    this.spotMark.visible = false;
    if (this.kind === 'fire') {
      const near = this.city.buildings.filter((b) => {
        const c = b.pts.reduce((s, p) => [s[0] + p[0] / b.pts.length, s[1] + p[1] / b.pts.length], [0, 0]);
        return Math.hypot(c[0], c[1]) < T.fireRadius;
      });
      if (near.length) this.fire.startOn(near[Math.floor(rnd() * near.length)]);
    }
    if (this.kind === 'meet') {
      const P = T.meetSpots[Math.floor(rnd() * T.meetSpots.length)];
      this.spot = { x: P.at[0], z: P.at[1], name: P.name };
      this.spotMark.position.set(this.spot.x, 20, this.spot.z);
      this.spotMark.visible = true;
    }
  }

  stateBits() { return [this.round, Math.min(5000, Math.round(this.mine)), this.flag]; }

  // things that count, from main.js: 'coin', 'five', or hose seconds
  add(what, amount = 1) {
    if (this.pause > 0) return;
    if ((what === 'coin' && this.kind === 'coins') || (what === 'five' && this.kind === 'fives')) this.mine += amount;
    if (what === 'hose' && this.kind === 'fire') this.mine += amount * 10; // tenths of a second
  }

  // me: {x, z, onTrain}; others: [{name, round, contrib, flag}] (friends in the room)
  // returns {banner, done, pins}
  update(dt, me, others) {
    const T = CONFIG.team;
    const ahead = others.reduce((m, o) => Math.max(m, o.round), this.round);
    if (ahead > this.round) { this.round = ahead; this.pause = 0; this.setup(); }
    const mates = others.filter((o) => o.round === this.round);
    const players = mates.length + 1;
    this.flag = this.kind === 'train' ? (me.onTrain ? 1 : 0)
      : this.kind === 'meet' ? (Math.hypot(me.x - this.spot.x, me.z - this.spot.z) < T.meetRadius ? 1 : 0) : 0;
    const sum = this.mine + mates.reduce((s, o) => s + o.contrib, 0);
    const flags = this.flag + mates.reduce((s, o) => s + (o.flag ? 1 : 0), 0);
    let done = false;
    if (this.pause > 0) {
      this.pause -= dt;
      if (this.pause <= 0) { this.round++; this.setup(); }
      return { banner: `👥 ¡Desafío cumplido! El próximo en ${Math.ceil(Math.max(0, this.pause))} s`, done, pins: [] };
    }
    let text = '', ok = false;
    if (this.kind === 'fire') {
      const need = T.fireSeconds * 10;
      if (this.fire.fire) {
        this.fire.fire.progress = Math.min(0.98, sum / need) * CONFIG.fireStation.fire.putOut; // shrinks as the team sprays
        this.fire.fire.t = 0; // a team fire never burns out by itself
        this.fire.update(dt, me, false);
      }
      text = `🔥 Incendio grande: apáguenlo entre todos · ${Math.min(100, Math.round((sum / need) * 100))}%`;
      ok = sum >= need;
    } else if (this.kind === 'coins') {
      text = `🟡 Junten ${T.coins} monedas entre todos · ${Math.min(sum, T.coins)}/${T.coins}`;
      ok = sum >= T.coins;
    } else if (this.kind === 'fives') {
      const n = Math.floor(sum / 2); // each high five counts for both
      text = `🙌 Choquen los cinco entre ustedes · ${Math.min(n, T.fives)}/${T.fives}`;
      ok = n >= T.fives;
    } else if (this.kind === 'train') {
      text = `🚂 Todos arriba del trencito a la vez · ${flags}/${players}`;
      ok = players > 1 && flags >= players;
    } else if (this.kind === 'meet') {
      text = `👥 Todos juntos en ${this.spot.name} · ${flags}/${players}`;
      ok = players > 1 && flags >= players;
    }
    if (ok) { done = true; this.pause = T.pause; this.fire.stop(); this.spotMark.visible = false; }
    const pins = [];
    if (this.kind === 'fire' && this.fire.fire) pins.push({ x: this.fire.fire.x, z: this.fire.fire.z, icon: '🔥', edge: true });
    if (this.kind === 'meet') pins.push({ x: this.spot.x, z: this.spot.z, icon: '👥', edge: true });
    return { banner: players > 1 ? text : '👥 Desafío del grupo: esperando amigos en la sala…', done, pins };
  }

  // water from a hose: does it reach the shared fire?
  hose(dt, from, dx, dz) {
    if (this.kind !== 'fire' || !this.fire.fire || this.pause > 0) return;
    if (this.fire.reaches(from, dx, dz)) this.add('hose', dt); // progress = everyone's water added up (update)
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
