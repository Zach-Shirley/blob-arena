import { World, SIZE, COLORS, TACK_MASS, TACK_FEEDS, TACK_POP, EAT_RATIO, MAX_CELLS, radiusOf, clamp, type Blob, type Cell, type Drop, type Tack } from './world';
import { SKINS } from './meta';

const shade = (hex: string, k: number) => { const n = parseInt(hex.slice(1), 16), f = (c: number) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; };
const DARK = COLORS.map(c => shade(c, -0.3)), LITE = COLORS.map(c => shade(c, 0.5));
const INK = '#241d38';
interface Part { x: number; y: number; vx: number; vy: number; r: number; c: string; t: number; life: number }
interface Ring { x: number; y: number; r: number; c: string; t: number }
interface Text { x: number; y: number; s: string; c: string; t: number; big: number }
interface Gulped { by: Cell; x: number; y: number; m: number; c: number; t: number }
const STAIN = 768; // resolution of the paint that soaks into the paper
const TR = radiusOf(TACK_MASS);

const canvas = (w: number, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
/** a little seeded random for textures, so they look the same every load */
const rng = (s: number) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };

function paperTile(base: string, fleck: string, fibre: string, dpr: number) {
  const T = Math.round(256 * dpr), c = canvas(T), g = c.getContext('2d')!, r = rng(7);
  g.scale(T / 256, T / 256);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 700; i++) { g.fillStyle = r() < 0.5 ? fleck : fibre; g.globalAlpha = 0.05 + r() * 0.1; g.fillRect(r() * 256, r() * 256, 0.8 + r() * 1.6, 0.8 + r() * 1.6); }
  g.strokeStyle = fibre; g.lineWidth = 0.8;
  for (let i = 0; i < 22; i++) { g.globalAlpha = 0.07 + r() * 0.06; const x = r() * 256, y = r() * 256, a = r() * 6.283, l = 6 + r() * 20; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 1) * l * 0.5, y + Math.sin(a + 1) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  return c;
}

function tackSprite() {
  const S = 200, c = canvas(S), g = c.getContext('2d')!, m = S / 2, R = m * 0.9, N = 18;
  g.translate(m, m);
  g.beginPath(); // spiky steel rim
  for (let i = 0; i < N * 2; i++) { const a = i / (N * 2) * 6.283, q = i % 2 ? R * 0.74 : R; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); }
  g.closePath(); g.fillStyle = '#9aa3b5'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#3a3550'; g.lineJoin = 'round'; g.stroke();
  const steel = g.createLinearGradient(-R, -R, R, R); steel.addColorStop(0, '#f4f6fb'); steel.addColorStop(0.5, '#b9c0cf'); steel.addColorStop(1, '#7d8598');
  g.beginPath(); g.arc(0, 0, R * 0.72, 0, 7); g.fillStyle = steel; g.fill(); g.lineWidth = 4; g.stroke();
  for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(0, 0, R * (0.62 - i * 0.07), 0, 7); g.strokeStyle = `rgba(58,53,80,${0.12 + i * 0.05})`; g.lineWidth = 2; g.stroke(); }
  const head = g.createRadialGradient(-R * 0.12, -R * 0.14, 2, 0, 0, R * 0.38); head.addColorStop(0, '#ff8a7a'); head.addColorStop(0.55, '#d63a2f'); head.addColorStop(1, '#8e1f1a');
  g.beginPath(); g.arc(0, 0, R * 0.36, 0, 7); g.fillStyle = head; g.fill(); g.lineWidth = 4; g.strokeStyle = '#3a3550'; g.stroke();
  g.fillStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.ellipse(-R * 0.12, -R * 0.15, R * 0.11, R * 0.06, -0.7, 0, 7); g.fill();
  return c;
}

function skinTiles() {
  const out: Record<string, HTMLCanvasElement> = {}, r = rng(11);
  let c = canvas(60), g = c.getContext('2d')!; g.fillStyle = 'rgba(255,255,255,.62)';
  for (const [x, y] of [[15, 15], [45, 45]]) { g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); } out.dots = c;
  c = canvas(60); g = c.getContext('2d')!; g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 11;
  for (let i = -1; i < 3; i++) { g.beginPath(); g.moveTo(i * 30 - 10, -10); g.lineTo(i * 30 + 70, 70); g.stroke(); } out.stripes = c;
  c = canvas(120); g = c.getContext('2d')!; g.lineCap = 'round';
  for (let i = 0; i < 14; i++) { g.strokeStyle = i % 3 ? 'rgba(255,255,255,.45)' : 'rgba(30,20,50,.28)'; g.lineWidth = 2 + r() * 5; g.beginPath(); const y = r() * 120; g.moveTo(-10, y); g.bezierCurveTo(30, y + (r() - 0.5) * 90, 90, y + (r() - 0.5) * 90, 130, y + (r() - 0.5) * 30); g.stroke(); } out.marble = c;
  c = canvas(80); g = c.getContext('2d')!;
  for (let i = 0; i < 26; i++) { g.fillStyle = r() < 0.7 ? 'rgba(40,25,60,.35)' : 'rgba(255,255,255,.6)'; g.beginPath(); g.arc(r() * 80, r() * 80, 1.5 + r() * 3, 0, 7); g.fill(); } out.freckle = c;
  c = canvas(40); g = c.getContext('2d')!; g.fillStyle = 'rgba(255,255,255,.38)'; g.fillRect(0, 0, 20, 40); g.fillRect(0, 0, 40, 20); g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(0, 0, 20, 20); out.check = c;
  c = canvas(90); g = c.getContext('2d')!;
  for (let i = 0; i < 30; i++) { g.save(); g.translate(r() * 90, r() * 90); g.rotate(r() * 3); g.fillStyle = COLORS[(r() * 8) | 0]; g.fillRect(-4, -2, 8, 4); g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1; g.strokeRect(-4, -2, 8, 4); g.restore(); } out.confetti = c;
  c = canvas(100); g = c.getContext('2d')!;
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`; g.beginPath(); g.arc(r() * 100, r() * 100, 0.6 + r() * 1.6, 0, 7); g.fill(); }
  g.fillStyle = '#fff'; for (const [x, y] of [[30, 26], [74, 70]]) { g.beginPath(); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283, q = k % 2 ? 1.4 : 5; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); } out.night = c;
  c = canvas(70); g = c.getContext('2d')!;
  for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(255,250,210,${0.4 + r() * 0.5})`; g.beginPath(); g.moveTo(r() * 70, r() * 70); g.lineTo(r() * 70, r() * 70); g.lineTo(r() * 70, r() * 70); g.fill(); } out.gold = c;
  return out;
}

export class Renderer {
  ctx: CanvasRenderingContext2D; w = 0; h = 0; dpr = 1;
  cam = { x: SIZE / 2, y: SIZE / 2, z: 0.5 };
  shake = 0; punch = 0;
  private stain: HTMLCanvasElement; private sc: CanvasRenderingContext2D;
  private parts: Part[] = []; private texts: Text[] = []; private gulped: Gulped[] = []; private rings: Ring[] = [];
  private sprites: HTMLCanvasElement[] = []; private tack = tackSprite();
  private paper!: CanvasPattern; private ink!: CanvasPattern; private tileDpr = 0;
  private tiles: Record<string, HTMLCanvasElement>; private pats: Record<string, CanvasPattern> = {};
  private dark = 0; private fade = 0; private dab = 0;
  stats = { cells: 0, drops: 0 };
  off = new Set<string>(); // profiling switches, unused in play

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
    this.tiles = skinTiles();
    for (const k in this.tiles) this.pats[k] = this.ctx.createPattern(this.tiles[k], 'repeat')!;
    this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() {
    this.w = innerWidth; this.h = innerHeight; this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
    if (this.tileDpr !== this.dpr) { this.tileDpr = this.dpr;
      this.paper = this.ctx.createPattern(paperTile('#f8f2e4', '#b8a684', '#cdbd9c', this.dpr), 'repeat')!;
      this.ink = this.ctx.createPattern(paperTile('#1f1a38', '#6a5fa0', '#3a3268', this.dpr), 'repeat')!; }
  }
  reset() { this.sc.clearRect(0, 0, STAIN, STAIN); this.parts = []; this.texts = []; this.gulped = []; this.rings = []; this.dark = 0; this.punch = 0; }

  splat(x: number, y: number, r: number, color: number) {
    const k = STAIN / SIZE, g = this.sc; g.globalAlpha = 0.5; g.fillStyle = COLORS[color];
    g.beginPath(); g.arc(x * k, y * k, r * k, 0, 7);
    for (let i = 0; i < 9; i++) { const a = Math.random() * 6.283, d = r * (0.9 + Math.random() * 0.9), q = r * (0.08 + Math.random() * 0.2); g.moveTo((x + Math.cos(a) * d + q) * k, (y + Math.sin(a) * d) * k); g.arc((x + Math.cos(a) * d) * k, (y + Math.sin(a) * d) * k, q * k, 0, 7); }
    g.fill(); g.globalAlpha = 1;
  }
  burst(x: number, y: number, color: number | string, n: number, speed: number, size: number) {
    if (this.parts.length > 260) return;
    const c = typeof color === 'number' ? COLORS[color] : color;
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, s = speed * (0.3 + Math.random()); this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: size * (0.4 + Math.random()), c, t: 0, life: 0.4 + Math.random() * 0.4 }); }
  }
  text(x: number, y: number, s: string, c: string, big = 1) { if (this.texts.length < 30) this.texts.push({ x, y, s, c, t: 0, big }); }
  gulp(by: Cell, b: Cell) { this.gulped.push({ by, x: b.x, y: b.y, m: b.m, c: b.o.color, t: 0 }); }
  ring(x: number, y: number, r: number, color: number | string) { this.rings.push({ x, y, r, c: typeof color === 'number' ? COLORS[color] : color, t: 0 }); }

  /** jump straight to a spot */
  frame(x: number, y: number, r: number) { this.cam.z = this.zoomFor(r); this.cam.x = x; this.cam.y = y; }
  /** keep the view on the page: only a sliver of desk shows past an edge */
  private hold(v: number, half: number, lo: number, hi: number) { const a = half - lo, b = SIZE - half + hi; return a > b ? (a + b) / 2 : clamp(v, a, b); }
  private zoomFor(r: number) { const s = Math.min(this.w, this.h); return s / ((s < 560 ? 470 : 600) + r * 4.6); }
  /** world position under a screen point */
  toWorld(x: number, y: number) { return { x: this.cam.x + (x - this.w / 2) / this.cam.z, y: this.cam.y + (y - this.h / 2) / this.cam.z }; }

  draw(world: World, me: Blob | null, focus: { x: number; y: number; r: number }, dt: number) {
    const { ctx: g, cam, w, h } = this, t = world.time, flipped = world.phase === 'flip';
    const k = 1 - Math.exp(-dt * 7);
    cam.z += (this.zoomFor(focus.r) - cam.z) * (1 - Math.exp(-dt * 2));
    const phone = Math.min(w, h) < 560, z = cam.z;
    cam.x += (this.hold(focus.x, w / 2 / z, 28 / z, 28 / z) - cam.x) * k;
    cam.y += (this.hold(focus.y, h / 2 / z, (phone ? 70 : 34) / z, (phone ? 120 : 34) / z) - cam.y) * k;
    this.punch = Math.max(0, this.punch - dt * 4); cam.z *= 1 + this.punch * 0.04;
    this.dark = clamp(this.dark + (flipped ? dt : -dt) / 0.55, 0, 1);
    this.shake = Math.max(0, this.shake - dt * 30);
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;

    // ---- paper, with the ink flooding out from the middle of the screen during a Flip
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const L = w / 2 - cam.x * cam.z + sx, T = h / 2 - cam.y * cam.z + sy, S = SIZE * cam.z;
    const floor = (desk: string, pat: CanvasPattern, dot: string) => {
      g.fillStyle = desk; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(40,25,10,.25)'; g.fillRect(L + 8, T + 12, S, S);
      // grain at device resolution, moved by whole pixels only: the fast path for a pattern fill
      const d = this.dpr, x0 = Math.max(0, L), y0 = Math.max(0, T), x1 = Math.min(w, L + S), y1 = Math.min(h, T + S);
      g.setTransform(1, 0, 0, 1, 0, 0); pat.setTransform(new DOMMatrix([1, 0, 0, 1, Math.round(L * d), Math.round(T * d)]));
      g.fillStyle = pat; g.fillRect(Math.floor(x0 * d), Math.floor(y0 * d), Math.ceil((x1 - x0) * d), Math.ceil((y1 - y0) * d));
      g.setTransform(d, 0, 0, d, 0, 0);
      const st = 90 * cam.z; if (st < 12) return; // a dot grid in page units, so zooming reads
      g.fillStyle = dot; const q = Math.max(1, 3 * cam.z), gx = L + Math.ceil(Math.max(0, -L) / st) * st, gy = T + Math.ceil(Math.max(0, -T) / st) * st;
      for (let x = gx; x < x1; x += st) for (let y = gy; y < y1; y += st) g.fillRect(x - q / 2, y - q / 2, q, q);
    };
    if (this.off.has('paper')) { g.fillStyle = '#f8f2e4'; g.fillRect(0, 0, w, h); } else {
    const pale = () => floor('#cdb48a', this.paper, '#dccfb8'), inky = () => floor('#0d0a1c', this.ink, '#3d3566');
    if (this.dark <= 0) pale(); else if (this.dark >= 1) inky(); else {
      pale(); g.save(); g.beginPath(); g.arc(w / 2, h / 2, Math.hypot(w, h) / 2 * this.dark * this.dark * (3 - 2 * this.dark), 0, 7); g.clip(); inky(); g.restore();
    } }

    g.setTransform(cam.z * this.dpr, 0, 0, cam.z * this.dpr, L * this.dpr, T * this.dpr);
    const hw = w / 2 / cam.z, hh = h / 2 / cam.z, x0 = cam.x - hw, x1 = cam.x + hw, y0 = cam.y - hh, y1 = cam.y + hh;
    const on = (x: number, y: number, r: number) => x + r > x0 && x - r < x1 && y + r > y0 && y - r < y1;

    // ---- paint soaked into the paper
    const q = STAIN / SIZE, sc = this.sc;
    this.fade += dt;
    if (this.fade > 1.6) { this.fade = 0; sc.globalCompositeOperation = 'destination-out'; sc.fillStyle = 'rgba(0,0,0,.06)'; sc.fillRect(0, 0, STAIN, STAIN); sc.globalCompositeOperation = 'source-over'; }
    this.dab += dt;
    if (this.dab > 0.09) { this.dab = 0; sc.globalAlpha = 0.06; for (const c of world.cells) { sc.fillStyle = COLORS[c.o.color]; sc.beginPath(); sc.arc(c.x * q, c.y * q, radiusOf(c.m) * 0.72 * q, 0, 7); sc.fill(); } sc.globalAlpha = 1; }
    const ax = clamp(x0, 0, SIZE), ay = clamp(y0, 0, SIZE), bx = clamp(x1, 0, SIZE), by = clamp(y1, 0, SIZE);
    if (bx > ax && by > ay && !this.off.has('stain')) { g.globalAlpha = flipped ? 0.35 : 0.5; if (this.off.has('smooth')) g.imageSmoothingEnabled = false; g.drawImage(this.stain, ax * q, ay * q, (bx - ax) * q, (by - ay) * q, ax, ay, bx - ax, by - ay); g.globalAlpha = 1; g.imageSmoothingEnabled = true; }

    let nd = 0;
    if (this.off.has('drops')) { /* skip */ } else if (cam.z > 0.42) { if (this.boosted?.alive) this.goldPaint(world, this.boosted, t); for (const d of world.drops) if (on(d.x, d.y, 20)) { this.drop(d, t); nd++; } }
    else { // zoomed far out: one batched path per colour is far cheaper than a sprite per drop
      for (let ci = 0; ci < COLORS.length; ci++) {
        g.beginPath();
        for (const d of world.drops) if (d.c === ci && on(d.x, d.y, 20)) { const r = (4.6 + Math.sqrt(d.v) * 2.6) * (d.p ? 1.35 : 1.15); g.moveTo(d.x + r, d.y); g.arc(d.x, d.y, r, 0, 6.2832); nd++; }
        g.fillStyle = COLORS[ci]; g.fill();
      }
    }

    // ---- cells and tacks: small first so big ones sit on top (the other way up in a Flip); small cells hide under tacks
    type Item = { m: number; c?: Cell; t?: Tack };
    const list: Item[] = [];
    for (const c of world.cells) if (on(c.x, c.y, radiusOf(c.m) + 40)) list.push({ m: c.m, c });
    for (const tk of world.tacks) if (on(tk.x, tk.y, TR * 1.3)) list.push({ m: TACK_POP, t: tk });
    list.sort((a, b) => flipped && a.c && b.c ? b.m - a.m : a.m - b.m);
    const top = world.board[0], topCell = top ? world.biggest(top) : null;
    const mine = me ? world.biggest(me) : null, myMin = me ? world.smallest(me) : null;
    let scared = 0;
    if (me && mine) for (const it of list) { const c = it.c; if (c && c.o !== me && world.relation(c, myMin!) > 0) { let near = 1e9; for (const m of me.cells) near = Math.min(near, Math.hypot(c.x - m.x, c.y - m.y) - radiusOf(c.m) - radiusOf(m.m)); scared = Math.max(scared, 1 - near / 220); } }
    const heads = new Set<Cell>(); for (const b of world.blobs) if (!b.tiny) heads.add(world.biggest(b));
    let nc = 0;
    for (const it of list) {
      if (this.off.has('cells')) continue;
      if (it.t) this.tackDraw(it.t, world);
      else { const c = it.c!; this.cell(c, me, mine, world, t, c === topCell && top.m > 60, c.o === me ? scared : 0, heads.has(c)); nc++; }
    }
    this.stats.cells = nc; this.stats.drops = nd;

    if (me && mine && (world.phase === 'warn' || flipped)) { // point a newcomer at someone worth biting
      let goal: Cell | null = null, gd = 1e9;
      for (const c of world.cells) if (c.o !== me && !c.o.tiny && c.o.safe <= 0 && world.relation(mine, c, true) > 0) { const d = Math.hypot(c.x - mine.x, c.y - mine.y) - radiusOf(c.m); if (d < gd) { gd = d; goal = c; } }
      if (goal && gd > radiusOf(mine.m) + 60) {
        const a = Math.atan2(goal.y - mine.y, goal.x - mine.x), u = 13 / cam.z, d = radiusOf(mine.m) + 26 / cam.z + Math.sin(t * 8) * 3 / cam.z;
        g.save(); g.translate(mine.x + Math.cos(a) * d, mine.y + Math.sin(a) * d); g.rotate(a); g.fillStyle = '#ffd02e'; g.strokeStyle = INK; g.lineWidth = u * 0.22; g.lineJoin = 'round';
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
      g.globalAlpha = Math.min(1, (1.1 - x.t) * 3); this.label(x.s, x.x, x.y - x.t * 46 / cam.z, 21 * x.big / cam.z, x.c); g.globalAlpha = 1;
    }
    if (me && myMin) this.warnings(world, me, myMin);
  }

  private goldPaint(world: World, b: Blob, t: number) {
    const g = this.ctx, q = radiusOf(b.m) + 190; g.beginPath();
    for (const d of world.drops) {
      if (d.p || d.v <= 0) continue; const gap = Math.hypot(d.x - b.x, d.y - b.y); if (gap > q) continue;
      const r = (11 + Math.sqrt(d.v) * 3 + Math.sin(t * 7 + d.x) * 1.2) * Math.min(1, (q - gap) / 60 + 0.3);
      g.moveTo(d.x + r, d.y); g.arc(d.x, d.y, r, 0, 6.2832);
    }
    g.fillStyle = 'rgba(255,196,40,.38)'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#f0a91d'; g.stroke();
  }

  /** red arrows at the rim for anything nearby, off screen, that could hurt you */
  private warnings(world: World, me: Blob, myMin: Cell) {
    const { ctx: g, cam, w, h } = this, m = 20;
    const px = (me.x - cam.x) * cam.z + w / 2, py = (me.y - cam.y) * cam.z + h / 2;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const b of world.blobs) {
      if (b === me || b.safe > 0 || b.tiny) continue;
      const c = world.biggest(b); if (world.relation(c, myMin) <= 0) continue;
      const X = (c.x - cam.x) * cam.z + w / 2, Y = (c.y - cam.y) * cam.z + h / 2, r = radiusOf(c.m) * cam.z * 0.5;
      if (X > -r && X < w + r && Y > -r && Y < h + r) continue;
      const gap = Math.hypot(c.x - me.x, c.y - me.y) - radiusOf(c.m) - radiusOf(me.m), near = 1 - gap / 700;
      if (near <= 0.05) continue;
      const dx = X - px, dy = Y - py, f = Math.min(dx > 0 ? (w - m - px) / dx : dx < 0 ? (m - px) / dx : 9, dy > 0 ? (h - m - py) / dy : dy < 0 ? (m - py) / dy : 9);
      const u = 9 + near * 9;
      g.save(); g.translate(clamp(px + dx * f, m, w - m), clamp(py + dy * f, m, h - m)); g.rotate(Math.atan2(dy, dx)); g.globalAlpha = 0.45 + near * 0.55;
      g.fillStyle = '#e8283a'; g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.lineJoin = 'round'; g.beginPath(); g.moveTo(u, 0); g.lineTo(-u * 0.7, u); g.lineTo(-u * 0.25, 0); g.lineTo(-u * 0.7, -u); g.closePath(); g.stroke(); g.fill(); g.restore();
    }
  }
  /** the blob one place above the player: its name shows in gold */
  rival: Blob | null = null;
  /** the player while catching up: paint near them is drawn bigger, in a gold ring */
  boosted: Blob | null = null;
  private label(s: string, x: number, y: number, px: number, fill = '#fff') {
    const g = this.ctx; g.font = `800 ${px}px ui-rounded, 'Segoe UI', system-ui, sans-serif`; g.lineWidth = px * 0.22; g.strokeStyle = '#2a2340'; g.strokeText(s, x, y); g.fillStyle = fill; g.fillText(s, x, y);
  }
  private drop(d: Drop, t: number) {
    let r = (4.6 + Math.sqrt(d.v) * 2.6) * 1.25;
    if (d.p) { r *= 1.08; const sp = Math.hypot(d.vx, d.vy); if (sp > 30) { const g = this.ctx, a = Math.atan2(d.vy, d.vx), l = Math.min(r * 2.4, sp * 0.05); g.save(); g.translate(d.x, d.y); g.rotate(a); g.globalAlpha = 0.45; g.fillStyle = COLORS[d.c]; g.beginPath(); g.ellipse(-l * 0.5, 0, r * 0.6 + l * 0.5, r * 0.55, 0, 0, 7); g.fill(); g.restore(); g.globalAlpha = 1; } }
    else r *= 1 + Math.sin(t * 3 + d.x) * 0.06;
    this.ctx.drawImage(this.sprites[d.c], d.x - r, d.y - r, r * 2, r * 2);
  }
  private tackDraw(tk: Tack, world: World) {
    const g = this.ctx, s = TR * 1.22 * (1 + (tk.m - TACK_MASS) / TACK_MASS * 0.6);
    g.save(); g.translate(tk.x, tk.y);
    g.fillStyle = world.phase === 'flip' ? 'rgba(0,0,0,.35)' : 'rgba(60,40,20,.2)'; g.beginPath(); g.arc(TR * 0.12, TR * 0.18, s * 0.92, 0, 7); g.fill();
    g.rotate(tk.spin); g.drawImage(this.tack, -s, -s, s * 2, s * 2);
    if (tk.feeds > 0) { g.strokeStyle = '#ffd02e'; g.lineWidth = TR * 0.13; g.lineCap = 'round'; g.beginPath(); g.arc(0, 0, TR * 0.52, -1.571, -1.571 + 6.283 * tk.feeds / TACK_FEEDS); g.stroke(); }
    g.restore();
  }

  /** the skin's pattern laid over the cell's paint (the current path must be the cell's outline) */
  private skin(o: Blob, c: Cell, R: number, t: number) {
    const id = SKINS[o.skin]?.id; if (!id || id === 'plain') return;
    const g = this.ctx;
    g.save(); g.clip();
    if (id === 'rainbow') {
      const cg = (g as any).createConicGradient ? g.createConicGradient(t * 0.8 + c.id, c.x, c.y) : g.createLinearGradient(c.x - R, c.y, c.x + R, c.y);
      ['#e8483f', '#f2902b', '#f0bf1d', '#58b04a', '#1fa79b', '#3b7fe0', '#8256d0', '#e0609f', '#e8483f'].forEach((s, i) => cg.addColorStop(i / 8, s));
      g.globalAlpha = 0.85; g.fillStyle = cg; g.fillRect(c.x - R * 1.3, c.y - R * 1.3, R * 2.6, R * 2.6);
    } else if (id === 'wash') {
      for (let i = 0; i < 4; i++) { g.strokeStyle = i % 2 ? 'rgba(255,255,255,.35)' : 'rgba(30,20,60,.14)'; g.lineWidth = R * 0.12; g.beginPath(); g.arc(c.x + Math.sin(t + i) * R * 0.05, c.y, R * (0.25 + i * 0.22), 0, 7); g.stroke(); }
    } else {
      if (id === 'gold') { const lg = g.createLinearGradient(c.x - R, c.y - R, c.x + R, c.y + R); lg.addColorStop(0, '#fff2b0'); lg.addColorStop(0.35, '#e9b731'); lg.addColorStop(0.6, '#b07a12'); lg.addColorStop(1, '#f6d873'); g.fillStyle = lg; g.fillRect(c.x - R * 1.3, c.y - R * 1.3, R * 2.6, R * 2.6); }
      if (id === 'night') { g.fillStyle = '#1c1740'; g.fillRect(c.x - R * 1.3, c.y - R * 1.3, R * 2.6, R * 2.6); }
      const p = this.pats[id]; if (p) { const s = Math.max(0.35, R / 70); p.setTransform(new DOMMatrix([s, 0, 0, s, c.x - t * (id === 'night' ? 3 : 0), c.y])); g.fillStyle = p; g.fillRect(c.x - R * 1.3, c.y - R * 1.3, R * 2.6, R * 2.6); }
    }
    g.restore();
  }

  private cell(c: Cell, me: Blob | null, mine: Cell | null, world: World, t: number, crown: boolean, scared: number, head: boolean) {
    const g = this.ctx, z = this.cam.z, o = c.o, R = radiusOf(c.m) * (1 + Math.sin(c.gulp * 3.1416) * 0.07), px = R * z;
    const flip = world.phase === 'flip';
    const rel = mine && o !== me ? world.relation(mine, c) : 0; // 1: food for me, -1: danger to me
    const vx = c.vx + c.ix, vy = c.vy + c.iy, sp = Math.hypot(vx, vy), dir = sp > 8 ? Math.atan2(vy, vx) : Math.atan2(o.dy, o.dx);
    const st = Math.min(0.22, sp / 2600), N = clamp(Math.round(12 + px / 5), 14, 36), dg = world.phase === 'warn' ? 1.7 : 1;
    if (o.safe > 0 && o === me) { g.strokeStyle = '#1fa79b'; g.lineWidth = 3 / z; g.setLineDash([8 / z, 6 / z]); g.beginPath(); g.arc(c.x, c.y, R + 10 / z, 0, 7); g.stroke(); g.setLineDash([]); }
    if (rel < 0) { g.strokeStyle = 'rgba(232,40,50,.9)'; g.lineWidth = 2.6 / z; g.beginPath(); g.arc(c.x, c.y, R * 1.06 + 5 / z, 0, 7); g.stroke(); }
    else if (mine && o !== me && !flip && !o.tiny && c.m * 0.5 >= mine.m * EAT_RATIO && o.cells.length < MAX_CELLS) { // could split onto you
      g.strokeStyle = 'rgba(232,40,50,.75)'; g.lineWidth = 2.2 / z; g.setLineDash([10 / z, 7 / z]); g.beginPath(); g.arc(c.x, c.y, R * 1.06 + 5 / z, t * 0.6, t * 0.6 + 6.283); g.stroke(); g.setLineDash([]);
    }
    const ca = Math.cos(dir), sa = Math.sin(dir), seed = c.id;
    const P = this.pts; P.length = 0;
    for (let i = 0; i < N; i++) {
      const a = i / N * 6.2832, q = R * (1 + dg * (0.03 * Math.sin(3 * a + t * 2.3 + seed) + 0.022 * Math.sin(5 * a - t * 1.9 + seed * 2)));
      const lx = Math.cos(a) * q * (1 + st), ly = Math.sin(a) * q * (1 - st * 0.7) * (1 - 0.6 * st * Math.max(0, -Math.cos(a)));
      P.push(c.x + lx * ca - ly * sa, c.y + lx * sa + ly * ca);
    }
    const path = (ox: number, oy: number) => {
      g.beginPath(); g.moveTo((P[2 * N - 2] + P[0]) / 2 + ox, (P[2 * N - 1] + P[1]) / 2 + oy);
      for (let i = 0; i < N; i++) { const j = (i + 1) % N; g.quadraticCurveTo(P[2 * i] + ox, P[2 * i + 1] + oy, (P[2 * i] + P[2 * j]) / 2 + ox, (P[2 * i + 1] + P[2 * j + 1]) / 2 + oy); }
      g.closePath();
    };
    const fade = o.safe > 0 ? 0.65 : 1;
    if (px > 5 && !this.off.has('shadow')) { path(R * 0.07, R * 0.1); g.fillStyle = flip ? 'rgba(0,0,0,.4)' : 'rgba(70,45,20,.17)'; g.fill(); } // paint stands up off the paper
    path(0, 0);
    g.globalAlpha = fade;
    g.fillStyle = c.bitten > 0.95 ? '#fff' : COLORS[o.color]; g.fill();
    if (o.skin) this.skin(o, c, R, t);
    g.lineWidth = clamp(R * 0.09, 2, 12); g.strokeStyle = DARK[o.color]; g.stroke();
    if (px > 9) { // wet shine
      g.fillStyle = LITE[o.color]; g.globalAlpha = fade * 0.8; g.beginPath(); g.ellipse(c.x - R * 0.42, c.y - R * 0.52, R * 0.24, R * 0.13, -0.7, 0, 7); g.fill(); g.beginPath(); g.arc(c.x - R * 0.68, c.y - R * 0.26, R * 0.06, 0, 7); g.fill();
    }
    g.globalAlpha = 1;

    // ---- face: says how this cell stands against your biggest piece
    if (px > 6) {
      const afraid = rel > 0 || scared > 0.15, angry = rel < 0, ex = c.x + o.dx * R * 0.16, ey = c.y + o.dy * R * 0.16 - R * 0.06;
      for (const s of [-1, 1]) {
        const X = ex + s * R * 0.31, er = R * (afraid ? 0.24 : 0.2);
        g.fillStyle = '#fff'; g.beginPath(); g.arc(X, ey, er, 0, 7); g.fill();
        if (px > 12) { g.strokeStyle = INK; g.lineWidth = R * 0.025; g.stroke(); }
        g.fillStyle = INK; g.beginPath(); g.arc(X + o.dx * er * 0.45, ey + o.dy * er * 0.45, er * (afraid ? 0.36 : 0.55), 0, 7); g.fill();
        if (angry) { g.strokeStyle = INK; g.lineWidth = R * 0.1; g.lineCap = 'round'; g.beginPath(); g.moveTo(X - s * er * 0.9, ey - er * 0.55); g.lineTo(X + s * er, ey - er * 1.35); g.stroke(); }
      }
      const my = ey + R * 0.42; g.strokeStyle = g.fillStyle = INK; g.lineWidth = R * 0.07; g.lineCap = 'round'; g.beginPath();
      if (afraid) { g.ellipse(ex, my, R * 0.09, R * 0.12, 0, 0, 7); g.fill(); }
      else if (angry) { g.moveTo(ex - R * 0.3, my - R * 0.06); g.quadraticCurveTo(ex, my + R * 0.26, ex + R * 0.3, my - R * 0.06); g.closePath(); g.fill(); g.fillStyle = '#fff'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(ex + s * R * 0.2, my - R * 0.05); g.lineTo(ex + s * R * 0.06, my - R * 0.05); g.lineTo(ex + s * R * 0.13, my + R * 0.09); g.fill(); } }
      else if (o === me) { g.arc(ex, my - R * 0.1, R * 0.2, 0.3, 2.84); g.stroke(); }
      else { g.moveTo(ex - R * 0.14, my); g.lineTo(ex + R * 0.14, my); g.stroke(); }
    }
    if (crown) { const y = c.y - R * 1.12, k = Math.max(R * 0.34, 10 / z); g.fillStyle = '#f7c62f'; g.strokeStyle = '#2a2340'; g.lineWidth = k * 0.12; g.lineJoin = 'round'; g.beginPath(); g.moveTo(c.x - k, y); g.lineTo(c.x - k, y - k * 0.9); g.lineTo(c.x - k * 0.5, y - k * 0.4); g.lineTo(c.x, y - k * 1.1); g.lineTo(c.x + k * 0.5, y - k * 0.4); g.lineTo(c.x + k, y - k * 0.9); g.lineTo(c.x + k, y); g.closePath(); g.fill(); g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (head && px > 13 && !o.tiny) { const f = clamp(px * 0.34, 13, 24) / z; this.label(o === me ? `${Math.floor(o.m)}` : `${o.name} ${Math.floor(o.m)}`, c.x, c.y + R + f * 0.95, f, o === this.rival ? '#ffd02e' : '#fff'); }
  }
  private pts: number[] = [];

  /** a still swatch of a colour and skin, for the menu */
  swatch(cv: HTMLCanvasElement, color: number, skin: number) {
    const g = cv.getContext('2d')!, S = cv.width, R = S * 0.4, c = { x: S / 2, y: S / 2, id: 3 } as Cell, real = this.ctx;
    g.clearRect(0, 0, S, S); this.ctx = g;
    g.beginPath(); g.arc(S / 2, S / 2, R, 0, 7); g.fillStyle = COLORS[color]; g.fill();
    this.skin({ skin } as Blob, c, R, 1);
    g.lineWidth = S * 0.05; g.strokeStyle = DARK[color]; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.7)'; g.beginPath(); g.ellipse(S / 2 - R * 0.42, S / 2 - R * 0.5, R * 0.24, R * 0.13, -0.7, 0, 7); g.fill();
    this.ctx = real;
  }
}
