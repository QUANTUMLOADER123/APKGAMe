'use strict';

/* A dependency-free smoke test: execute the real game with a tiny DOM/canvas fake. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

class ClassList {
  constructor() { this.values = new Set(); }
  add(...names) { names.forEach((name) => this.values.add(name)); }
  remove(...names) { names.forEach((name) => this.values.delete(name)); }
  toggle(name, force) {
    if (force === undefined) force = !this.values.has(name);
    if (force) this.values.add(name); else this.values.delete(name);
    return force;
  }
  contains(name) { return this.values.has(name); }
}
class Element {
  constructor(id) {
    this.id = id; this.classList = new ClassList(); this.style = {}; this.listeners = {};
    this.textContent = ''; this.innerHTML = ''; this.disabled = false; this.dataset = {};
  }
  addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
  dispatch(name, event = {}) { (this.listeners[name] || []).forEach((callback) => callback(event)); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 126, height: 126 }; }
  setPointerCapture() {}
  closest() { return null; }
}
const ids = [
  'gameCanvas', 'hud', 'hudLevel', 'hudName', 'hudObjective', 'hudTimer', 'hudHp', 'pauseBtn',
  'layerA', 'layerB', 'introBanner', 'introKicker', 'introTitle', 'introText', 'toast',
  'titleScreen', 'levelsScreen', 'howScreen', 'pauseScreen', 'resultScreen', 'titleProgress',
  'progressLabel', 'levelGrid', 'soundBtn', 'pauseLevel', 'resultKicker', 'resultTitle',
  'resultStars', 'resultSubtitle', 'resultStats', 'nextBtn', 'retryBtn', 'touchControls',
  'joystick', 'joystickKnob', 'shiftButton', 'desktopHint', 'playBtn', 'levelsBtn', 'howBtn',
  'levelsBackBtn', 'howBackBtn', 'resumeBtn', 'restartBtn', 'quitBtn', 'resultLevelsBtn'
];
const elements = Object.fromEntries(ids.map((id) => [id, new Element(id)]));
const gradient = { addColorStop() {} };
const context2d = new Proxy({}, {
  get(target, key) {
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => gradient;
    if (!(key in target)) target[key] = () => {};
    return target[key];
  },
  set(target, key, value) { target[key] = value; return true; }
});
elements.gameCanvas.getContext = () => context2d;
const document = {
  hidden: false,
  getElementById: (id) => elements[id] || (elements[id] = new Element(id)),
  addEventListener() {},
};
let frameCallback;
const window = {
  innerWidth: 390, innerHeight: 844, devicePixelRatio: 1,
  SHIFT_LEVELS: require('../game/js/levels.js'),
  addEventListener() {},
};
const sandbox = {
  window, document, console, performance: { now: () => 0 },
  matchMedia: () => ({ matches: true }), navigator: {},
  localStorage: { getItem: () => null, setItem() {} },
  requestAnimationFrame: (callback) => { frameCallback = callback; },
  setTimeout, clearTimeout, Math, JSON, Object, Array, Number, String, Boolean, Date,
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../game/js/game.js'), 'utf8'), sandbox);
assert.equal(typeof window.shiftZeroBack, 'function');
assert.equal(window.SHIFT_ZERO.levels.length, 12);
elements.playBtn.dispatch('click');
assert.equal(window.SHIFT_ZERO.getState().phase, 'playing');
assert.equal(window.SHIFT_ZERO.getState().level, 1);
for (let i = 1; i <= 4; i++) {
  const callback = frameCallback;
  callback(i * 16);
}
assert.equal(window.SHIFT_ZERO.getState().phase, 'playing');
for (let i = 5; i <= 200; i++) frameCallback(i * 16);
assert.equal(window.SHIFT_ZERO.getState().phase, 'playing');
elements.shiftButton.dispatch('pointerdown', { preventDefault() {} });
assert.equal(window.SHIFT_ZERO.getState().layer, 1, 'shift button should change reality');
elements.pauseBtn.dispatch('click');
assert.equal(window.SHIFT_ZERO.getState().phase, 'paused');
elements.resumeBtn.dispatch('click');
assert.equal(window.SHIFT_ZERO.getState().phase, 'playing');
console.log('✓ game initialized, sector 1 ran, SHIFT changed reality, and pause/resume worked');
