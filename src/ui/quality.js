// Automatic speed mode: if the game runs slowly for a few seconds, lower the detail one step
// (fewer pixels, shorter view distance with more fog, fewer people and cars). Remembered on the device.
import { CONFIG } from '../config.js';

export class Quality {
  // apply(level): does the actual changes (main.js)
  constructor(apply) {
    const Q = CONFIG.quality;
    this.apply = apply;
    let saved = 0;
    try { saved = Number(localStorage.getItem(Q.storageKey)) || 0; } catch { /* private mode */ }
    this.level = Math.max(0, Math.min(Q.levels.length - 1, saved));
    this.frames = 0; this.time = 0; this.slow = 0; this.warm = Q.warmup;
    apply(this.level);
  }

  // call every frame with the real time since the last frame (s)
  update(realDt) {
    const Q = CONFIG.quality;
    if (realDt > 0.5) return; // the tab was hidden / a hiccup: don't count it
    if (this.warm > 0) { this.warm -= realDt; return; }
    this.frames++; this.time += realDt;
    if (this.time < Q.window) return;
    const fps = this.frames / this.time;
    this.frames = 0; this.time = 0;
    this.fps = fps;
    this.slow = fps < Q.minFps ? this.slow + 1 : 0;
    if (this.slow >= Q.slowWindows && this.level < Q.levels.length - 1) {
      this.level++;
      this.slow = 0;
      this.warm = Q.warmup;
      try { localStorage.setItem(Q.storageKey, String(this.level)); } catch { /* private mode */ }
      this.apply(this.level);
      return true; // lowered
    }
    return false;
  }
}
