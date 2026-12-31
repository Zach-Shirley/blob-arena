import { describe, it, expect } from 'vitest';
import { World, LEVELS, MODES, radiusOf, speedOf, WARN, SETTLE, SIZE, MIN_MASS, DROPLETS, SPLIT_MIN, MAX_CELLS, EJECT_COST, TACK_MASS, TACK_FEEDS, mergeTime, type Level, type Blob } from '../src/world';
const empty: Level = { ...LEVELS[1], bots: 0 };
const pair = (ma: number, mb: number, gap = 0, mode = MODES[0]) => {
  const w = new World(empty, 3, mode); w.drops = [];
  const a = w.add({ m: ma, x: 900, y: 1300 }), b = w.add({ m: mb, x: 900 + gap, y: 1300 });
  return { w, a, b };
};
const solo = (m: number, mode = MODES[1]) => { const w = new World(empty, 3, mode); w.drops = []; const a = w.add({ m, x: 2000, y: 2000 }); return { w, a }; };
const step = (w: World, s: number) => { for (let i = 0; i < Math.round(s * 60); i++) w.step(1 / 60); };
const aimAt = (a: Blob, x: number, y: number, thr = 0) => { a.tx = x; a.ty = y; a.thr = thr; };
const tack = (w: World, x: number, y: number) => { w.tacks.push({ id: 999, x, y, vx: 0, vy: 0, m: TACK_MASS, feeds: 0, shooter: 0, spin: 0 }); return w.tacks[w.tacks.length - 1]; };

describe('growing', () => {
  it('bigger is wider and slower', () => { expect(radiusOf(400)).toBeGreaterThan(radiusOf(100)); expect(speedOf(400)).toBeLessThan(speedOf(100)); });
  it('drops add their value', () => { const { w, a } = solo(20); w.drops.push({ x: a.x, y: a.y, v: 5, c: 0, t: 0, owner: 0, vx: 0, vy: 0, p: false }); w.step(1 / 60); expect(a.m).toBeCloseTo(25, 1); });
  it('big blobs slowly dry out', () => { const { w, a } = solo(2000); step(w, 10); expect(a.m).toBeLessThan(1970); expect(a.m).toBeGreaterThan(1900); });
  it('small blobs do not dry out', () => { const { w, a } = solo(50); step(w, 10); expect(a.m).toBeCloseTo(50, 5); });
});
describe('catching up', () => {
  it('paint is worth more to a player far behind, never to bots, and it ends for good', () => {
    const w = new World(LEVELS[1], 4), me = w.addPlayer('me', 0), bot = w.blobs.find(b => b.bot && !b.tiny)!;
    w.board.filter(b => b.bot).forEach(b => { b.m = 300; });
    expect(w.catchGoal).toBe(300); expect(w.catchUp(bot)).toBe(1);
    expect(w.catchUp(me)).toBeCloseTo(3, 1);
    me.m = 250; expect(w.catchUp(me)).toBeGreaterThan(1); expect(w.catchUp(me)).toBeLessThan(2);
    me.m = 301; expect(w.catchUp(me)).toBe(1); me.m = 40; expect(w.catchUp(me)).toBe(1);
  });
  it('is off on an empty page', () => { const w = new World(empty, 3); expect(w.catchUp(w.addPlayer('me', 0))).toBe(1); });
});
describe('swallowing', () => {
  it('the bigger swallows the smaller', () => { const { w, a, b } = pair(100, 40); w.step(1 / 60); expect(b.alive).toBe(false); expect(a.m).toBeCloseTo(134, 0); expect(a.swallowed).toBe(1); expect(a.kills).toBe(1); });
  it('near-equals bump instead', () => { const { w, a, b } = pair(100, 92, 20); step(w, 1); expect(a.alive && b.alive).toBe(true); expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(40); });
  it('a mere touch is not enough', () => { const { w, b } = pair(100, 40, radiusOf(100)); w.step(1 / 60); expect(b.alive).toBe(true); });
  it('a free escape saves you once', () => { const { w, a, b } = pair(100, 40); b.escapes = 1; w.step(1 / 60); expect(b.alive).toBe(true); expect(b.safe).toBeGreaterThan(2); b.safe = 0; const c = b.cells[0]; c.x = a.x; c.y = a.y; c.ix = c.iy = 0; w.step(1 / 60); expect(b.alive).toBe(false); });
  it('fresh blobs are safe', () => { const { w, b } = pair(100, 40); b.safe = 1; w.step(1 / 60); expect(b.alive).toBe(true); });
  it('losing one piece is not the end', () => { const { w, a, b } = pair(300, 80, 600); aimAt(b, 2000, 1300); w.split(b); const far = b.cells[1]; far.x = 2500; far.ix = 0; b.cells[0].x = a.x; b.cells[0].ix = 0; w.step(1 / 60); expect(b.alive).toBe(true); expect(b.cells.length).toBe(1); expect(a.swallowed).toBe(1); expect(a.kills).toBe(0); });
});
describe('split', () => {
  it('sends half forward and keeps the paint', () => {
    const { w, a } = solo(100); aimAt(a, 3000, 2000); expect(w.split(a)).toBe(1);
    expect(a.cells.length).toBe(2); expect(a.cells[0].m + a.cells[1].m).toBeCloseTo(100, 5);
    step(w, 1); const [p, q] = a.cells; expect(Math.abs(q.x - p.x)).toBeGreaterThan(radiusOf(50) * 2); expect(q.x).toBeGreaterThan(p.x);
  });
  it('pieces flow back together after the merge wait', () => {
    const { w, a } = solo(100); aimAt(a, 3000, 2000); w.split(a); a.thr = 0; aimAt(a, a.x, a.y, 1);
    step(w, mergeTime(100) - 1); expect(a.cells.length).toBe(2);
    for (let i = 0; i < 6 * 60 && a.cells.length > 1; i++) { aimAt(a, a.x, a.y, 1); w.step(1 / 60); }
    expect(a.cells.length).toBe(1); expect(a.m).toBeCloseTo(100, 0);
  });
  it('is refused when too small, and stops at 16 pieces', () => {
    const { w, a } = solo(SPLIT_MIN - 1); aimAt(a, 3000, 2000); expect(w.split(a)).toBe(0);
    const s = solo(5000); aimAt(s.a, 3000, 2000); for (let i = 0; i < 10; i++) { s.a.splitCd = 0; s.w.split(s.a); s.w.step(1 / 60); }
    expect(s.a.cells.length).toBe(MAX_CELLS);
  });
  it('a split can catch prey out of reach', () => {
    const { w, a, b } = pair(220, 40, 210); aimAt(a, 2000, 1300); w.step(1 / 60); expect(b.alive).toBe(true);
    let lunge = false; w.split(a); for (let i = 0; i < 60 && b.alive; i++) { w.step(1 / 60); for (const e of w.events) if (e.type === 'swallow' && e.lunge) lunge = true; }
    expect(b.alive).toBe(false); expect(lunge).toBe(true);
  });
});
describe('spit', () => {
  it('costs paint and the blob flies off, and others can eat it', () => {
    const { w, a } = solo(100); aimAt(a, 3000, 2000); expect(w.eject(a)).toBe(true); expect(a.cells[0].m).toBe(100 - EJECT_COST);
    const p = w.drops.find(d => d.p)!; expect(p).toBeTruthy(); const x0 = p.x; step(w, 1.5); expect(p.x - x0).toBeGreaterThan(120); expect(p.vx).toBe(0);
    const o = w.add({ m: 30, x: p.x, y: p.y }); w.step(1 / 60); expect(o.m).toBeGreaterThan(40);
  });
  it('is refused when small', () => { const { w, a } = solo(30); expect(w.eject(a)).toBe(false); });
});
describe('tacks', () => {
  it('pop a big blob into pieces', () => { const { w, a } = solo(600); tack(w, a.x, a.y); w.step(1 / 60); expect(w.tacks.length).toBe(0); expect(a.cells.length).toBeGreaterThan(8); expect(a.m).toBeGreaterThan(600); });
  it('let small blobs hide underneath', () => { const { w, a } = solo(100); tack(w, a.x, a.y); step(w, 1); expect(w.tacks.length).toBe(1); expect(a.cells.length).toBe(1); });
  it('fire a new tack after 7 spits', () => {
    const { w, a } = solo(400); const t = tack(w, a.x + 320, a.y); aimAt(a, t.x, t.y);
    let shots = 0;
    for (let i = 0; i < 4 * 60; i++) { a.ejectCd = 0; if (i % 9 === 0 && t.feeds + 0 < TACK_FEEDS && w.tacks.length === 1) w.eject(a); w.step(1 / 60); for (const e of w.events) if (e.type === 'tackshot') shots++; }
    expect(shots).toBe(1); expect(w.tacks.length).toBe(2); expect(w.tacks[1].x).toBeGreaterThan(t.x + 200);
  });
});
describe('the Flip', () => {
  const flip = (w: World) => { w.phase = 'flip'; w.left = 9; };
  it('cycles calm, warn, flip, settle, calm', () => {
    const m = MODES[0], w = new World(empty, 1, m); const seen: string[] = [];
    for (let i = 0; i < (m.first + WARN + m.flipLen + SETTLE + 1) * 60; i++) { w.step(1 / 60); for (const e of w.events) if (e.type === 'phase') seen.push(e.phase); }
    expect(seen).toEqual(['warn', 'flip', 'settle', 'calm']);
  });
  it('never comes in Classic or Doodle', () => { for (const m of [MODES[1], MODES[2]]) { const w = new World(empty, 1, m); step(w, 90); expect(w.phase).toBe('calm'); } });
  it('small bites big, and nobody dies', () => { const { w, a, b } = pair(400, 40, 30); flip(w); w.step(1 / 60); expect(b.alive).toBe(true); expect(a.m).toBeLessThan(360); expect(b.m).toBeGreaterThan(80); expect(b.bites).toBe(1); });
  it('a bitten piece gets a breather', () => { const { w, a, b } = pair(400, 40, 30); flip(w); w.step(1 / 60); const m = a.m; const c = b.cells[0]; c.x = a.x + 10; c.y = a.y; c.ix = c.iy = 0; w.step(1 / 60); expect(a.m).toBeCloseTo(m, 0); });
  it('never bites below the minimum', () => { const { w, a, b } = pair(16, 12, 4); flip(w); for (let i = 0; i < 500; i++) { w.step(1 / 60); b.cells[0].x = a.cells[0].x; b.cells[0].y = a.cells[0].y; } expect(a.m).toBeGreaterThanOrEqual(MIN_MASS); });
  it('settle is a truce', () => { const { w, b } = pair(400, 40); w.phase = 'settle'; w.left = 1; w.step(1 / 60); expect(b.alive).toBe(true); });
  it('relation reverses', () => { const { w, a, b } = pair(400, 40, 900); expect(w.relation(a, b)).toBe(1); flip(w); expect(w.relation(a, b)).toBe(-1); });
});
describe('modes and levels', () => {
  it('Frenzy rings the bell after four minutes', () => { const w = new World(empty, 1, MODES[3]); let up = 0; for (let i = 0; i < 241 * 60; i++) { w.step(1 / 60); for (const e of w.events) if (e.type === 'timeup') up++; } expect(up).toBe(1); expect(w.done).toBe(true); });
  for (const [M, L] of [[MODES[0], LEVELS[0]], [MODES[0], LEVELS[1]], [MODES[1], LEVELS[2]], [MODES[2], LEVELS[1]], [MODES[3], LEVELS[2]]] as const) it(`${M.id} ${L.id}: 90 seconds stays sane`, () => {
    const w = new World(L, 7, M); const bots = Math.round(L.bots * M.bots); expect(w.board.length).toBe(bots); let deaths = 0, splits = 0;
    for (let i = 0; i < 90 * 60; i++) { w.step(1 / 60); for (const e of w.events) { if (e.type === 'swallow' && e.final) deaths++; if (e.type === 'split') splits++; } }
    expect(w.board.length).toBeGreaterThan(bots * 0.6); expect(w.blobs.filter(b => b.tiny).length).toBe(DROPLETS);
    for (const c of w.cells) { expect(Number.isFinite(c.m + c.x + c.y)).toBe(true); expect(c.x).toBeGreaterThanOrEqual(0); expect(c.x).toBeLessThanOrEqual(SIZE); expect(c.m).toBeGreaterThan(5); }
    for (const b of w.blobs) expect(b.cells.length).toBeLessThanOrEqual(MAX_CELLS);
    expect(deaths).toBeGreaterThan(3); expect(splits).toBeGreaterThan(L.id === 'easy' || M.id === 'doodle' ? 0 : 3); // Doodle bots rarely lunge, by design
    expect(w.tacks.length).toBeGreaterThan(M.tacks * 0.5);
  }, 60000);
  it('same seed, same arena', () => { const f = () => { const w = new World(LEVELS[2], 42, MODES[3]); step(w, 10); return w.cells.map(c => c.m.toFixed(4)).join(); }; expect(f()).toBe(f()); });
});
