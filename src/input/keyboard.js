// Keyboard state + mouse look with pointer lock.
export class Keyboard {
  constructor(element) {
    this.down = new Set();
    this.lookDX = 0;
    this.lookDY = 0;
    this.element = element;

    addEventListener('keydown', (e) => {
      this.down.add(e.code);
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

  consumeLook() {
    const d = [this.lookDX, this.lookDY];
    this.lookDX = this.lookDY = 0;
    return d;
  }
}
