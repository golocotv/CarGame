// Merges keyboard/mouse and touch into one per-frame input state.
import { Keyboard } from './keyboard.js';
import { Touch } from './touch.js';
import { CONFIG } from '../config.js';

export class Input {
  constructor(canvas) {
    this.kb = new Keyboard(canvas);
    this.touch = new Touch(canvas);
  }

  // forward/right in [-1, 1], up in [-1, 1], look deltas in radians.
  // sens = { mouse, touch }: radians per pixel for the active camera.
  read(sens) {
    const kb = this.kb, t = this.touch;
    const forward = (kb.is('KeyW', 'ArrowUp') ? 1 : 0) - (kb.is('KeyS', 'ArrowDown') ? 1 : 0) - t.joyY;
    const right = (kb.is('KeyD', 'ArrowRight') ? 1 : 0) - (kb.is('KeyA', 'ArrowLeft') ? 1 : 0) + t.joyX;
    const up = (kb.is('Space', 'KeyE') || t.held.has('up') ? 1 : 0) - (kb.is('KeyQ', 'KeyC') || t.held.has('down') ? 1 : 0);
    const fast = kb.is('ShiftLeft', 'ShiftRight') || t.held.has('run') || Math.hypot(t.joyX, t.joyY) > CONFIG.player.runJoystick;

    const [mx, my] = kb.consumeLook();
    const [tx, ty] = t.consumeLook();
    const ms = sens.mouse, ts = sens.touch;
    const taps = t.taps;
    const res = {
      forward: clamp(forward), right: clamp(right), up,
      fast,
      // driving: pedals are separate from the joystick; the joystick X axis only steers
      throttle: kb.is('KeyW', 'ArrowUp') || t.held.has('gas') ? 1 : 0,
      brake: kb.is('KeyS', 'ArrowDown') || t.held.has('brake') ? 1 : 0,
      steer: clamp((kb.is('KeyD', 'ArrowRight') ? 1 : 0) - (kb.is('KeyA', 'ArrowLeft') ? 1 : 0) + t.joyX),
      handbrake: kb.is('Space'),
      interact: kb.took('KeyE') || taps.has('interact'),
      reset: kb.took('KeyR') || taps.has('reset'),
      jump: kb.took('Space') || taps.has('jump'),
      horn: kb.is('KeyH') || t.held.has('horn'), // driving: hold
      spray: kb.is('KeyF') || t.held.has('spray'), // fire truck: water cannon (hold)
      flash: kb.took('KeyL') || taps.has('flash'), // driving: flash the headlights
      emote: [0, 1, 2, 3].findIndex((i) => taps.has(`emote${i}`)), // emote buttons: 0-based, -1 = none
      pick: [1, 2, 3, 4, 5, 6, 7, 8, 9, 0].findIndex((n) => kb.took(`Digit${n}`)), // number keys 1..9, 0: 0-based, -1 = none
      chat: kb.took('KeyT') || taps.has('chat'), // open/close the quick-chat phrases
      ok: kb.took('Enter') || kb.took('KeyY'), // accept (a mission)
      whistle: kb.took('KeyG') || taps.has('whistle'), // call a dog
      tag: kb.took('KeyM') || taps.has('tag'), // join / leave the mancha (in a room)
      album: kb.took('KeyB') || taps.has('album'), // stickers album
      menu: kb.took('KeyQ') || taps.has('menu'), // open/close the menu
      goals: kb.took('KeyO') || taps.has('goals'), // goal board
      help: taps.has('help'), // replay the tour
      swipe: taps.has('swipeUp') ? 'up' : taps.has('swipeDown') ? 'down' : null, // phone: quick swipe (tricks in the air)
      yaw: -(mx * ms + tx * ts),
      pitch: -(my * ms + ty * ts),
    };
    taps.clear();
    kb.endFrame();
    return res;
  }
}

const clamp = (v) => Math.max(-1, Math.min(1, v));
