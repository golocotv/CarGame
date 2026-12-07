// Paint booth menus: colors when you drive in (free ones + special ones bought with coins),
// hats when you walk in. Buying spends coins from the wallet and keeps the item forever.
import { CONFIG } from '../config.js';

export class Shop {
  // on.paint(hex): start painting; on.hat(n): wear hat n (0 = none); on.toast(text)
  constructor(wallet, on) {
    this.wallet = wallet;
    this.on = on;
    this.paintEl = document.getElementById('paint');
    this.hatsEl = document.getElementById('hats');
    this.paintOpen = false;
    this.hatsOpen = false;

    CONFIG.avatar.carColors.forEach((hex, i) => {
      const b = swatch(hex, `Color ${i + 1}`);
      b.addEventListener('click', (e) => { e.stopPropagation(); this.pickPaint(hex, 0); });
      this.paintEl.querySelector('.paint-colors').appendChild(b);
    });
    for (const p of CONFIG.shop.paints) {
      const wrap = document.createElement('div');
      wrap.className = 'paint-item';
      const b = swatch(p.hex, p.name);
      const tag = document.createElement('span');
      tag.className = 'price';
      wrap.append(b, tag);
      wrap.addEventListener('click', (e) => { e.stopPropagation(); this.pickPaint(p.hex, p.price); });
      this.paintEl.querySelector('.paint-special').appendChild(wrap);
    }
    // accessories (walking in) and car extras (driving your own car in)
    const elist = this.hatsEl.querySelector('.extra-list');
    [{ name: 'Sin accesorio', price: 0 }, ...CONFIG.shop.extras].forEach((x, n) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'lb-chip'; b.dataset.n = n;
      b.addEventListener('click', (e) => { e.stopPropagation(); this.pickExtra(n); });
      elist.appendChild(b);
    });
    const mlist = this.paintEl.querySelector('.paint-mods');
    for (const m of CONFIG.shop.carMods) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'lb-chip'; b.dataset.id = m.id;
      b.addEventListener('click', (e) => { e.stopPropagation(); this.pickMod(m); });
      mlist.appendChild(b);
    }
    const list = this.hatsEl.querySelector('.hat-list');
    [{ name: 'Sin sombrero', price: 0 }, ...CONFIG.shop.hats].forEach((h, n) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'lb-chip';
      b.dataset.n = n;
      b.addEventListener('click', (e) => { e.stopPropagation(); this.pickHat(n); });
      list.appendChild(b);
    });
  }

  // driving, stopped inside the booth: the color menu (current: the vehicle's paint; own: it's your own car)
  showPaint(on, current = null, own = false) {
    this.paintOwn = own;
    this.paintEl.classList.toggle('own', own);
    if (!on) { if (this.paintOpen) { this.paintOpen = false; document.body.classList.remove('paint-menu'); } return; }
    if (this.paintOpen && current === this.paintCurrent) return;
    this.paintOpen = true;
    this.paintCurrent = current;
    document.body.classList.add('paint-menu');
    for (const b of this.paintEl.querySelectorAll('.lb-swatch')) b.classList.toggle('sel', b.dataset.hex === current);
    for (const w of this.paintEl.querySelectorAll('.paint-item')) {
      const hex = w.querySelector('.lb-swatch').dataset.hex, p = CONFIG.shop.paints.find((q) => q.hex === hex);
      w.querySelector('.price').innerHTML = this.wallet.paints.has(hex) ? '✓' : `<i class="coin"></i>${p.price}`;
    }
    this.drawMods();
    document.exitPointerLock?.(); // the mouse is needed to click a color
  }

  // walking inside the booth: the hat shop
  showHats(on, current = 0) {
    if (!on) { if (this.hatsOpen) { this.hatsOpen = false; document.body.classList.remove('hat-menu'); } return; }
    if (this.hatsOpen && current === this.hatCurrent) return;
    const first = !this.hatsOpen;
    this.hatsOpen = true;
    this.hatCurrent = current;
    document.body.classList.add('hat-menu');
    for (const b of this.hatsEl.querySelectorAll('.hat-list .lb-chip')) {
      const n = +b.dataset.n, h = CONFIG.shop.hats[n - 1];
      const owned = !h || this.wallet.hats.has(h.id);
      b.innerHTML = h ? (owned ? h.name : `${h.name} · <i class="coin"></i>${h.price}`) : 'Sin sombrero'; // (names from config)
      b.classList.toggle('sel', n === current);
    }
    for (const b of this.hatsEl.querySelectorAll('.extra-list .lb-chip')) {
      const n = +b.dataset.n, x = CONFIG.shop.extras[n - 1];
      const owned = !x || this.wallet.extras.has(x.id);
      b.innerHTML = x ? (owned ? x.name : `${x.name} · <i class="coin"></i>${x.price}`) : 'Sin accesorio'; // (names from config)
      b.classList.toggle('sel', n === this.wallet.extra);
    }
    if (first) document.exitPointerLock?.();
  }

  drawMods() {
    for (const b of this.paintEl.querySelectorAll('.paint-mods .lb-chip')) {
      const m = CONFIG.shop.carMods.find((q) => q.id === b.dataset.id), owned = this.wallet.mods.has(m.id);
      b.innerHTML = owned ? `${m.name}${this.wallet.modsOn & m.bit ? ' ✓' : ''}` : `${m.name} · <i class="coin"></i>${m.price}`; // (names from config)
      b.classList.toggle('sel', !!(this.wallet.modsOn & m.bit));
    }
  }

  // car extras: buy once, then tap to switch on/off
  pickMod(m) {
    if (!this.paintOpen || !this.paintOwn) return;
    if (!this.wallet.mods.has(m.id)) {
      if (!this.wallet.spend(m.price)) { this.on.toast(`Te faltan ${m.price - this.wallet.coins} monedas`); return; }
      this.wallet.mods.add(m.id);
      this.wallet.modsOn |= m.bit;
      this.on.toast(`¡${m.name} nuevo!`);
    } else this.wallet.modsOn ^= m.bit;
    this.wallet.save();
    this.on.mods(this.wallet.modsOn);
    this.drawMods();
  }

  pickExtra(n) {
    if (!this.hatsOpen) return;
    const x = CONFIG.shop.extras[n - 1];
    if (x && !this.wallet.extras.has(x.id)) {
      if (!this.wallet.spend(x.price)) { this.on.toast(`Te faltan ${x.price - this.wallet.coins} monedas`); return; }
      this.wallet.extras.add(x.id);
      this.on.toast(`¡${x.name}!`);
    }
    this.wallet.extra = n;
    this.wallet.save();
    this.on.extra(n);
    this.hatCurrent = -1;
    this.showHats(true, this.wallet.hat);
  }

  pickPaint(hex, price) {
    if (!this.paintOpen) return;
    if (price && !this.wallet.paints.has(hex)) {
      if (!this.wallet.spend(price)) { this.on.toast(`Te faltan ${price - this.wallet.coins} monedas`); return; }
      this.wallet.paints.add(hex);
      this.wallet.save();
    }
    this.showPaint(false);
    this.on.paint(hex);
  }

  pickHat(n) {
    if (!this.hatsOpen) return;
    const h = CONFIG.shop.hats[n - 1];
    if (h && !this.wallet.hats.has(h.id)) {
      if (!this.wallet.spend(h.price)) { this.on.toast(`Te faltan ${h.price - this.wallet.coins} monedas`); return; }
      this.wallet.hats.add(h.id);
      this.on.toast(`¡${h.name} nueva!`);
    }
    this.wallet.hat = n;
    this.wallet.save();
    this.on.hat(n);
    this.hatCurrent = -1; // redraw with the new selection
    this.showHats(true, n);
  }
}

function swatch(hex, label) {
  const b = document.createElement('button');
  b.className = 'lb-swatch';
  b.type = 'button';
  b.style.background = hex;
  b.dataset.hex = hex;
  b.setAttribute('aria-label', label);
  b.title = label;
  return b;
}
