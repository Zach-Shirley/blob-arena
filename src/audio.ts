// All sound is synthesised with Web Audio: a bouncy toy-mallet tune that turns minor and frantic during a Flip.
let ctx: AudioContext | null = null, master: GainNode, music: GainNode, fx: GainNode;
export type SoundMode = 'all' | 'effects' | 'off';
let sound: SoundMode = 'all', flipped = false, playing = false, next = 0, step = 0;
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);

export function initAudio() {
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext; if (!AC) return;
    ctx = new AC(); master = ctx.createGain(); music = ctx.createGain(); fx = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    music.connect(master); fx.connect(master); master.connect(comp); comp.connect(ctx.destination);
    master.gain.value = 0.7; setSound(sound); setInterval(schedule, 60);
  }
  if (ctx.state !== 'running') ctx.resume();
}
export function setSound(m: SoundMode) { sound = m; if (ctx) { music.gain.value = m === 'all' ? 0.5 : 0; fx.gain.value = m === 'off' ? 0 : 0.8; } }
export function setFlip(f: boolean) { flipped = f; }
export function setPlaying(p: boolean) { playing = p; }
export function suspend(h: boolean) { if (ctx) { if (h) ctx.suspend(); else ctx.resume(); } }

function note(t: number, f: number, dur: number, vol: number, type: OscillatorType, bus: AudioNode, f2 = f) {
  const o = ctx!.createOscillator(), g = ctx!.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); if (f2 !== f) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.02);
}
let hiss: AudioBuffer | null = null;
function noise(t: number, dur: number, vol: number, freq: number, bus: AudioNode) {
  if (!hiss) { hiss = ctx!.createBuffer(1, ctx!.sampleRate, ctx!.sampleRate); const d = hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain();
  s.buffer = hiss; f.type = 'bandpass'; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(bus); s.start(t, Math.random() * 0.3, dur);
}
const mallet = (t: number, n: number, v: number) => { note(t, hz(n), 0.38, v, 'sine', music); note(t, hz(n) * 4, 0.1, v * 0.25, 'sine', music); };

// C major, Am, F, G ... with the melody on the major pentatonic
const ROOTS = [48, 45, 41, 43, 48, 40, 41, 43];
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];
const TUNE = [4, -1, 2, 4, -1, 5, -1, 4, 2, -1, 1, -1, 2, -1, -1, -1, 5, -1, 4, 5, -1, 6, -1, 5, 4, -1, 2, -1, 1, -1, 3, -1];
// Flip: A minor
const DARK_ROOTS = [45, 45, 41, 40], MIN = [0, 3, 5, 7, 10, 12, 15, 17];
function schedule() {
  if (!ctx || ctx.state !== 'running' || !playing) { next = 0; return; }
  if (!next || next < ctx.currentTime - 0.3) next = ctx.currentTime + 0.05;
  while (next < ctx.currentTime + 0.18) {
    const s16 = 60 / (flipped ? 144 : 108) / 4, i = step % 16, bar = Math.floor(step / 16);
    if (sound === 'all') {
      if (flipped) {
        const r = DARK_ROOTS[bar % 4], f = hz(r - (i % 4 ? 0 : 12));
        if (i % 2 === 0) note(next, f, s16 * 1.7, 0.16, 'sawtooth', music, f * 0.98);
        mallet(next, 69 + MIN[[0, 2, 4, 2, 5, 4, 2, 3][step % 8]], i % 4 ? 0.1 : 0.17);
        if (i % 4 === 0) note(next, 130, 0.14, 0.5, 'sine', music, 42);
        if (i % 4 === 2) noise(next, 0.05, 0.16, 7000, music);
      } else {
        const r = ROOTS[bar % 8], k = TUNE[step % 32], third = r === 45 || r === 40 ? 3 : 4;
        if (k >= 0) mallet(next, 72 + PENTA[(k + (bar % 4 === 3 ? 1 : 0)) % 8], 0.2);
        if (i % 8 === 0 || i === 6) note(next, hz(r), s16 * 3, 0.3, 'triangle', music);
        if (i % 4 === 2) { mallet(next, r + 24 + third, 0.07); mallet(next, r + 31, 0.07); noise(next, 0.04, 0.07, 6000, music); }
        if (i === 0 || i === 10) note(next, 110, 0.12, 0.32, 'sine', music, 45);
      }
    }
    next += s16; step++;
  }
}

let combo = 0, lastEat = 0, lastSpit = 0;
const go = (f: (t: number) => void) => { if (ctx && ctx.state === 'running' && sound !== 'off') f(ctx.currentTime); };
export const sfx = {
  drop: () => go(t => { if (t - lastEat < 0.035) return; combo = t - lastEat < 0.7 ? Math.min(combo + 1, 14) : 0; lastEat = t; const f = hz(67 + PENTA[combo % 5] + 12 * Math.floor(combo / 5)); note(t, f * 0.8, 0.08, 0.13, 'sine', fx, f * 1.25); }),
  swallow: () => go(t => { note(t, 150, 0.16, 0.5, 'sine', fx, 420); note(t + 0.13, 330, 0.16, 0.4, 'sine', fx, 90); noise(t + 0.1, 0.12, 0.16, 900, fx); }),
  bite: () => go(t => { noise(t, 0.06, 0.4, 2200, fx); note(t, 520, 0.1, 0.25, 'square', fx, 180); note(t + 0.07, 780, 0.12, 0.16, 'triangle', fx, 1100); }),
  ouch: () => go(t => { note(t, 300, 0.25, 0.4, 'sawtooth', fx, 70); noise(t, 0.1, 0.3, 500, fx); }),
  split: () => go(t => { note(t, 260, 0.12, 0.35, 'sine', fx, 620); note(t + 0.06, 520, 0.14, 0.22, 'sine', fx, 980); noise(t, 0.12, 0.18, 1600, fx); }),
  eject: () => go(t => { if (t - lastSpit < 0.07) return; lastSpit = t; note(t, 700, 0.06, 0.13, 'triangle', fx, 300); noise(t, 0.05, 0.1, 3000, fx); }),
  pop: (v = 1) => go(t => { noise(t, 0.18, 0.5 * v, 2600, fx); note(t, 900, 0.09, 0.3 * v, 'square', fx, 120); note(t + 0.05, 180, 0.25, 0.3 * v, 'sine', fx, 60); }),
  tackshot: () => go(t => { note(t, 320, 0.2, 0.3, 'sawtooth', fx, 1400); noise(t + 0.02, 0.15, 0.25, 4000, fx); }),
  tick: () => go(t => note(t, 880, 0.07, 0.22, 'triangle', fx)),
  flip: () => go(t => { note(t, 110, 0.7, 0.35, 'sawtooth', fx, 880); noise(t, 0.6, 0.3, 1800, fx); [57, 60, 64, 69].forEach((n, i) => note(t + 0.5 + i * 0.06, hz(n), 0.4, 0.2, 'square', fx)); }),
  unflip: () => go(t => [76, 72, 67, 60].forEach((n, i) => note(t + i * 0.08, hz(n), 0.3, 0.25, 'triangle', fx))),
  die: () => go(t => { note(t, 440, 0.7, 0.45, 'triangle', fx, 55); noise(t + 0.1, 0.3, 0.3, 400, fx); }),
  star: () => go(t => [72, 76, 79, 84].forEach((n, i) => note(t + i * 0.09, hz(n), 0.35, 0.25, 'triangle', fx))),
};
