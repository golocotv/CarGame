// Merges keyboard/mouse and touch into one per-frame state for the free-fly camera.
import { CONFIG } from '../config.js';
import { Keyboard } from './keyboard.js';
import { Touch } from './touch.js';

export class Input {
  constructor(canvas, buttonsRoot) {
    this.kb = new Keyboard(canvas);
    this.touch = new Touch(canvas, buttonsRoot);
  }

  // forward/right in [-1, 1], up in [-1, 1], look deltas in radians
  read() {
    const kb = this.kb, t = this.touch;
    const forward = (kb.is('KeyW', 'ArrowUp') ? 1 : 0) - (kb.is('KeyS', 'ArrowDown') ? 1 : 0) - t.joyY;
    const right = (kb.is('KeyD', 'ArrowRight') ? 1 : 0) - (kb.is('KeyA', 'ArrowLeft') ? 1 : 0) + t.joyX;
    const up = (kb.is('Space', 'KeyE') || t.held.has('up') ? 1 : 0) - (kb.is('KeyQ', 'KeyC') || t.held.has('down') ? 1 : 0);
    const fast = kb.is('ShiftLeft', 'ShiftRight') || Math.hypot(t.joyX, t.joyY) > 0.85;

    const [mx, my] = kb.consumeLook();
    const [tx, ty] = t.consumeLook();
    const ms = CONFIG.flyCam.mouseSensitivity, ts = CONFIG.flyCam.touchLookSensitivity;
    return {
      forward: clamp(forward), right: clamp(right), up,
      fast,
      yaw: -(mx * ms + tx * ts),
      pitch: -(my * ms + ty * ts),
    };
  }
}

const clamp = (v) => Math.max(-1, Math.min(1, v));
