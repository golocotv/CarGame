// Goal board ("Objetivos"): three small things to do at a time, each paying coins. Finishing one brings a new
// one, preferring things you've never done, so the board walks you through everything the town has.
// The first goal also shows in a little tracker next to your coins. Progress is saved on the device.
import { CONFIG } from '../config.js';

export class Goals {
  // hooks: {award(n, text), sound, available(id) -> can this goal be done now? (e.g. a room for room goals)}
  constructor(wallet, hooks) {
    this.wallet = wallet;
    this.hooks = hooks;
    const G = CONFIG.goals;
    this.defs = Object.fromEntries(G.list.map((g) => [g.id, g]));
    const saved = wallet.goals && Array.isArray(wallet.goals.active) ? wallet.goals : { active: [], ever: [] };
    this.active = saved.active.filter((a) => this.defs[a.id] && Number.isInteger(a.n)).slice(0, G.slots);
    this.ever = new Set(Array.isArray(saved.ever) ? saved.ever : []);
    this.kinds = new Set(); // vehicle kinds driven (for "manejá 3 vehículos distintos")
    this.fill();
    this.el = document.getElementById('goals');
    this.tracker = document.getElementById('tracker');
    this.render();
  }

  save() {
    this.wallet.goals = { active: this.active, ever: [...this.ever] };
    this.wallet.save();
  }

  // keep the board full: new goals, never-done ones first, no repeats on the board
  fill() {
    const G = CONFIG.goals;
    while (this.active.length < G.slots) {
      const pool = G.list.filter((g) => !this.active.some((a) => a.id === g.id) && (this.hooks.available?.(g.id) ?? true));
      if (!pool.length) break;
      const fresh = pool.filter((g) => !this.ever.has(g.id));
      const from = fresh.length ? fresh : pool;
      const g = fresh.length ? fresh[0] : from[Math.floor(Math.random() * from.length)]; // new things in list order (easy first)
      this.active.push({ id: g.id, n: 0 });
    }
    this.save();
  }

  // something happened in the game; data: extra (vehicle kind for 'drive')
  event(name, data) {
    if (name === 'drive') {
      if (data) this.kinds.add(data);
      name = 'drive';
    }
    let changed = false;
    for (const a of [...this.active]) {
      const g = this.defs[a.id];
      if (g.on !== name) continue;
      a.n = g.on === 'drive' ? this.kinds.size : a.n + 1;
      changed = true;
      if (a.n >= g.count) this.complete(a);
    }
    if (changed) { this.save(); this.render(); }
  }

  complete(a) {
    const g = this.defs[a.id];
    this.active = this.active.filter((q) => q !== a);
    this.ever.add(a.id);
    this.hooks.award(g.reward, `🎯 ¡Objetivo cumplido! ${g.text}`);
    this.fill();
  }

  render() {
    const list = this.el.querySelector('.g-list');
    list.textContent = '';
    for (const a of this.active) {
      const g = this.defs[a.id];
      const row = document.createElement('div');
      row.className = 'g-row';
      const icon = document.createElement('div'); icon.className = 'g-icon'; icon.textContent = g.icon;
      const body = document.createElement('div'); body.className = 'g-body';
      const t = document.createElement('div'); t.className = 'g-text'; t.textContent = g.text;
      const tip = document.createElement('div'); tip.className = 'g-tip'; tip.textContent = g.tip;
      const bar = document.createElement('div'); bar.className = 'g-bar';
      const fillEl = document.createElement('i'); fillEl.style.width = `${Math.min(100, (a.n / g.count) * 100)}%`;
      bar.appendChild(fillEl);
      body.append(t, tip, bar);
      const prize = document.createElement('div'); prize.className = 'g-prize';
      prize.innerHTML = `<i class="coin"></i>${g.reward}`; // (number from config)
      const count = document.createElement('div'); count.className = 'g-count'; count.textContent = `${Math.min(a.n, g.count)}/${g.count}`;
      prize.appendChild(count);
      row.append(icon, body, prize);
      list.appendChild(row);
    }
    const first = this.active[0];
    if (first) {
      const g = this.defs[first.id];
      this.tracker.textContent = `🎯 ${g.short} ${Math.min(first.n, g.count)}/${g.count}`;
    }
    this.tracker.style.display = first ? '' : 'none';
  }
}
