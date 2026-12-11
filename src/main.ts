import './style.css';
import { World, LEVELS, COLORS, SIZE, CALM, WARN, FLIP, DASH_CD, DASH_MIN, radiusOf, clamp, type Blob, type Level } from './world';
import { Renderer } from './render';
import { initAudio, setSound, setFlip, setPlaying, suspend, sfx, type SoundMode } from './audio';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem('blob-arena.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem('blob-arena.' + k, JSON.stringify(v)); } catch { /* storage blocked */ } },
};
const seed = () => (Math.random() * 1e9) | 0;
const R = new Renderer($<HTMLCanvasElement>('scene'));
let level: Level = LEVELS.find(l => l.id === store.get('level', 'normal')) ?? LEVELS[1];
let color = clamp(store.get('color', 0) | 0, 0, COLORS.length - 1);
let sound: SoundMode = store.get<SoundMode>('sound', 'all');
let best = store.get<Record<string, number>>('best', {});
let games = store.get('games', 0);
let world = new World(level, seed()), me: Blob | null = null;
let state: 'menu' | 'play' | 'dying' | 'over' | 'paused' = 'menu';
let bestRank = 99, deadAt = 0, focus = { x: SIZE / 2, y: SIZE / 2, r: 160 }, milestone = 0, lastTick = 0, killer = '', hold = 0, streak = 0, streakAt = -9, topped = 9;
const touch = matchMedia('(pointer: coarse)').matches; if (touch) document.body.classList.add('touch');
const fmt = (n: number) => Math.floor(n).toLocaleString('en-US');

// ---------- menu ----------
function menu() {
  $('colors').innerHTML = COLORS.map((c, i) => `<button type="button" style="--c:${c}" class="${i === color ? 'on' : ''}" aria-label="Colour ${i + 1}" aria-pressed="${i === color}" data-i="${i}"><i></i></button>`).join('');
  $('levels').innerHTML = LEVELS.map(l => `<button type="button" class="${l === level ? 'on' : ''}" aria-pressed="${l === level}" data-l="${l.id}">${l.name}</button>`).join('');
  $('blurb').textContent = level.blurb;
  $('best').textContent = best[level.id] ? `Your best on ${level.name}: ${fmt(best[level.id])}` : '';
}
$('colors').onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (b) { color = +b.dataset.i!; store.set('color', color); menu(); } };
$('levels').onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (b) { level = LEVELS.find(l => l.id === b.dataset.l)!; store.set('level', level.id); world = new World(level, seed()); R.reset(); menu(); } };
const ICON = (on: boolean) => `<svg class="ic" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/>${on ? '<path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12"/>' : '<path d="M17 9l5 6M22 9l-5 6"/>'}</svg>`;
function paintSound() { const s = `Sound: ${{ all: 'All', effects: 'Effects', off: 'Off' }[sound]}`; $('sound-btn').textContent = s; $('p-sound').textContent = s; $('mute').innerHTML = ICON(sound !== 'off'); }
function chooseSound(m: SoundMode) { sound = m; store.set('sound', m); setSound(m); initAudio(); paintSound(); }
const cycle = () => chooseSound(sound === 'all' ? 'effects' : sound === 'effects' ? 'off' : 'all');
$('sound-btn').onclick = cycle; $('p-sound').onclick = cycle;
$('mute').onclick = () => { chooseSound(sound === 'off' ? 'all' : 'off'); toast(sound === 'off' ? 'Sound off' : 'Sound on', 1200); $('mute').blur(); };
$('how-btn').onclick = () => show('how');
$('how-close').onclick = () => show('menu');

function show(id: string | null) { for (const o of ['menu', 'how', 'over', 'paused']) $(o).hidden = o !== id; }
function start() {
  if (state === 'play' || state === 'paused') return;
  (document.activeElement as HTMLElement | null)?.blur();
  initAudio(); setSound(sound);
  world = new World(level, seed()); R.reset(); toastEnd = 0;
  me = world.addPlayer('You', color);
  bestRank = 99; milestone = 0; lastTick = 0; killer = ''; hold = 0; streak = 0; streakAt = -9; topped = 9; shown = 0; state = 'play'; pointer.on = false; stickEnd();
  R.frame(me.x, me.y, radiusOf(me.m));
  games++; store.set('games', games);
  show(null); $('hud').hidden = false; $('banner').classList.remove('show'); setFlip(false); setPlaying(true); boardT = 0;
  tips = games > 3 ? [] : [
    [0.4, touch ? 'Drag anywhere to move' : 'Move with the mouse or WASD'],
    [4.2, 'Eat the paint drops to grow'],
    [8, 'Scared faces are food. Angry faces eat you.'],
    [13, touch ? 'DASH shoots you forward' : 'Click or press Space to dash'],
  ];
}
function over() {
  state = 'over'; if (!me) return;
  const size = Math.floor(me.peak), old = best[level.id] ?? 0, rec = size > old;
  if (rec) { best = { ...best, [level.id]: size }; store.set('best', best); }
  $('why').textContent = killer ? `${killer} swallowed you` : 'Run ended';
  $('o-size').textContent = fmt(size); $('o-rank').textContent = bestRank < 99 ? '#' + bestRank : '-'; $('o-ate').textContent = '' + me.swallowed; $('o-bites').textContent = '' + me.bites;
  const s = Math.floor(world.time - me.born); $('o-time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('o-best').textContent = rec ? (old ? `New best on ${level.name}! It was ${fmt(old)}.` : `Your first score on ${level.name}!`) : `Best on ${level.name}: ${fmt(old)}`;
  $('hud').hidden = true; show('over'); setPlaying(false); if (rec && old) sfx.star();
}
function toMenu() { state = 'menu'; me = null; setPlaying(false); $('hud').hidden = true; show('menu'); menu(); }
function pause() { if (state !== 'play') return; state = 'paused'; setPlaying(false); stickEnd(); keys.clear(); show('paused'); }
function resume() { if (state !== 'paused') return; state = 'play'; initAudio(); setPlaying(true); show(null); last = performance.now(); (document.activeElement as HTMLElement | null)?.blur(); }
$('play').onclick = start; $('again').onclick = start; $('to-menu').onclick = toMenu; $('pause').onclick = pause; $('resume').onclick = resume;
$('quit').onclick = () => { if (state === 'paused' && me) { killer = ''; const gone = me; gone.alive = false; world.blobs = world.blobs.filter(b => b !== gone); over(); } };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); suspend(document.hidden); });

// ---------- input ----------
const pointer = { x: 0, y: 0, on: false }, keys = new Set<string>();
let stickId = -1, sx = 0, sy = 0, kx = 0, ky = 0;
const stick = $('stick'), knob = $('knob'), scene = $('scene');
function stickEnd() { stickId = -1; kx = ky = 0; stick.hidden = true; }
function doDash() { if (state === 'play' && me) world.dash(me); }
scene.addEventListener('pointerdown', e => {
  if (state !== 'play') return; e.preventDefault(); initAudio();
  if (e.pointerType === 'mouse') { if (e.button === 0) { pointer.x = e.clientX; pointer.y = e.clientY; pointer.on = true; aim(); doDash(); } return; }
  document.body.classList.add('touch');
  if (stickId >= 0) { doDash(); return; }
  stickId = e.pointerId; sx = e.clientX; sy = e.clientY; kx = ky = 0; pointer.on = false;
  try { scene.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
  stick.hidden = false; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; knob.style.transform = '';
});
addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') { pointer.x = e.clientX; pointer.y = e.clientY; pointer.on = true; return; }
  if (e.pointerId !== stickId) return;
  kx = e.clientX - sx; ky = e.clientY - sy; const d = Math.hypot(kx, ky);
  if (d > 56) { sx += kx * (1 - 56 / d); sy += ky * (1 - 56 / d); kx *= 56 / d; ky *= 56 / d; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; } // the stick follows the thumb
  knob.style.transform = `translate(${kx}px, ${ky}px)`;
});
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if ((e as PointerEvent).pointerId === stickId) stickEnd(); });
$('dash').addEventListener('pointerdown', e => { e.preventDefault(); initAudio(); doDash(); });
scene.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => keys.clear());
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const a = document.activeElement, onButton = a instanceof HTMLButtonElement && a.offsetParent !== null;
  if (state === 'play') {
    if (/^Arrow|^Space$/.test(e.code)) e.preventDefault();
    if (e.code === 'Space' && !e.repeat) doDash();
    if (e.code === 'KeyP' || e.code === 'Escape') { pause(); return; }
    if (e.code === 'KeyM' && !e.repeat) $('mute').click();
    if (/^(Arrow|Key[WASD]$)/.test(e.code)) { keys.add(e.code); pointer.on = false; }
  } else if (state === 'paused') { if (e.code === 'KeyP' || e.code === 'Escape') resume(); }
  else if (e.code === 'Escape' && !$('how').hidden) show('menu');
  else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat && !onButton && $('how').hidden && state !== 'dying') { e.preventDefault(); start(); }
});
addEventListener('keyup', e => keys.delete(e.code));

function aim() {
  if (!me) return;
  let x = 0, y = 0, thr = 0;
  const has = (...k: string[]) => k.some(q => keys.has(q)) ? 1 : 0;
  const ax = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft'), ay = has('KeyS', 'ArrowDown') - has('KeyW', 'ArrowUp');
  if (ax || ay) { x = ax; y = ay; thr = 1; }
  else if (stickId >= 0) { x = kx; y = ky; thr = clamp((Math.hypot(x, y) - 5) / 30, 0, 1); }
  else if (pointer.on) { x = pointer.x - R.w / 2 + (R.cam.x - me.x) * R.cam.z; y = pointer.y - R.h / 2 + (R.cam.y - me.y) * R.cam.z; thr = clamp((Math.hypot(x, y) - 8) / (radiusOf(me.m) * R.cam.z + 30), 0, 1); }
  const d = Math.hypot(x, y); me.thr = d > 0.01 ? thr : 0; if (d > 0.01 && thr > 0) { me.dx = x / d; me.dy = y / d; }
}

// ---------- HUD ----------
let tips: [number, string][] = [], toastEnd = 0, boardT = 0, shown = 0;
function toast(s: string, ms = 3000) { $('toast').textContent = s; $('toast').classList.add('show'); toastEnd = performance.now() + ms; }
function banner(big: string, small: string) { const b = $('banner'); b.innerHTML = `${big}<small>${small}</small>`; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
const map = $<HTMLCanvasElement>('map').getContext('2d')!;
function hud(dt: number) {
  if (performance.now() > toastEnd) $('toast').classList.remove('show');
  if (me && state === 'play' && tips.length && world.time - me.born > tips[0][0]) toast(tips.shift()![1], 3400);
  const ph = world.phase, total = ph === 'flip' ? FLIP : CALM + WARN, left = ph === 'calm' ? world.left + WARN : ph === 'settle' ? total : world.left;
  $('clock').className = 'flipclock ' + ph; $('clock-n').textContent = '' + Math.ceil(left); $('clock-l').textContent = ph === 'flip' ? 'FLIP!' : 'FLIP IN';
  $('ring').style.strokeDashoffset = '' + (100 - left / total * 100);
  if (!me) return;
  const now = Math.floor(me.m), el = $('size');
  if (now > shown && shown && state === 'play') { el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); } shown = now;
  el.textContent = fmt(me.m); $('ate').textContent = '' + me.swallowed;
  ($('dash').firstElementChild as HTMLElement).style.height = me.m < DASH_MIN ? '0' : (1 - me.dashCd / DASH_CD) * 100 + '%';
  boardT -= dt; if (boardT > 0) return; boardT = 0.25;
  const L = world.ranked(), i = L.indexOf(me), n = R.w < 561 ? 4 : 8;
  if (i >= 0) { $('rank').textContent = `#${i + 1}`; if (world.time - me.born > 1) {
    bestRank = Math.min(bestRank, i + 1);
    if (i < 3 && i < topped && state === 'play') { if (world.time - me.born > 4) { topped = i; toast(i ? `You’re #${i + 1}!` : 'You’re #1! Keep the crown', 2000); sfx.star(); } }
  } }
  for (const id of ['board', 'stats']) { // see-through when you are underneath
    const r = $(id).getBoundingClientRect(), x = (me.x - R.cam.x) * R.cam.z + R.w / 2, y = (me.y - R.cam.y) * R.cam.z + R.h / 2, q = radiusOf(me.m) * R.cam.z + 14;
    $(id).classList.toggle('thin', x > r.left - q && x < r.right + q && y > r.top - q && y < r.bottom + q);
  }
  const row = (b: Blob, k: number, x = '') => `<li class="${b === me ? 'me ' : ''}${x}"><span class="n">${k + 1}</span><i style="background:${COLORS[b.color]}"></i><span>${b.name}</span><span class="sc">${fmt(b.m)}</span></li>`;
  $('board').innerHTML = L.slice(0, n).map((b, k) => row(b, k)).join('') + (i >= n ? row(me, i, 'gap') : '');
  const s = 160 / SIZE; map.clearRect(0, 0, 160, 160);
  for (const b of L) { const rel = b === me ? 0 : world.relation(me, b); map.fillStyle = b === me ? '#2a2340' : rel < 0 ? '#e8283a' : rel > 0 ? '#3c9c4e' : '#a59ab5'; map.beginPath(); map.arc(b.x * s, b.y * s, Math.max(b === me ? 6 : 3, radiusOf(b.m) * s), 0, 7); map.fill(); }
}

// ---------- loop ----------
const MARKS = [100, 250, 500, 1000, 2000, 4000];
const near = (b: Blob) => Math.abs(b.x - R.cam.x) < R.w / R.cam.z && Math.abs(b.y - R.cam.y) < R.h / R.cam.z;
const bigNow = () => !!me && world.ranked().indexOf(me) < world.ranked().length * 0.35;
function events() {
  for (const e of world.events) {
    if (e.type === 'phase') {
      setFlip(e.phase === 'flip');
      if (state !== 'play') continue;
      if (e.phase === 'warn') banner('Flip coming!', bigNow() ? 'You’re big: watch the little ones' : 'Follow the arrow to a giant');
      if (e.phase === 'flip') { banner('FLIP!', 'Small eats big'); sfx.flip(); R.shake = 8; }
      if (e.phase === 'settle') { banner('Back to normal', 'Big eats small'); sfx.unflip(); }
    } else if (e.type === 'swallow') {
      R.gulp(e.by, e.b); R.splat(e.b.x, e.b.y, radiusOf(e.b.m) * 1.1, e.b.color);
      if (near(e.b)) R.burst(e.b.x, e.b.y, e.b.color, 14, 260, 8);
      if (e.by === me) { sfx.swallow(); 
        streak = world.time - streakAt < 6 ? streak + 1 : 1; streakAt = world.time;
        R.text(e.b.x, e.b.y, '+' + Math.max(1, Math.round(e.b.m * 0.85)) + (streak > 1 ? `  ×${streak}` : ''), streak > 1 ? '#ffd94a' : '#fff');
        R.ring(me.x, me.y, radiusOf(me.m), e.b.color); R.punch = e.b.tiny ? 0.4 : 1; hold = e.b.tiny ? 0.03 : 0.08;
        R.shake = Math.min(8, 2 + e.b.m / 40); navigator.vibrate?.(20); }
      if (e.b === me) { killer = e.by.name; state = 'dying'; deadAt = performance.now(); focus = { x: e.by.x, y: e.by.y, r: radiusOf(e.by.m) }; sfx.die(); R.shake = 14; setPlaying(false); stickEnd(); navigator.vibrate?.(80); }
    } else if (e.type === 'slip') {
      if (e.b === me) { toast('Slipped free! That was your one escape', 3000); sfx.ouch(); sfx.dash(); hold = 0.1; R.shake = 12; R.ring(me.x, me.y, radiusOf(me.m) * 1.2, me.color); R.burst(me.x, me.y, me.color, 16, 320, 8); navigator.vibrate?.(60); }
    } else if (e.type === 'bite') {
      R.splat(e.b.x, e.b.y, radiusOf(e.amt), e.b.color); if (near(e.b)) R.burst((e.b.x + e.by.x) / 2, (e.b.y + e.by.y) / 2, e.b.color, 10, 240, 7);
      if (e.by === me) { sfx.bite(); hold = 0.05; R.punch = 0.6; R.ring(me.x, me.y, radiusOf(me.m), e.b.color); R.text(me.x, me.y - radiusOf(me.m), '+' + Math.round(e.amt), '#ffd94a'); R.shake = 4; }
      else if (e.b === me) { sfx.ouch(); R.text(me.x, me.y - radiusOf(me.m), '−' + Math.round(e.amt), '#ff6b6b'); R.shake = 8; navigator.vibrate?.(40); }
    } else if (e.type === 'dash') { if (e.b === me) sfx.dash(); if (near(e.b)) R.burst(e.b.x - e.b.dx * radiusOf(e.b.m), e.b.y - e.b.dy * radiusOf(e.b.m), e.b.color, 5, 120, 6); }
    else if (e.type === 'drop' && e.b === me) { sfx.drop(); R.burst(me.x + me.dx * radiusOf(me.m), me.y + me.dy * radiusOf(me.m), e.c, 2, 70, 4); }
  }
}

let last = performance.now(), acc = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.1); last = now;
  if (state !== 'paused') {
    hold = Math.max(0, hold - dt); // a tiny pause sells a big gulp
    acc += dt * (state === 'dying' ? 0.35 : hold > 0 ? 0.15 : 1);
    if (state === 'play') aim();
    for (let n = 0; acc >= 1 / 60 && n < 5; n++) { acc -= 1 / 60; world.step(1 / 60); events(); }
    if (acc > 0.1) acc = 0;
  }
  if (me?.alive) focus = { x: me.x, y: me.y, r: radiusOf(me.m) };
  else if (state === 'menu') { const a = world.time * 0.06; focus = { x: SIZE / 2 + Math.cos(a) * 900, y: SIZE / 2 + Math.sin(a) * 900, r: 70 }; }
  if (state === 'play' && me) {
    while (MARKS[milestone] && me.m >= MARKS[milestone]) { toast(`Size ${fmt(MARKS[milestone])}!`, 1800); sfx.star(); milestone++; }
    if ((world.phase === 'warn' || world.phase === 'flip') && Math.ceil(world.left) <= 3) { const k = Math.ceil(world.left); if (k !== lastTick) { lastTick = k; sfx.tick(); } } else lastTick = 0;
  }
  if (state === 'dying' && now - deadAt > 1100) over();
  R.draw(world, me?.alive ? me : null, focus, state === 'paused' ? 0 : dt);
  if (!$('hud').hidden) hud(dt);
}
menu(); paintSound(); setSound(sound); requestAnimationFrame(frame);
(window as any).__blob = { get world() { return world; }, get me() { return me; }, get state() { return state; }, R, radiusOf };
