// Touch: floating joystick on the left half, camera drag on the right half,
// plus hold buttons. Each finger is tracked by its identifier so they work together.
import { CONFIG } from '../config.js';

export class Touch {
  constructor(element) {
    this.joyX = 0;
    this.joyY = 0;
    this.lookDX = 0;
    this.lookDY = 0;
    this.held = new Set();
    this.taps = new Set(); // one-shot buttons (Subir/Bajar, reset)
    this.joyId = null;
    this.lookId = null;
    this.active = false;

    this.base = div('joy-base');
    this.knob = div('joy-knob');
    this.base.appendChild(this.knob);
    document.body.appendChild(this.base);

    const opts = { passive: false };
    element.addEventListener('touchstart', (e) => this.start(e), opts);
    element.addEventListener('touchmove', (e) => this.move(e), opts);
    element.addEventListener('touchend', (e) => this.end(e), opts);
    element.addEventListener('touchcancel', (e) => this.end(e), opts);

    for (const btn of document.querySelectorAll('[data-tap]')) {
      const fire = (e) => { e.preventDefault(); e.stopPropagation(); this.taps.add(btn.dataset.tap); };
      btn.addEventListener('touchstart', fire, opts);
      btn.addEventListener('click', fire); // desktop clicks on the same buttons
    }
    for (const btn of document.querySelectorAll('[data-hold]')) {
      const name = btn.dataset.hold;
      const on = (e) => { e.preventDefault(); this.held.add(name); btn.classList.add('on'); };
      const off = (e) => { e.preventDefault(); this.held.delete(name); btn.classList.remove('on'); };
      btn.addEventListener('touchstart', on, opts);
      btn.addEventListener('touchend', off, opts);
      btn.addEventListener('touchcancel', off, opts);
    }
  }

  start(e) {
    e.preventDefault();
    this.active = true;
    document.body.classList.add('touch');
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth / 2 && this.joyId === null) {
        this.joyId = t.identifier;
        this.ox = t.clientX;
        this.oy = t.clientY;
        this.base.style.transform = `translate(${t.clientX}px, ${t.clientY}px)`;
        this.base.style.display = 'block';
        this.setKnob(0, 0);
      } else if (this.lookId === null) {
        this.lookId = t.identifier;
        this.lx = t.clientX;
        this.ly = t.clientY;
        this.sx = t.clientX; this.sy = t.clientY; this.st = performance.now(); // (quick swipes: tricks)
      }
    }
  }

  move(e) {
    e.preventDefault();
    const R = CONFIG.touch.joystickRadius;
    for (const t of e.changedTouches) {
      if (t.identifier === this.joyId) {
        let dx = t.clientX - this.ox, dy = t.clientY - this.oy;
        const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        this.setKnob(dx, dy);
        const m = Math.min(d / R, 1);
        const k = m < CONFIG.touch.deadZone ? 0 : (m - CONFIG.touch.deadZone) / (1 - CONFIG.touch.deadZone) / (m || 1);
        this.joyX = (dx / R) * k;
        this.joyY = (dy / R) * k;
      } else if (t.identifier === this.lookId) {
        this.lookDX += t.clientX - this.lx;
        this.lookDY += t.clientY - this.ly;
        this.lx = t.clientX;
        this.ly = t.clientY;
      }
    }
  }

  end(e) {
    for (const t of e.changedTouches) {
      if (t.identifier === this.joyId) {
        this.joyId = null;
        this.joyX = this.joyY = 0;
        this.base.style.display = 'none';
      } else if (t.identifier === this.lookId) {
        this.lookId = null;
        const S = CONFIG.tricks.swipe, dx = t.clientX - this.sx, dy = t.clientY - this.sy;
        if (performance.now() - this.st < S.ms && Math.abs(dy) > S.px && Math.abs(dy) > Math.abs(dx) * 1.5) this.taps.add(dy < 0 ? 'swipeUp' : 'swipeDown');
      }
    }
  }

  setKnob(dx, dy) {
    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  consumeLook() {
    const d = [this.lookDX, this.lookDY];
    this.lookDX = this.lookDY = 0;
    return d;
  }
}

function div(cls) {
  const d = document.createElement('div');
  d.className = cls;
  return d;
}
