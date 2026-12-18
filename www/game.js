'use strict';
/* ============================================================
   NEON VOID — twin-stick arena survivor
   Pure vanilla JS + Canvas. No dependencies.
   ============================================================ */

// ---------------- utils ----------------
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const hyp = Math.hypot;
const choice = arr => arr[Math.floor(Math.random() * arr.length)];
function shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = arr[i]; arr[i] = arr[j]; arr[j] = t; } return arr; }
function fmtTime(s) { s = Math.floor(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

// ---------------- storage ----------------
const SAVE_KEY = 'neonvoid_save_v1';
const Save = {
  data: { coins: 0, bestTime: 0, bestKills: 0, runs: 0, muted: false, seenHint: false, shop: {} },
  load() {
    try { const raw = localStorage.getItem(SAVE_KEY); if (raw) Object.assign(this.data, JSON.parse(raw)); } catch (e) {}
  },
  store() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.data)); } catch (e) {} }
};
Save.load();

// ---------------- DOM ----------------
const $ = id => document.getElementById(id);
const canvas = $('game-canvas');
const ctx = canvas.getContext('2d');
const hudEl = $('hud'), hpFill = $('hp-fill'), hpTxt = $('hp-txt'), xpFill = $('xp-fill'),
  lvlNum = $('lvl-num'), timerEl = $('timer'), coinsNum = $('coins-num'), killsNum = $('kills-num'),
  comboWrap = $('combo-wrap'), comboEl = $('combo'), comboFill = $('combo-fill'),
  bossWrap = $('boss-wrap'), bossFill = $('boss-fill'), bossName = $('boss-name'),
  dashFill = $('dash-fill'), loadoutEl = $('loadout'),
  toastEl = $('toast'), hintEl = $('hint'), dmgVin = $('dmg-vignette'), flashEl = $('flash');

let W = 0, H = 0, DPR = 1, SC = 1; // css size, pixel ratio, world scale
function resize() {
  DPR = clamp(window.devicePixelRatio || 1, 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  SC = clamp(Math.min(W, H) / 720, 0.62, 1.3);
}
window.addEventListener('resize', resize);
resize();

// ---------------- audio (synthesized, no assets) ----------------
const AudioSys = {
  ctx: null, master: null, musicGain: null, sfxGain: null,
  musicTimer: null, step: 0, nextNote: 0,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = Save.data.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.gain.value = 0.5; this.sfxGain.connect(this.master);
    this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.16; this.musicGain.connect(this.master);
    this.startMusic();
  },
  setMuted(m) { if (this.master) this.master.gain.value = m ? 0 : 0.9; },
  tone(freq, dur, type, vol, slideTo, dest) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type || 'square'; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    g.gain.setValueAtTime(vol || 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(dest || this.sfxGain);
    o.start(t); o.stop(t + dur + 0.02);
  },
  noise(dur, vol, freq, q, type) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = type || 'lowpass'; f.frequency.value = freq || 1200; f.Q.value = q || 0.8;
    const g = this.ctx.createGain(); g.gain.value = vol || 0.3;
    src.connect(f); f.connect(g); g.connect(this.sfxGain);
    src.start(t);
  },
  // throttled one-shots
  _last: {},
  play(name, fn) {
    const now = performance.now();
    const gap = { shoot: 45, hit: 50, pickup: 30, tesla: 90 }[name] || 0;
    if (gap && this._last[name] && now - this._last[name] < gap) return;
    this._last[name] = now;
    fn();
  },
  shoot() { this.play('shoot', () => this.tone(rand(700, 900), 0.07, 'square', 0.06, 220)); },
  hit() { this.play('hit', () => this.noise(0.04, 0.08, 2400, 1, 'highpass')); },
  explosion(big) { this.noise(big ? 0.5 : 0.22, big ? 0.5 : 0.28, big ? 700 : 1000, 0.6); this.tone(big ? 160 : 200, big ? 0.4 : 0.18, 'sine', 0.35, 40); },
  pickup(n) { this.play('pickup', () => this.tone(520 + Math.min(n, 24) * 28, 0.08, 'sine', 0.12, 900 + Math.min(n, 24) * 30)); },
  coin() { this.tone(1320, 0.06, 'triangle', 0.1, 1760); },
  levelup() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.16, 'triangle', 0.16), i * 70)); },
  hurt() { this.tone(220, 0.18, 'sawtooth', 0.22, 60); this.noise(0.12, 0.2, 900, 0.7); },
  dash() { this.noise(0.14, 0.16, 1800, 2, 'bandpass'); },
  tesla() { this.play('tesla', () => this.noise(0.09, 0.14, 4000, 3, 'highpass')); },
  nova() { this.tone(90, 0.3, 'sine', 0.4, 35); this.noise(0.25, 0.25, 600, 0.5); },
  bossAlarm() { for (let i = 0; i < 3; i++) setTimeout(() => { this.tone(440, 0.18, 'square', 0.16); setTimeout(() => this.tone(330, 0.18, 'square', 0.16), 200); }, i * 450); },
  ui() { this.tone(880, 0.05, 'triangle', 0.1, 660); },
  // --- procedural music: A-minor bass + arp, 112 BPM ---
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    const bass = [55, 55, 65.4, 55, 55, 82.4, 73.4, 49];           // A1 A1 C2 A1 A1 E2 D2 G1
    const arp = [220, 261.6, 329.6, 440, 329.6, 261.6, 220, 196];  // Am arpeggio
    const spb = 60 / 112 / 2; // 8th notes
    this.nextNote = this.ctx.currentTime + 0.1;
    this.musicTimer = setInterval(() => {
      if (!this.ctx) return;
      while (this.nextNote < this.ctx.currentTime + 0.25) {
        const s = this.step % 16;
        const t = this.nextNote;
        // bass on quarters
        if (s % 2 === 0) {
          const o = this.ctx.createOscillator(), g = this.ctx.createGain();
          o.type = 'sawtooth'; o.frequency.value = bass[(s / 2) % 8];
          const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320;
          g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.01, t + spb * 1.8);
          o.connect(f); f.connect(g); g.connect(this.musicGain); o.start(t); o.stop(t + spb * 2);
        }
        // arp on 8ths
        const o2 = this.ctx.createOscillator(), g2 = this.ctx.createGain();
        o2.type = 'triangle'; o2.frequency.value = arp[s % 8] * ((s >= 8) ? 2 : 1);
        g2.gain.setValueAtTime(0.16, t); g2.gain.exponentialRampToValueAtTime(0.01, t + spb);
        o2.connect(g2); g2.connect(this.musicGain); o2.start(t); o2.stop(t + spb);
        // hat
        if (s % 2 === 1) {
          const len = Math.floor(this.ctx.sampleRate * 0.03);
          const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
          const d = buf.getChannelData(0);
          for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
          const src = this.ctx.createBufferSource(); src.buffer = buf;
          const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
          const g = this.ctx.createGain(); g.gain.value = 0.12;
          src.connect(f); f.connect(g); g.connect(this.musicGain); src.start(t);
        }
        this.nextNote += spb; this.step++;
      }
    }, 90);
  }
};

// ---------------- input ----------------
const Input = {
  move: { active: false, id: -1, ox: 0, oy: 0, dx: 0, dy: 0 },
  aim: { active: false, id: -1, ox: 0, oy: 0, dx: 0, dy: 0 },
  keys: {}, mouseDown: false, mouseX: 0, mouseY: 0, mouseSeen: 0,
  dashBtn: { x: 0, y: 0, r: 34 },
  dashQueued: false,
};
function dashBtnPos() { Input.dashBtn.x = W - 66; Input.dashBtn.y = H - 66; }
dashBtnPos();
window.addEventListener('resize', dashBtnPos);

canvas.addEventListener('touchstart', e => {
  e.preventDefault();
  AudioSys.init();
  for (const t of e.changedTouches) {
    const x = t.clientX, y = t.clientY;
    if (hyp(x - Input.dashBtn.x, y - Input.dashBtn.y) < Input.dashBtn.r + 14) { Input.dashQueued = true; continue; }
    if (x < W * 0.48 && !Input.move.active) { Input.move.active = true; Input.move.id = t.identifier; Input.move.ox = x; Input.move.oy = y; Input.move.dx = 0; Input.move.dy = 0; Input.move.lastTap = performance.now(); }
    else if (!Input.aim.active) { Input.aim.active = true; Input.aim.id = t.identifier; Input.aim.ox = x; Input.aim.oy = y; Input.aim.dx = 0; Input.aim.dy = 0; }
  }
}, { passive: false });
canvas.addEventListener('touchmove', e => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (Input.move.active && t.identifier === Input.move.id) { Input.move.dx = t.clientX - Input.move.ox; Input.move.dy = t.clientY - Input.move.oy; }
    if (Input.aim.active && t.identifier === Input.aim.id) { Input.aim.dx = t.clientX - Input.aim.ox; Input.aim.dy = t.clientY - Input.aim.oy; }
  }
}, { passive: false });
function touchEnd(e) {
  for (const t of e.changedTouches) {
    if (Input.move.active && t.identifier === Input.move.id) { Input.move.active = false; Input.move.dx = 0; Input.move.dy = 0; }
    if (Input.aim.active && t.identifier === Input.aim.id) { Input.aim.active = false; Input.aim.dx = 0; Input.aim.dy = 0; }
  }
}
canvas.addEventListener('touchend', touchEnd);
canvas.addEventListener('touchcancel', touchEnd);
canvas.addEventListener('mousedown', e => { AudioSys.init(); Input.mouseDown = true; Input.mouseX = e.clientX; Input.mouseY = e.clientY; Input.mouseSeen = performance.now(); });
window.addEventListener('mouseup', () => Input.mouseDown = false);
window.addEventListener('mousemove', e => { Input.mouseX = e.clientX; Input.mouseY = e.clientY; Input.mouseSeen = performance.now(); });
window.addEventListener('keydown', e => {
  Input.keys[e.code] = true;
  if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') { Input.dashQueued = true; e.preventDefault(); }
  if (e.code === 'Escape' || e.code === 'KeyP') togglePause();
  if (e.code === 'Enter' && G.state === 'menu') startRun();
});
window.addEventListener('keyup', e => Input.keys[e.code] = false);
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());

function stickVec(s) {
  const d = hyp(s.dx, s.dy);
  if (d < 8) return { x: 0, y: 0, mag: 0 };
  const m = clamp(d / 55, 0, 1);
  return { x: s.dx / d * m, y: s.dy / d * m, mag: m };
}

// ---------------- data: weapons / passives / enemies / shop ----------------
const ICONS = {
  pulse: '<svg viewBox="0 0 24 24" fill="none" stroke="#22d3ee" stroke-width="2"><path d="M13 2 L4 14 h6 L9 22 L20 9 h-6 z" fill="#22d3ee" fill-opacity=".25"/></svg>',
  spread: '<svg viewBox="0 0 24 24" fill="none" stroke="#fb923c" stroke-width="2"><path d="M4 20 L20 4 M4 12 L20 12 M4 4 L20 20"/></svg>',
  rail: '<svg viewBox="0 0 24 24" fill="none" stroke="#a78bfa" stroke-width="2"><path d="M2 12 H22 M14 6 L22 12 L14 18"/></svg>',
  seeker: '<svg viewBox="0 0 24 24" fill="none" stroke="#f472b6" stroke-width="2"><path d="M12 2 L15 10 L12 22 L9 10 Z" fill="#f472b6" fill-opacity=".25"/><path d="M9 10 L5 14 M15 10 L19 14"/></svg>',
  orbital: '<svg viewBox="0 0 24 24" fill="none" stroke="#34d399" stroke-width="2"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="4" r="2" fill="#34d399"/><circle cx="12" cy="20" r="2" fill="#34d399"/></svg>',
  tesla: '<svg viewBox="0 0 24 24" fill="none" stroke="#facc15" stroke-width="2"><path d="M13 2 L5 13 h5 L10 22 L19 10 h-5 z" fill="#facc15" fill-opacity=".25"/></svg>',
  nova: '<svg viewBox="0 0 24 24" fill="none" stroke="#f87171" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2 v4 M12 18 v4 M2 12 h4 M18 12 h4 M5 5 l3 3 M16 16 l3 3 M19 5 l-3 3 M8 16 l-3 3"/></svg>',
  thrusters: '<svg viewBox="0 0 24 24" fill="none" stroke="#22d3ee" stroke-width="2"><path d="M6 4 L12 10 L18 4 M6 11 L12 17 L18 11 M6 18 L12 24 L18 18" transform="translate(0,-2)"/></svg>',
  plating: '<svg viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="2"><path d="M12 2 L20 6 V12 C20 17 16 20 12 22 C8 20 4 17 4 12 V6 Z"/></svg>',
  tractor: '<svg viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="2"><path d="M6 3 v8 a6 6 0 0 0 12 0 V3 M6 3 h4 M14 3 h4"/></svg>',
  overclock: '<svg viewBox="0 0 24 24" fill="none" stroke="#fb923c" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7 v5 l4 3"/></svg>',
  deadeye: '<svg viewBox="0 0 24 24" fill="none" stroke="#facc15" stroke-width="2"><circle cx="12" cy="12" r="8"/><path d="M12 2 v5 M12 17 v5 M2 12 h5 M17 12 h5"/><circle cx="12" cy="12" r="1.5" fill="#facc15"/></svg>',
  armor: '<svg viewBox="0 0 24 24" fill="none" stroke="#94a3b8" stroke-width="2"><path d="M12 2 L21 7 V17 L12 22 L3 17 V7 Z"/></svg>',
  xpamp: '<svg viewBox="0 0 24 24" fill="none" stroke="#4ade80" stroke-width="2"><path d="M12 2 L20 9 L12 22 L4 9 Z"/><path d="M4 9 H20"/></svg>',
  dashcap: '<svg viewBox="0 0 24 24" fill="none" stroke="#22d3ee" stroke-width="2"><path d="M4 5 L11 12 L4 19 M11 5 L18 12 L11 19"/></svg>',
  heart: '<svg viewBox="0 0 24 24" fill="none" stroke="#f43f5e" stroke-width="2"><path d="M12 21 C5 15 3 11 3 8 a5 5 0 0 1 9-3 a5 5 0 0 1 9 3 c0 3-2 7-9 13z" fill="#f43f5e" fill-opacity=".3"/></svg>',
  coin: '<svg viewBox="0 0 24 24" fill="none" stroke="#fbbf24" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7 v10 M9.5 9.5 h5 M9.5 14.5 h5"/></svg>'
};

const WEAPONS = {
  pulse:   { name: 'Pulse Blaster', color: '#22d3ee', max: 5, desc: l => `Rapid bolts. DMG ${10 + l * 3}, rate up${l >= 3 ? ', +1 bolt' : ''}${l >= 5 ? ', +1 bolt' : ''}` },
  spread:  { name: 'Spread Cannon', color: '#fb923c', max: 5, desc: l => `Shotgun cone. ${5 + l} pellets, DMG ${6 + l * 2}` },
  rail:    { name: 'Rail Lance', color: '#a78bfa', max: 5, desc: l => `Piercing lance. DMG ${45 + l * 22}, huge width` },
  seeker:  { name: 'Seeker Missiles', color: '#f472b6', max: 5, desc: l => `Homing missiles. ${1 + Math.floor(l / 2)} at once, splash DMG ${14 + l * 5}` },
  orbital: { name: 'Orbital Blades', color: '#34d399', max: 5, desc: l => `${2 + l} blades orbit you. DMG ${12 + l * 4}` },
  tesla:   { name: 'Tesla Arc', color: '#facc15', max: 5, desc: l => `Chain lightning. ${3 + l} chains, DMG ${16 + l * 6}` },
  nova:    { name: 'Nova Pulse', color: '#f87171', max: 5, desc: l => `Radial shockwave. DMG ${18 + l * 8}, knockback` },
};
const PASSIVES = {
  thrusters: { name: 'Ion Thrusters', color: '#22d3ee', max: 5, desc: l => `+${l * 6}% move speed` },
  plating:   { name: 'Nano Plating', color: '#4ade80', max: 5, desc: l => `+${l * 20} max HP, +${(l * 0.4).toFixed(1)} HP/s regen` },
  tractor:   { name: 'Tractor Field', color: '#4ade80', max: 5, desc: l => `+${l * 25}% pickup radius` },
  overclock: { name: 'Overclock', color: '#fb923c', max: 5, desc: l => `+${l * 8}% fire rate (all weapons)` },
  deadeye:   { name: 'Deadeye', color: '#facc15', max: 5, desc: l => `+${l * 4}% crit chance, crits deal +${l * 15}%` },
  armor:     { name: 'Ablative Armor', color: '#94a3b8', max: 5, desc: l => `Block ${l * 2} damage per hit` },
  xpamp:     { name: 'XP Amplifier', color: '#4ade80', max: 5, desc: l => `+${l * 10}% XP gained` },
  dashcap:   { name: 'Dash Capacitor', color: '#22d3ee', max: 5, desc: l => `Dash recharges ${l * 12}% faster` },
};

const ENEMIES = {
  chaser:   { hp: 14, spd: 96, r: 13, dmg: 10, xp: 1, color: '#f43f5e', unlock: 0 },
  speeder:  { hp: 7, spd: 178, r: 9, dmg: 8, xp: 1, color: '#fb7185', unlock: 25 },
  tank:     { hp: 110, spd: 54, r: 24, dmg: 22, xp: 5, color: '#fb923c', unlock: 45 },
  splitter: { hp: 26, spd: 82, r: 16, dmg: 10, xp: 2, color: '#c084fc', unlock: 65 },
  mini:     { hp: 6, spd: 150, r: 8, dmg: 6, xp: 1, color: '#e9d5ff', unlock: 9999 },
  shooter:  { hp: 24, spd: 88, r: 13, dmg: 10, xp: 3, color: '#a78bfa', unlock: 95 },
  dasher:   { hp: 22, spd: 112, r: 12, dmg: 14, xp: 3, color: '#facc15', unlock: 130 },
  boss:     { hp: 520, spd: 68, r: 38, dmg: 30, xp: 60, color: '#e879f9', unlock: 120 },
};
const SPAWN_TABLE = [
  ['chaser', 100], ['speeder', 55], ['tank', 26], ['splitter', 34], ['shooter', 30], ['dasher', 28]
];

const SHOP = [
  { id: 'hull', name: 'Hull Plating', icon: 'plating', desc: '+12 max HP per level', costs: [40, 90, 180, 360, 720] },
  { id: 'calib', name: 'Weapon Calibration', icon: 'pulse', desc: '+5% damage per level', costs: [50, 110, 220, 440, 880] },
  { id: 'servo', name: 'Servo Motors', icon: 'thrusters', desc: '+3% move speed per level', costs: [40, 90, 180, 360, 720] },
  { id: 'tractor', name: 'Tractor Array', icon: 'tractor', desc: '+12% pickup radius per level', costs: [40, 90, 180, 360, 720] },
  { id: 'core', name: 'XP Core', icon: 'xpamp', desc: '+5% XP per level', costs: [60, 130, 260, 520, 1040] },
  { id: 'greed', name: 'Greed Protocol', icon: 'coin', desc: '+10% coins per level', costs: [50, 110, 220, 440, 880] },
];

// ---------------- glow sprites (pre-rendered, cheap) ----------------
const glowCache = {};
function glowSprite(color) {
  if (glowCache[color]) return glowCache[color];
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.25, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  glowCache[color] = c;
  return c;
}
function drawGlow(x, y, size, color, alpha) {
  ctx.globalAlpha = alpha == null ? 1 : alpha;
  ctx.drawImage(glowSprite(color), x - size / 2, y - size / 2, size, size);
  ctx.globalAlpha = 1;
}

// ---------------- game state ----------------
const G = {
  state: 'menu', // menu | playing | levelup | paused | dying | gameover
  time: 0, kills: 0, coins: 0, score: 0,
  combo: 0, comboT: 0, comboMult: 1,
  level: 1, xp: 0, xpNext: 8,
  camX: 0, camY: 0, shake: 0, timeScale: 1, slowmo: 0,
  spawnT: 0, nextBoss: 120, bossCount: 0, boss: null,
  enemies: [], bullets: [], ebullets: [], pickups: [], parts: [], texts: [], arcs: [], rings: [],
  player: null, runCoins: 0, pickupStreak: 0, hintT: 0, dieT: 0,
};

function metaLvl(id) { return Save.data.shop[id] || 0; }
function xpForLevel(l) { return Math.floor(5 + l * 3 + Math.pow(l, 1.6)); }

function newPlayer() {
  const m = {
    maxHp: 100 + metaLvl('hull') * 12,
    dmgMult: 1 + metaLvl('calib') * 0.05,
    spdMult: 1 + metaLvl('servo') * 0.03,
    magMult: 1 + metaLvl('tractor') * 0.12,
    xpMult: 1 + metaLvl('core') * 0.05,
    coinMult: 1 + metaLvl('greed') * 0.10,
  };
  return {
    x: 0, y: 0, vx: 0, vy: 0, r: 14 * SC, hp: m.maxHp, maxHp: m.maxHp,
    spd: 245 * SC, aim: -Math.PI / 2, face: -Math.PI / 2,
    iframes: 0, dashCd: 0, dashT: 0, dashDx: 0, dashDy: 0, trail: [],
    weapons: [{ id: 'pulse', lvl: 1, cd: 0 }],
    passives: {},
    fireRateMult: 1, critCh: 0.05, critDmg: 1.5, armor: 0, regen: 0, magnet: 95 * SC,
    meta: m, runXpMult: 1,
  };
}
function passiveLvl(id) { return G.player.passives[id] || 0; }
function recalcStats() {
  const P = G.player, m = P.meta;
  P.spd = 245 * SC * m.spdMult * (1 + passiveLvl('thrusters') * 0.06);
  P.magnet = 95 * SC * m.magMult * (1 + passiveLvl('tractor') * 0.25);
  P.fireRateMult = 1 + passiveLvl('overclock') * 0.08;
  P.critCh = 0.05 + passiveLvl('deadeye') * 0.04;
  P.critDmg = 1.5 + passiveLvl('deadeye') * 0.15;
  P.armor = passiveLvl('armor') * 2;
  P.regen = passiveLvl('plating') * 0.4;
  const newMax = m.maxHp + passiveLvl('plating') * 20;
  if (newMax > P.maxHp) P.hp += newMax - P.maxHp;
  P.maxHp = newMax;
}

function resetRun() {
  G.time = 0; G.kills = 0; G.coins = 0; G.score = 0;
  G.combo = 0; G.comboT = 0; G.comboMult = 1;
  G.level = 1; G.xp = 0; G.xpNext = xpForLevel(1);
  G.camX = 0; G.camY = 0; G.shake = 0; G.timeScale = 1; G.slowmo = 0;
  G.spawnT = 1.2; G.nextBoss = 120; G.bossCount = 0; G.boss = null;
  G.enemies.length = 0; G.bullets.length = 0; G.ebullets.length = 0;
  G.pickups.length = 0; G.parts.length = 0; G.texts.length = 0; G.arcs.length = 0; G.rings.length = 0;
  G.player = newPlayer();
  G.runCoins = 0; G.pickupStreak = 0; G.hintT = Save.data.seenHint ? 0 : 9; G.dieT = 0;
  buildLoadout();
}

// ---------------- difficulty ----------------
function diff() {
  const t = G.time;
  return {
    hpMul: 1 + (t / 60) * 0.38 + Math.pow(t / 60, 1.5) * 0.06,
    spdMul: 1 + Math.min(0.45, t / 600),
    spawnInt: Math.max(0.32, 2.1 - t * 0.011),
    batch: 1 + Math.floor(t / 70),
    eliteCh: Math.min(0.13, 0.015 + t * 0.00035),
    dmgMul: 1 + Math.min(0.8, t / 500),
  };
}

// ---------------- spawning ----------------
function spawnPos(minDist) {
  const a = rand(0, TAU);
  const d = Math.max(minDist || 0, hyp(W, H) / 2 / SC + 70);
  return { x: G.player.x + Math.cos(a) * d, y: G.player.y + Math.sin(a) * d };
}
function spawnEnemy(type, x, y, elite, hpMulExtra) {
  const def = ENEMIES[type];
  const d = diff();
  const p = (x != null) ? { x, y } : spawnPos();
  const e = {
    type, x: p.x, y: p.y, vx: 0, vy: 0,
    r: def.r * SC * (elite ? 1.55 : 1),
    hp: def.hp * d.hpMul * (elite ? 7 : 1) * (hpMulExtra || 1),
    maxHp: def.hp * d.hpMul * (elite ? 7 : 1) * (hpMulExtra || 1),
    spd: def.spd * SC * d.spdMul * rand(0.9, 1.1) * (elite ? 0.92 : 1),
    dmg: def.dmg * d.dmgMul, xp: def.xp * (elite ? 6 : 1),
    color: elite ? '#f0abfc' : def.color, elite: !!elite, boss: type === 'boss',
    flash: 0, orbCd: 0, t: rand(0, 10), state: 0, stateT: rand(0.5, 1.5),
    fireT: rand(1, 2.5), kx: 0, ky: 0, seed: rand(0, TAU),
  };
  G.enemies.push(e);
  return e;
}
function spawnBoss() {
  const idx = G.bossCount;
  const hpMul = 1 + idx * 0.9;
  const b = spawnEnemy('boss', null, null, false, hpMul);
  b.r = 40 * SC;
  b.name = idx === 0 ? 'VOID REAPER' : 'VOID REAPER MK-' + (idx + 1);
  G.boss = b; G.bossCount++;
  bossName.textContent = b.name;
  bossWrap.classList.add('on');
  toast(b.name, '#f0abfc');
  AudioSys.bossAlarm();
  G.shake = Math.max(G.shake, 10);
}
function pickSpawnType() {
  const avail = SPAWN_TABLE.filter(([t]) => G.time >= ENEMIES[t].unlock);
  let total = 0; for (const [, w] of avail) total += w;
  let r = rand(0, total);
  for (const [t, w] of avail) { r -= w; if (r <= 0) return t; }
  return 'chaser';
}

// ---------------- fx helpers ----------------
function burst(x, y, color, n, spd, size, life) {
  for (let i = 0; i < n; i++) {
    if (G.parts.length > 420) return;
    const a = rand(0, TAU), s = rand(spd * 0.3, spd);
    G.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(life * 0.5, life), maxLife: life, size: rand(size * 0.5, size), color, drag: 3 });
  }
}
function addText(x, y, txt, color, size) {
  if (G.texts.length > 60) G.texts.shift();
  G.texts.push({ x: x + rand(-6, 6), y, vy: -46 * SC, life: 0.8, txt, color, size: size || 13 * SC });
}
function addRing(x, y, r, color, life) { G.rings.push({ x, y, r, maxR: r, life, maxLife: life, color }); }
function shake(m) { G.shake = Math.max(G.shake, m); }

// ---------------- combat ----------------
function damageEnemy(e, dmg, kx, ky, silent) {
  if (e.hp <= 0) return;
  const P = G.player;
  const crit = Math.random() < P.critCh;
  const final = dmg * P.meta.dmgMult * (crit ? P.critDmg : 1);
  e.hp -= final;
  e.flash = 0.09;
  e.kx += (kx || 0); e.ky += (ky || 0);
  if (!silent) {
    addText(e.x, e.y - e.r - 4, Math.round(final) + '', crit ? '#facc15' : '#e2e8f0', crit ? 17 * SC : 12 * SC);
    AudioSys.hit();
  }
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  const P = G.player;
  G.kills++;
  G.combo++; G.comboT = 3;
  G.comboMult = Math.min(5, 1 + G.combo * 0.03);
  G.score += Math.round(10 * G.comboMult);
  burst(e.x, e.y, e.color, e.boss ? 60 : e.elite ? 26 : 10, e.boss ? 420 * SC : 240 * SC, e.boss ? 7 * SC : 4.5 * SC, 0.6);
  AudioSys.explosion(e.boss || e.elite);
  if (e.boss || e.elite) { shake(e.boss ? 16 : 8); addRing(e.x, e.y, e.r * 4, e.color, 0.5); }
  // drops
  const xpN = e.xp;
  for (let i = 0; i < xpN; i++) {
    const a = rand(0, TAU), s = rand(20, 90) * SC;
    G.pickups.push({ kind: 'xp', x: e.x, y: e.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, v: 1, r: 5 * SC, t: rand(0, TAU) });
  }
  const coinCh = e.boss ? 1 : e.elite ? 1 : 0.22;
  if (Math.random() < coinCh) {
    const v = e.boss ? randi(35, 55) : e.elite ? randi(8, 15) : randi(1, 3);
    G.pickups.push({ kind: 'coin', x: e.x, y: e.y, vx: rand(-40, 40) * SC, vy: rand(-40, 40) * SC, v, r: 6 * SC, t: rand(0, TAU) });
  }
  if (e.elite && Math.random() < 0.5) G.pickups.push({ kind: 'heart', x: e.x, y: e.y, vx: 0, vy: 0, v: 30, r: 9 * SC, t: 0 });
  if (e.boss && Math.random() < 0.6) G.pickups.push({ kind: 'magnet', x: e.x, y: e.y, vx: 0, vy: 0, v: 0, r: 9 * SC, t: 0 });
  if (e.type === 'splitter') {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + rand(0, 0.5);
      spawnEnemy('mini', e.x + Math.cos(a) * 14 * SC, e.y + Math.sin(a) * 14 * SC);
    }
  }
  if (e.boss) {
    G.boss = null; bossWrap.classList.remove('on');
    G.slowmo = 0.9; shake(20);
    toast('REAPER DOWN', '#4ade80');
    flashEl.style.transition = 'none'; flashEl.style.opacity = 0.5;
    requestAnimationFrame(() => { flashEl.style.transition = 'opacity .5s'; flashEl.style.opacity = 0; });
  }
}
function hurtPlayer(dmg, sx, sy) {
  const P = G.player;
  if (P.iframes > 0 || P.dashT > 0 || G.state !== 'playing') return;
  const final = Math.max(1, dmg - P.armor);
  P.hp -= final;
  P.iframes = 0.7;
  shake(9);
  AudioSys.hurt();
  dmgVin.style.transition = 'none'; dmgVin.style.opacity = 0.9;
  requestAnimationFrame(() => { dmgVin.style.transition = 'opacity .6s'; dmgVin.style.opacity = P.hp < P.maxHp * 0.3 ? 0.45 : 0; });
  if (sx != null) {
    const a = Math.atan2(P.y - sy, P.x - sx);
    P.vx += Math.cos(a) * 180 * SC; P.vy += Math.sin(a) * 180 * SC;
  }
  burst(P.x, P.y, '#f43f5e', 10, 200 * SC, 4 * SC, 0.4);
  if (P.hp <= 0) { P.hp = 0; startDying(); }
}
function startDying() {
  G.state = 'dying'; G.dieT = 1.1; G.slowmo = 1.4;
  burst(G.player.x, G.player.y, '#22d3ee', 70, 460 * SC, 6 * SC, 1.1);
  addRing(G.player.x, G.player.y, 160 * SC, '#22d3ee', 0.8);
  AudioSys.explosion(true);
  shake(18);
}

// ---------------- weapons ----------------
function nearestEnemy(x, y, maxD) {
  let best = null, bd = maxD * maxD;
  for (const e of G.enemies) {
    const dx = e.x - x, dy = e.y - y, d = dx * dx + dy * dy;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}
function fireBullet(x, y, ang, spd, dmg, r, opts) {
  opts = opts || {};
  G.bullets.push({
    x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
    r, dmg, pierce: opts.pierce || 0, life: opts.life || 1.4,
    kind: opts.kind || 'bolt', homing: opts.homing || 0, aoe: opts.aoe || 0,
    color: opts.color || '#22d3ee', hitSet: opts.pierce > 0 ? new Set() : null, target: null,
  });
}
function explodeAt(x, y, r, dmg, color) {
  addRing(x, y, r, color, 0.3);
  burst(x, y, color, 10, 260 * SC, 4 * SC, 0.35);
  for (const e of G.enemies) {
    if (hyp(e.x - x, e.y - y) < r + e.r) {
      const a = Math.atan2(e.y - y, e.x - x);
      damageEnemy(e, dmg, Math.cos(a) * 160 * SC, Math.sin(a) * 160 * SC);
    }
  }
  AudioSys.explosion(false);
}
function fireWeapon(w, aimAng) {
  const P = G.player, l = w.lvl;
  const px = P.x + Math.cos(aimAng) * P.r, py = P.y + Math.sin(aimAng) * P.r;
  switch (w.id) {
    case 'pulse': {
      const n = 1 + (l >= 3 ? 1 : 0) + (l >= 5 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const off = (i - (n - 1) / 2) * 0.09;
        fireBullet(px, py, aimAng + off + rand(-0.015, 0.015), 560 * SC, 10 + l * 3, 4 * SC, { color: '#22d3ee' });
      }
      AudioSys.shoot();
      break;
    }
    case 'spread': {
      const n = 5 + l;
      for (let i = 0; i < n; i++) {
        const a = aimAng + (i / (n - 1) - 0.5) * 0.55 + rand(-0.02, 0.02);
        fireBullet(px, py, a, rand(430, 540) * SC, 6 + l * 2, 3.5 * SC, { color: '#fb923c', life: 0.55 });
      }
      AudioSys.shoot();
      break;
    }
    case 'rail': {
      fireBullet(px, py, aimAng, 980 * SC, 45 + l * 22, (5 + l) * SC, { pierce: 999, color: '#a78bfa', life: 1.1, kind: 'rail' });
      AudioSys.shoot();
      break;
    }
    case 'seeker': {
      const n = 1 + Math.floor(l / 2);
      for (let i = 0; i < n; i++) {
        fireBullet(px, py, aimAng + (i - (n - 1) / 2) * 0.35, 380 * SC, 14 + l * 5, 5 * SC, { homing: 5.5, aoe: 62 * SC, color: '#f472b6', life: 2.2, kind: 'missile' });
      }
      AudioSys.shoot();
      break;
    }
    case 'tesla': {
      const range = 280 * SC, chains = 3 + l;
      let from = { x: P.x, y: P.y }, hit = new Set(), dmg = 16 + l * 6;
      const pts = [{ x: P.x, y: P.y }];
      for (let c = 0; c < chains; c++) {
        let best = null, bd = range * range;
        for (const e of G.enemies) {
          if (hit.has(e)) continue;
          const d = (e.x - from.x) ** 2 + (e.y - from.y) ** 2;
          if (d < bd) { bd = d; best = e; }
        }
        if (!best) break;
        hit.add(best); pts.push({ x: best.x, y: best.y });
        damageEnemy(best, dmg, 0, 0);
        from = best; dmg *= 0.75;
      }
      if (pts.length > 1) {
        G.arcs.push({ pts, life: 0.16, maxLife: 0.16 });
        AudioSys.tesla();
      }
      break;
    }
    case 'nova': {
      const r = (130 + l * 18) * SC;
      addRing(P.x, P.y, r, '#f87171', 0.35);
      for (const e of G.enemies) {
        if (hyp(e.x - P.x, e.y - P.y) < r + e.r) {
          const a = Math.atan2(e.y - P.y, e.x - P.x);
          damageEnemy(e, 18 + l * 8, Math.cos(a) * 340 * SC, Math.sin(a) * 340 * SC);
        }
      }
      AudioSys.nova();
      break;
    }
  }
}
const WEAPON_CD = { pulse: 0.30, spread: 0.85, rail: 1.35, seeker: 1.15, tesla: 1.0, nova: 1.9 };
function updateWeapons(dt) {
  const P = G.player;
  // orbital blades (continuous)
  const orb = P.weapons.find(w => w.id === 'orbital');
  if (orb) {
    const l = orb.lvl, n = 2 + l, rad = (64 + l * 6) * SC;
    P.orbAng = (P.orbAng || 0) + dt * 2.6;
    for (let i = 0; i < n; i++) {
      const a = P.orbAng + (i / n) * TAU;
      const bx = P.x + Math.cos(a) * rad, by = P.y + Math.sin(a) * rad;
      for (const e of G.enemies) {
        if (e.orbCd > 0) continue;
        if (hyp(e.x - bx, e.y - by) < e.r + 13 * SC) {
          e.orbCd = 0.32;
          damageEnemy(e, 12 + l * 4, Math.cos(a) * 120 * SC, Math.sin(a) * 120 * SC);
        }
      }
    }
  }
  // aim determination
  let aimAng = P.aim, firing = false;
  const av = stickVec(Input.aim);
  if (Input.aim.active && av.mag > 0.25) { aimAng = Math.atan2(av.y, av.x); firing = true; }
  else if (Input.mouseDown && performance.now() - Input.mouseSeen < 4000) {
    const wx = G.camX + (Input.mouseX - W / 2) / SC, wy = G.camY + (Input.mouseY - H / 2) / SC;
    aimAng = Math.atan2(wy - P.y, wx - P.x); firing = true;
  } else {
    const ne = nearestEnemy(P.x, P.y, 900 * SC);
    if (ne) { aimAng = Math.atan2(ne.y - P.y, ne.x - P.x); firing = true; }
  }
  P.aim = aimAng;
  if (!firing) return;
  for (const w of P.weapons) {
    if (w.id === 'orbital') continue;
    w.cd -= dt;
    if (w.cd <= 0) {
      fireWeapon(w, aimAng);
      w.cd = WEAPON_CD[w.id] / P.fireRateMult;
    }
  }
}

// ---------------- player update ----------------
function updatePlayer(dt) {
  const P = G.player;
  P.iframes = Math.max(0, P.iframes - dt);
  P.dashCd = Math.max(0, P.dashCd - dt);
  if (P.regen > 0) P.hp = Math.min(P.maxHp, P.hp + P.regen * dt);

  const mv = stickVec(Input.move);
  let mx = mv.x, my = mv.y;
  if (!Input.move.active) {
    if (Input.keys['KeyA'] || Input.keys['ArrowLeft']) mx -= 1;
    if (Input.keys['KeyD'] || Input.keys['ArrowRight']) mx += 1;
    if (Input.keys['KeyW'] || Input.keys['ArrowUp']) my -= 1;
    if (Input.keys['KeyS'] || Input.keys['ArrowDown']) my += 1;
    const m = hyp(mx, my); if (m > 1) { mx /= m; my /= m; }
  }
  const moving = hyp(mx, my) > 0.05;

  // dash
  if (Input.dashQueued) {
    Input.dashQueued = false;
    if (P.dashCd <= 0 && P.dashT <= 0) {
      let dx = mx, dy = my;
      if (!moving) { dx = Math.cos(P.aim); dy = Math.sin(P.aim); }
      const m = hyp(dx, dy) || 1;
      P.dashDx = dx / m; P.dashDy = dy / m;
      P.dashT = 0.16;
      P.dashCd = 2.2 / (1 + passiveLvl('dashcap') * 0.12);
      AudioSys.dash();
    }
  }
  if (P.dashT > 0) {
    P.dashT -= dt;
    P.vx = P.dashDx * 1150 * SC; P.vy = P.dashDy * 1150 * SC;
    P.trail.push({ x: P.x, y: P.y, life: 0.25 });
    if (P.dashT <= 0) { P.vx *= 0.25; P.vy *= 0.25; }
  } else {
    const accel = 2600 * SC;
    P.vx = lerp(P.vx, mx * P.spd, clamp(accel * dt / P.spd, 0, 1));
    P.vy = lerp(P.vy, my * P.spd, clamp(accel * dt / P.spd, 0, 1));
  }
  P.x += P.vx * dt; P.y += P.vy * dt;
  if (moving) P.face = Math.atan2(my, mx);
  else if (Input.aim.active) P.face = P.aim;
  // engine trail
  if (moving && Math.random() < 0.5) {
    G.parts.push({ x: P.x - Math.cos(P.face) * P.r, y: P.y - Math.sin(P.face) * P.r, vx: -P.vx * 0.2 + rand(-20, 20) * SC, vy: -P.vy * 0.2 + rand(-20, 20) * SC, life: 0.3, maxLife: 0.3, size: 3 * SC, color: '#22d3ee', drag: 2 });
  }
  for (let i = P.trail.length - 1; i >= 0; i--) { P.trail[i].life -= dt; if (P.trail[i].life <= 0) P.trail.splice(i, 1); }
  // contact damage
  for (const e of G.enemies) {
    if (hyp(e.x - P.x, e.y - P.y) < e.r + P.r - 2) hurtPlayer(e.dmg, e.x, e.y);
  }
}

// ---------------- enemies update ----------------
function updateEnemies(dt) {
  const P = G.player;
  for (let i = G.enemies.length - 1; i >= 0; i--) {
    const e = G.enemies[i];
    if (e.hp <= 0) { G.enemies.splice(i, 1); continue; }
    e.t += dt; e.flash = Math.max(0, e.flash - dt); e.orbCd = Math.max(0, e.orbCd - dt);
    const dx = P.x - e.x, dy = P.y - e.y, dist = hyp(dx, dy) || 1;
    const ux = dx / dist, uy = dy / dist;
    let ax = 0, ay = 0;

    if (e.boss) {
      // --- boss AI: cycle attacks ---
      e.stateT -= dt;
      const phase = e.hp / e.maxHp;
      if (e.state === 0) { // drift toward player
        ax = ux * e.spd; ay = uy * e.spd;
        if (e.stateT <= 0) {
          e.state = choice([1, 2, 3]);
          e.stateT = e.state === 3 ? 0.55 : 0.9;
          if (e.state === 3) { e.chargeA = Math.atan2(dy, dx); AudioSys.tone(180, 0.4, 'sawtooth', 0.15, 60); }
        }
      } else if (e.state === 1) { // radial burst
        ax = ux * e.spd * 0.4; ay = uy * e.spd * 0.4;
        if (e.stateT <= 0) {
          const n = 12 + G.bossCount * 3;
          for (let k = 0; k < n; k++) {
            const a = (k / n) * TAU + e.t;
            G.ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 170 * SC, vy: Math.sin(a) * 170 * SC, r: 5 * SC, dmg: 12, life: 4 });
          }
          AudioSys.nova(); e.state = 0; e.stateT = phase < 0.33 ? 1.6 : 2.4;
        }
      } else if (e.state === 2) { // summon
        ax = ux * e.spd * 0.3; ay = uy * e.spd * 0.3;
        if (e.stateT <= 0) {
          for (let k = 0; k < 3 + G.bossCount; k++) {
            const a = rand(0, TAU);
            spawnEnemy(choice(['chaser', 'speeder', 'splitter']), e.x + Math.cos(a) * 60 * SC, e.y + Math.sin(a) * 60 * SC);
          }
          burst(e.x, e.y, '#e879f9', 16, 200 * SC, 4 * SC, 0.4);
          e.state = 0; e.stateT = phase < 0.33 ? 1.8 : 2.6;
        }
      } else if (e.state === 3) { // telegraph charge
        if (e.stateT <= 0) { e.state = 4; e.stateT = 0.5; AudioSys.dash(); }
      } else if (e.state === 4) { // charging
        ax = Math.cos(e.chargeA) * 520 * SC; ay = Math.sin(e.chargeA) * 520 * SC;
        if (e.stateT <= 0) { e.state = 0; e.stateT = 2.2; }
      }
      if (phase < 0.33 && e.state === 0 && Math.random() < dt * 1.2) { // spiral spray
        const a = e.t * 3;
        G.ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 200 * SC, vy: Math.sin(a) * 200 * SC, r: 4.5 * SC, dmg: 10, life: 3.5 });
      }
    } else if (e.type === 'shooter') {
      const want = 270 * SC;
      const radial = dist > want + 30 ? 1 : dist < want - 30 ? -1 : 0;
      const strafe = Math.sin(e.t * 1.4 + e.seed) > 0 ? 1 : -1;
      ax = (ux * radial - uy * strafe * 0.7) * e.spd;
      ay = (uy * radial + ux * strafe * 0.7) * e.spd;
      e.fireT -= dt;
      if (e.fireT <= 0 && dist < 560 * SC) {
        e.fireT = rand(1.9, 2.6);
        const a = Math.atan2(dy, dx) + rand(-0.08, 0.08);
        G.ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 230 * SC, vy: Math.sin(a) * 230 * SC, r: 4.5 * SC, dmg: 12, life: 3.5 });
      }
    } else if (e.type === 'dasher') {
      e.stateT -= dt;
      if (e.state === 0) { ax = ux * e.spd; ay = uy * e.spd; if (e.stateT <= 0 && dist < 420 * SC) { e.state = 1; e.stateT = 0.45; e.chargeA = Math.atan2(dy, dx); } }
      else if (e.state === 1) { if (e.stateT <= 0) { e.state = 2; e.stateT = 0.32; AudioSys.dash(); } }
      else if (e.state === 2) { ax = Math.cos(e.chargeA) * 560 * SC; ay = Math.sin(e.chargeA) * 560 * SC; if (e.stateT <= 0) { e.state = 0; e.stateT = rand(0.8, 1.6); } }
    } else if (e.type === 'speeder') {
      const wob = Math.sin(e.t * 6 + e.seed) * 0.35;
      ax = (ux - uy * wob) * e.spd; ay = (uy + ux * wob) * e.spd;
    } else {
      ax = ux * e.spd; ay = uy * e.spd;
    }

    e.vx = lerp(e.vx, ax, clamp(dt * 4, 0, 1));
    e.vy = lerp(e.vy, ay, clamp(dt * 4, 0, 1));
    // knockback decay
    e.x += (e.vx + e.kx) * dt; e.y += (e.vy + e.ky) * dt;
    e.kx = lerp(e.kx, 0, clamp(dt * 8, 0, 1)); e.ky = lerp(e.ky, 0, clamp(dt * 8, 0, 1));
  }
  // separation (cheap O(n^2), n capped)
  const arr = G.enemies;
  for (let i = 0; i < arr.length; i++) {
    const a = arr[i];
    for (let j = i + 1; j < arr.length; j++) {
      const b = arr[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const rr = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 > 0.01 && d2 < rr * rr) {
        const d = Math.sqrt(d2), push = (rr - d) / d * 0.4;
        a.x -= dx * push * 0.5; a.y -= dy * push * 0.5;
        b.x += dx * push * 0.5; b.y += dy * push * 0.5;
      }
    }
  }
}

// ---------------- bullets update ----------------
function updateBullets(dt) {
  const P = G.player;
  for (let i = G.bullets.length - 1; i >= 0; i--) {
    const b = G.bullets[i];
    b.life -= dt;
    if (b.life <= 0) {
      if (b.aoe) explodeAt(b.x, b.y, b.aoe, b.dmg * 0.7, b.color);
      G.bullets.splice(i, 1); continue;
    }
    if (b.homing) {
      if (!b.target || b.target.hp <= 0) b.target = nearestEnemy(b.x, b.y, 700 * SC);
      if (b.target) {
        const want = Math.atan2(b.target.y - b.y, b.target.x - b.x);
        const cur = Math.atan2(b.vy, b.vx);
        let diff = want - cur;
        while (diff > Math.PI) diff -= TAU; while (diff < -Math.PI) diff += TAU;
        const na = cur + clamp(diff, -b.homing * dt, b.homing * dt);
        const sp = hyp(b.vx, b.vy);
        b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp;
      }
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
    let dead = false;
    for (const e of G.enemies) {
      if (e.hp <= 0) continue;
      if (b.hitSet && b.hitSet.has(e)) continue;
      if (hyp(e.x - b.x, e.y - b.y) < e.r + b.r) {
        const kb = b.kind === 'rail' ? 60 : 130;
        const sp = hyp(b.vx, b.vy) || 1;
        damageEnemy(e, b.dmg, b.vx / sp * kb * SC, b.vy / sp * kb * SC);
        burst(b.x, b.y, b.color, 3, 140 * SC, 3 * SC, 0.25);
        if (b.aoe) { explodeAt(b.x, b.y, b.aoe, b.dmg, b.color); dead = true; break; }
        if (b.pierce > 0) { b.pierce--; if (b.hitSet) b.hitSet.add(e); }
        else { dead = true; break; }
      }
    }
    if (dead) G.bullets.splice(i, 1);
  }
  // enemy bullets
  for (let i = G.ebullets.length - 1; i >= 0; i--) {
    const b = G.ebullets[i];
    b.life -= dt; b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.life <= 0) { G.ebullets.splice(i, 1); continue; }
    if (hyp(b.x - P.x, b.y - P.y) < b.r + P.r) {
      hurtPlayer(b.dmg, b.x - b.vx * 0.05, b.y - b.vy * 0.05);
      G.ebullets.splice(i, 1);
    }
  }
}

// ---------------- pickups update ----------------
function updatePickups(dt) {
  const P = G.player;
  for (let i = G.pickups.length - 1; i >= 0; i--) {
    const p = G.pickups[i];
    p.t += dt;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx = lerp(p.vx, 0, clamp(dt * 4, 0, 1)); p.vy = lerp(p.vy, 0, clamp(dt * 4, 0, 1));
    const d = hyp(p.x - P.x, p.y - P.y);
    const magR = P.magnet * (p.kind === 'xp' || p.kind === 'coin' ? 1 : 1.4);
    if (d < magR) {
      const pull = 900 * SC * (1 - d / magR) + 200 * SC;
      p.vx += (P.x - p.x) / (d || 1) * pull * dt * 4;
      p.vy += (P.y - p.y) / (d || 1) * pull * dt * 4;
    }
    if (d < P.r + p.r + 4) {
      if (p.kind === 'xp') {
        G.pickupStreak++;
        gainXp(p.v);
        AudioSys.pickup(G.pickupStreak);
      } else if (p.kind === 'coin') {
        const v = Math.max(1, Math.round(p.v * P.meta.coinMult * G.comboMult));
        G.coins += v; G.runCoins += v;
        AudioSys.coin();
        addText(P.x, P.y - 24 * SC, '+' + v, '#fbbf24', 12 * SC);
      } else if (p.kind === 'heart') {
        P.hp = Math.min(P.maxHp, P.hp + p.v);
        addText(P.x, P.y - 24 * SC, '+' + p.v + ' HP', '#4ade80', 14 * SC);
        AudioSys.levelup();
      } else if (p.kind === 'magnet') {
        for (const q of G.pickups) if (q.kind === 'xp') { q.vx = (P.x - q.x) * 6; q.vy = (P.y - q.y) * 6; }
        toast('XP VACUUM!', '#4ade80');
        AudioSys.levelup();
      }
      G.pickups.splice(i, 1);
    }
  }
}
function gainXp(v) {
  const P = G.player;
  G.xp += v * P.meta.xpMult * P.runXpMult;
  while (G.xp >= G.xpNext) {
    G.xp -= G.xpNext;
    G.level++;
    G.xpNext = xpForLevel(G.level);
    openLevelUp();
    if (G.state === 'levelup') break;
  }
}

// ---------------- fx update ----------------
function updateFx(dt) {
  for (let i = G.parts.length - 1; i >= 0; i--) {
    const p = G.parts[i];
    p.life -= dt;
    if (p.life <= 0) { G.parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx = lerp(p.vx, 0, clamp(p.drag * dt, 0, 1)); p.vy = lerp(p.vy, 0, clamp(p.drag * dt, 0, 1));
  }
  for (let i = G.texts.length - 1; i >= 0; i--) {
    const t = G.texts[i];
    t.life -= dt; t.y += t.vy * dt; t.vy *= 0.92;
    if (t.life <= 0) G.texts.splice(i, 1);
  }
  for (let i = G.arcs.length - 1; i >= 0; i--) { G.arcs[i].life -= dt; if (G.arcs[i].life <= 0) G.arcs.splice(i, 1); }
  for (let i = G.rings.length - 1; i >= 0; i--) { G.rings[i].life -= dt; if (G.rings[i].life <= 0) G.rings.splice(i, 1); }
  G.shake = Math.max(0, G.shake - dt * 34);
  // combo decay
  if (G.combo > 0) {
    G.comboT -= dt;
    if (G.comboT <= 0) { G.combo = 0; G.comboMult = 1; }
  }
  G.pickupStreak = Math.max(0, G.pickupStreak - dt * 8);
}

// ---------------- level up ----------------
function levelUpPool() {
  const P = G.player, pool = [];
  for (const w of P.weapons) {
    if (w.lvl < WEAPONS[w.id].max) pool.push({ kind: 'weapon-up', id: w.id });
  }
  for (const id in P.passives) {
    if (P.passives[id] < PASSIVES[id].max) pool.push({ kind: 'passive-up', id });
  }
  if (P.weapons.length < 4) {
    for (const id in WEAPONS) if (!P.weapons.some(w => w.id === id)) pool.push({ kind: 'weapon-new', id });
  }
  if (Object.keys(P.passives).length < 4) {
    for (const id in PASSIVES) if (!(id in P.passives)) pool.push({ kind: 'passive-new', id });
  }
  return shuffle(pool);
}
function openLevelUp() {
  G.state = 'levelup';
  G.slowmo = 0.7;
  AudioSys.levelup();
  const pool = levelUpPool();
  const cardsEl = $('cards');
  cardsEl.innerHTML = '';
  const picks = pool.slice(0, 3);
  while (picks.length < 3) picks.push({ kind: 'bonus', id: picks.length === 0 ? 'heal' : picks.length === 1 ? 'coins' : 'xp' });
  for (const pick of picks) {
    const card = document.createElement('div');
    card.className = 'card';
    let icon, tag, nm, ds, lv, color;
    if (pick.kind.startsWith('weapon')) {
      const def = WEAPONS[pick.id];
      const owned = G.player.weapons.find(w => w.id === pick.id);
      const nl = owned ? owned.lvl + 1 : 1;
      icon = ICONS[pick.id]; tag = owned ? 'WEAPON UPGRADE' : 'NEW WEAPON'; nm = def.name;
      ds = def.desc(nl); lv = 'LV ' + nl; color = def.color;
    } else if (pick.kind.startsWith('passive')) {
      const def = PASSIVES[pick.id];
      const owned = G.player.passives[pick.id] || 0;
      icon = ICONS[pick.id]; tag = owned ? 'PASSIVE UPGRADE' : 'NEW PASSIVE'; nm = def.name;
      ds = def.desc(owned + 1); lv = 'LV ' + (owned + 1); color = def.color;
    } else if (pick.id === 'heal') {
      icon = ICONS.heart; tag = 'BONUS'; nm = 'Repair Kit'; ds = 'Restore 40 HP instantly'; lv = ''; color = '#f43f5e';
    } else if (pick.id === 'coins') {
      icon = ICONS.coin; tag = 'BONUS'; nm = 'Coin Cache'; ds = '+60 coins right now'; lv = ''; color = '#fbbf24';
    } else {
      icon = ICONS.xpamp; tag = 'BONUS'; nm = 'XP Surge'; ds = '+15% XP for the rest of this run'; lv = ''; color = '#4ade80';
    }
    card.innerHTML = `<div class="ic" style="color:${color}">${icon}</div><div class="tag">${tag}</div><div class="nm" style="color:${color}">${nm}</div><div class="ds">${ds}</div><div class="lv">${lv}</div>`;
    card.addEventListener('click', () => { applyPick(pick); AudioSys.ui(); });
    cardsEl.appendChild(card);
  }
  $('levelup').classList.add('on');
}
function applyPick(pick) {
  const P = G.player;
  if (pick.kind === 'weapon-new') P.weapons.push({ id: pick.id, lvl: 1, cd: 0 });
  else if (pick.kind === 'weapon-up') P.weapons.find(w => w.id === pick.id).lvl++;
  else if (pick.kind === 'passive-new') P.passives[pick.id] = 1;
  else if (pick.kind === 'passive-up') P.passives[pick.id]++;
  else if (pick.kind === 'bonus') {
    if (pick.id === 'heal') P.hp = Math.min(P.maxHp, P.hp + 40);
    else if (pick.id === 'coins') { G.coins += 60; G.runCoins += 60; }
    else P.runXpMult *= 1.15;
  }
  recalcStats();
  buildLoadout();
  $('levelup').classList.remove('on');
  G.state = 'playing';
  burst(P.x, P.y, '#4ade80', 22, 260 * SC, 4 * SC, 0.5);
  addRing(P.x, P.y, 90 * SC, '#4ade80', 0.4);
}
function buildLoadout() {
  loadoutEl.innerHTML = '';
  const P = G.player;
  const add = (icon, lvl, color) => {
    const d = document.createElement('div');
    d.className = 'slot';
    let pips = '';
    for (let i = 0; i < 5; i++) pips += `<i class="${i < lvl ? 'on' : ''}"></i>`;
    d.innerHTML = `<span style="color:${color}">${icon}</span><div class="pips">${pips}</div>`;
    loadoutEl.appendChild(d);
  };
  for (const w of P.weapons) add(ICONS[w.id], w.lvl, WEAPONS[w.id].color);
  for (const id in P.passives) add(ICONS[id], P.passives[id], PASSIVES[id].color);
}

// ---------------- main update ----------------
function update(dt) {
  if (G.state === 'dying') {
    G.dieT -= dt;
    updateFx(dt);
    if (G.dieT <= 0) gameOver();
    return;
  }
  if (G.state !== 'playing') return;
  G.time += dt;
  G.score += dt * 5;

  // spawning
  G.spawnT -= dt;
  if (G.spawnT <= 0 && G.enemies.length < 150) {
    const d = diff();
    for (let i = 0; i < d.batch; i++) {
      const type = pickSpawnType();
      spawnEnemy(type, null, null, Math.random() < d.eliteCh);
    }
    G.spawnT = d.spawnInt * rand(0.7, 1.3);
  }
  if (G.time >= G.nextBoss) { spawnBoss(); G.nextBoss += 120; }

  updatePlayer(dt);
  updateWeapons(dt);
  updateEnemies(dt);
  updateBullets(dt);
  updatePickups(dt);
  updateFx(dt);

  // camera follows player
  G.camX = lerp(G.camX, G.player.x, clamp(dt * 6, 0, 1));
  G.camY = lerp(G.camY, G.player.y, clamp(dt * 6, 0, 1));

  // hint fade
  if (G.hintT > 0) { G.hintT -= dt; if (G.hintT <= 0) hintEl.classList.remove('on'); }

  updateHud();
}

// ---------------- render ----------------
function render() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  // background
  const bgGrad = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.75);
  bgGrad.addColorStop(0, '#0a0e22'); bgGrad.addColorStop(1, '#04050d');
  ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, W, H);

  const shX = G.shake > 0 ? rand(-G.shake, G.shake) : 0;
  const shY = G.shake > 0 ? rand(-G.shake, G.shake) : 0;
  ctx.save();
  ctx.translate(W / 2 + shX, H / 2 + shY);
  ctx.scale(SC, SC);
  ctx.translate(-G.camX, -G.camY);

  // grid
  const gs = 90 * SC;
  const x0 = Math.floor((G.camX - W / 2 / SC) / gs) * gs, x1 = G.camX + W / 2 / SC + gs;
  const y0 = Math.floor((G.camY - H / 2 / SC) / gs) * gs, y1 = G.camY + H / 2 / SC + gs;
  ctx.strokeStyle = 'rgba(34,211,238,0.07)'; ctx.lineWidth = 1 / SC;
  ctx.beginPath();
  for (let x = x0; x < x1; x += gs) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
  for (let y = y0; y < y1; y += gs) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
  ctx.stroke();

  // pickups
  for (const p of G.pickups) {
    const bob = Math.sin(p.t * 4) * 2 * SC;
    if (p.kind === 'xp') {
      drawGlow(p.x, p.y + bob, 18 * SC, '#4ade80', 0.8);
      ctx.fillStyle = '#4ade80';
      ctx.save(); ctx.translate(p.x, p.y + bob); ctx.rotate(p.t * 2);
      ctx.fillRect(-3 * SC, -3 * SC, 6 * SC, 6 * SC);
      ctx.restore();
    } else if (p.kind === 'coin') {
      drawGlow(p.x, p.y + bob, 22 * SC, '#fbbf24', 0.9);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.arc(p.x, p.y + bob, 4.5 * SC, 0, TAU); ctx.fill();
      ctx.fillStyle = '#92400e'; ctx.font = `bold ${6 * SC}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('C', p.x, p.y + bob);
    } else if (p.kind === 'heart') {
      drawGlow(p.x, p.y + bob, 34 * SC, '#f43f5e', 0.9);
      ctx.fillStyle = '#f43f5e';
      ctx.save(); ctx.translate(p.x, p.y + bob); ctx.scale(SC, SC);
      ctx.beginPath(); ctx.moveTo(0, 6); ctx.bezierCurveTo(-8, -1, -5, -7, 0, -3); ctx.bezierCurveTo(5, -7, 8, -1, 0, 6); ctx.fill();
      ctx.restore();
    } else if (p.kind === 'magnet') {
      drawGlow(p.x, p.y + bob, 36 * SC, '#22d3ee', 0.9);
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 3 * SC;
      ctx.beginPath(); ctx.arc(p.x, p.y + bob, 6 * SC, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(p.x - 6 * SC, p.y + bob); ctx.lineTo(p.x - 6 * SC, p.y + bob + 5 * SC); ctx.moveTo(p.x + 6 * SC, p.y + bob); ctx.lineTo(p.x + 6 * SC, p.y + bob + 5 * SC); ctx.stroke();
    }
  }

  // rings
  for (const r of G.rings) {
    const k = 1 - r.life / r.maxLife;
    ctx.globalAlpha = (1 - k) * 0.8;
    ctx.strokeStyle = r.color; ctx.lineWidth = 3 * SC * (1 - k) + 0.5;
    ctx.beginPath(); ctx.arc(r.x, r.y, r.maxR * (0.2 + 0.8 * k), 0, TAU); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  // enemies
  for (const e of G.enemies) {
    const flash = e.flash > 0;
    const col = flash ? '#ffffff' : e.color;
    drawGlow(e.x, e.y, e.r * 3.4, e.color, e.boss ? 0.5 : 0.35);
    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.rotate(e.t * (e.boss ? 0.6 : 1.2) + e.seed);
    ctx.fillStyle = col;
    ctx.strokeStyle = col; ctx.lineWidth = 1.6 * SC;
    const r = e.r;
    if (e.type === 'chaser' || e.type === 'mini') {
      ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(-r * 0.8, r * 0.75); ctx.lineTo(-r * 0.4, 0); ctx.lineTo(-r * 0.8, -r * 0.75); ctx.closePath(); ctx.fill();
    } else if (e.type === 'speeder') {
      ctx.beginPath(); ctx.moveTo(r, 0); ctx.lineTo(0, r * 0.6); ctx.lineTo(-r, 0); ctx.lineTo(0, -r * 0.6); ctx.closePath(); ctx.fill();
    } else if (e.type === 'tank') {
      ctx.beginPath();
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; k ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, TAU); ctx.fill();
    } else if (e.type === 'splitter') {
      ctx.fillRect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-r * 0.35, -r * 0.35, r * 0.7, r * 0.7);
    } else if (e.type === 'shooter') {
      ctx.beginPath();
      for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; k ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill();
    } else if (e.type === 'dasher') {
      ctx.beginPath(); ctx.moveTo(r * 1.2, 0); ctx.lineTo(-r * 0.6, r * 0.8); ctx.lineTo(-r * 0.2, 0); ctx.lineTo(-r * 0.6, -r * 0.8); ctx.closePath(); ctx.fill();
      if (e.state === 1) { ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r * 1.7, 0, TAU); ctx.stroke(); }
    } else if (e.boss) {
      ctx.beginPath();
      for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; k ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * SC;
      ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r * 0.22, 0, TAU); ctx.fill();
      if (e.state === 3) { ctx.strokeStyle = '#f43f5e'; ctx.lineWidth = 3 * SC; ctx.beginPath(); ctx.arc(0, 0, r * 1.35, 0, TAU); ctx.stroke(); }
    }
    ctx.restore();
    // hp bar for tanky enemies
    if ((e.elite || e.type === 'tank' || e.boss) && e.hp < e.maxHp && !e.boss) {
      const w = e.r * 2;
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(e.x - w / 2, e.y - e.r - 9 * SC, w, 4 * SC);
      ctx.fillStyle = e.color; ctx.fillRect(e.x - w / 2, e.y - e.r - 9 * SC, w * clamp(e.hp / e.maxHp, 0, 1), 4 * SC);
    }
  }

  // tesla arcs
  for (const a of G.arcs) {
    ctx.globalAlpha = a.life / a.maxLife;
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 2.5 * SC;
    ctx.shadowColor = '#facc15'; ctx.shadowBlur = 8;
    ctx.beginPath();
    for (let i = 0; i < a.pts.length - 1; i++) {
      const p1 = a.pts[i], p2 = a.pts[i + 1];
      ctx.moveTo(p1.x, p1.y);
      const segs = 5;
      for (let s = 1; s < segs; s++) {
        const t = s / segs;
        ctx.lineTo(lerp(p1.x, p2.x, t) + rand(-7, 7) * SC, lerp(p1.y, p2.y, t) + rand(-7, 7) * SC);
      }
      ctx.lineTo(p2.x, p2.y);
    }
    ctx.stroke();
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  }

  // bullets
  for (const b of G.bullets) {
    drawGlow(b.x, b.y, b.r * 5, b.color, 0.85);
    ctx.strokeStyle = b.color; ctx.lineWidth = b.r * 1.1; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(b.x - b.vx * 0.022, b.y - b.vy * 0.022);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    if (b.kind === 'missile') {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.6, 0, TAU); ctx.fill();
    }
  }
  // enemy bullets
  for (const b of G.ebullets) {
    drawGlow(b.x, b.y, b.r * 4.5, '#f43f5e', 0.9);
    ctx.fillStyle = '#fda4af';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 0.7, 0, TAU); ctx.fill();
  }

  // particles
  for (const p of G.parts) {
    ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  // player
  const P = G.player;
  if (P && G.state !== 'dying') {
    // dash trail
    for (const t of P.trail) {
      ctx.globalAlpha = t.life * 2.2;
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath(); ctx.arc(t.x, t.y, P.r * 0.8, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    const blink = P.iframes > 0 && Math.floor(G.time * 20) % 2 === 0;
    if (!blink) {
      drawGlow(P.x, P.y, P.r * 4.2, '#22d3ee', 0.55);
      ctx.save();
      ctx.translate(P.x, P.y);
      ctx.rotate(P.face);
      ctx.fillStyle = '#a5f3fc';
      ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2 * SC;
      ctx.beginPath();
      ctx.moveTo(P.r * 1.3, 0); ctx.lineTo(-P.r * 0.9, P.r * 0.85); ctx.lineTo(-P.r * 0.45, 0); ctx.lineTo(-P.r * 0.9, -P.r * 0.85);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#0e7490';
      ctx.beginPath(); ctx.arc(P.r * 0.15, 0, P.r * 0.32, 0, TAU); ctx.fill();
      ctx.restore();
      // orbital blades
      const orb = P.weapons.find(w => w.id === 'orbital');
      if (orb) {
        const l = orb.lvl, n = 2 + l, rad = (64 + l * 6) * SC;
        for (let i = 0; i < n; i++) {
          const a = (P.orbAng || 0) + (i / n) * TAU;
          const bx = P.x + Math.cos(a) * rad, by = P.y + Math.sin(a) * rad;
          drawGlow(bx, by, 30 * SC, '#34d399', 0.8);
          ctx.save(); ctx.translate(bx, by); ctx.rotate(a + G.time * 9);
          ctx.fillStyle = '#a7f3d0';
          ctx.beginPath(); ctx.moveTo(9 * SC, 0); ctx.lineTo(-6 * SC, 5 * SC); ctx.lineTo(-6 * SC, -5 * SC); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  // floating texts
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const t of G.texts) {
    ctx.globalAlpha = clamp(t.life / 0.8, 0, 1);
    ctx.font = `800 ${t.size}px sans-serif`;
    ctx.fillStyle = t.color;
    ctx.fillText(t.txt, t.x, t.y);
  }
  ctx.globalAlpha = 1;

  ctx.restore();

  // ---- screen-space: sticks + dash button ----
  if (G.state === 'playing') {
    drawStick(Input.move, '#22d3ee');
    drawStick(Input.aim, '#f43f5e');
    // dash button
    const db = Input.dashBtn;
    const ready = G.player && G.player.dashCd <= 0;
    ctx.globalAlpha = ready ? 0.9 : 0.35;
    ctx.strokeStyle = '#22d3ee'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(db.x, db.y, db.r, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(34,211,238,0.12)';
    ctx.beginPath(); ctx.arc(db.x, db.y, db.r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#22d3ee'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('DASH', db.x, db.y);
    ctx.globalAlpha = 1;
  }
}
function drawStick(s, color) {
  if (!s.active) return;
  const v = stickVec(s);
  const cl = clamp(hyp(s.dx, s.dy), 0, 55);
  const a = Math.atan2(s.dy, s.dx);
  const kx = s.ox + Math.cos(a) * cl, ky = s.oy + Math.sin(a) * cl;
  ctx.globalAlpha = 0.35;
  ctx.strokeStyle = color; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(s.ox, s.oy, 55, 0, TAU); ctx.stroke();
  ctx.globalAlpha = 0.7;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(kx, ky, 24, 0, TAU); ctx.fill();
  ctx.globalAlpha = 1;
}

// ---------------- HUD ----------------
function updateHud() {
  const P = G.player;
  if (!P) return;
  hpFill.style.transform = `scaleX(${clamp(P.hp / P.maxHp, 0, 1)})`;
  hpTxt.textContent = Math.ceil(P.hp) + ' / ' + Math.round(P.maxHp);
  xpFill.style.transform = `scaleX(${clamp(G.xp / G.xpNext, 0, 1)})`;
  lvlNum.textContent = G.level;
  timerEl.textContent = fmtTime(G.time);
  coinsNum.textContent = G.coins;
  killsNum.textContent = G.kills;
  if (G.combo > 2) {
    comboWrap.classList.add('on');
    comboEl.textContent = '×' + G.comboMult.toFixed(1);
    comboFill.style.transform = `scaleX(${clamp(G.comboT / 3, 0, 1)})`;
  } else comboWrap.classList.remove('on');
  if (G.boss) bossFill.style.transform = `scaleX(${clamp(G.boss.hp / G.boss.maxHp, 0, 1)})`;
  dashFill.style.transform = `scaleX(${P.dashCd <= 0 ? 1 : 1 - P.dashCd / 2.2})`;
}
let toastTimer = null;
function toast(txt, color) {
  toastEl.textContent = txt;
  toastEl.style.color = color || '#f0abfc';
  toastEl.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('on'), 1800);
}

// ---------------- screens ----------------
function showScreen(id) {
  for (const s of ['menu', 'levelup', 'pause', 'gameover']) $(s).classList.toggle('on', s === id);
  hudEl.classList.toggle('on', id === null || id === 'pause' || id === 'levelup');
}
function refreshMenu() {
  $('bank-num').textContent = Save.data.coins;
  $('best-time').textContent = fmtTime(Save.data.bestTime);
  $('best-kills').textContent = Save.data.bestKills;
  $('best-runs').textContent = Save.data.runs;
  $('btn-mute-menu').textContent = 'SOUND: ' + (Save.data.muted ? 'OFF' : 'ON');
  $('btn-mute').textContent = Save.data.muted ? '✕' : '♪';
  buildShop();
}
function buildShop() {
  const grid = $('shop-grid');
  grid.innerHTML = '';
  for (const item of SHOP) {
    const lvl = metaLvl(item.id);
    const maxed = lvl >= item.costs.length;
    const cost = maxed ? null : item.costs[lvl];
    const card = document.createElement('div');
    card.className = 'shop-card';
    let pips = '';
    for (let i = 0; i < item.costs.length; i++) pips += `<i class="${i < lvl ? 'on' : ''}"></i>`;
    card.innerHTML = `<div class="nm"><span style="color:#22d3ee">${ICONS[item.icon]}</span>${item.name}</div><div class="ds">${item.desc}</div><div class="pips">${pips}</div>`;
    const btn = document.createElement('button');
    btn.className = 'buy';
    if (maxed) { btn.textContent = 'MAX'; btn.disabled = true; }
    else {
      btn.textContent = '◉ ' + cost;
      btn.disabled = Save.data.coins < cost;
      btn.addEventListener('click', () => {
        if (Save.data.coins < cost) return;
        Save.data.coins -= cost;
        Save.data.shop[item.id] = lvl + 1;
        Save.store();
        AudioSys.init(); AudioSys.levelup();
        refreshMenu();
      });
    }
    card.appendChild(btn);
    grid.appendChild(card);
  }
}

function startRun() {
  AudioSys.init();
  resetRun();
  G.state = 'playing';
  showScreen(null);
  if (G.hintT > 0) {
    hintEl.textContent = 'Left thumb — move • Right thumb — aim & fire • DASH button — dodge';
    hintEl.classList.add('on');
    Save.data.seenHint = true; Save.store();
  }
  toast('SURVIVE', '#22d3ee');
}
function togglePause() {
  if (G.state === 'playing') {
    G.state = 'paused';
    $('pause-stats').innerHTML = statGrid();
    showScreen('pause');
  } else if (G.state === 'paused') {
    G.state = 'playing';
    showScreen(null);
  }
}
function statGrid() {
  return `<span>TIME<b>${fmtTime(G.time)}</b></span><span>KILLS<b>${G.kills}</b></span><span>LEVEL<b>${G.level}</b></span><span>COINS<b>${G.runCoins}</b></span>`;
}
function gameOver() {
  G.state = 'gameover';
  Save.data.coins += G.runCoins;
  Save.data.runs++;
  let record = false;
  if (G.time > Save.data.bestTime) { Save.data.bestTime = Math.floor(G.time); record = true; }
  if (G.kills > Save.data.bestKills) { Save.data.bestKills = G.kills; record = true; }
  Save.store();
  $('go-stats').innerHTML = statGrid();
  $('new-record').style.display = record ? 'block' : 'none';
  bossWrap.classList.remove('on');
  showScreen('gameover');
}
function quitToMenu() {
  if (G.state === 'playing' || G.state === 'paused') {
    Save.data.coins += G.runCoins;
    Save.data.runs++;
    if (G.time > Save.data.bestTime) Save.data.bestTime = Math.floor(G.time);
    if (G.kills > Save.data.bestKills) Save.data.bestKills = G.kills;
    Save.store();
  }
  G.state = 'menu';
  bossWrap.classList.remove('on');
  refreshMenu();
  showScreen('menu');
}

// ---------------- wiring ----------------
$('btn-play').addEventListener('click', () => { AudioSys.ui(); startRun(); });
$('btn-retry').addEventListener('click', () => { AudioSys.ui(); startRun(); });
$('btn-menu').addEventListener('click', () => { AudioSys.ui(); quitToMenu(); });
$('btn-resume').addEventListener('click', () => { AudioSys.ui(); togglePause(); });
$('btn-restart').addEventListener('click', () => { AudioSys.ui(); startRun(); });
$('btn-quit').addEventListener('click', () => { AudioSys.ui(); quitToMenu(); });
$('btn-pause').addEventListener('click', () => { AudioSys.ui(); togglePause(); });
function toggleMute() {
  Save.data.muted = !Save.data.muted;
  Save.store();
  AudioSys.setMuted(Save.data.muted);
  refreshMenu();
}
$('btn-mute').addEventListener('click', toggleMute);
$('btn-mute-menu').addEventListener('click', () => { AudioSys.init(); toggleMute(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && G.state === 'playing') togglePause();
});

// ---------------- main loop ----------------
let lastT = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastT) / 1000;
  lastT = now;
  dt = Math.min(dt, 0.05);
  // slow-mo easing
  if (G.slowmo > 0) { G.slowmo -= dt; G.timeScale = 0.25; }
  else G.timeScale = lerp(G.timeScale, 1, clamp(dt * 5, 0, 1));
  const sdt = dt * G.timeScale;
  if (G.state === 'playing' || G.state === 'dying') update(sdt);
  render();
}

// ---------------- boot ----------------
resetRun();          // so the menu has a live background scene
G.state = 'menu';
refreshMenu();
showScreen('menu');
requestAnimationFrame(frame);

