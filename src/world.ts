// Blob Arena simulation: no drawing, no DOM, so tests can run it headless.

export const SIZE = 3000;          // the sheet of paper is SIZE x SIZE
export const EAT_RATIO = 1.15;     // you must be this much heavier to swallow someone
export const MIN_MASS = 10;
export const DROPLETS = 12;        // slow little blobs, always around, that anyone can gulp
export const DASH_CD = 1.4;
export const DASH_MIN = 14;
export const BITE_GAP = 1.2;       // a bitten blob can't be bitten again for this long
export const FIRST_CALM = 18;     // the first Flip comes sooner, so a new player meets it inside half a minute
export const CALM = 26, WARN = 4, FLIP = 9, SETTLE = 1.2;
export const COLORS = ['#e8483f', '#f2902b', '#f0bf1d', '#58b04a', '#1fa79b', '#3b7fe0', '#8256d0', '#e0609f'];

export const radiusOf = (m: number) => 4.2 * Math.sqrt(m);
export const speedOf = (m: number) => 255 * Math.pow(m / 20, -0.17);

export type Phase = 'calm' | 'warn' | 'flip' | 'settle';
const NEXT: Record<Phase, Phase> = { calm: 'warn', warn: 'flip', flip: 'settle', settle: 'calm' };
const LENGTH: Record<Phase, number> = { calm: CALM, warn: WARN, flip: FLIP, settle: SETTLE };

export interface Level { id: string; name: string; blurb: string; bots: number; skill: [number, number]; seed: [number, number]; start: number; escapes: number }
export const LEVELS: Level[] = [
  { id: 'easy', name: 'Easy', blurb: 'Sleepy blobs. They notice you late and rarely dash. You get one free escape.', bots: 18, skill: [0, 0.25], seed: [12, 65], start: 40, escapes: 1 },
  { id: 'normal', name: 'Normal', blurb: 'Blobs that hunt, run away and dash. You get one free escape.', bots: 22, skill: [0.25, 0.55], seed: [14, 80], start: 34, escapes: 1 },
  { id: 'hard', name: 'Hard', blurb: 'Sharp blobs that lead their targets and plan for the Flip. No free escape.', bots: 24, skill: [0.45, 0.75], seed: [14, 100], start: 40, escapes: 0 },
];

export interface Blob {
  id: number; name: string; color: number; bot: boolean; tiny: boolean; skill: number;
  x: number; y: number; vx: number; vy: number; ix: number; iy: number;
  m: number; dx: number; dy: number; thr: number;
  dashCd: number; safe: number; escapes: number; bitten: number; alive: boolean;
  swallowed: number; bites: number; peak: number; born: number; gulp: number;
  think: number; chase: number; chaseT: number; skip: number; skipT: number; wander: number;
}
export interface Drop { x: number; y: number; v: number; c: number; t: number; owner: number }
export type Ev =
  | { type: 'drop'; b: Blob; v: number; c: number }
  | { type: 'swallow'; by: Blob; b: Blob }
  | { type: 'bite'; by: Blob; b: Blob; amt: number }
  | { type: 'slip'; by: Blob; b: Blob }
  | { type: 'dash'; b: Blob }
  | { type: 'phase'; phase: Phase };

const NAMES = ['Dab', 'Smudge', 'Doodle', 'Splotch', 'Drizzle', 'Pastel', 'Inky', 'Crayon', 'Blotto', 'Mop', 'Easel', 'Gouache', 'Puddle', 'Swirl', 'Freckle', 'Speckle', 'Chalky', 'Glob', 'Mural', 'Tempera', 'Squidge', 'Dollop', 'Primer', 'Bristle', 'Wobble', 'Runny', 'Splat', 'Tint', 'Gloop', 'Scribble', 'Varnish', 'Pigment', 'Mx. Mess', 'Dr. Drip', 'Old Coat', 'Wet Paint'];

export class World {
  blobs: Blob[] = []; drops: Drop[] = []; events: Ev[] = [];
  time = 0; phase: Phase = 'calm'; left = FIRST_CALM;
  private rs: number; private nid = 1; private respawn: number[] = []; private owed = 0;
  private mine = -1; // the player's colour, which nobody else wears
  private patch = { x: 0, y: 0, n: 0 };
  readonly maxDrops = 620;

  constructor(public level: Level, seed = 1) {
    this.rs = (seed >>> 0) || 1;
    for (let i = 0; i < this.maxDrops; i++) this.scatter();
    for (let i = 0; i < level.bots; i++) {
      const k = Math.pow(this.rnd(), 2.2);
      this.addBot(level.seed[0] + (level.seed[1] - level.seed[0]) * k);
    }
    if (level.bots) for (let i = 0; i < DROPLETS; i++) this.addDroplet();
  }

  rnd() { // mulberry32
    this.rs = (this.rs + 0x6d2b79f5) | 0;
    let t = Math.imul(this.rs ^ (this.rs >>> 15), 1 | this.rs);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  private hue() { const c = (this.rnd() * COLORS.length) | 0; return c === this.mine ? (c + 1) % COLORS.length : c; }
  private scatter() {
    const q = this.rnd();
    let x = 30 + this.rnd() * (SIZE - 60), y = 30 + this.rnd() * (SIZE - 60);
    if (this.rnd() < 0.45) { // a good share lands in puddles, so there is always somewhere worth heading
      const p = this.patch; if (p.n-- <= 0) { p.x = clamp(x, 220, SIZE - 220); p.y = clamp(y, 220, SIZE - 220); p.n = 14; }
      const a = this.rnd() * 6.283, d = Math.sqrt(this.rnd()) * 150; x = p.x + Math.cos(a) * d; y = p.y + Math.sin(a) * d;
    }
    this.drops.push({ x, y, v: q < 0.8 ? 1 : q < 0.97 ? 2 : 5, c: (this.rnd() * COLORS.length) | 0, t: this.time, owner: 0 });
  }

  /** the emptiest of a handful of spots */
  private spot(): [number, number] {
    let best: [number, number] = [SIZE / 2, SIZE / 2], bd = -1;
    for (let i = 0; i < 24; i++) {
      const x = 420 + this.rnd() * (SIZE - 840), y = 420 + this.rnd() * (SIZE - 840);
      let d = 1e9;
      for (const b of this.blobs) if (b.alive && !b.tiny) d = Math.min(d, Math.hypot(b.x - x, b.y - y) - radiusOf(b.m) * 2);
      if (d > bd) { bd = d; best = [x, y]; }
    }
    return best;
  }

  add(p: Partial<Blob>): Blob {
    const [x, y] = this.spot(), a = this.rnd() * 6.283;
    const b: Blob = {
      id: this.nid++, name: 'You', color: 0, bot: false, tiny: false, skill: 0.5, x, y, vx: 0, vy: 0, ix: 0, iy: 0, m: 20,
      dx: Math.cos(a), dy: Math.sin(a), thr: 0, dashCd: 0, safe: 0, escapes: 0, bitten: 0, alive: true, swallowed: 0, bites: 0,
      peak: 0, born: this.time, gulp: 0, think: this.rnd() * 0.4, chase: 0, chaseT: 0, skip: 0, skipT: 0, wander: a, ...p,
    };
    b.peak = b.m; this.blobs.push(b); return b;
  }

  addPlayer(name: string, color: number) { 
    this.mine = color; for (const b of this.blobs) if (b.color === color) b.color = this.hue();
    const me = this.add({ name: name || 'You', color, safe: 9, m: this.level.start, escapes: this.level.escapes });
    for (let i = 0; i < 14; i++) { // something to eat right away
      const a = i / 14 * 6.283 + this.rnd() * 0.4, d = 110 + this.rnd() * 170;
      this.drops.push({ x: me.x + Math.cos(a) * d, y: me.y + Math.sin(a) * d, v: i % 5 ? 1 : 2, c: i % COLORS.length, t: this.time, owner: 0 });
    }
    return me;
  }

  addBot(m: number) {
    const used = new Set(this.blobs.filter(b => b.alive).map(b => b.name));
    const free = NAMES.filter(n => !used.has(n));
    const name = free.length ? free[(this.rnd() * free.length) | 0] : 'Blob';
    const [lo, hi] = this.level.skill;
    return this.add({ name, color: this.hue(), bot: true, skill: lo + (hi - lo) * this.rnd(), m, thr: 1, safe: this.time > 0 ? 1.5 : 0 });
  }

  private addDroplet() { // anywhere will do, as long as nobody is sitting on it
    let x = 0, y = 0;
    for (let i = 0; i < 6; i++) { x = 200 + this.rnd() * (SIZE - 400); y = 200 + this.rnd() * (SIZE - 400); if (this.blobs.every(b => Math.hypot(b.x - x, b.y - y) > radiusOf(b.m) + 120)) break; }
    this.add({ name: '', color: this.hue(), bot: true, tiny: true, skill: 0.1, m: 11 + this.rnd() * 5, x, y });
  }

  ranked() { return this.blobs.filter(b => b.alive && !b.tiny).sort((a, b) => b.m - a.m); }

  /** what `a` could do to `b` right now: 1 = a eats b, -1 = b eats a, 0 = too close to call (or nobody can) */
  relation(a: Blob, b: Blob, flipped = this.phase === 'flip'): number {
    const r = a.m >= b.m * EAT_RATIO ? 1 : b.m >= a.m * EAT_RATIO ? -1 : 0;
    return flipped ? -r : r;
  }

  /** squirt out a little paint and shoot forward */
  dash(b: Blob): boolean {
    if (!b.alive || b.dashCd > 0 || b.m < DASH_MIN) return false;
    const cost = 0.5 + b.m * 0.035, r = radiusOf(b.m), k = 430 + r * 2.4;
    b.m -= cost; b.dashCd = DASH_CD; b.ix = b.dx * k; b.iy = b.dy * k;
    for (let i = 0; i < 3; i++) {
      const a = Math.atan2(-b.dy, -b.dx) + (i - 1) * 0.45;
      this.drops.push({ x: clamp(b.x + Math.cos(a) * (r + 12), 8, SIZE - 8), y: clamp(b.y + Math.sin(a) * (r + 12), 8, SIZE - 8), v: cost * 0.25, c: b.color, t: this.time, owner: b.id });
    }
    this.events.push({ type: 'dash', b });
    return true;
  }

  step(dt: number) {
    this.events.length = 0;
    this.time += dt;
    this.left -= dt;
    if (this.left <= 0) { this.phase = NEXT[this.phase]; this.left += LENGTH[this.phase]; this.events.push({ type: 'phase', phase: this.phase }); }

    for (const b of this.blobs) if (b.alive && b.bot) this.brain(b, dt);
    for (const b of this.blobs) if (b.alive) this.move(b, dt);
    this.collectDrops(dt);
    this.meet(dt);

    this.owed = Math.min(20, this.owed + 16 * dt);
    while (this.owed >= 1) { this.owed--; if (this.drops.length < this.maxDrops) this.scatter(); }
    for (let i = this.respawn.length - 1; i >= 0; i--) if (this.time >= this.respawn[i]) {
      this.respawn.splice(i, 1);
      const [lo, hi] = this.level.seed; this.addBot(lo + (hi - lo) * 0.25 * this.rnd());
    }
    if (this.blobs.some(b => !b.alive)) this.blobs = this.blobs.filter(b => b.alive);
  }

  private move(b: Blob, dt: number) {
    const s = speedOf(b.m) * b.thr, k = Math.min(1, dt * 6);
    b.vx += (b.dx * s - b.vx) * k; b.vy += (b.dy * s - b.vy) * k;
    const f = Math.exp(-4 * dt); b.ix *= f; b.iy *= f;
    b.x += (b.vx + b.ix) * dt; b.y += (b.vy + b.iy) * dt;
    const r = Math.min(radiusOf(b.m), SIZE / 3);
    b.x = clamp(b.x, r, SIZE - r); b.y = clamp(b.y, r, SIZE - r);
    b.dashCd = Math.max(0, b.dashCd - dt); b.safe = Math.max(0, b.safe - dt); b.bitten = Math.max(0, b.bitten - dt); b.gulp = Math.max(0, b.gulp - dt * 3);
    if (b.tiny && b.m > 14) b.m -= (b.m - 14) * 0.2 * dt;
    if (b.m > 60) b.m -= b.m * 0.0022 * (b.m / (b.m + 400)) * dt; // paint slowly dries on big blobs
    b.peak = Math.max(b.peak, b.m);
  }

  private collectDrops(dt: number) {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      for (const b of this.blobs) {
        if (!b.alive || b.tiny) continue;
        const r = radiusOf(b.m) + 6, q = r + 34, dx = b.x - d.x, dy = b.y - d.y;
        if (dx > q || dx < -q || dy > q || dy < -q || dx * dx + dy * dy > q * q) continue;
        if (d.owner === b.id && this.time - d.t < 0.7) continue;
        const gap = Math.hypot(dx, dy);
        if (gap > r) { const k = 330 * dt / gap; d.x += dx * k; d.y += dy * k; break; } // wet paint runs together
        b.m += d.v; b.gulp = Math.max(b.gulp, 0.35);
        this.events.push({ type: 'drop', b, v: d.v, c: d.c });
        this.drops[i] = this.drops[this.drops.length - 1]; this.drops.pop();
        break;
      }
    }
  }

  private meet(dt: number) {
    const L = this.blobs;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const big = L[i].m >= L[j].m ? L[i] : L[j], small = big === L[i] ? L[j] : L[i];
      if (!big.alive || !small.alive || (this.phase === 'flip' ? big : small).safe > 0) continue; // a safe blob can't be hurt, but it can still eat
      const R = radiusOf(big.m), r = radiusOf(small.m), dx = small.x - big.x, dy = small.y - big.y, d = Math.hypot(dx, dy) || 0.01;
      if (d > R + r) continue;
      if (big.m < small.m * EAT_RATIO) { // evenly matched: squash against each other
        const push = (R + r * 0.75 - d) * Math.min(1, dt * 5);
        if (push > 0) { big.x -= dx / d * push * 0.5; big.y -= dy / d * push * 0.5; small.x += dx / d * push * 0.5; small.y += dy / d * push * 0.5; }
      } else if (this.phase === 'flip') {
        if (big.bitten <= 0 && d < R + r * 0.4 && big.m > MIN_MASS * 1.5) {
          const amt = Math.min(big.m * 0.12, small.m * 0.9 + 8, big.m - MIN_MASS);
          big.m -= amt; small.m += amt; big.bitten = BITE_GAP; small.gulp = 1; small.bites++;
          const k = 260; small.ix += dx / d * k; small.iy += dy / d * k;
          this.events.push({ type: 'bite', by: small, b: big, amt });
        }
      } else if (this.phase !== 'settle' && d < R - r * 0.3) {
        if (small.escapes > 0) { // squirts out of the mouth, once
          small.escapes--; small.safe = 3; small.ix = dx / d * 1500; small.iy = dy / d * 1500;
          this.events.push({ type: 'slip', by: big, b: small }); continue;
        }
        small.alive = false;
        const gain = small.m * 0.85; big.m += gain; big.swallowed++; big.gulp = 1;
        for (let k = 0; k < 6; k++) {
          const a = k / 6 * 6.283 + this.rnd(), q = R + 14 + this.rnd() * 40;
          this.drops.push({ x: clamp(big.x + Math.cos(a) * q, 8, SIZE - 8), y: clamp(big.y + Math.sin(a) * q, 8, SIZE - 8), v: small.m * 0.025, c: small.color, t: this.time, owner: 0 });
        }
        if (small.tiny) this.addDroplet(); else if (small.bot) this.respawn.push(this.time + 1.5 + this.rnd() * 2.5);
        this.events.push({ type: 'swallow', by: big, b: small });
      }
    }
  }

  /** Bots weigh 16 headings. They see only what is near them, and treat the player like any other blob. */
  private brain(b: Blob, dt: number) {
    b.think -= dt; b.skipT -= dt; b.chaseT += dt;
    if (b.think > 0) return;
    const sk = b.skill;
    b.think = 0.5 - sk * 0.38 + this.rnd() * 0.1;
    const R = radiusOf(b.m), sight = R + 260 + sk * 340;
    const flipped = this.phase === 'flip';
    // sharp bots act on the rules that will apply by the time they arrive
    const plan = sk > 0.6 && ((this.phase === 'warn' && this.left < 1.5) || (flipped && this.left < 1.3)) ? !flipped : flipped;
    const fx = new Float32Array(16);
    let prey: Blob | null = null, pv = 0, threat = 0;
    for (const o of this.blobs) {
      if (o === b || !o.alive || o.safe > 0) continue;
      const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy) || 1, edge = Math.max(0, d - R - radiusOf(o.m));
      if (d > sight + radiusOf(o.m)) continue;
      const rel = this.relation(b, o, plan);
      if (rel < 0) {
        const reach = 70 + sk * 190;
        if (edge < reach) {
          const w = (flipped || plan ? 1.6 : 3) * (1 - edge / reach) + 0.3;
          threat = Math.max(threat, 1 - edge / reach);
          for (let k = 0; k < 16; k++) fx[k] -= w * (Math.cos(k * 0.3927) * dx + Math.sin(k * 0.3927) * dy) / d;
        }
      } else if (rel > 0 && !(o.id === b.skip && b.skipT > 0)) {
        const gain = plan ? Math.min(o.m * 0.12, b.m) : o.m;
        const v = Math.min(1.5, gain / b.m + 0.12) * (150 / (edge + 60)) * (0.4 + sk);
        if (v > pv && (!plan || o.bitten < 0.6)) { pv = v; prey = o; }
      }
    }
    if (prey && pv > 0.12) {
      if (b.chase !== prey.id) { b.chase = prey.id; b.chaseT = 0; }
      if (b.chaseT > 3 + sk * 2.5) { b.skip = prey.id; b.skipT = 5; b.chaseT = 0; }
      const lead = sk * 0.5, tx = prey.x + prey.vx * lead - b.x, ty = prey.y + prey.vy * lead - b.y, d = Math.hypot(tx, ty) || 1;
      for (let k = 0; k < 16; k++) fx[k] += Math.min(1, 0.4 + sk) * Math.min(2, 0.6 + pv) * (Math.cos(k * 0.3927) * tx + Math.sin(k * 0.3927) * ty) / d;
      const edge = Math.hypot(prey.x - b.x, prey.y - b.y) - R;
      const aim = (b.dx * tx + b.dy * ty) / d;
      if (edge < 70 + R * 0.6 && aim > 0.9 && threat < 0.2 && b.m * 0.96 > (plan ? 0 : prey.m * EAT_RATIO) && this.rnd() < sk * 0.35) this.dash(b);
    } else b.chase = 0;
    // food: pull toward the richest nearby drops
    let bx = 0, by = 0, bv = 0;
    for (const f of this.drops) {
      const dx = f.x - b.x, dy = f.y - b.y; if (Math.abs(dx) > 340 || Math.abs(dy) > 340) continue;
      const d = Math.hypot(dx, dy) || 1, v = f.v / (d + 40) * (1 + 0.5 * (dx * b.dx + dy * b.dy) / d);
      if (v > bv) { bv = v; bx = dx / d; by = dy / d; }
    }
    if (!bv) { b.wander += (this.rnd() - 0.5) * 0.8; bx = Math.cos(b.wander); by = Math.sin(b.wander); }
    let best = 0, bs = -1e9;
    for (let k = 0; k < 16; k++) {
      const c = Math.cos(k * 0.3927), s = Math.sin(k * 0.3927), px = b.x + c * (R + 110), py = b.y + s * (R + 110);
      let v = fx[k] + 0.55 * (c * bx + s * by) + 0.15 * (c * b.dx + s * b.dy) + (this.rnd() - 0.5) * (1 - sk) * 0.5;
      if (px < 0 || py < 0 || px > SIZE || py > SIZE) v -= 1 + threat * 2;
      else if (px < 220 || py < 220 || px > SIZE - 220 || py > SIZE - 220) v -= 0.3; // don't hug the edge
      if (v > bs) { bs = v; best = k; }
    }
    b.dx = Math.cos(best * 0.3927); b.dy = Math.sin(best * 0.3927); b.thr = b.tiny ? 0.5 : 1; b.wander = best * 0.3927;
    if (threat > 0.6 && this.rnd() < sk * 0.5) this.dash(b);
  }
}

export const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
