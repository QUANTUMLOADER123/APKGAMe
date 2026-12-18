/*
 * Тесты ядра ОРБИТА (node tests/sim_test.js)
 * Проверяем: стабильность орбит, достижимость цепочки простым ИИ,
 * смерти (трос, чёрная дыра, гигант), отсутствие NaN, производительность.
 */
'use strict';
const simlib = require('../game/sim.js');

let passed = 0, failed = 0;
function ok(cond, name, extra) {
  if (cond) { passed++; console.log('  ✓ ' + name); }
  else { failed++; console.log('  ✗ ' + name + (extra !== undefined ? ' — ' + extra : '')); }
}

function angleTo(s, b) { return Math.atan2(b.y - s.ship.y, b.x - s.ship.x); }
function velAngle(s) { return Math.atan2(s.ship.vy, s.ship.vx); }

// ИИ: использует линию предсказания (как игрок) — отрывается, когда она
// ведёт в зону захвата более высокого тела. В полёте держит фокус.
function aiStep(s, dt) {
  if (s.state === 'orbit') {
    const cur = s.current;
    const hasty = cur && (cur.type === 'pulsar' || cur.type === 'redgiant');
    const p = simlib.predict(s, 1.7, 1 / 60);
    const tgt = p.entered;
    if (tgt && tgt !== cur && tgt.y > s.ship.y + 25) {
      simlib.release(s);
    } else if (hasty && p.entered === null) {
      // с опасного тела не висим — уходим при первом разумном шансе
      let alt = null, bestY = -1e9;
      for (const b of s.bodies) {
        if (b === cur || (b.captureR === 0 && b.type !== 'redgiant')) continue;
        if (b.y > s.ship.y + 25 && b.y > bestY &&
            Math.hypot(b.x - s.ship.x, b.y - s.ship.y) < 470) { bestY = b.y; alt = b; }
      }
      if (alt) {
        const err = Math.abs(simlib.angleDiff(angleTo(s, alt), velAngle(s)));
        if (err < 0.5) simlib.release(s);
      }
    }
    simlib.setFocus(s, false);
  } else if (s.state === 'fly') {
    simlib.setFocus(s, true);
  }
}

function play(seed, maxTime) {
  const s = simlib.create(seed);
  const dt = 1 / 60;
  let t = 0, captures0 = s.stats.captures;
  let err = null;
  while (t < maxTime && s.state !== 'dead') {
    aiStep(s, dt);
    simlib.step(s, dt);
    t += dt;
    const sh = s.ship;
    if (!isFinite(sh.x) || !isFinite(sh.y) || !isFinite(sh.vx) || !isFinite(sh.vy)) {
      err = 'NaN/Inf на t=' + t.toFixed(2); break;
    }
  }
  return { s, t, err, captures: s.stats.captures - captures0 };
}

console.log('\n== 1. Создание мира ==');
{
  const s = simlib.create(42);
  ok(s.state === 'orbit', 'старт на орбите');
  ok(s.bodies.length >= 5, 'тела сгенерированы', s.bodies.length);
  ok(s.gen.topY > 2000, 'цепочка впереди', Math.round(s.gen.topY));
  ok(s.sparks.length > 0, 'искры есть', s.sparks.length);
}

console.log('\n== 2. Стабильность круговой орбиты ==');
{
  const s = simlib.create(7);
  const b = s.current;
  const r0 = Math.hypot(s.ship.x - b.x, s.ship.y - b.y);
  for (let i = 0; i < 60 * 5; i++) simlib.step(s, 1 / 60);
  const r1 = Math.hypot(s.ship.x - b.x, s.ship.y - b.y);
  ok(s.state === 'orbit', 'остался на орбите');
  ok(Math.abs(r1 - r0) < 8, 'радиус стабилен', r0.toFixed(1) + ' -> ' + r1.toFixed(1));
}

console.log('\n== 3. Отрыв и перехват: ИИ проходит серию тел ==');
{
  const { s, t, err, captures } = play(101, 45);
  ok(!err, 'нет NaN', err);
  ok(captures >= 2, 'ИИ сделал минимум 2 захвата', 'captures=' + captures + ' t=' + t.toFixed(1));
  ok(s.maxY > 500, 'набрал высоту > 500', Math.round(s.maxY));
}

console.log('\n== 4. Достижимость цепочки: прогон 12 сидов ==');
{
  let reached = 0, totalY = 0, deaths = 0, nan = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const r = play(seed, 60);
    if (r.err) nan++;
    if (r.s.state === 'dead') deaths++;
    if (r.s.maxY > 1200) reached++;
    totalY += r.s.maxY;
  }
  ok(nan === 0, 'без NaN ни в одном сиде', 'nan=' + nan);
  ok(reached >= 8, 'большинство сидов проходит > 1200', reached + '/12');
  ok(totalY / 12 > 800, 'средняя высота > 800', Math.round(totalY / 12));
  console.log('    (смертей: ' + deaths + '/12, средняя высота: ' + Math.round(totalY / 12) + ')');
}

console.log('\n== 5. Смерть от троса ==');
{
  const s = simlib.create(3);
  // изолированная сцена: единственное тело далеко внизу, корабль улетает вбок
  s.bodies = [{ type: 'planet', x: 0, y: -400, r: 40, captureR: 60, gm: 5e6, infl: 600,
    seed: 1, phase: 0, beams: null, pulse: null, drift: null, verts: null, ringed: false }];
  s.state = 'fly'; s.current = null; s.needExit = null;
  s.ship.x = 0; s.ship.y = -60;
  s.ship.vx = 3000; s.ship.vy = 0;
  let died = null;
  for (let i = 0; i < 60 * 10 && !died; i++) {
    simlib.step(s, 1 / 60);
    if (s.state === 'dead') died = s.deathReason;
  }
  ok(died === 'tether', 'причина — трос', died);
}

console.log('\n== 6. Смерть от чёрной дыры ==');
{
  const s = simlib.create(5);
  s.bodies = [
    { type: 'planet', x: 0, y: -400, r: 40, captureR: 60, gm: 5e6, infl: 600,
      seed: 1, phase: 0, beams: null, pulse: null, drift: null, verts: null, ringed: false },
    { type: 'blackhole', x: 0, y: 0, r: 18, captureR: 0, gm: 1e7, infl: 900,
      seed: 2, phase: 0, beams: null, pulse: null, drift: null, verts: null, ringed: false }
  ];
  s.state = 'fly'; s.current = null; s.needExit = null;
  s.ship.x = -220; s.ship.y = 0;
  s.ship.vx = 320; s.ship.vy = 0;
  let died = null;
  for (let i = 0; i < 60 * 10 && !died; i++) {
    simlib.step(s, 1 / 60);
    if (s.state === 'dead') died = s.deathReason;
  }
  ok(died === 'blackhole', 'причина — чёрная дыра', died);
}

console.log('\n== 7. Красный гигант: раздувание убивает на близкой орбите ==');
{
  const s = simlib.create(9);
  const g = { type: 'redgiant', x: s.ship.x, y: s.ship.y, r: 30, captureR: 0, gm: 3e6, infl: 700,
    seed: 2, phase: 0, beams: null, pulse: { amp: 0.5, period: 2.0, phase: 0 }, drift: null, verts: null, ringed: false,
    hue: 15 };
  s.bodies.push(g);
  // корабль на орбите r=35 (внутри максимального радиуса 45)
  const r = 35;
  s.state = 'fly'; s.current = null; s.needExit = null;
  s.ship.x = g.x + r; s.ship.y = g.y;
  const v = Math.sqrt(g.gm / r);
  s.ship.vx = 0; s.ship.vy = v;
  let died = null;
  for (let i = 0; i < 60 * 8 && !died; i++) {
    simlib.step(s, 1 / 60);
    if (s.state === 'dead') died = s.deathReason;
  }
  ok(died === 'giant', 'причина — поверхность гиганта', died);
}

console.log('\n== 8. Щит спасает одну смерть ==');
{
  const s = simlib.create(11);
  s.shield = true;
  s.state = 'fly'; s.current = null; s.needExit = null;
  s.ship.vx = 4000; s.ship.vy = 0;
  let broke = false, died = false;
  for (let i = 0; i < 60 * 12; i++) {
    simlib.step(s, 1 / 60);
    const evs = simlib.drain(s);
    for (const e of evs) {
      if (e.type === 'shieldbreak') broke = true;
      if (e.type === 'death') died = true;
    }
    if (died) break;
  }
  ok(broke, 'щит сломался');
  ok(died, 'после щита — смерть от троса');
}

console.log('\n== 9. Искры и комбо ==');
{
  const s = simlib.create(13);
  // ставим искру ровно на позицию корабля (гравитация мешает — искра рядом)
  s.state = 'fly'; s.current = null; s.needExit = null;
  s.ship.vx = 0; s.ship.vy = 0;
  s.sparks = [{ x: s.ship.x, y: s.ship.y, got: false, ph: 0 }];
  let got = false;
  for (let i = 0; i < 30 && !got; i++) {
    simlib.step(s, 1 / 60);
    if (simlib.drain(s).some(e => e.type === 'spark')) got = true;
  }
  ok(got, 'искра собрана');
  ok(simlib.score(s) > 0, 'очки > 0', simlib.score(s));
}

console.log('\n== 10. Производительность ==');
{
  const s = simlib.create(21);
  const t0 = process.hrtime.bigint();
  const N = 12000;
  for (let i = 0; i < N; i++) {
    if (s.state === 'orbit' && i % 100 === 0) simlib.release(s);
    simlib.step(s, 1 / 60);
    if (s.state === 'dead') break;
  }
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  ok(ms < 400, N + ' шагов < 400мс', ms.toFixed(1) + 'мс');
}

console.log('\n' + '='.repeat(40));
console.log('ИТОГО: ' + passed + ' ок, ' + failed + ' провалено');
process.exit(failed ? 1 : 0);
