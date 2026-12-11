import { describe, it, expect } from 'vitest';
import { World, LEVELS, radiusOf, speedOf, CALM, WARN, FLIP, SETTLE, SIZE, MIN_MASS, DROPLETS, type Level } from '../src/world';
const empty: Level = { ...LEVELS[1], bots: 0 };
const pair = (ma: number, mb: number, gap = 0) => {
  const w = new World(empty, 3); w.drops = [];
  const a = w.add({ m: ma, x: 900, y: 1300 }), b = w.add({ m: mb, x: 900 + gap, y: 1300 });
  return { w, a, b };
};
const step = (w: World, s: number) => { for (let i = 0; i < Math.round(s * 60); i++) w.step(1 / 60); };

describe('growing', () => {
  it('bigger is wider and slower', () => { expect(radiusOf(400)).toBeGreaterThan(radiusOf(100)); expect(speedOf(400)).toBeLessThan(speedOf(100)); });
  it('drops add their value', () => { const { w, a, b } = pair(20, 20, 900); b.alive = false; w.drops.push({ x: a.x, y: a.y, v: 5, c: 0, t: 0, owner: 0 }); w.step(1 / 60); expect(a.m).toBeCloseTo(25, 1); });
});
describe('swallowing', () => {
  it('the bigger swallows the smaller', () => { const { w, a, b } = pair(100, 40); w.step(1 / 60); expect(b.alive).toBe(false); expect(a.m).toBeCloseTo(134, 0); expect(a.swallowed).toBe(1); });
  it('near-equals bump instead', () => { const { w, a, b } = pair(100, 92, 20); step(w, 1); expect(a.alive && b.alive).toBe(true); expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(40); });
  it('a mere touch is not enough', () => { const { w, b } = pair(100, 40, radiusOf(100)); w.step(1 / 60); expect(b.alive).toBe(true); });
  it('a free escape saves you once', () => { const { w, a, b } = pair(100, 40); b.escapes = 1; w.step(1 / 60); expect(b.alive).toBe(true); expect(b.safe).toBeGreaterThan(2); b.safe = 0; b.x = a.x; b.y = a.y; b.ix = b.iy = 0; w.step(1 / 60); expect(b.alive).toBe(false); });
  it('fresh blobs are safe', () => { const { w, b } = pair(100, 40); b.safe = 1; w.step(1 / 60); expect(b.alive).toBe(true); });
});
describe('the Flip', () => {
  const flip = (w: World) => { w.phase = 'flip'; w.left = FLIP; };
  it('cycles calm, warn, flip, settle, calm', () => {
    const w = new World(empty, 1); const seen: string[] = [];
    for (let i = 0; i < (CALM + WARN + FLIP + SETTLE + 1) * 60; i++) { w.step(1 / 60); for (const e of w.events) if (e.type === 'phase') seen.push(e.phase); }
    expect(seen).toEqual(['warn', 'flip', 'settle', 'calm']);
  });
  it('small bites big, and nobody dies', () => { const { w, a, b } = pair(400, 40, 30); flip(w); w.step(1 / 60); expect(b.alive).toBe(true); expect(a.m).toBeLessThan(360); expect(b.m).toBeGreaterThan(80); expect(b.bites).toBe(1); });
  it('a bitten blob gets a breather', () => { const { w, a, b } = pair(400, 40, 30); flip(w); w.step(1 / 60); const m = a.m; b.x = a.x + 10; b.y = a.y; b.ix = b.iy = 0; w.step(1 / 60); expect(a.m).toBeCloseTo(m, 0); });
  it('never bites below the minimum', () => { const { w, a, b } = pair(16, 12, 4); flip(w); for (let i = 0; i < 500; i++) { w.step(1 / 60); b.x = a.x; b.y = a.y; } expect(a.m).toBeGreaterThanOrEqual(MIN_MASS); });
  it('settle is a truce', () => { const { w, b } = pair(400, 40); w.phase = 'settle'; w.left = 1; w.step(1 / 60); expect(b.alive).toBe(true); });
  it('relation reverses', () => { const { w, a, b } = pair(400, 40, 900); expect(w.relation(a, b)).toBe(1); flip(w); expect(w.relation(a, b)).toBe(-1); });
});
describe('dash', () => {
  it('costs paint, moves you, and has a cooldown', () => { const { w, a, b } = pair(100, 20, 1200); b.alive = false; a.dx = 1; a.dy = 0; const x = a.x; expect(w.dash(a)).toBe(true); expect(w.dash(a)).toBe(false); step(w, 1); expect(a.m).toBeLessThan(100); expect(a.x - x).toBeGreaterThan(100); });
  it('is refused when tiny', () => { const { w, a } = pair(11, 11, 900); expect(w.dash(a)).toBe(false); });
});
describe('levels', () => {
  for (const L of LEVELS) it(`${L.id}: 90 seconds stays sane`, () => {
    const w = new World(L, 7); expect(w.ranked().length).toBe(L.bots); let deaths = 0;
    for (let i = 0; i < 90 * 60; i++) { w.step(1 / 60); for (const e of w.events) if (e.type === 'swallow') deaths++; }
    expect(w.ranked().length).toBeGreaterThan(L.bots * 0.6); expect(w.blobs.filter(b => b.tiny).length).toBe(DROPLETS);
    for (const b of w.blobs) { expect(Number.isFinite(b.m + b.x + b.y)).toBe(true); expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x).toBeLessThanOrEqual(SIZE); }
    expect(deaths).toBeGreaterThan(3);
  }, 60000);
  it('same seed, same arena', () => { const f = () => { const w = new World(LEVELS[2], 42); step(w, 10); return w.blobs.map(b => b.m.toFixed(4)).join(); }; expect(f()).toBe(f()); });
});
