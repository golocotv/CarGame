// Your coins and what you bought, saved on this device (localStorage). Nothing here goes over the network
// except your hat and your car's paint, which are part of what others see.
import { CONFIG } from '../config.js';

export class Wallet {
  constructor() {
    this.key = CONFIG.rewards.storageKey;
    let d = null;
    try { d = JSON.parse(localStorage.getItem(this.key) || 'null'); } catch { /* private mode */ }
    const S = CONFIG.shop;
    this.coins = Number.isInteger(d?.coins) && d.coins >= 0 ? d.coins : 0;
    this.paints = new Set((Array.isArray(d?.paints) ? d.paints : []).filter((h) => S.paints.some((p) => p.hex === h)));
    this.hats = new Set((Array.isArray(d?.hats) ? d.hats : []).filter((id) => S.hats.some((h) => h.id === id)));
    this.hat = Number.isInteger(d?.hat) && d.hat > 0 && d.hat <= S.hats.length && this.hats.has(S.hats[d.hat - 1].id) ? d.hat : 0;
    this.extras = new Set((Array.isArray(d?.extras) ? d.extras : []).filter((id) => S.extras.some((e) => e.id === id)));
    this.extra = Number.isInteger(d?.extra) && d.extra > 0 && d.extra <= S.extras.length && this.extras.has(S.extras[d.extra - 1].id) ? d.extra : 0;
    this.mods = new Set((Array.isArray(d?.mods) ? d.mods : []).filter((id) => S.carMods.some((m) => m.id === id)));
    this.modsOn = Number.isInteger(d?.modsOn) ? S.carMods.reduce((b, m) => (d.modsOn & m.bit && this.mods.has(m.id) ? b | m.bit : b), 0) : 0;
    this.goals = d?.goals && typeof d.goals === 'object' ? d.goals : null; // goal board (missions/goals.js)
    this.stickers = new Set(Array.isArray(d?.stickers) ? d.stickers.filter((k) => typeof k === 'string') : []);
    this.done = new Set(Array.isArray(d?.done) ? d.done.filter((k) => typeof k === 'string') : []); // one-time rewards
    this.taken = d?.taken && typeof d.taken === 'object' ? d.taken : {}; // coin id -> time collected (ms)
    this.records = d?.records && typeof d.records === 'object' ? d.records : {}; // race id -> best time (s)
    // your own car's special paint, valid while the lobby car color is still `base`
    this.carPaint = d?.carPaint && typeof d.carPaint.hex === 'string' && this.paints.has(d.carPaint.hex) ? d.carPaint : null;
    this.onChange = null;
  }

  save() {
    const d = { coins: this.coins, paints: [...this.paints], hats: [...this.hats], hat: this.hat, done: [...this.done], taken: this.taken, carPaint: this.carPaint, records: this.records,
      extras: [...this.extras], extra: this.extra, mods: [...this.mods], modsOn: this.modsOn, stickers: [...this.stickers], goals: this.goals };
    try { localStorage.setItem(this.key, JSON.stringify(d)); } catch { /* private mode: fine */ }
  }

  add(n) {
    this.coins += n;
    this.save();
    this.onChange?.(n);
  }

  spend(n) {
    if (this.coins < n) return false;
    this.coins -= n;
    this.save();
    this.onChange?.(-n);
    return true;
  }

  // true the first time it's called with this key (then saved)
  once(key) {
    if (this.done.has(key)) return false;
    this.done.add(key);
    this.save();
    return true;
  }

  // collected coins come back after a while
  available(id, now = Date.now()) {
    const t = this.taken[id];
    return !t || now - t > CONFIG.coins.respawnMin * 60000;
  }

  take(id) {
    this.taken[id] = Date.now();
    this.save();
  }
}
