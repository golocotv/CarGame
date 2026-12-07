// Mancha (tag) in a room. Press 🏃 to join; whoever has the mancha (red ring under their feet) touches
// someone on foot to pass it on. People driving or riding are "en casa" (safe). Nothing extra is sent:
// each player's state says if they play, if they're "it", and whom they tagged last (with a counter).
import * as THREE from 'three';
import { CONFIG } from '../config.js';

export class Mancha {
  constructor() {
    this.playing = false;
    this.it = false;
    this.immune = 0; // s: just got the mancha, can't pass it back yet
    this.tagged = -1; // id of the last player I tagged
    this.seq = 0; // counts my tags (friends notice when it changes)
    this.seen = new Map(); // friend id -> their last tag counter
    const M = CONFIG.mancha;
    this.ringGeo = new THREE.RingGeometry(M.ring * 0.7, M.ring, 24).rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({ color: M.color, transparent: true, opacity: 0.85, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -30 });
    this.myRing = new THREE.Mesh(this.ringGeo, this.ringMat);
    this.myRing.visible = false;
  }

  ring() { const m = new THREE.Mesh(this.ringGeo, this.ringMat); m.visible = false; return m; }

  toggle(others) {
    this.playing = !this.playing;
    this.it = this.playing && !others.some((o) => o.mancha > 0); // first one in has it
    this.immune = this.it ? CONFIG.mancha.immune : 0;
    return this.playing;
  }

  stateBits() { return [this.playing ? (this.it ? 2 : 1) : 0, this.tagged + 1, this.seq % 1000]; }

  // me: {x, z, onFoot}; you: my player id; others: [{id, name, x, z, onFoot, mancha, tagged, seq}]
  // returns {event: 'gotIt' | 'passed' | null, name, banner}
  update(dt, me, you, others) {
    const M = CONFIG.mancha;
    this.immune = Math.max(0, this.immune - dt);
    this.grace = Math.max(0, (this.grace || 0) - dt); // just passed it: wait for the others to hear about it
    let event = null, name = '';
    // did someone just tag me?
    for (const o of others) {
      const last = this.seen.get(o.id);
      this.seen.set(o.id, o.seq);
      if (last !== undefined && last !== o.seq && o.tagged === you && this.playing) { this.it = true; this.immune = M.immune; event = 'gotIt'; name = o.name; }
    }
    const players = others.filter((o) => o.mancha > 0);
    if (!this.playing) {
      return { event: null, banner: players.length ? `Están jugando a la mancha: tocá 🏃 para sumarte` : '' };
    }
    // nobody has it (they left): the lowest id takes it; two have it: the higher id lets go
    const its = players.filter((o) => o.mancha === 2);
    if (!this.it && !its.length && this.grace <= 0 && players.every((o) => o.id > you)) { this.it = true; this.immune = M.immune; }
    if (this.it && its.some((o) => o.id < you) && this.immune <= 0) this.it = false;
    // pass it on: touch someone on foot
    if (this.it && this.immune <= 0 && me.onFoot) {
      for (const o of players) {
        if (o.mancha === 2 || !o.onFoot || Math.hypot(o.x - me.x, o.z - me.z) > M.reach) continue;
        this.it = false; this.tagged = o.id; this.seq++; this.immune = M.immune; this.grace = M.immune;
        event = 'passed'; name = o.name;
        break;
      }
    }
    const holder = this.it ? null : its[0];
    const banner = this.it ? (this.immune > 0 ? '¡Tenés la mancha! Contá hasta 3…' : '¡Tenés la mancha! Tocá a alguien')
      : holder ? `Mancha: la tiene ${holder.name} · ¡corré! (en un vehículo estás en casa)` : 'Mancha: esperando jugadores…';
    return { event, name, banner };
  }
}
