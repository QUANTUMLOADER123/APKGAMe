/*
 * Смоук-тест интерфейса: минимальный DOM-шим, запуск game.js,
 * прокрутка кадров, переходы меню → игра → пауза → смерть → рестарт.
 * Запуск: node tests/dom_smoke.js
 */
'use strict';

let failed = 0;
function ok(cond, name, extra) {
  if (cond) console.log('  ✓ ' + name);
  else { failed++; console.log('  ✗ ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

// ---------- шим браузера ----------
function makeClassList() {
  const s = new Set();
  return {
    add: (...c) => c.forEach(x => s.add(x)),
    remove: (...c) => c.forEach(x => s.delete(x)),
    toggle: (c, f) => { if (f === undefined) { s.has(c) ? s.delete(c) : s.add(c); } else { f ? s.add(c) : s.delete(c); } },
    contains: c => s.has(c)
  };
}

const handlers = {};
function makeEl(id) {
  return {
    id, classList: makeClassList(), style: {}, textContent: '', innerHTML: '', offsetWidth: 1,
    addEventListener: (ev, fn) => { handlers[id + ':' + ev] = fn; }
  };
}

const grad = { addColorStop() {} };
function makeCtx() {
  return new Proxy({}, {
    get(t, p) {
      if (p === 'createRadialGradient' || p === 'createLinearGradient') return () => grad;
      if (p === 'measureText') return () => ({ width: 0 });
      return () => undefined;
    },
    set() { return true; }
  });
}

const els = {};
const cv = makeEl('cv');
cv.getContext = () => makeCtx();

global.window = global;
global.innerWidth = 390;
global.innerHeight = 844;
global.devicePixelRatio = 2;
global.addEventListener = (ev, fn) => { handlers['window:' + ev] = fn; };
global.removeEventListener = () => {};
global.document = {
  getElementById: id => {
    if (id === 'cv') return cv;
    if (!els[id]) els[id] = makeEl(id);
    return els[id];
  },
  addEventListener: () => {},
  hidden: false
};
global.localStorage = (() => {
  const m = {};
  return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } };
})();

let rafQueue = [];
global.requestAnimationFrame = cb => { rafQueue.push(cb); return rafQueue.length; };

let now = 0;
global.performance = { now: () => now };

function pump(frames, dtms) {
  dtms = dtms || 16.7;
  for (let i = 0; i < frames; i++) {
    now += dtms;
    const q = rafQueue;
    rafQueue = [];
    for (const cb of q) cb(now);
  }
}

// ---------- загрузка игры ----------
global.OrbitSim = require('../game/sim.js');

console.log('\n== Загрузка game.js ==');
let loadErr = null;
try { require('../game/game.js'); } catch (e) { loadErr = e; }
ok(!loadErr, 'без исключений при загрузке', loadErr && loadErr.stack);

console.log('\n== Меню и демо ==');
pump(90);
ok(true, '90 кадров меню без падений');
const api = global.__orbita;
ok(api && api.mode === 'menu', 'режим menu', api && api.mode);
ok(els['menuBest'].textContent !== undefined, 'элемент рекорда найден');

console.log('\n== Старт игры ==');
handlers['playBtn:click']({ stopPropagation() {} });
pump(30);
ok(api.mode === 'playing', 'режим playing', api.mode);
ok(els['hud'].classList.contains('hidden') === false, 'HUD показан');

console.log('\n== Касание: отрыв ==');
const before = api.sim.state;
handlers['cv:pointerdown']({ preventDefault() {} });
pump(5);
ok(before === 'orbit' && api.sim.state === 'fly', 'тап перевёл в полёт', before + '->' + api.sim.state);
handlers['window:pointerup']({ preventDefault() {} });

console.log('\n== Игровой цикл 5 с ==');
pump(300);
ok(true, '300 кадров игры без падений');
ok(isFinite(api.sim.ship.x) && isFinite(api.sim.ship.y), 'координаты конечны');

console.log('\n== Пауза ==');
handlers['pauseBtn:click']({ stopPropagation() {} });
pump(10);
ok(api.mode === 'paused', 'режим paused', api.mode);
const x1 = api.sim.ship.x;
pump(30);
ok(api.sim.ship.x === x1, 'в паузе физика стоит');
handlers['resumeBtn:click']({ stopPropagation() {} });
pump(10);
ok(api.mode === 'playing', 'возобновление', api.mode);

console.log('\n== Смерть и экран итогов ==');
{
  const s = api.sim;
  s.state = 'fly'; s.current = null; s.needExit = null;
  // в пустое место — чтобы сработал только трос
  s.ship.x = 0;
  s.ship.y = s.gen.topY + 4000;
  s.ship.vx = 0; s.ship.vy = 0;
  pump(240);
  ok(api.mode === 'dead', 'режим dead', api.mode);
  ok(els['dead'].classList.contains('hidden') === false, 'экран смерти показан');
  ok(String(els['deadScore'].textContent).length > 0, 'счёт выведен', els['deadScore'].textContent);
}

console.log('\n== Рестарт ==');
handlers['retryBtn:click']({ stopPropagation() {} });
pump(30);
ok(api.mode === 'playing', 'снова playing', api.mode);
ok(els['dead'].classList.contains('hidden') === true, 'экран смерти скрыт');

console.log('\n== Возврат в меню через паузу ==');
handlers['pauseBtn:click']({ stopPropagation() {} });
handlers['menuBtn:click']({ stopPropagation() {} });
pump(30);
ok(api.mode === 'menu', 'режим menu', api.mode);
ok(els['menu'].classList.contains('hidden') === false, 'меню показано');

console.log('\n== Звук переключается без AudioContext ==');
handlers['soundBtn:click']({ stopPropagation() {} });
pump(5);
ok(true, 'клик по звуку не падает');

console.log('\n' + '='.repeat(40));
console.log('ИТОГО: ' + (failed ? failed + ' ПРОВАЛЕНО' : 'все ок'));
process.exit(failed ? 1 : 0);
