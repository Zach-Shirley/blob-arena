// Blob Arena simulation: no drawing, no DOM, so tests can run it headless.
// A Blob is one player (you, a bot, or a wandering droplet). It owns one or more Cells.

export const SIZE = 4400;          // the sheet of paper is SIZE x SIZE
export const EAT_RATIO = 1.2;      // a cell must be this much heavier to swallow another
export const MIN_MASS = 10;
export const SPLIT_MIN = 36;       // a cell needs this much paint to split in two
export const EJECT_MIN = 34, EJECT_COST = 14, EJECT_GIVE = 11;
export const MAX_CELLS = 16;
export const TACK_MASS = 110, TACK_FEEDS = 7, TACK_POP = TACK_MASS * 1.15;
export const DROPLETS = 16;        // slow little blobs, always around, that anyone can gulp
export const BITE_GAP = 1.2;       // a bitten cell can't be bitten again for this long
export const WARN = 4, SETTLE = 1.2;
export const COLORS = ['#e8483f', '#f2902b', '#f0bf1d', '#58b04a', '#1fa79b', '#3b7fe0', '#8256d0', '#e0609f'];

export const radiusOf = (m: number) => 4.2 * Math.sqrt(m);
export const speedOf = (m: number) => 250 * Math.pow(m / 20, -0.2);
export const mergeTime = (m: number, k = 1) => k * (9 + m * 0.011);
/** a player who starts far behind gets up to this many times more from the paint on the page, until they catch the pack */
export const CATCH_UP = 3;
const CATCH_MIN = 220, CATCH_CAP = 420, CATCH_PULL = 25; // ...or until they are this big; and how much further paint runs to them meanwhile
const IMPULSE = 3.2;                                          // how fast a launch fades
export const splitSpeed = (m: number) => 840 + radiusOf(m) * 2;
/** roughly how far a freshly split half of a cell of mass m flies, centre to centre */
export const splitReach = (m: number) => splitSpeed(m / 2) / IMPULSE + radiusOf(m / 2);

export type Phase = 'calm' | 'warn' | 'flip' | 'settle';
const NEXT: Record<Phase, Phase> = { calm: 'warn', warn: 'flip', flip: 'settle', settle: 'calm' };

export interface Mode {
  id: string; name: string; blurb: string;
  flip: boolean; calm: number; first: number; flipLen: number;
  bots: number; food: number; tacks: number; merge: number; decay: number; round: number; boss: number; nerve: number;
}
export const MODES: Mode[] = [
  { id: 'flip', name: 'Flip', blurb: 'The house rules. Every half minute the page flips, and small eats big.', flip: true, calm: 26, first: 20, flipLen: 9, bots: 1, food: 1, tacks: 16, merge: 1, decay: 1, round: 0, boss: 1, nerve: 1 },
  { id: 'classic', name: 'Classic', blurb: 'No Flip. Split, spit and swallow your way to the top of the page.', flip: false, calm: 0, first: 0, flipLen: 0, bots: 1, food: 1, tacks: 16, merge: 1, decay: 1, round: 0, boss: 1, nerve: 1 },
  { id: 'doodle', name: 'Doodle', blurb: 'Calm. Fewer, gentler blobs, extra paint, no Flip, and paint barely dries.', flip: false, calm: 0, first: 0, flipLen: 0, bots: 0.7, food: 1.35, tacks: 10, merge: 0.8, decay: 0.35, round: 0, boss: 0.7, nerve: 0.45 },
  { id: 'frenzy', name: 'Frenzy', blurb: 'Four wild minutes. Crowds, quick merges, a Flip every 19 seconds. Rank at the bell.', flip: true, calm: 12, first: 12, flipLen: 7, bots: 1.3, food: 1.5, tacks: 24, merge: 0.45, decay: 1.3, round: 240, boss: 1.4, nerve: 1.15 },
];

export interface Level { id: string; name: string; blurb: string; bots: number; skill: [number, number]; seed: [number, number]; start: number; escapes: number; boss: number }
export const LEVELS: Level[] = [
  { id: 'easy', name: 'Easy', blurb: 'Sleepy blobs. They notice you late and rarely split at you. One free escape.', bots: 26, skill: [0, 0.25], seed: [12, 90], start: 40, escapes: 1, boss: 260 },
  { id: 'normal', name: 'Normal', blurb: 'Blobs that hunt, flee, split to catch you and dodge tacks. One free escape.', bots: 32, skill: [0.25, 0.55], seed: [14, 120], start: 36, escapes: 1, boss: 480 },
  { id: 'hard', name: 'Hard', blurb: 'Sharp blobs that lead their splits, shoot tacks and plan for the Flip. No free escape.', bots: 38, skill: [0.45, 0.8], seed: [14, 150], start: 40, escapes: 0, boss: 800 },
];

export interface Cell { id: number; o: Blob; x: number; y: number; vx: number; vy: number; ix: number; iy: number; m: number; merge: number; bitten: number; gulp: number; lunge: number; alive: boolean }
export interface Blob {
  id: number; name: string; color: number; skin: number; bot: boolean; tiny: boolean; skill: number;
  cells: Cell[]; alive: boolean; m: number; x: number; y: number;
  tx: number; ty: number; thr: number; dx: number; dy: number;
  safe: number; escapes: number; bites: number; flipBites: number; swallowed: number; kills: number; peak: number; most: number; born: number;
  ejectCd: number; splitCd: number; caught: boolean;
  think: number; chase: number; chaseT: number; skip: number; skipT: number; wander: number; feed: number; feedT: number;
}
export interface Drop { x: number; y: number; v: number; c: number; t: number; owner: number; vx: number; vy: number; p: boolean }
export interface Tack { id: number; x: number; y: number; vx: number; vy: number; m: number; feeds: number; shooter: number; spin: number }
export type Ev =
  | { type: 'drop'; b: Blob; v: number; c: number; x: number; y: number }
  | { type: 'swallow'; by: Blob; b: Blob; cell: Cell; eater: Cell; final: boolean; lunge: boolean; leader: boolean }
  | { type: 'bite'; by: Blob; b: Blob; amt: number; x: number; y: number; cell: Cell }
  | { type: 'slip'; by: Blob; b: Blob }
  | { type: 'split'; b: Blob; n: number }
  | { type: 'eject'; b: Blob }
  | { type: 'pop'; b: Blob; cell: Cell; n: number; shooter: number; x: number; y: number }
  | { type: 'tackshot'; by: number; x: number; y: number }
  | { type: 'phase'; phase: Phase }
  | { type: 'timeup' };

const NAMES = ['Dab', 'Smudge', 'Doodle', 'Splotch', 'Drizzle', 'Pastel', 'Inky', 'Crayon', 'Blotto', 'Mop', 'Easel', 'Gouache', 'Puddle', 'Swirl', 'Freckle', 'Speckle', 'Chalky', 'Glob', 'Mural', 'Tempera', 'Squidge', 'Dollop', 'Primer', 'Bristle', 'Wobble', 'Runny', 'Splat', 'Tint', 'Gloop', 'Scribble', 'Varnish', 'Pigment', 'Mx. Mess', 'Dr. Drip', 'Old Coat', 'Wet Paint',
  'Sepia', 'Umber', 'Ochre', 'Cobalt', 'Smear', 'Flick', 'Daub', 'Stipple', 'Wash', 'Glaze', 'Impasto', 'Sienna', 'Blot', 'Squiggle', 'Fingerpaint', 'Spatter', 'Dribble', 'Palette', 'Turps', 'Lacquer', 'Rinse', 'Pip', 'Captain Gloss', 'Sir Splosh'];

const FX = new Float32Array(16);
const DIRS: [number, number][] = Array.from({ length: 16 }, (_, k) => [Math.cos(k * 0.3927), Math.sin(k * 0.3927)]);
const CS = 110, GN = Math.ceil(SIZE / CS);

export class World {
  blobs: Blob[] = []; cells: Cell[] = []; drops: Drop[] = []; tacks: Tack[] = []; events: Ev[] = [];
  board: Blob[] = [];
  time = 0; phase: Phase = 'calm'; left = Infinity; roundLeft = Infinity; done = false;
  readonly maxDrops: number; readonly mode: Mode;
  private rs: number; private nid = 1; private respawn: number[] = []; private owed = 0; private food = 0; private tackT = 0;
  private mine = -1; // the player's colour, which nobody else wears
  private patch = { x: 0, y: 0, n: 0 };
  private head = new Int32Array(GN * GN).fill(-1); private next = new Int32Array(4096);

  constructor(public level: Level, seed = 1, mode: Mode = MODES[0]) {
    this.mode = mode; this.rs = (seed >>> 0) || 1;
    if (mode.flip) this.left = mode.first;
    if (mode.round) this.roundLeft = mode.round;
    this.maxDrops = Math.round(2000 * mode.food);
    for (let i = 0; i < this.maxDrops; i++) this.scatter();
    const bots = Math.round(level.bots * mode.bots);
    if (bots) {
      this.addBot(level.boss * mode.boss); // a big leader to hunt
      if (level.id === 'hard' || mode.id === 'frenzy') this.addBot(level.boss * mode.boss * 0.55);
    }
    while (this.blobs.length < bots) { const k = Math.pow(this.rnd(), 2.2); this.addBot(level.seed[0] + (level.seed[1] - level.seed[0]) * k); }
    if (level.bots) { for (let i = 0; i < DROPLETS; i++) this.addDroplet(); for (let i = 0; i < mode.tacks; i++) this.addTack(); }
    this.tidy(); this.board = this.ranked();
  }

  rnd() { // mulberry32
    this.rs = (this.rs + 0x6d2b79f5) | 0;
    let t = Math.imul(this.rs ^ (this.rs >>> 15), 1 | this.rs);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private hue() { const c = (this.rnd() * COLORS.length) | 0; return c === this.mine ? (c + 1) % COLORS.length : c; }
  private drop(x: number, y: number, v: number, c: number, owner = 0, vx = 0, vy = 0, p = false) {
    this.drops.push({ x: clamp(x, 8, SIZE - 8), y: clamp(y, 8, SIZE - 8), v, c, t: this.time, owner, vx, vy, p }); if (!p) this.food++;
  }
  private scatter() {
    const q = this.rnd();
    let x = 30 + this.rnd() * (SIZE - 60), y = 30 + this.rnd() * (SIZE - 60);
    if (this.rnd() < 0.45) { // a good share lands in puddles, so there is always somewhere worth heading
      const p = this.patch; if (p.n-- <= 0) { p.x = clamp(x, 220, SIZE - 220); p.y = clamp(y, 220, SIZE - 220); p.n = 14; }
      const a = this.rnd() * 6.283, d = Math.sqrt(this.rnd()) * 160; x = p.x + Math.cos(a) * d; y = p.y + Math.sin(a) * d;
    }
    this.drop(x, y, q < 0.8 ? 1 : q < 0.97 ? 2 : 5, (this.rnd() * COLORS.length) | 0);
  }

  /** the emptiest of a handful of spots */
  private spot(pad = 420): [number, number] {
    let best: [number, number] = [SIZE / 2, SIZE / 2], bd = -1;
    for (let i = 0; i < 24; i++) {
      const x = pad + this.rnd() * (SIZE - pad * 2), y = pad + this.rnd() * (SIZE - pad * 2);
      let d = 1e9;
      for (const c of this.cells) if (c.alive && !c.o.tiny) d = Math.min(d, Math.hypot(c.x - x, c.y - y) - radiusOf(c.m) * 2);
      for (const t of this.tacks) d = Math.min(d, Math.hypot(t.x - x, t.y - y) - 90);
      if (d > bd) { bd = d; best = [x, y]; }
    }
    return best;
  }

  private cell(o: Blob, x: number, y: number, m: number): Cell {
    const c: Cell = { id: this.nid++, o, x, y, vx: 0, vy: 0, ix: 0, iy: 0, m, merge: 0, bitten: 0, gulp: 0, lunge: 0, alive: true };
    o.cells.push(c); this.cells.push(c); return c;
  }

  add(p: Partial<Blob> & { m?: number; x?: number; y?: number } = {}): Blob {
    const [sx, sy] = p.x !== undefined && p.y !== undefined ? [p.x, p.y] : this.spot(), a = this.rnd() * 6.283, m = p.m ?? 20;
    const b: Blob = {
      id: this.nid++, name: 'You', color: 0, skin: 0, bot: false, tiny: false, skill: 0.5, cells: [], alive: true, m, x: sx, y: sy,
      tx: sx + Math.cos(a) * 500, ty: sy + Math.sin(a) * 500, thr: 0, dx: Math.cos(a), dy: Math.sin(a),
      safe: 0, escapes: 0, bites: 0, flipBites: 0, swallowed: 0, kills: 0, peak: m, most: 1, born: this.time, ejectCd: 0, splitCd: 0, caught: true,
      think: this.rnd() * 0.4, chase: 0, chaseT: 0, skip: 0, skipT: 0, wander: a, feed: 0, feedT: 0, ...p,
    };
    b.cells = []; b.m = m; b.x = sx; b.y = sy; b.peak = m;
    this.cell(b, sx, sy, m);
    this.blobs.push(b); return b;
  }

  addPlayer(name: string, color: number, skin = 0) {
    this.mine = color; for (const b of this.blobs) if (b.color === color) b.color = this.hue();
    const me = this.add({ name: name || 'You', color, skin, safe: 9, m: this.level.start, escapes: this.level.escapes, caught: false });
    for (let i = 0; i < 16; i++) { // something to eat right away
      const a = i / 16 * 6.283 + this.rnd() * 0.4, d = 110 + this.rnd() * 190;
      this.drop(me.x + Math.cos(a) * d, me.y + Math.sin(a) * d, i % 5 ? 1 : 2, i % COLORS.length);
    }
    this.tidy(); this.board = this.ranked();
    return me;
  }

  addBot(m: number) {
    const used = new Set(this.blobs.filter(b => b.alive).map(b => b.name));
    const free = NAMES.filter(n => !used.has(n));
    const name = free.length ? free[(this.rnd() * free.length) | 0] : 'Blob';
    const [lo, hi] = this.level.skill;
    return this.add({ name, color: this.hue(), bot: true, skill: (lo + (hi - lo) * this.rnd()) * this.mode.nerve, m, thr: 1, safe: this.time > 0 ? 1.5 : 0 });
  }

  private addDroplet() { // anywhere will do, as long as nobody is sitting on it
    let x = 0, y = 0;
    for (let i = 0; i < 6; i++) { x = 200 + this.rnd() * (SIZE - 400); y = 200 + this.rnd() * (SIZE - 400); if (this.cells.every(c => Math.hypot(c.x - x, c.y - y) > radiusOf(c.m) + 120)) break; }
    this.add({ name: '', color: this.hue(), bot: true, tiny: true, skill: 0.1, m: 11 + this.rnd() * 5, x, y, thr: 0.5 });
  }

  private addTack(x?: number, y?: number, vx = 0, vy = 0, shooter = 0) {
    if (x === undefined || y === undefined) [x, y] = this.spot(260);
    this.tacks.push({ id: this.nid++, x, y, vx, vy, m: TACK_MASS, feeds: 0, shooter, spin: this.rnd() * 6.283 });
  }

  /** the size of the blob a third of the way down the board, within limits: everyone is small in the first seconds */
  get catchGoal() { const L = this.board.filter(b => b.bot); return L.length < 6 ? 0 : clamp(L[Math.floor(L.length / 3)].m, CATCH_MIN, CATCH_CAP); }
  /** how much more paint is worth to a player who is still far behind; it ends for good once they catch the pack */
  catchUp(b: Blob) {
    if (b.bot || b.caught) return 1;
    const goal = this.catchGoal; if (b.m >= goal) { b.caught = true; return 1; }
    return 1 + (CATCH_UP - 1) * Math.min(1, 1.6 * (1 - b.m / goal));
  }

  ranked() { return this.blobs.filter(b => b.alive && !b.tiny).sort((a, b) => b.m - a.m); }
  biggest(o: Blob) { let c = o.cells[0]; for (const q of o.cells) if (q.m > c.m) c = q; return c; }
  smallest(o: Blob) { let c = o.cells[0]; for (const q of o.cells) if (q.m < c.m) c = q; return c; }

  /** what `a` could do to `b` right now: 1 = a eats b, -1 = b eats a, 0 = too close to call */
  relation(a: { m: number }, b: { m: number }, flipped = this.phase === 'flip'): number {
    const r = a.m >= b.m * EAT_RATIO ? 1 : b.m >= a.m * EAT_RATIO ? -1 : 0;
    return flipped ? -r : r;
  }

  private aimOf(o: Blob, c: { x: number; y: number }): [number, number] {
    const dx = o.tx - c.x, dy = o.ty - c.y, d = Math.hypot(dx, dy);
    return d > 4 ? [dx / d, dy / d] : [o.dx, o.dy];
  }

  /** every cell big enough sends half of itself flying toward the aim */
  split(o: Blob): number {
    if (!o.alive || o.tiny || o.splitCd > 0) return 0;
    const list = o.cells.filter(c => c.alive && c.m >= SPLIT_MIN).sort((a, b) => b.m - a.m);
    let n = 0;
    for (const c of list) {
      if (o.cells.length >= MAX_CELLS) break;
      const [ux, uy] = this.aimOf(o, c), half = c.m / 2, wait = mergeTime(c.m, this.mode.merge), r = radiusOf(half);
      c.m = half; c.merge = Math.max(c.merge, wait);
      const k = this.cell(o, clamp(c.x + ux * r, r, SIZE - r), clamp(c.y + uy * r, r, SIZE - r), half);
      const v = splitSpeed(half); k.vx = c.vx; k.vy = c.vy; k.ix = ux * v; k.iy = uy * v; k.merge = wait; k.lunge = 1.6; k.gulp = 0.6;
      n++;
    }
    if (n) { o.splitCd = 0.1; this.events.push({ type: 'split', b: o, n }); }
    return n;
  }

  /** every cell big enough spits a blob of paint toward the aim */
  eject(o: Blob): boolean {
    if (!o.alive || o.tiny || o.ejectCd > 0) return false;
    let any = false;
    for (const c of o.cells) {
      if (!c.alive || c.m < EJECT_MIN) continue;
      const [ux, uy] = this.aimOf(o, c), r = radiusOf(c.m), j = (this.rnd() - 0.5) * 0.12, cx = ux * Math.cos(j) - uy * Math.sin(j), cy = ux * Math.sin(j) + uy * Math.cos(j);
      c.m -= EJECT_COST;
      this.drop(c.x + cx * (r + 14), c.y + cy * (r + 14), EJECT_GIVE, o.color, o.id, cx * 920 + c.vx * 0.4, cy * 920 + c.vy * 0.4, true);
      any = true;
    }
    if (any) { o.ejectCd = 0.1; this.events.push({ type: 'eject', b: o }); }
    return any;
  }

  step(dt: number) {
    this.events.length = 0;
    this.time += dt;
    if (this.mode.flip) {
      this.left -= dt;
      if (this.left <= 0) {
        this.phase = NEXT[this.phase]; const m = this.mode;
        this.left += this.phase === 'calm' ? m.calm : this.phase === 'warn' ? WARN : this.phase === 'flip' ? m.flipLen : SETTLE;
        if (this.phase === 'flip') for (const b of this.blobs) b.flipBites = 0;
        this.events.push({ type: 'phase', phase: this.phase });
      }
    }
    if (this.roundLeft < Infinity && !this.done) { this.roundLeft -= dt; if (this.roundLeft <= 0) { this.roundLeft = 0; this.done = true; this.events.push({ type: 'timeup' }); } }

    this.grid();
    for (const b of this.blobs) if (b.alive && b.bot) this.brain(b, dt);
    this.tidy();
    for (const c of this.cells) this.move(c, dt);
    this.moveDrops(dt);
    this.moveTacks(dt);
    this.grid();
    this.collectDrops(dt);
    this.meet(dt);
    this.prick();
    this.tidy();

    this.owed = Math.min(60, this.owed + (40 * this.mode.food + (this.maxDrops - this.food) * 0.12) * dt); // paint drips back faster where the page is bare
    while (this.owed >= 1) { this.owed--; if (this.food < this.maxDrops) this.scatter(); }
    for (let i = this.respawn.length - 1; i >= 0; i--) if (this.time >= this.respawn[i]) {
      this.respawn.splice(i, 1);
      const [lo, hi] = this.level.seed; this.addBot(lo + (hi - lo) * 0.3 * this.rnd());
    }
    if (this.tacks.length < this.mode.tacks && this.level.bots) { this.tackT -= dt; if (this.tackT <= 0) { this.tackT = 2; this.addTack(); } }
    this.tidy();
    this.board = this.ranked();
  }

  /** drop dead cells and blobs, and refresh every blob's totals */
  private tidy() {
    let dirty = false;
    for (const b of this.blobs) {
      if (b.cells.some(c => !c.alive)) b.cells = b.cells.filter(c => c.alive);
      if (!b.cells.length) { b.alive = false; dirty = true; continue; }
      let m = 0, x = 0, y = 0; for (const c of b.cells) { m += c.m; x += c.x * c.m; y += c.y * c.m; }
      b.m = m; b.x = x / m; b.y = y / m; if (m > b.peak) b.peak = m; if (b.cells.length > b.most) b.most = b.cells.length;
    }
    if (dirty) this.blobs = this.blobs.filter(b => b.alive);
    this.cells.length = 0; for (const b of this.blobs) for (const c of b.cells) this.cells.push(c);
  }

  private move(c: Cell, dt: number) {
    const o = c.o, tx = o.tx - c.x, ty = o.ty - c.y, d = Math.hypot(tx, ty), R = radiusOf(c.m);
    const s = speedOf(c.m) * o.thr * Math.min(1, d / (R * 0.6 + 24)), k = Math.min(1, dt * 6);
    const ux = d > 0.5 ? tx / d : 0, uy = d > 0.5 ? ty / d : 0;
    c.vx += (ux * s - c.vx) * k; c.vy += (uy * s - c.vy) * k;
    const f = Math.exp(-IMPULSE * dt); c.ix *= f; c.iy *= f;
    c.x += (c.vx + c.ix) * dt; c.y += (c.vy + c.iy) * dt;
    const r = Math.min(R, SIZE / 3);
    c.x = clamp(c.x, r, SIZE - r); c.y = clamp(c.y, r, SIZE - r);
    c.merge = Math.max(0, c.merge - dt); c.bitten = Math.max(0, c.bitten - dt); c.gulp = Math.max(0, c.gulp - dt * 3); c.lunge = Math.max(0, c.lunge - dt);
    if (o.tiny && c.m > 14) c.m -= (c.m - 14) * 0.2 * dt;
    if (c.m > 60) c.m -= c.m * 0.003 * this.mode.decay * (c.m / (c.m + 500)) * dt; // paint slowly dries on big blobs
    if (c === o.cells[0]) { // once per blob
      o.safe = Math.max(0, o.safe - dt); o.ejectCd = Math.max(0, o.ejectCd - dt); o.splitCd = Math.max(0, o.splitCd - dt);
      const ax = o.tx - o.x, ay = o.ty - o.y, ad = Math.hypot(ax, ay); if (ad > 6 && o.thr > 0) { o.dx = ax / ad; o.dy = ay / ad; }
    }
  }

  private moveDrops(dt: number) {
    const f = Math.exp(-4 * dt);
    for (const d of this.drops) if (d.vx || d.vy) {
      d.x += d.vx * dt; d.y += d.vy * dt; d.vx *= f; d.vy *= f;
      if (d.x < 8 || d.x > SIZE - 8) { d.vx = -d.vx; d.x = clamp(d.x, 8, SIZE - 8); }
      if (d.y < 8 || d.y > SIZE - 8) { d.vy = -d.vy; d.y = clamp(d.y, 8, SIZE - 8); }
      if (Math.abs(d.vx) + Math.abs(d.vy) < 8) d.vx = d.vy = 0;
    }
  }

  private moveTacks(dt: number) {
    const f = Math.exp(-2.2 * dt), R = radiusOf(TACK_MASS);
    for (const t of this.tacks) {
      t.spin += dt * (0.15 + Math.hypot(t.vx, t.vy) * 0.01);
      if (!t.vx && !t.vy) continue;
      t.x += t.vx * dt; t.y += t.vy * dt; t.vx *= f; t.vy *= f;
      if (t.x < R || t.x > SIZE - R) { t.vx = -t.vx; t.x = clamp(t.x, R, SIZE - R); }
      if (t.y < R || t.y > SIZE - R) { t.vy = -t.vy; t.y = clamp(t.y, R, SIZE - R); }
      if (Math.abs(t.vx) + Math.abs(t.vy) < 6) { t.vx = t.vy = 0; t.shooter = 0; }
    }
  }

  private grid() {
    const n = this.drops.length; if (this.next.length < n) this.next = new Int32Array(n * 2);
    this.head.fill(-1);
    for (let i = 0; i < n; i++) { const d = this.drops[i], k = cellIx(d.y) * GN + cellIx(d.x); this.next[i] = this.head[k]; this.head[k] = i; }
  }
  /** calls fn with the index of every drop that might be within r of (x, y) */
  nearDrops(x: number, y: number, r: number, fn: (i: number) => void) {
    const x0 = cellIx(x - r), x1 = cellIx(x + r), y0 = cellIx(y - r), y1 = cellIx(y + r);
    for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) for (let i = this.head[gy * GN + gx]; i >= 0; i = this.next[i]) if (i < this.drops.length) fn(i);
  }

  private collectDrops(dt: number) {
    const D = this.drops; let eaten = 0;
    for (const c of this.cells) {
      if (c.o.tiny) continue;
      const more = this.catchUp(c.o), r = radiusOf(c.m) + 6, q = r + 34 + (more > 1 ? CATCH_PULL : 0), x0 = cellIx(c.x - q), x1 = cellIx(c.x + q), y0 = cellIx(c.y - q), y1 = cellIx(c.y + q);
      for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) for (let i = this.head[gy * GN + gx]; i >= 0; i = this.next[i]) {
        const d = D[i]; if (d.v <= 0) continue;
        const dx = c.x - d.x, dy = c.y - d.y; if (dx > q || dx < -q || dy > q || dy < -q) continue;
        const g2 = dx * dx + dy * dy; if (g2 > q * q) continue;
        if (d.owner === c.o.id && this.time - d.t < (d.p ? 0.5 : 0.7)) continue;
        if (g2 > r * r) { if (!d.p || !(d.vx || d.vy)) { const gap = Math.sqrt(g2), k = 330 * dt / gap; d.x += dx * k; d.y += dy * k; } continue; } // wet paint runs together
        c.m += d.p ? d.v : d.v * more; c.gulp = Math.max(c.gulp, 0.35);
        this.events.push({ type: 'drop', b: c.o, v: d.v, c: d.c, x: d.x, y: d.y });
        if (!d.p) this.food--; d.v = 0; eaten++;
      }
    }
    // tacks swallow spat paint, and fire a new tack once full
    const TR = radiusOf(TACK_MASS);
    for (let ti = 0, n = this.tacks.length; ti < n; ti++) {
      const t = this.tacks[ti];
      this.nearDrops(t.x, t.y, TR + 10, i => {
        const d = D[i]; if (!d.p || d.v <= 0) return;
        if ((d.x - t.x) ** 2 + (d.y - t.y) ** 2 > (TR + 6) ** 2) return;
        d.v = 0; eaten++; t.feeds++; t.m += 3;
        if (t.feeds >= TACK_FEEDS) {
          let ux = d.vx, uy = d.vy, l = Math.hypot(ux, uy);
          if (l < 1) { ux = t.x - d.x; uy = t.y - d.y; l = Math.hypot(ux, uy) || 1; }
          ux /= l; uy /= l; t.feeds = 0; t.m = TACK_MASS;
          this.addTack(clamp(t.x + ux * TR * 2.2, TR, SIZE - TR), clamp(t.y + uy * TR * 2.2, TR, SIZE - TR), ux * 1250, uy * 1250, d.owner);
          this.events.push({ type: 'tackshot', by: d.owner, x: t.x, y: t.y });
        }
      });
    }
    if (eaten) { let k = 0; for (let i = 0; i < D.length; i++) if (D[i].v > 0) D[k++] = D[i]; D.length = k; }
  }

  private meet(dt: number) {
    const L = this.cells, flip = this.phase === 'flip', settle = this.phase === 'settle';
    for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (!a.alive) continue;
      const Ra = radiusOf(a.m);
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j]; if (!b.alive) continue;
        const Rb = radiusOf(b.m), lim = Ra + Rb, dx = b.x - a.x, dy = b.y - a.y;
        if (dx > lim || dx < -lim || dy > lim || dy < -lim) continue;
        const d2 = dx * dx + dy * dy; if (d2 > lim * lim) continue;
        const d = Math.sqrt(d2) || 0.01;
        if (a.o === b.o) { this.own(a, b, Ra, Rb, dx, dy, d, dt); if (!a.alive) break; continue; }
        const big = a.m >= b.m ? a : b, small = big === a ? b : a, R = big === a ? Ra : Rb, r = big === a ? Rb : Ra;
        const sx = big === a ? dx : -dx, sy = big === a ? dy : -dy; // big -> small
        if ((flip ? big : small).o.safe > 0) continue; // a safe blob can't be hurt, but it can still eat
        if (big.m < small.m * EAT_RATIO) { // evenly matched: squash against each other
          const push = (R + r * 0.75 - d) * Math.min(1, dt * 5);
          if (push > 0) { big.x -= sx / d * push * 0.5; big.y -= sy / d * push * 0.5; small.x += sx / d * push * 0.5; small.y += sy / d * push * 0.5; }
        } else if (flip) {
          if (small.o.tiny) continue;
          if (big.bitten <= 0 && d < R + r * 0.4 && big.m > MIN_MASS * 1.5) {
            const amt = Math.min(big.m * 0.12, small.m * 0.9 + 8, big.m - MIN_MASS);
            big.m -= amt; small.m += amt; big.bitten = BITE_GAP; small.gulp = 1; small.o.bites++; small.o.flipBites++;
            small.ix += sx / d * 260; small.iy += sy / d * 260;
            this.events.push({ type: 'bite', by: small.o, b: big.o, amt, x: big.x, y: big.y, cell: big });
          }
        } else if (!settle && !big.o.tiny && d < R - r * 0.35) {
          this.eat(big, small, sx / d, sy / d);
          if (!a.alive) break;
        }
      }
    }
  }

  /** two cells of the same blob: shove apart until they may merge, then flow back together */
  private own(a: Cell, b: Cell, Ra: number, Rb: number, dx: number, dy: number, d: number, dt: number) {
    if (a.merge > 0 || b.merge > 0) {
      const over = Ra + Rb - d; if (over <= 0) return;
      const k = over * Math.min(1, dt * 10), wa = b.m / (a.m + b.m), wb = 1 - wa;
      a.x -= dx / d * k * wa; a.y -= dy / d * k * wa; b.x += dx / d * k * wb; b.y += dy / d * k * wb;
    } else if (d < Math.max(Ra, Rb) - Math.min(Ra, Rb) * 0.25) {
      const big = a.m >= b.m ? a : b, small = big === a ? b : a;
      big.x = (big.x * big.m + small.x * small.m) / (big.m + small.m); big.y = (big.y * big.m + small.y * small.m) / (big.m + small.m);
      big.m += small.m; big.gulp = 0.8; big.bitten = Math.max(big.bitten, small.bitten); small.alive = false;
    } else {
      const k = Math.min(d, 140 * dt) / d; a.x += dx * k * 0.5; a.y += dy * k * 0.5; b.x -= dx * k * 0.5; b.y -= dy * k * 0.5;
    }
  }

  private eat(big: Cell, small: Cell, ux: number, uy: number) {
    const victim = small.o, hunter = big.o;
    const last = victim.cells.filter(c => c.alive).length === 1;
    if (last && victim.escapes > 0) { // squirts out of the mouth, once
      victim.escapes--; victim.safe = 3; small.ix = ux * 1500; small.iy = uy * 1500;
      this.events.push({ type: 'slip', by: hunter, b: victim }); return;
    }
    small.alive = false;
    big.m += small.m * 0.85; big.gulp = 1; hunter.swallowed++;
    const R = radiusOf(big.m);
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * 6.283 + this.rnd(), q = R + 14 + this.rnd() * 40;
      this.drop(big.x + Math.cos(a) * q, big.y + Math.sin(a) * q, small.m * 0.025, victim.color);
    }
    const leader = victim === this.board[0];
    if (last) {
      victim.alive = false;
      if (!victim.tiny) hunter.kills++;
      if (victim.tiny) this.addDroplet(); else if (victim.bot) this.respawn.push(this.time + 1.5 + this.rnd() * 2.5);
    }
    this.events.push({ type: 'swallow', by: hunter, b: victim, cell: small, eater: big, final: last, lunge: big.lunge > 0, leader });
  }

  /** big cells that roll over a tack burst into pieces */
  private prick() {
    const TR = radiusOf(TACK_MASS);
    for (let i = this.tacks.length - 1; i >= 0; i--) {
      const t = this.tacks[i];
      for (const c of this.cells) {
        if (!c.alive || c.m <= TACK_POP || c.o.tiny) continue;
        const R = radiusOf(c.m), dx = c.x - t.x, dy = c.y - t.y;
        if (Math.abs(dx) > R || Math.abs(dy) > R || dx * dx + dy * dy > (R - TR * 0.3) ** 2) continue;
        this.tacks.splice(i, 1);
        const n = this.burst(c, t.m * 0.6);
        this.events.push({ type: 'pop', b: c.o, cell: c, n, shooter: t.shooter, x: t.x, y: t.y });
        break;
      }
    }
  }
  private burst(c: Cell, gain: number) {
    const o = c.o; c.m += gain; c.gulp = 1;
    const free = MAX_CELLS - o.cells.length; if (free <= 0) return 0;
    const share = c.m * 0.6, n = Math.min(free, Math.floor(share / 14), 15); if (n <= 0) return 0;
    const wait = mergeTime(c.m, this.mode.merge), each = share / n, a0 = this.rnd() * 6.283;
    c.m -= share; c.merge = Math.max(c.merge, wait);
    for (let k = 0; k < n; k++) {
      const a = a0 + k / n * 6.283, r = radiusOf(c.m), v = 520 + this.rnd() * 260;
      const q = this.cell(o, clamp(c.x + Math.cos(a) * r, 10, SIZE - 10), clamp(c.y + Math.sin(a) * r, 10, SIZE - 10), each);
      q.ix = Math.cos(a) * v; q.iy = Math.sin(a) * v; q.merge = wait; q.gulp = 1;
    }
    return n;
  }

  /** Bots weigh 16 headings using only what is near them, and treat the player like any other blob. */
  private brain(o: Blob, dt: number) {
    o.think -= dt; o.skipT -= dt; o.chaseT += dt; o.feedT -= dt;
    if (o.feed) { // keep spitting at the tack we picked
      const t = this.tacks.find(q => q.id === o.feed), main = this.biggest(o);
      if (!t || o.feedT <= 0 || main.m < 60 || t.vx || t.vy) { o.feed = 0; o.thr = 1; }
      else {
        o.tx = t.x; o.ty = t.y;
        const gap = Math.hypot(t.x - main.x, t.y - main.y) - radiusOf(main.m) - radiusOf(TACK_MASS);
        o.thr = gap > 120 ? 0.6 : 0;
        if (gap < 260) this.eject(o);
        return;
      }
    }
    if (o.think > 0) return;
    const sk = o.skill, flipped = this.phase === 'flip';
    o.think = 0.45 - Math.min(sk, 0.9) * 0.3 + this.rnd() * 0.1;
    const main = this.biggest(o), R = radiusOf(main.m), cx = o.x, cy = o.y, MAXC = o.tiny ? 1 : Math.round(3 + sk * 12);
    let spread = R; for (const c of o.cells) spread = Math.max(spread, Math.hypot(c.x - cx, c.y - cy) + radiusOf(c.m));
    const sight = spread + 260 + sk * 360;
    // sharp bots act on the rules that will apply by the time they arrive
    const plan = sk > 0.6 && ((this.phase === 'warn' && this.left < 1.5) || (flipped && this.left < 1.3)) ? !flipped : flipped;
    const fx = FX; fx.fill(0);
    let prey: Cell | null = null, hunter: Cell = main, pv = 0, threat = 0, big: Cell | null = null;
    const push = (w: number, dx: number, dy: number, d: number) => { for (let k = 0; k < 16; k++) fx[k] += w * (DIRS[k][0] * dx + DIRS[k][1] * dy) / d; };
    for (const oc of this.cells) {
      if (oc.o === o || !oc.alive || oc.o.safe > 0) continue;
      const Ro = radiusOf(oc.m), ox = oc.x - cx, oy = oc.y - cy, lim = sight + Ro;
      if (ox > lim || ox < -lim || oy > lim || oy < -lim) continue;
      if (!oc.o.tiny && oc.m > TACK_POP * 1.3 && (!big || oc.m > big.m)) big = oc;
      for (const mc of o.cells) {
        const dx = oc.x - mc.x, dy = oc.y - mc.y, d = Math.hypot(dx, dy) || 1, edge = Math.max(0, d - radiusOf(mc.m) - Ro);
        const rel = oc.o.tiny && plan ? 1 : this.relation(mc, oc, plan), care = 0.45 + 0.55 * mc.m / main.m;
        if (rel < 0) {
          const reach = 70 + sk * 190;
          if (edge < reach) { const t = 1 - edge / reach; threat = Math.max(threat, t * care); push(-((flipped || plan ? 1.6 : 3) * t + 0.3) * care, dx, dy, d); }
        } else if (!plan && !flipped && sk > 0.2 && !oc.o.tiny && oc.m * 0.5 >= mc.m * EAT_RATIO && oc.o.cells.length < MAX_CELLS) {
          const reach = splitReach(oc.m) * (0.45 + sk * 0.65); // could be split-eaten
          if (edge < reach) { const t = 1 - edge / reach; threat = Math.max(threat, 0.6 * t * care); push(-1.5 * t * care, dx, dy, d); }
        } else if (rel > 0 && !(oc.o.id === o.skip && o.skipT > 0)) {
          const gain = plan ? Math.min(oc.m * 0.12, mc.m) : oc.m;
          const v = Math.min(1.5, gain / o.m + 0.12) * (150 / (edge + 60)) * (0.4 + sk);
          if (v > pv && (!plan || oc.bitten < 0.6)) { pv = v; prey = oc; hunter = mc; }
        }
      }
    }
    // tacks: big blobs steer round them, hunted small ones hide behind them
    const TR = radiusOf(TACK_MASS);
    let shoot: Tack | null = null;
    for (const t of this.tacks) {
      const dx = t.x - main.x, dy = t.y - main.y, d = Math.hypot(dx, dy) || 1, edge = d - R - TR;
      if (edge > sight) continue;
      if (main.m > TACK_POP) {
        const reach = 80 + sk * 110;
        if (edge < reach) push(-2.4 * (1 - edge / reach) - 0.2, dx, dy, d);
        if (big && big.o !== o && sk > 0.5 && edge < 240 && main.m > 90 && this.mode.tacks) { // line up a shot at a giant
          const bx = big.x - t.x, by = big.y - t.y, bd = Math.hypot(bx, by) || 1;
          if (bd < 950 && (bx * dx + by * dy) / (bd * d) > 0.93) shoot = t;
        }
      } else if (threat > 0.25 && edge < 420) push(1.3 * threat, dx, dy, d);
    }
    if (shoot && threat < 0.3 && !flipped && this.rnd() < sk * 0.5) { o.feed = shoot.id; o.feedT = 2.4; o.tx = shoot.x; o.ty = shoot.y; return; }

    if (prey && pv > 0.12) {
      if (o.chase !== prey.o.id) { o.chase = prey.o.id; o.chaseT = 0; }
      if (o.chaseT > 3 + sk * 2.5) { o.skip = prey.o.id; o.skipT = 5; o.chaseT = 0; }
      const lead = sk * 0.5, tx = prey.x + prey.vx * lead - hunter.x, ty = prey.y + prey.vy * lead - hunter.y, d = Math.hypot(tx, ty) || 1;
      push(Math.min(1, 0.4 + sk) * Math.min(2, 0.6 + pv), tx, ty, d);
      // lunge: send half flying at it
      const half = hunter.m / 2, dd = Math.hypot(prey.x - hunter.x, prey.y - hunter.y);
      if (!plan && !flipped && sk > 0.08 && half >= prey.m * EAT_RATIO * 1.05 && o.cells.length < MAXC && threat < 0.25 && !prey.o.tiny &&
          dd < splitReach(hunter.m) * 0.85 + radiusOf(prey.m) * 0.5) {
        let risky = false;
        if (sk > 0.35) for (const oc of this.cells) if (oc.o !== o && oc.m >= half * EAT_RATIO && Math.hypot(oc.x - hunter.x, oc.y - hunter.y) < 520 + radiusOf(oc.m)) { risky = true; break; }
        if (!risky && this.rnd() < (0.06 + sk * 0.7) * this.mode.nerve) {
          o.tx = prey.x + prey.vx * (0.15 + sk * 0.2); o.ty = prey.y + prey.vy * (0.15 + sk * 0.2); o.thr = 1;
          this.split(o); return;
        }
      }
    } else o.chase = 0;
    // food: pull toward the richest nearby drops
    let bx = 0, by = 0, bv = 0;
    this.nearDrops(cx, cy, 340, i => {
      const f = this.drops[i], dx = f.x - cx, dy = f.y - cy, d = Math.hypot(dx, dy) || 1;
      if (d > 360) return;
      const v = f.v / (d + 40) * (1 + 0.5 * (dx * o.dx + dy * o.dy) / d);
      if (v > bv) { bv = v; bx = dx / d; by = dy / d; }
    });
    if (!bv) { o.wander += (this.rnd() - 0.5) * 0.8; bx = Math.cos(o.wander); by = Math.sin(o.wander); }
    let best = 0, bs = -1e9;
    for (let k = 0; k < 16; k++) {
      const [c, s] = DIRS[k], px = cx + c * (spread + 110), py = cy + s * (spread + 110);
      let v = fx[k] + 0.55 * (c * bx + s * by) + 0.15 * (c * o.dx + s * o.dy) + (this.rnd() - 0.5) * (1 - sk) * 0.5;
      if (px < 0 || py < 0 || px > SIZE || py > SIZE) v -= 1 + threat * 2;
      else if (px < 220 || py < 220 || px > SIZE - 220 || py > SIZE - 220) v -= 0.3; // don't hug the edge
      if (v > bs) { bs = v; best = k; }
    }
    const [c, s] = DIRS[best];
    o.tx = cx + c * (spread + 600); o.ty = cy + s * (spread + 600); o.thr = o.tiny ? 0.5 : 1; o.wander = best * 0.3927;
    // a cornered blob in pieces sometimes splits away from danger, if it is quick enough to matter
    if (threat > 0.75 && sk > 0.5 && main.m > 80 && o.cells.length < 4 && this.rnd() < sk * 0.25) this.split(o);
  }
}

const cellIx = (v: number) => { const i = (v / CS) | 0; return i < 0 ? 0 : i >= GN ? GN - 1 : i; };
export const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
