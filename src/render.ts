import { World, SIZE, DASH_CD, COLORS, radiusOf, clamp, type Blob, type Drop } from './world';

const shade = (hex: string, k: number) => { const n = parseInt(hex.slice(1), 16), f = (c: number) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const DARK = COLORS.map(c => shade(c, -0.28)), LITE = COLORS.map(c => shade(c, 0.45));
const INK = '#241d38';
interface Part { x: number; y: number; vx: number; vy: number; r: number; c: string; t: number; life: number }
interface Ring { x: number; y: number; r: number; c: string; t: number }
interface Text { x: number; y: number; s: string; c: string; t: number }
interface Gulped { by: Blob; x: number; y: number; m: number; c: number; t: number }
const STAIN = 900; // resolution of the paint that soaks into the paper

export class Renderer {
  ctx: CanvasRenderingContext2D; w = 0; h = 0; dpr = 1;
  cam = { x: SIZE / 2, y: SIZE / 2, z: 0.5 };
  shake = 0; punch = 0;
  private stain: HTMLCanvasElement; private sc: CanvasRenderingContext2D;
  private parts: Part[] = []; private texts: Text[] = []; private gulped: Gulped[] = []; private rings: Ring[] = [];
  private sprites: HTMLCanvasElement[] = [];
  private dark = 0; private fade = 0; private dab = 0;

  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.stain = document.createElement('canvas'); this.stain.width = this.stain.height = STAIN; this.sc = this.stain.getContext('2d')!;
    for (let i = 0; i < COLORS.length; i++) {
      const s = document.createElement('canvas'); s.width = s.height = 48; const g = s.getContext('2d')!;
      g.fillStyle = DARK[i]; g.beginPath(); g.arc(24, 24, 20, 0, 7); g.fill();
      g.fillStyle = COLORS[i]; g.beginPath(); g.arc(24, 24, 17, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(18, 17, 5, 3.4, -0.7, 0, 7); g.fill();
      this.sprites.push(s);
    }
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    this.w = innerWidth; this.h = innerHeight; this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
  }
  reset() { this.sc.clearRect(0, 0, STAIN, STAIN); this.parts = []; this.texts = []; this.gulped = []; this.rings = []; this.dark = 0; this.punch = 0; }

  splat(x: number, y: number, r: number, color: number) {
    const k = STAIN / SIZE, g = this.sc; g.globalAlpha = 0.5; g.fillStyle = COLORS[color];
    g.beginPath(); g.arc(x * k, y * k, r * k, 0, 7);
    for (let i = 0; i < 9; i++) { const a = Math.random() * 6.283, d = r * (0.9 + Math.random() * 0.9), q = r * (0.08 + Math.random() * 0.2); g.moveTo((x + Math.cos(a) * d + q) * k, (y + Math.sin(a) * d) * k); g.arc((x + Math.cos(a) * d) * k, (y + Math.sin(a) * d) * k, q * k, 0, 7); }
    g.fill(); g.globalAlpha = 1;
  }
  burst(x: number, y: number, color: number, n: number, speed: number, size: number) {
    if (this.parts.length > 220) return;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = speed * (0.3 + Math.random()); this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: size * (0.4 + Math.random()), c: COLORS[color], t: 0, life: 0.4 + Math.random() * 0.4 }); }
  }
  text(x: number, y: number, s: string, c: string) { this.texts.push({ x, y, s, c, t: 0 }); }
  gulp(by: Blob, b: Blob) { this.gulped.push({ by, x: b.x, y: b.y, m: b.m, c: b.color, t: 0 }); }

  ring(x: number, y: number, r: number, color: number) { this.rings.push({ x, y, r, c: COLORS[color], t: 0 }); }
  /** jump straight to a spot */
  frame(x: number, y: number, r: number) { this.cam.z = this.zoomFor(r); this.cam.x = x; this.cam.y = y; }
  /** keep the view on the page: only a sliver of desk shows past an edge */
  private hold(v: number, half: number, lo: number, hi: number) { const a = half - lo, b = SIZE - half + hi; return a > b ? (a + b) / 2 : clamp(v, a, b); }
  private zoomFor(r: number) { const s = Math.min(this.w, this.h); return s / ((s < 560 ? 430 : 560) + r * 5.2); }

  draw(world: World, me: Blob | null, focus: { x: number; y: number; r: number }, dt: number) {
    const { ctx: g, cam, w, h } = this, t = world.time, flipped = world.phase === 'flip';
    const k = 1 - Math.exp(-dt * 7);
    cam.z += (this.zoomFor(focus.r) - cam.z) * (1 - Math.exp(-dt * 2));
    const phone = Math.min(w, h) < 560, z = cam.z;
    cam.x += (this.hold(focus.x, w / 2 / z, 28 / z, 28 / z) - cam.x) * k;
    cam.y += (this.hold(focus.y, h / 2 / z, (phone ? 70 : 34) / z, (phone ? 110 : 34) / z) - cam.y) * k;
    this.punch = Math.max(0, this.punch - dt * 4); cam.z *= 1 + this.punch * 0.05;
    this.dark = clamp(this.dark + (flipped ? dt : -dt) / 0.55, 0, 1);
    this.shake = Math.max(0, this.shake - dt * 30);
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;

    // ---- paper, with the ink flooding out from the middle of the screen during a Flip
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const L = w / 2 - cam.x * cam.z + sx, T = h / 2 - cam.y * cam.z + sy, S = SIZE * cam.z;
    const floor = (desk: string, paper: string, dot: string) => {
      g.fillStyle = desk; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(40,25,10,.22)'; g.fillRect(L + 8, T + 10, S, S);
      g.fillStyle = paper; g.fillRect(L, T, S, S);
      g.fillStyle = dot; const st = 90 * cam.z, x0 = L + Math.ceil(Math.max(0, -L) / st) * st, y0 = T + Math.ceil(Math.max(0, -T) / st) * st;
      const q = Math.max(1, 3 * cam.z);
      for (let x = x0; x < Math.min(w, L + S); x += st) for (let y = y0; y < Math.min(h, T + S); y += st) g.fillRect(x - q / 2, y - q / 2, q, q);
    };
    const pale = () => floor('#d9c8a6', '#f8f2e4', '#dccfb8'), inky = () => floor('#0d0a1c', '#1f1a38', '#3d3566');
    if (this.dark <= 0) pale(); else if (this.dark >= 1) inky(); else {
      pale(); g.save(); g.beginPath(); g.arc(w / 2, h / 2, Math.hypot(w, h) / 2 * this.dark * this.dark * (3 - 2 * this.dark), 0, 7); g.clip(); inky(); g.restore();
    }

    g.setTransform(cam.z * this.dpr, 0, 0, cam.z * this.dpr, L * this.dpr, T * this.dpr);
    const hw = w / 2 / cam.z, hh = h / 2 / cam.z, x0 = cam.x - hw, x1 = cam.x + hw, y0 = cam.y - hh, y1 = cam.y + hh;
    const on = (x: number, y: number, r: number) => x + r > x0 && x - r < x1 && y + r > y0 && y - r < y1;

    // ---- paint soaked into the paper
    const q = STAIN / SIZE, sc = this.sc;
    this.fade += dt;
    if (this.fade > 1.6) { this.fade = 0; sc.globalCompositeOperation = 'destination-out'; sc.fillStyle = 'rgba(0,0,0,.06)'; sc.fillRect(0, 0, STAIN, STAIN); sc.globalCompositeOperation = 'source-over'; }
    this.dab += dt;
    if (this.dab > 0.09) { this.dab = 0; sc.globalAlpha = 0.06; for (const b of world.blobs) { sc.fillStyle = COLORS[b.color]; sc.beginPath(); sc.arc(b.x * q, b.y * q, radiusOf(b.m) * 0.72 * q, 0, 7); sc.fill(); } sc.globalAlpha = 1; }
    const ax = clamp(x0, 0, SIZE), ay = clamp(y0, 0, SIZE), bx = clamp(x1, 0, SIZE), by = clamp(y1, 0, SIZE);
    if (bx > ax && by > ay) { g.globalAlpha = 0.5; g.drawImage(this.stain, ax * q, ay * q, (bx - ax) * q, (by - ay) * q, ax, ay, bx - ax, by - ay); g.globalAlpha = 1; }

    for (const d of world.drops) if (on(d.x, d.y, 16)) this.drop(d, t);

    // ---- blobs, small first so big ones sit on top (the other way up in a Flip)
    const list = world.blobs.filter(b => b.alive && on(b.x, b.y, radiusOf(b.m) + 40)).sort((a, b) => flipped ? b.m - a.m : a.m - b.m);
    const top = world.ranked()[0];
    let scared = 0;
    if (me) for (const b of list) if (b !== me && world.relation(me, b) < 0) scared = Math.max(scared, 1 - (Math.hypot(b.x - me.x, b.y - me.y) - radiusOf(b.m) - radiusOf(me.m)) / 220);
    for (const b of list) this.blob(b, me, world, t, b === top, b === me ? scared : 0);

    if (me && (world.phase === 'warn' || flipped)) { // point a newcomer at someone worth biting
      let goal: Blob | null = null, gd = 1e9;
      for (const b of world.blobs) if (b !== me && b.safe <= 0 && world.relation(me, b, true) > 0) { const d = Math.hypot(b.x - me.x, b.y - me.y) - radiusOf(b.m); if (d < gd) { gd = d; goal = b; } }
      if (goal && gd > radiusOf(me.m) + 60) {
        const a = Math.atan2(goal.y - me.y, goal.x - me.x), u = 13 / cam.z, d = radiusOf(me.m) + 26 / cam.z + Math.sin(t * 8) * 3 / cam.z;
        g.save(); g.translate(me.x + Math.cos(a) * d, me.y + Math.sin(a) * d); g.rotate(a); g.fillStyle = '#ffd02e'; g.strokeStyle = INK; g.lineWidth = u * 0.22; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(u, 0); g.lineTo(-u * 0.6, u * 0.8); g.lineTo(-u * 0.2, 0); g.lineTo(-u * 0.6, -u * 0.8); g.closePath(); g.fill(); g.stroke(); g.restore();
      }
    }

    for (let i = this.gulped.length - 1; i >= 0; i--) { // the swallowed one slides in and shrinks
      const s = this.gulped[i]; s.t += dt / 0.28; if (s.t >= 1) { this.gulped.splice(i, 1); continue; }
      g.globalAlpha = 1 - s.t * 0.4; g.fillStyle = COLORS[s.c]; g.beginPath(); g.arc(s.x + (s.by.x - s.x) * s.t, s.y + (s.by.y - s.y) * s.t, radiusOf(s.m) * (1 - s.t), 0, 7); g.fill(); g.globalAlpha = 1;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const s = this.rings[i]; s.t += dt / 0.45; if (s.t >= 1) { this.rings.splice(i, 1); continue; }
      g.globalAlpha = (1 - s.t) * 0.8; g.strokeStyle = s.c; g.lineWidth = s.r * 0.22 * (1 - s.t); g.beginPath(); g.arc(s.x, s.y, s.r * (1 + s.t * 1.3), 0, 7); g.stroke(); g.globalAlpha = 1;
    }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i]; p.t += dt / p.life; if (p.t >= 1) { this.parts[i] = this.parts[this.parts.length - 1]; this.parts.pop(); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 3; p.vy *= 1 - dt * 3;
      g.fillStyle = p.c; g.beginPath(); g.arc(p.x, p.y, p.r * (1 - p.t), 0, 7); g.fill();
    }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const x = this.texts[i]; x.t += dt; if (x.t > 1.1) { this.texts.splice(i, 1); continue; }
      g.globalAlpha = Math.min(1, (1.1 - x.t) * 3); this.label(x.s, x.x, x.y - x.t * 46 / cam.z, 21 / cam.z, x.c); g.globalAlpha = 1;
    }
    if (me) this.warnings(world, me);
  }

  /** red arrows at the rim for anything nearby, off screen, that could hurt you */
  private warnings(world: World, me: Blob) {
    const { ctx: g, cam, w, h } = this, m = 20;
    const px = (me.x - cam.x) * cam.z + w / 2, py = (me.y - cam.y) * cam.z + h / 2;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const b of world.blobs) {
      if (b === me || b.safe > 0 || world.relation(me, b) >= 0 || (b.tiny && me.m > 60)) continue;
      const X = (b.x - cam.x) * cam.z + w / 2, Y = (b.y - cam.y) * cam.z + h / 2, r = radiusOf(b.m) * cam.z * 0.5;
      if (X > -r && X < w + r && Y > -r && Y < h + r) continue;
      const gap = Math.hypot(b.x - me.x, b.y - me.y) - radiusOf(b.m) - radiusOf(me.m), near = 1 - gap / 620;
      if (near <= 0.05) continue;
      const dx = X - px, dy = Y - py, f = Math.min(dx > 0 ? (w - m - px) / dx : dx < 0 ? (m - px) / dx : 9, dy > 0 ? (h - m - py) / dy : dy < 0 ? (m - py) / dy : 9);
      const u = 9 + near * 9;
      g.save(); g.translate(clamp(px + dx * f, m, w - m), clamp(py + dy * f, m, h - m)); g.rotate(Math.atan2(dy, dx)); g.globalAlpha = 0.45 + near * 0.55;
      g.fillStyle = '#e8283a'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.lineJoin = 'round'; g.beginPath(); g.moveTo(u, 0); g.lineTo(-u * 0.7, u); g.lineTo(-u * 0.25, 0); g.lineTo(-u * 0.7, -u); g.closePath(); g.stroke(); g.fill(); g.restore();
    }
  }
  private label(s: string, x: number, y: number, px: number, fill = '#fff') {
    const g = this.ctx; g.font = `700 ${px}px ui-rounded, 'Segoe UI', system-ui, sans-serif`; g.lineWidth = px * 0.2; g.strokeStyle = '#2a2340'; g.strokeText(s, x, y); g.fillStyle = fill; g.fillText(s, x, y);
  }
  private drop(d: Drop, t: number) {
    const r = (4.6 + Math.sqrt(d.v) * 2.6) * (1 + Math.sin(t * 3 + d.x) * 0.06) * 1.25; this.ctx.drawImage(this.sprites[d.c], d.x - r, d.y - r, r * 2, r * 2);
  }

  private blob(b: Blob, me: Blob | null, world: World, t: number, crown: boolean, scared: number) {
    const g = this.ctx, z = this.cam.z, R = radiusOf(b.m) * (1 + Math.sin(b.gulp * 3.1416) * 0.07), px = R * z;
    const rel = me && b !== me ? world.relation(me, b) : 0; // 1: food for me, -1: danger to me
    const sp = Math.hypot(b.vx + b.ix, b.vy + b.iy), dir = sp > 8 ? Math.atan2(b.vy + b.iy, b.vx + b.ix) : Math.atan2(b.dy, b.dx);
    const st = Math.min(0.2, sp / 2600), N = clamp(Math.round(12 + px / 5), 14, 36), dg = world.phase === 'warn' ? 1.7 : 1;
    if (b.safe > 0 && b === me) { g.strokeStyle = '#1fa79b'; g.lineWidth = 3 / z; g.setLineDash([8 / z, 6 / z]); g.beginPath(); g.arc(b.x, b.y, R + 10 / z, 0, 7); g.stroke(); g.setLineDash([]); }
    if (b === me && b.dashCd > 0) { g.strokeStyle = world.phase === 'flip' ? 'rgba(255,255,255,.6)' : 'rgba(42,35,64,.45)'; g.lineWidth = 3 / z; g.beginPath(); g.arc(b.x, b.y, R + 9 / z, -1.571, -1.571 + 6.283 * (1 - b.dashCd / DASH_CD)); g.stroke(); }
    if (rel < 0) { g.strokeStyle = 'rgba(232,40,50,.9)'; g.lineWidth = 2.6 / z; g.beginPath(); g.arc(b.x, b.y, R * 1.06 + 5 / z, 0, 7); g.stroke(); }
    const ca = Math.cos(dir), sa = Math.sin(dir), P: [number, number][] = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * 6.2832, q = R * (1 + dg * (0.03 * Math.sin(3 * a + t * 2.3 + b.id) + 0.022 * Math.sin(5 * a - t * 1.9 + b.id * 2)));
      const lx = Math.cos(a) * q * (1 + st), ly = Math.sin(a) * q * (1 - st * 0.7) * (1 - 0.6 * st * Math.max(0, -Math.cos(a)));
      P.push([b.x + lx * ca - ly * sa, b.y + lx * sa + ly * ca]);
    }
    const mid = (i: number, j: number): [number, number] => [(P[i][0] + P[j][0]) / 2, (P[i][1] + P[j][1]) / 2];
    g.beginPath(); g.moveTo(...mid(N - 1, 0)); for (let i = 0; i < N; i++) g.quadraticCurveTo(P[i][0], P[i][1], ...mid(i, (i + 1) % N)); g.closePath();
    g.globalAlpha = b.safe > 0 ? 0.65 : 1;
    g.fillStyle = b.bitten > 0.95 ? '#fff' : COLORS[b.color]; g.fill();
    g.lineWidth = clamp(R * 0.09, 2, 12); g.strokeStyle = DARK[b.color]; g.stroke();
    // wet shine
    g.fillStyle = LITE[b.color]; g.globalAlpha *= 0.8; g.beginPath(); g.ellipse(b.x - R * 0.42, b.y - R * 0.52, R * 0.24, R * 0.13, -0.7, 0, 7); g.fill(); g.beginPath(); g.arc(b.x - R * 0.68, b.y - R * 0.26, R * 0.06, 0, 7); g.fill();
    g.globalAlpha = 1;

    // ---- face: says how this blob stands against you
    if (px > 6) {
      const afraid = rel > 0 || scared > 0.15, angry = rel < 0, ex = b.x + b.dx * R * 0.16, ey = b.y + b.dy * R * 0.16 - R * 0.06;
      for (const s of [-1, 1]) {
        const X = ex + s * R * 0.31, er = R * (afraid ? 0.24 : 0.2);
        g.fillStyle = '#fff'; g.beginPath(); g.arc(X, ey, er, 0, 7); g.fill();
        g.fillStyle = INK; g.beginPath(); g.arc(X + b.dx * er * 0.45, ey + b.dy * er * 0.45, er * (afraid ? 0.36 : 0.55), 0, 7); g.fill();
        if (angry) { g.strokeStyle = INK; g.lineWidth = R * 0.1; g.lineCap = 'round'; g.beginPath(); g.moveTo(X - s * er * 0.9, ey - er * 0.55); g.lineTo(X + s * er, ey - er * 1.35); g.stroke(); }
      }
      const my = ey + R * 0.42; g.strokeStyle = g.fillStyle = INK; g.lineWidth = R * 0.07; g.lineCap = 'round'; g.beginPath();
      if (afraid) { g.ellipse(ex, my, R * 0.09, R * 0.12, 0, 0, 7); g.fill(); }
      else if (angry) { g.moveTo(ex - R * 0.3, my - R * 0.06); g.quadraticCurveTo(ex, my + R * 0.26, ex + R * 0.3, my - R * 0.06); g.closePath(); g.fill(); g.fillStyle = '#fff'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(ex + s * R * 0.2, my - R * 0.05); g.lineTo(ex + s * R * 0.06, my - R * 0.05); g.lineTo(ex + s * R * 0.13, my + R * 0.09); g.fill(); } }
      else if (b === me) { g.arc(ex, my - R * 0.1, R * 0.2, 0.3, 2.84); g.stroke(); }
      else { g.moveTo(ex - R * 0.14, my); g.lineTo(ex + R * 0.14, my); g.stroke(); }
    }
    if (crown && b.m > 60) { const y = b.y - R * 1.12, c = Math.max(R * 0.34, 9 / z); g.fillStyle = '#f7c62f'; g.strokeStyle = '#2a2340'; g.lineWidth = c * 0.12; g.lineJoin = 'round'; g.beginPath(); g.moveTo(b.x - c, y); g.lineTo(b.x - c, y - c * 0.9); g.lineTo(b.x - c * 0.5, y - c * 0.4); g.lineTo(b.x, y - c * 1.1); g.lineTo(b.x + c * 0.5, y - c * 0.4); g.lineTo(b.x + c, y - c * 0.9); g.lineTo(b.x + c, y); g.closePath(); g.fill(); g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (px > 13 && !b.tiny) { const f = clamp(px * 0.34, 13, 24) / z; this.label(b === me ? `${Math.floor(b.m)}` : `${b.name} ${Math.floor(b.m)}`, b.x, b.y + R + f * 0.95, f); }
  }
}
