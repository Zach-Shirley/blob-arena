import './style.css';
import { World, LEVELS, MODES, COLORS, SIZE, WARN, SPLIT_MIN, EJECT_MIN, MAX_CELLS, radiusOf, clamp, type Blob, type Level, type Mode } from './world';
import { Renderer } from './render';
import { SKINS, STICKERS, skinIndex, unlockOf } from './meta';
import { initAudio, setSound, setFlip, setPlaying, suspend, sfx, type SoundMode } from './audio';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem('blob-arena.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem('blob-arena.' + k, JSON.stringify(v)); } catch { /* storage blocked */ } },
};
const seed = () => (Math.random() * 1e9) | 0;
const R = new Renderer($<HTMLCanvasElement>('scene'));
// saves from the first version hold level, color, sound, best (keyed by level id) and games; they all still load
let level: Level = LEVELS.find(l => l.id === store.get('level', 'normal')) ?? LEVELS[1];
let mode: Mode = MODES.find(m => m.id === store.get('mode', 'flip')) ?? MODES[0];
let color = clamp(store.get('color', 0) | 0, 0, COLORS.length - 1);
let sound: SoundMode = store.get<SoundMode>('sound', 'all');
let best = store.get<Record<string, number>>('best', {});
let games = store.get('games', 0);
let stickers = store.get<Record<string, number>>('stickers', {});
let skin = store.get('skin', 'plain');
const owned = (id: string) => { const u = unlockOf(id); return id === 'plain' || (!!u && !!stickers[u.id]); };
if (!SKINS.some(s => s.id === skin) || !owned(skin)) skin = 'plain';
/** Flip-mode bests keep the bare level id they were saved under */
const bestKey = (m = mode, l = level) => m.id === 'flip' ? l.id : `${m.id}:${l.id}`;

let world = new World(level, seed(), mode), me: Blob | null = null;
let state: 'menu' | 'play' | 'dying' | 'over' | 'paused' = 'menu';
let bestRank = 99, deadAt = 0, focus = { x: SIZE / 2, y: SIZE / 2, r: 160 }, milestone = 0, lastTick = 0, killer = '', hold = 0, streak = 0, streakAt = -9, topped = 9, ejecting = false, timeUp = false, place = 0, oldBest = 0, overAt = 0;
let runStickers: string[] = [];
const touch = matchMedia('(pointer: coarse)').matches; if (touch) document.body.classList.add('touch');
const fmt = (n: number) => Math.floor(n).toLocaleString('en-US');

// ---------- menu ----------
function menu() {
  $('colors').innerHTML = COLORS.map((c, i) => `<button type="button" style="--c:${c}" class="${i === color ? 'on' : ''}" aria-label="Colour ${i + 1}" aria-pressed="${i === color}" data-i="${i}"><i></i></button>`).join('');
  $('skins').innerHTML = SKINS.map((s, i) => { const u = unlockOf(s.id), ok = owned(s.id);
    return `<button type="button" class="${s.id === skin ? 'on' : ''}${ok ? '' : ' locked'}" data-s="${s.id}" aria-pressed="${s.id === skin}" title="${ok ? s.name : `${s.name}: earn the “${u?.name}” sticker`}"><canvas width="64" height="64" data-k="${i}"></canvas>${ok ? '' : '<b aria-hidden="true">🔒</b>'}<span>${s.name}</span></button>`; }).join('');
  for (const cv of $('skins').querySelectorAll('canvas')) R.swatch(cv as HTMLCanvasElement, color, +(cv as HTMLElement).dataset.k!);
  $('modes').innerHTML = MODES.map(m => `<button type="button" class="${m === mode ? 'on' : ''}" aria-pressed="${m === mode}" data-m="${m.id}">${m.name}</button>`).join('');
  $('levels').innerHTML = LEVELS.map(l => `<button type="button" class="${l === level ? 'on' : ''}" aria-pressed="${l === level}" data-l="${l.id}">${l.name}</button>`).join('');
  $('blurb').innerHTML = `<b>${mode.name}:</b> ${mode.blurb}<br><b>${level.name}:</b> ${level.blurb}`;
  const b = best[bestKey()];
  $('best').textContent = b ? `Your best on ${mode.name} · ${level.name}: ${fmt(b)}` : '';
  $('stickers-btn').textContent = `Stickers ${Object.keys(stickers).filter(k => STICKERS.some(s => s.id === k)).length}/${STICKERS.length}`;
}
const fresh = () => { world = new World(level, seed(), mode); R.reset(); menu(); };
$('colors').onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (b) { color = +b.dataset.i!; store.set('color', color); menu(); } };
$('skins').onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; const id = b.dataset.s!;
  if (owned(id)) { skin = id; store.set('skin', skin); menu(); } else { const u = unlockOf(id); $('best').textContent = `${SKINS[skinIndex(id)].name}: earn “${u?.name}” (${u?.desc.replace(/\.$/, '')})`; } };
$('modes').onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (b) { mode = MODES.find(m => m.id === b.dataset.m)!; store.set('mode', mode.id); fresh(); } };
$('levels').onclick = e => { const b = (e.target as HTMLElement).closest('button'); if (b) { level = LEVELS.find(l => l.id === b.dataset.l)!; store.set('level', level.id); fresh(); } };
const ICON = (on: boolean) => `<svg class="ic" viewBox="0 0 24 24"><path d="M4 9v6h4l5 4V5L8 9z"/>${on ? '<path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12"/>' : '<path d="M17 9l5 6M22 9l-5 6"/>'}</svg>`;
function paintSound() { const s = `Sound: ${{ all: 'All', effects: 'Effects', off: 'Off' }[sound]}`; $('sound-btn').textContent = s; $('p-sound').textContent = s; $('mute').innerHTML = ICON(sound !== 'off'); }
function chooseSound(m: SoundMode) { sound = m; store.set('sound', m); setSound(m); initAudio(); paintSound(); }
const cycle = () => chooseSound(sound === 'all' ? 'effects' : sound === 'effects' ? 'off' : 'all');
$('sound-btn').onclick = cycle; $('p-sound').onclick = cycle;
$('mute').onclick = () => { chooseSound(sound === 'off' ? 'all' : 'off'); toast(sound === 'off' ? 'Sound off' : 'Sound on', 1200); $('mute').blur(); };
$('how-btn').onclick = () => show('how');
$('how-close').onclick = () => show('menu');
$('stickers-btn').onclick = () => { book(); show('book'); };
$('book-close').onclick = () => show(me && state === 'over' ? 'over' : 'menu');
$('o-stickers').onclick = () => { book(); show('book'); };

function book() {
  const got = STICKERS.filter(s => stickers[s.id]).length;
  $('book-n').textContent = `${got} of ${STICKERS.length} collected`;
  $('book-list').innerHTML = STICKERS.map(s => { const on = !!stickers[s.id], sk = s.skin ? SKINS[skinIndex(s.skin)].name : '';
    return `<li class="${on ? 'got' : ''}"><i>${s.icon}</i><div><b>${s.name}</b><span>${s.desc}</span>${sk ? `<em>${on ? 'Unlocked' : 'Unlocks'} the ${sk} skin</em>` : ''}</div></li>`; }).join('');
}

function show(id: string | null) { for (const o of ['menu', 'how', 'over', 'paused', 'book']) $(o).hidden = o !== id; }
function start() {
  if (state === 'play' || state === 'paused') return;
  (document.activeElement as HTMLElement | null)?.blur();
  initAudio(); setSound(sound);
  world = new World(level, seed(), mode); R.reset(); toastEnd = 0;
  me = world.addPlayer('You', color, skinIndex(skin));
  bestRank = 99; placed = 99; placedAt = -9; gained = 0; chased = null; R.boosted = null; milestone = 0; lastTick = 0; killer = ''; hold = 0; streak = 0; streakAt = -9; topped = 9; shown = 0; state = 'play'; pointer.on = false; ejecting = false; timeUp = false; place = 0; oldBest = best[bestKey()] ?? 0; runStickers = []; stickEnd();
  R.frame(me.x, me.y, radiusOf(me.m));
  games++; store.set('games', games);
  show(null); $('hud').hidden = false; $('banner').classList.remove('show'); setFlip(false); setPlaying(true); boardT = 0;
  document.body.classList.toggle('noflip', !mode.flip); document.body.classList.toggle('timed', mode.round > 0);
  tips = games > 4 ? [] : [
    [0.4, touch ? 'Drag anywhere to move' : 'Move with the mouse (or WASD)'],
    [4.5, 'Eat paint to grow. Scared faces are food, angry faces eat you.'],
    [10, touch ? 'SPLIT throws half of you at prey' : 'Click or Space: split and throw half of you at prey'],
    [16, touch ? 'SPIT shoots paint: feed a tack 7 times and it fires' : 'E or right-click spits paint: feed a tack 7 times and it fires'],
    [23, 'Big blobs that touch a tack burst into pieces'],
  ];
}
/** Also called when a run is interrupted, so closing the page mid-run keeps a new best */
function saveBest() {
  if (!me || state === 'menu' || state === 'over') return;
  const size = Math.floor(me.peak), key = bestKey();
  if (size > (best[key] ?? 0)) { best = { ...best, [key]: size }; store.set('best', best); }
}
function over() {
  saveBest(); state = 'over'; overAt = performance.now(); if (!me) return;
  ejecting = false;
  const size = Math.floor(me.peak), old = oldBest, rec = size > old;
  if (games >= 3) earn('first');
  if (timeUp && place <= 3) earn('podium');
  $('why').textContent = timeUp ? `Time! You finished #${place}` : killer ? `${killer} swallowed you` : 'Run ended';
  $('o-size').textContent = fmt(size); $('o-rank').textContent = bestRank < 99 ? '#' + bestRank : '-'; $('o-kills').textContent = '' + me.kills;
  $('o-bites').textContent = mode.flip ? '' + me.bites : '' + me.most; $('o-bites-l').textContent = mode.flip ? 'flip bites' : 'most pieces';
  const s = Math.floor(world.time - me.born); $('o-time').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  $('o-best').textContent = rec ? (old ? `New best on ${mode.name} · ${level.name}! It was ${fmt(old)}.` : `Your first score on ${mode.name} · ${level.name}!`) : `Best on ${mode.name} · ${level.name}: ${fmt(old)}`;
  $('o-new').innerHTML = runStickers.map(id => { const s = STICKERS.find(q => q.id === id)!; return `<li><i>${s.icon}</i>${s.name}</li>`; }).join('');
  $('o-new').hidden = !runStickers.length;
  $('hud').hidden = true; show('over'); setPlaying(false); if (rec && old) sfx.star();
}
function toMenu() { state = 'menu'; me = null; setPlaying(false); $('hud').hidden = true; show('menu'); fresh(); }
function pause() { if (state !== 'play') return; saveBest(); state = 'paused'; setPlaying(false); stickEnd(); keys.clear(); ejecting = false; show('paused'); }
function resume() { if (state !== 'paused') return; state = 'play'; initAudio(); setPlaying(true); show(null); last = performance.now(); (document.activeElement as HTMLElement | null)?.blur(); }
$('play').onclick = start; $('again').onclick = start; $('to-menu').onclick = toMenu; $('pause').onclick = pause; $('resume').onclick = resume;
$('quit').onclick = () => { if (state === 'paused' && me) { killer = ''; for (const c of me.cells) c.alive = false; me.alive = false; world.blobs = world.blobs.filter(b => b !== me); over(); } };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); suspend(document.hidden); });
addEventListener('pagehide', saveBest);
// on a computer, a run pauses when the window loses focus or the cursor leaves it (say, onto another monitor)
const hasMouse = matchMedia('(any-pointer: fine)').matches;
const pauseAway = () => { if (hasMouse) pause(); };
addEventListener('blur', pauseAway);
// the cursor leaving pauses only after a full second outside (brushing the window edge or tab bar doesn't), and never while steering by keyboard
let awayT = 0;
const stopAway = () => { window.clearTimeout(awayT); awayT = 0; };
const keySteer = () => [...keys].some(k => /^(Arrow|Key[WASD]$)/.test(k));
document.documentElement.addEventListener('mouseleave', () => { stopAway(); if (hasMouse && !keySteer()) awayT = window.setTimeout(() => { awayT = 0; if (!keySteer()) pauseAway(); }, 1000); });
document.documentElement.addEventListener('mouseenter', () => { stopAway(); });
window.addEventListener('mousemove', (e) => { if (awayT && e.clientX >= 0 && e.clientY >= 0 && e.clientX < innerWidth && e.clientY < innerHeight) stopAway(); });
window.addEventListener('blur', stopAway);
// full screen: a button on the menu and pause card where the browser allows it; leaving full screen pauses
const fsBtns = Array.from(document.querySelectorAll<HTMLButtonElement>('.fs-btn'));
const paintFs = () => { for (const b of fsBtns) { b.hidden = !document.fullscreenEnabled; b.textContent = document.fullscreenElement ? '⛶ Leave full screen' : '⛶ Full screen'; } };
for (const b of fsBtns) b.onclick = () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); b.blur(); };
document.addEventListener('fullscreenchange', () => { paintFs(); if (!document.fullscreenElement) pause(); });
paintFs();

// ---------- stickers ----------
function earn(id: string) {
  if (stickers[id]) return;
  const s = STICKERS.find(q => q.id === id); if (!s) return;
  stickers = { ...stickers, [id]: Date.now() }; store.set('stickers', stickers); runStickers.push(id);
  const sk = s.skin ? SKINS[skinIndex(s.skin)].name : '';
  if (state === 'play' || state === 'dying') { toast(`${s.icon} Sticker: ${s.name}${sk ? ` · ${sk} skin unlocked` : ''}`, 3200); sfx.star(); }
}

// ---------- input ----------
const pointer = { x: 0, y: 0, on: false }, keys = new Set<string>();
let stickId = -1, sx = 0, sy = 0, kx = 0, ky = 0;
const stick = $('stick'), knob = $('knob'), scene = $('scene');
function stickEnd() { stickId = -1; kx = ky = 0; stick.hidden = true; }
function doSplit() { if (state === 'play' && me) { aim(); world.split(me); } }
function doEject() { if (state === 'play' && me) { aim(); world.eject(me); } }
scene.addEventListener('pointerdown', e => {
  if (state !== 'play') return; e.preventDefault(); initAudio();
  if (e.pointerType === 'mouse') { pointer.x = e.clientX; pointer.y = e.clientY; pointer.on = true; if (e.button === 0) doSplit(); else if (e.button === 2) { ejecting = true; doEject(); } return; }
  document.body.classList.add('touch');
  if (stickId >= 0) { doSplit(); return; } // a second finger splits
  stickId = e.pointerId; sx = e.clientX; sy = e.clientY; kx = ky = 0; pointer.on = false;
  try { scene.setPointerCapture(e.pointerId); } catch { /* synthetic event */ }
  stick.hidden = false; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; knob.style.transform = '';
});
addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') { pointer.x = e.clientX; pointer.y = e.clientY; pointer.on = true;
    // with one mouse button already held, browsers report the others here instead of as pointerdown and pointerup
    const down = state === 'play' && e.target === scene;
    if (e.button === 0 && e.buttons & 1 && down) doSplit();
    else if (e.button === 2) { ejecting = !!(e.buttons & 2) && down; if (ejecting) doEject(); }
    return; }
  if (e.pointerId !== stickId) return;
  kx = e.clientX - sx; ky = e.clientY - sy; const d = Math.hypot(kx, ky);
  if (d > 56) { sx += kx * (1 - 56 / d); sy += ky * (1 - 56 / d); kx *= 56 / d; ky *= 56 / d; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; } // the stick follows the thumb
  knob.style.transform = `translate(${kx}px, ${ky}px)`;
});
addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 2) ejecting = false; });
for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, e => { if ((e as PointerEvent).pointerId === stickId) stickEnd(); });
$('split').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); initAudio(); doSplit(); });
const ej = $('eject');
ej.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); initAudio(); ejecting = true; doEject(); try { ej.setPointerCapture(e.pointerId); } catch { /* synthetic */ } });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) ej.addEventListener(ev, () => { ejecting = false; });
scene.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { keys.clear(); ejecting = false; });
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (state === 'over' && (e.code === 'Enter' || e.code === 'Space') && performance.now() - overAt < 600) { e.preventDefault(); return; } // still mashing split
  const a = document.activeElement, onButton = a instanceof HTMLButtonElement && a.offsetParent !== null;
  if (state === 'play') {
    if (/^Arrow|^Space$/.test(e.code)) e.preventDefault();
    if (e.code === 'Space' && !e.repeat) doSplit();
    if ((e.code === 'KeyE' || e.code === 'KeyQ') && !e.repeat) { ejecting = true; doEject(); }
    if (e.code === 'KeyP' || e.code === 'Escape') { pause(); return; }
    if (e.code === 'KeyM' && !e.repeat) $('mute').click();
    if (/^(Arrow|Key[WASD]$)/.test(e.code)) { keys.add(e.code); pointer.on = false; }
  } else if (state === 'paused') { if (e.code === 'KeyP' || e.code === 'Escape') resume(); }
  else if (e.code === 'Escape' && (!$('how').hidden || !$('book').hidden)) $('book-close').click();
  else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat && !onButton && $('how').hidden && $('book').hidden && state !== 'dying') { e.preventDefault(); start(); }
});
addEventListener('keyup', e => { keys.delete(e.code); if (e.code === 'KeyE' || e.code === 'KeyQ') ejecting = false; });

function aim() {
  if (!me) return;
  const has = (...k: string[]) => k.some(q => keys.has(q)) ? 1 : 0;
  const ax = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft'), ay = has('KeyS', 'ArrowDown') - has('KeyW', 'ArrowUp');
  const far = (x: number, y: number, thr: number) => { const d = Math.hypot(x, y); if (d < 0.01) { me!.thr = 0; return; } me!.tx = me!.x + x / d * 2400; me!.ty = me!.y + y / d * 2400; me!.thr = thr; };
  if (ax || ay) far(ax, ay, 1);
  else if (stickId >= 0) far(kx, ky, clamp((Math.hypot(kx, ky) - 5) / 30, 0, 1));
  else if (pointer.on) { const p = R.toWorld(pointer.x, pointer.y); me.tx = p.x; me.ty = p.y; me.thr = 1; }
  else me.thr = 0;
}

// ---------- HUD ----------
let gained = 0, gainedAt = 0, chased: Blob | null = null; // paint eaten while catching up, shown a few times a second; the blob named on the card
let placed = 99, placedAt = -9; // places won so far this run
let tips: [number, string][] = [], toastEnd = 0, boardT = 0, shown = 0;
function toast(s: string, ms = 3000) { $('toast').textContent = s; $('toast').classList.add('show'); toastEnd = performance.now() + ms; }
function banner(big: string, small: string) { const b = $('banner'); b.innerHTML = `${big}<small>${small}</small>`; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show'); }
const map = $<HTMLCanvasElement>('map').getContext('2d')!;
function hud(dt: number) {
  if (performance.now() > toastEnd) $('toast').classList.remove('show');
  if (me && state === 'play' && tips.length && world.time - me.born > tips[0][0]) toast(tips.shift()![1], 3600);
  if (mode.flip) {
    const ph = world.phase, total = ph === 'flip' ? mode.flipLen : mode.calm + WARN, left = ph === 'calm' ? world.left + WARN : ph === 'settle' ? total : world.left;
    $('clock').className = 'flipclock ' + ph; $('clock-n').textContent = '' + Math.ceil(left); $('clock-l').textContent = ph === 'flip' ? 'FLIP!' : 'FLIP IN';
    $('ring').style.strokeDashoffset = '' + (100 - clamp(left / total, 0, 1) * 100);
  }
  if (mode.round) { const s = Math.ceil(world.roundLeft); $('round').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; $('round').classList.toggle('low', s <= 15); }
  if (!me || !me.cells.length) return;
  const now = Math.floor(me.m), el = $('size');
  if (now > shown && shown && state === 'play') { el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); } shown = now;
  el.textContent = fmt(me.m); $('ate').textContent = '' + me.kills;
  const n = me.cells.length; let wait = 0; for (const c of me.cells) wait = Math.max(wait, c.merge);
  $('pieces').textContent = n > 1 ? `${n} pieces${wait > 0.5 ? ` · merge ${Math.ceil(wait)}s` : ' · merging'}` : '';
  let canSplit = false, canSpit = false; for (const c of me.cells) { if (c.m >= SPLIT_MIN) canSplit = true; if (c.m >= EJECT_MIN) canSpit = true; }
  $('split').classList.toggle('off', !canSplit || n >= MAX_CELLS); $('eject').classList.toggle('off', !canSpit);
  boardT -= dt; if (boardT > 0) return; boardT = 0.25;
  const L = world.board, i = L.indexOf(me), rows = R.w < 561 ? 4 : 8;
  if (i >= 0) { $('rank').textContent = `#${i + 1}`; if (world.time - me.born > 1) {
    bestRank = Math.min(bestRank, i + 1);
    if (i < 3 && i < topped && state === 'play') { if (world.time - me.born > 4) { topped = i; toast(i ? `You’re #${i + 1}!` : 'You’re #1! Keep the crown', 2000); sfx.star(); if (!i) { earn('crown'); if (level.id === 'hard') earn('hardcrown'); } } }
  } }
  const ahead = i > 0 ? L[i - 1] : null; R.rival = state === 'play' ? ahead : null; $('next').hidden = !ahead;
  if (ahead) { $('next-name').textContent = `Next: ${ahead.name}`; $('next-bar').style.width = `${clamp(me.m / ahead.m, 0.04, 1) * 100}%`; }
  const more = world.catchUp(me); R.boosted = more > 1 && state === 'play' ? me : null;
  if (gained >= 1 && world.time - gainedAt > 0.45) { gainedAt = world.time; R.text(me.x + radiusOf(me.m) * 0.9, me.y - radiusOf(me.m) * 0.3, `+${Math.round(gained)}`, '#ffd02e'); gained = 0; }
  const was = !$('catch').hidden; $('catch').hidden = more <= 1; $('catch').textContent = `Catch-up ×${more.toFixed(more > 3.95 ? 0 : 1)}`;
  if (was && more <= 1 && me.caught && state === 'play') { toast(`Caught up! You’re #${i + 1}`, 2000); sfx.star(); R.ring(me.x, me.y, radiusOf(me.m) * 1.3, '#ffd02e'); }
  if (i >= 0 && state === 'play') { // places won pop up over you, a few at a time
    if (placed === 99) { placed = i + 1; placedAt = world.time; }
    else if (i + 1 < placed && world.time - placedAt > 1.2) { const up = placed - i - 1; placed = i + 1; placedAt = world.time; R.text(me.x, me.y - radiusOf(me.m), `▲ #${i + 1}${chased?.alive && chased.m < me.m ? ` past ${chased.name}` : ''}`, up > 2 ? '#ffd94a' : '#b8f5a6'); }
    chased = ahead;
  }
  for (const id of ['board', 'stats']) { // see-through when you are underneath
    const r = $(id).getBoundingClientRect(), x = (me.x - R.cam.x) * R.cam.z + R.w / 2, y = (me.y - R.cam.y) * R.cam.z + R.h / 2, q = radiusOf(me.m) * R.cam.z + 14;
    $(id).classList.toggle('thin', x > r.left - q && x < r.right + q && y > r.top - q && y < r.bottom + q);
  }
  const row = (b: Blob, k: number, x = '') => `<li class="${b === me ? 'me ' : ''}${x}"><span class="n">${k ? k + 1 : '👑'}</span><i style="background:${COLORS[b.color]}"></i><span>${b.name}</span><span class="sc">${fmt(b.m)}</span></li>`;
  $('board').innerHTML = L.slice(0, rows).map((b, k) => row(b, k)).join('') + (i >= rows ? row(me, i, 'gap') : '');
  const s = 160 / SIZE, mine = world.biggest(me), myMin = world.smallest(me); map.clearRect(0, 0, 160, 160);
  for (const b of L) { if (b === me) continue; const c = world.biggest(b), rel = world.relation(mine, c) > 0 ? 1 : world.relation(c, myMin) > 0 ? -1 : 0;
    map.fillStyle = rel < 0 ? '#e8283a' : rel > 0 ? '#3c9c4e' : '#a59ab5'; map.beginPath(); map.arc(b.x * s, b.y * s, Math.max(2.5, radiusOf(b.m) * s), 0, 7); map.fill(); }
  if (L[0] && L[0] !== me) { map.fillStyle = '#f7c62f'; map.strokeStyle = '#2a2340'; map.lineWidth = 2; const x = L[0].x * s, y = L[0].y * s - Math.max(5, radiusOf(L[0].m) * s) - 5; map.beginPath(); map.moveTo(x - 6, y + 3); map.lineTo(x - 6, y - 4); map.lineTo(x - 2, y); map.lineTo(x, y - 6); map.lineTo(x + 2, y); map.lineTo(x + 6, y - 4); map.lineTo(x + 6, y + 3); map.closePath(); map.fill(); map.stroke(); }
  map.fillStyle = '#2a2340'; for (const c of me.cells) { map.beginPath(); map.arc(c.x * s, c.y * s, Math.max(me.cells.length > 1 ? 3 : 5.5, radiusOf(c.m) * s), 0, 7); map.fill(); }
}

// ---------- loop ----------
const MARKS = [100, 250, 500, 1000, 2000, 4000];
const near = (x: number, y: number) => Math.abs(x - R.cam.x) < R.w / R.cam.z && Math.abs(y - R.cam.y) < R.h / R.cam.z;
const bigNow = () => !!me && world.board.indexOf(me) < world.board.length * 0.35;
function events() {
  for (const e of world.events) {
    if (e.type === 'phase') {
      setFlip(e.phase === 'flip');
      if (state !== 'play') continue;
      if (e.phase === 'warn') banner('Flip coming!', bigNow() ? 'You’re big: split up or get clear' : 'Follow the arrow to a giant');
      if (e.phase === 'flip') { banner('FLIP!', 'Small eats big'); sfx.flip(); R.shake = 8; }
      if (e.phase === 'settle') { banner('Back to normal', 'Big eats small'); sfx.unflip(); }
    } else if (e.type === 'timeup') {
      if (state === 'play' && me?.alive) { timeUp = true; place = world.board.indexOf(me) + 1; banner('Time!', `You finished #${place}`); sfx.star(); state = 'dying'; deadAt = performance.now(); setPlaying(false); stickEnd(); }
    } else if (e.type === 'swallow') {
      const c = e.cell, r = radiusOf(c.m);
      R.gulp(e.eater, c); R.splat(c.x, c.y, r * 1.1, e.b.color);
      if (near(c.x, c.y)) R.burst(c.x, c.y, e.b.color, e.b.tiny ? 6 : 14, 260, 8);
      if (e.by === me) { sfx.swallow();
        streak = world.time - streakAt < 6 ? streak + 1 : 1; streakAt = world.time;
        R.text(c.x, c.y, '+' + Math.max(1, Math.round(c.m * 0.85)) + (streak > 1 ? `  ×${streak}` : ''), streak > 1 ? '#ffd94a' : '#fff');
        R.ring(e.eater.x, e.eater.y, radiusOf(e.eater.m), e.b.color); R.punch = e.b.tiny ? 0.4 : 1; hold = e.b.tiny ? 0.03 : 0.08;
        R.shake = Math.min(8, 2 + c.m / 40); navigator.vibrate?.(20);
        if (e.lunge && !e.b.tiny) earn('lunge');
        if (e.final && e.leader) earn('regicide');
        if (me.kills >= 8) earn('glutton');
      }
      if (e.b === me && e.final) { if (state !== 'play') continue; killer = e.by.name; state = 'dying'; deadAt = performance.now(); focus = { x: e.eater.x, y: e.eater.y, r: radiusOf(e.eater.m) }; sfx.die(); R.shake = 14; setPlaying(false); stickEnd(); ejecting = false; navigator.vibrate?.(80); }
      else if (e.b === me) { sfx.ouch(); R.text(c.x, c.y, '−' + Math.round(c.m), '#ff6b6b'); R.shake = 6; navigator.vibrate?.(30); }
    } else if (e.type === 'slip') {
      if (e.b === me) { toast('Slipped free! That was your one escape', 3000); sfx.ouch(); sfx.split(); hold = 0.1; R.shake = 12; R.ring(me.x, me.y, radiusOf(me.m) * 1.2, me.color); R.burst(me.x, me.y, me.color, 16, 320, 8); navigator.vibrate?.(60); }
    } else if (e.type === 'bite') {
      R.splat(e.x, e.y, radiusOf(e.amt), e.b.color); if (near(e.x, e.y)) R.burst(e.x, e.y, e.b.color, 10, 240, 7);
      if (e.by === me) { sfx.bite(); hold = 0.05; R.punch = 0.6; R.text(e.x, e.y, '+' + Math.round(e.amt), '#ffd94a'); R.shake = 4; if (me.flipBites >= 5) earn('underdog'); }
      else if (e.b === me) { sfx.ouch(); R.text(e.cell.x, e.cell.y - radiusOf(e.cell.m), '−' + Math.round(e.amt), '#ff6b6b'); R.shake = 8; navigator.vibrate?.(40); }
    } else if (e.type === 'split') {
      if (e.b === me) { sfx.split(); navigator.vibrate?.(12); if (me.cells.length >= MAX_CELLS) earn('confetti'); }
      else if (near(e.b.x, e.b.y)) R.burst(e.b.x, e.b.y, e.b.color, 4, 140, 5);
    } else if (e.type === 'eject') { if (e.b === me) sfx.eject(); }
    else if (e.type === 'pop') {
      if (near(e.x, e.y)) { R.burst(e.x, e.y, '#9aa3b5', 12, 380, 6); R.burst(e.x, e.y, e.b.color, 18, 420, 9); R.ring(e.x, e.y, radiusOf(e.cell.m), '#2a2340'); }
      if (e.b === me) { sfx.pop(); R.shake = 12; hold = 0.08; toast(e.n ? `Pricked! You burst into ${me.cells.length} pieces` : 'Pricked! (no room to burst)', 2000); navigator.vibrate?.(50); if (me.cells.length >= MAX_CELLS) earn('confetti'); }
      else if (me && e.shooter === me.id) { sfx.pop(); toast(`Your tack popped ${e.b.name}!`, 2200); earn('pinned'); }
      else if (near(e.x, e.y)) sfx.pop(0.35);
    } else if (e.type === 'tackshot') { if (me && e.by === me.id) { sfx.tackshot(); toast('Tack fired!', 1400); earn('pinshot'); } }
    else if (e.type === 'drop' && e.b === me) { sfx.drop(); if (R.boosted) gained += e.v * world.catchUp(me); }
  }
}

let last = performance.now(), acc = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.1); last = now;
  if (state !== 'paused') {
    hold = Math.max(0, hold - dt); // a tiny pause sells a big gulp
    acc += dt * (state === 'dying' ? 0.35 : hold > 0 ? 0.15 : 1);
    if (state === 'play') { aim(); if (ejecting && me) world.eject(me); }
    for (let n = 0; acc >= 1 / 60 && n < 5; n++) { acc -= 1 / 60; world.step(1 / 60); events(); }
    if (acc > 0.1) acc = 0;
  }
  if (me?.alive) {
    let spread = 0; for (const c of me.cells) spread = Math.max(spread, Math.hypot(c.x - me.x, c.y - me.y) + radiusOf(c.m));
    focus = { x: me.x, y: me.y, r: Math.max(radiusOf(me.m), spread * 0.75) };
  } else if (state === 'menu') { const a = world.time * 0.06; focus = { x: SIZE / 2 + Math.cos(a) * 1300, y: SIZE / 2 + Math.sin(a) * 1300, r: 70 }; }
  if (state === 'play' && me) {
    while (MARKS[milestone] && me.m >= MARKS[milestone]) { toast(`Size ${fmt(MARKS[milestone])}!`, 1800); sfx.star(); milestone++; }
    if (me.m >= 500) earn('s500'); if (me.m >= 1500) earn('s1500'); if (me.m >= 4000) earn('s4000');
    if (mode.id === 'doodle' && me.m >= 1000) earn('daydream');
    if (world.time - me.born >= 300) earn('survivor');
    const tick = (mode.flip && (world.phase === 'warn' || world.phase === 'flip') && Math.ceil(world.left) <= 3) ? Math.ceil(world.left) : (mode.round && world.roundLeft <= 5) ? 10 + Math.ceil(world.roundLeft) : 0;
    if (tick && tick !== lastTick) sfx.tick(); lastTick = tick;
  }
  if (state === 'dying' && now - deadAt > (timeUp ? 1800 : 1100)) over();
  R.draw(world, me?.alive ? me : null, focus, state === 'paused' ? 0 : dt);
  if (!$('hud').hidden) hud(dt);
}
menu(); paintSound(); setSound(sound); requestAnimationFrame(frame);
(window as any).__blob = { get world() { return world; }, get me() { return me; }, get state() { return state; }, R, radiusOf, split: doSplit, eject: doEject, earn };
