// Round mini-map, top-left: turns with the camera (what's ahead is up). Shows the streets, you, friends,
// nearby coins, and the places you can go into (Basílica door, paint shop). Places out of range stick to
// the edge as arrows pointing the way. 2D canvas; the town is drawn once into an offscreen image.
import { CONFIG } from '../config.js';

export class MiniMap {
  constructor(city, spots) {
    const M = CONFIG.minimap, P = CONFIG.palette;
    this.el = document.getElementById('minimap');
    this.ctx = this.el.getContext('2d');
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.el.width = this.el.height = Math.round(M.size * this.dpr);
    this.el.style.width = this.el.style.height = `${M.size}px`;
    this.spots = spots;
    this.timer = 0;

    // the town, once: 1 canvas pixel = 1 / M.bakeScale m
    const [minX, minZ, maxX, maxZ] = city.meta.box;
    const k = M.bakeScale;
    this.box = { minX, minZ, k };
    const bake = document.createElement('canvas');
    bake.width = Math.ceil((maxX - minX) * k);
    bake.height = Math.ceil((maxZ - minZ) * k);
    const g = bake.getContext('2d');
    const poly = (pts, fill) => {
      g.beginPath();
      pts.forEach(([x, z], i) => (i ? g.lineTo : g.moveTo).call(g, (x - minX) * k, (z - minZ) * k));
      g.closePath();
      g.fillStyle = fill;
      g.fill();
    };
    const line = (pts, w, stroke) => {
      g.beginPath();
      pts.forEach(([x, z], i) => (i ? g.lineTo : g.moveTo).call(g, (x - minX) * k, (z - minZ) * k));
      g.lineWidth = w * k;
      g.strokeStyle = stroke;
      g.lineCap = g.lineJoin = 'round';
      g.stroke();
    };
    g.fillStyle = P.grass;
    g.fillRect(0, 0, bake.width, bake.height);
    for (const b of city.blocks || []) poly(b.curb, P.sidewalk);
    for (const a of city.areas) {
      if (a.kind === 'grass') poly(a.pts, P.grass);
      else if (a.kind === 'parking' || a.kind === 'fuel') poly(a.pts, M.colors.street);
      else if (a.kind === 'plaza' || a.kind === 'paving') poly(a.pts, P.plaza);
    }
    if (city.plaza) poly(city.plaza.pts, P.plaza);
    for (const s of city.streets) line(s.pts, s.w, M.colors.street);
    for (const p of city.paths) line(p.pts, p.w, P.plaza);
    for (const b of city.buildings) poly(b.pts, M.colors.building);
    if (city.landmarks.basilica) poly(city.landmarks.basilica.pts, M.colors.basilica);
    this.bake = bake;
  }

  // view: {x, z} you; yaw: camera yaw (radians, three.js: looking along (−sin, −cos));
  // coins: Coins or null; friends: [{x, z}]
  // pins: extra places [{x, z, icon, edge}] (missions)
  update(dt, view, yaw, coins, friends, pins = []) {
    const M = CONFIG.minimap;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 1 / M.hz;
    const ctx = this.ctx, d = this.dpr, S = M.size * d, R = S / 2;
    const px = (R - 2 * d) / M.range; // screen pixels per meter
    // world -> map (relative to you, rotated so the camera's forward is up)
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const toMap = (x, z) => {
      const dx = x - view.x, dz = z - view.z;
      // forward = (−sin yaw, −cos yaw) maps to up (0, −1); right = (cos yaw, −sin yaw) maps to (1, 0)
      const rx = dx * c - dz * s, fy = -dx * s - dz * c;
      return [R + rx * px, R - fy * px];
    };

    ctx.save();
    ctx.clearRect(0, 0, S, S);
    ctx.beginPath();
    ctx.arc(R, R, R - d, 0, Math.PI * 2);
    ctx.clip();
    // the town image, rotated around you
    ctx.translate(R, R);
    ctx.rotate(yaw);
    const k = this.box.k, sc = px / k;
    ctx.scale(sc, sc);
    ctx.drawImage(this.bake, -(view.x - this.box.minX) * k, -(view.z - this.box.minZ) * k);
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    // coins in range
    if (coins) {
      ctx.fillStyle = M.colors.coin;
      for (const co of coins.list) {
        if (!co.on || co.big || Math.abs(co.x - view.x) > M.range * 1.5 || Math.abs(co.z - view.z) > M.range * 1.5) continue;
        const [mx, my] = toMap(co.x, co.z);
        ctx.beginPath();
        ctx.arc(mx, my, 2.2 * d, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // friends
    for (const f of friends) {
      const [mx, my] = toMap(f.x, f.z);
      ctx.fillStyle = M.colors.friend;
      ctx.beginPath();
      ctx.arc(mx, my, 3.5 * d, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // places (pinned to the edge when far)
    const placed = [];
    const pin = (x, z, icon, edge = true) => {
      let [mx, my] = toMap(x, z);
      const dx = mx - R, dy = my - R, dist = Math.hypot(dx, dy), max = R - 12 * d;
      const far = dist > max;
      if (far && !edge) return;
      if (far) { // on the rim; slide along it if another badge is already there
        let ang = Math.atan2(dy, dx);
        for (let i = 0; i < 8 && placed.some(([qx, qy]) => Math.hypot(qx - (R + Math.cos(ang) * max), qy - (R + Math.sin(ang) * max)) < 20 * d); i++) ang += 0.3;
        mx = R + Math.cos(ang) * max; my = R + Math.sin(ang) * max;
      }
      placed.push([mx, my]);
      ctx.beginPath();
      ctx.arc(mx, my, 9 * d, 0, Math.PI * 2);
      ctx.fillStyle = far ? 'rgba(20, 28, 36, 0.75)' : 'rgba(255, 255, 255, 0.9)';
      ctx.fill();
      ctx.font = `${11 * d}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(icon, mx, my + 0.5 * d);
      if (far) { // little arrow beyond the badge, pointing the way
        const a = Math.atan2(dy, dx);
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.moveTo(mx + Math.cos(a) * 13 * d, my + Math.sin(a) * 13 * d);
        ctx.lineTo(mx + Math.cos(a + 2.5) * 9 * d, my + Math.sin(a + 2.5) * 9 * d);
        ctx.lineTo(mx + Math.cos(a - 2.5) * 9 * d, my + Math.sin(a - 2.5) * 9 * d);
        ctx.fill();
      }
    };
    const B = this.spots?.basilica, shop = CONFIG.paintShop.at;
    if (B) pin(B.door.x, B.door.z, '⛪');
    pin(shop[0], shop[1], '🎨');
    if (coins?.tower?.on && B) pin(B.top.x, B.top.z, '⭐', false); // the big coin on the tower
    for (const p of pins) pin(p.x, p.z, p.icon, p.edge);

    // you: an arrow pointing up (the camera's way)
    ctx.fillStyle = M.colors.you;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1.5 * d;
    ctx.beginPath();
    ctx.moveTo(R, R - 7 * d);
    ctx.lineTo(R + 5 * d, R + 5 * d);
    ctx.lineTo(R, R + 2 * d);
    ctx.lineTo(R - 5 * d, R + 5 * d);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // north marker on the rim
    const n = toMap(view.x, view.z - 1e4);
    const na = Math.atan2(n[1] - R, n[0] - R);
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${10 * d}px system-ui, sans-serif`;
    ctx.fillText('N', R + Math.cos(na) * (R - 9 * d), R + Math.sin(na) * (R - 9 * d));
  }
}
