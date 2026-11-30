// Keyboard state + mouse look with pointer lock.
export class Keyboard {
  constructor(element) {
    this.down = new Set();
    this.pressed = new Set(); // keys pressed since last frame (edge-triggered actions)
    this.lookDX = 0;
    this.lookDY = 0;
    this.element = element;

    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return; // typing a name or a room code
      this.down.add(e.code);
      if (!e.repeat) this.pressed.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());

    element.addEventListener('click', (e) => {
      if (e.pointerType === 'touch') return;
      if (document.pointerLockElement !== element) element.requestPointerLock?.();
    });
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== element) return;
      this.lookDX += e.movementX;
      this.lookDY += e.movementY;
    });
  }

  is(...codes) {
    return codes.some((c) => this.down.has(c));
  }

  // was any of these keys pressed since the last call? (clears them)
  took(...codes) {
    const hit = codes.some((c) => this.pressed.has(c));
    for (const c of codes) this.pressed.delete(c);
    return hit;
  }

  endFrame() {
    this.pressed.clear();
  }

  consumeLook() {
    const d = [this.lookDX, this.lookDY];
    this.lookDX = this.lookDY = 0;
    return d;
  }
}
