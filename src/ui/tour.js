// First-time tour: a few short cards explaining the screen. Shown once (and from ☰ Menú → Ayuda).
import { CONFIG } from '../config.js';

export class Tour {
  constructor(isPhone) {
    this.el = document.getElementById('tour');
    this.steps = CONFIG.tour.steps.map((s) => (isPhone ? s.phone || s.text : s.desk || s.text));
    this.i = 0;
    this.onDone = null;
    this.el.querySelector('.t-next').addEventListener('click', (e) => { e.stopPropagation(); this.next(); });
    this.el.querySelector('.t-skip').addEventListener('click', (e) => { e.stopPropagation(); this.close(); });
  }

  start() {
    this.i = 0;
    this.show();
    document.body.classList.add('touring');
    document.exitPointerLock?.();
  }

  show() {
    this.el.querySelector('.t-text').textContent = this.steps[this.i];
    this.el.querySelector('.t-step').textContent = `${this.i + 1}/${this.steps.length}`;
    this.el.querySelector('.t-next').textContent = this.i === this.steps.length - 1 ? '¡A jugar!' : 'Siguiente';
  }

  next() {
    if (++this.i >= this.steps.length) { this.close(); return; }
    this.show();
  }

  close() {
    document.body.classList.remove('touring');
    this.onDone?.();
  }
}
