// `?debug` overlay: FPS, draw calls, triangles.
import { CONFIG } from '../config.js';

export class DebugOverlay {
  constructor() {
    this.enabled = new URLSearchParams(location.search).has('debug');
    if (!this.enabled) return;
    this.el = document.createElement('div');
    this.el.id = 'debug';
    document.body.appendChild(this.el);
    this.frames = 0;
    this.last = performance.now();
  }

  update(renderer) {
    if (!this.enabled) return;
    this.frames++;
    const now = performance.now();
    if (now - this.last < CONFIG.debug.refreshMs) return;
    const fps = (this.frames * 1000) / (now - this.last);
    const { calls, triangles } = renderer.info.render;
    this.el.textContent = `${fps.toFixed(0)} fps · ${calls} draw calls · ${(triangles / 1000).toFixed(1)}k tris`;
    this.frames = 0;
    this.last = now;
  }
}
