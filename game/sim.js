/*
 * ОРБИТА — ядро симуляции (детерминированное, без DOM).
 * UMD: работает в браузере (window.OrbitSim) и в Node (module.exports).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OrbitSim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- детерминированный PRNG ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var TAU = Math.PI * 2;

  // ---------- константы ----------
  var C = {
    SHIP_R: 7,
    DT: 1 / 120,
    FOCUS_SCALE: 0.35,       // время в фокусе
    FOCUS_DRAIN: 0.42,       // расход фокуса в реальном времени
    FOCUS_REGEN: 0.34,       // восстановление при захвате
    TETHER_MAX: 500,
    PICKUP_R: 17,
    POWER_R: 21,
    NEARMISS_MULT: 1.45,
    COMBO_MAX: 12,
    CHAIN_AHEAD: 2400,       // насколько вперёд генерируем цепочку
    WARP_BONUS: 250
  };

  function gmForPeriod(radius, period) {
    var w = TAU / period;
    return w * w * radius * radius * radius;
  }

  function angleDiff(a, b) {
    var d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  }

  // ---------- создание мира ----------
  function create(seed, opts) {
    opts = opts || {};
    var rnd = mulberry32(seed >>> 0);
    var sim = {
      seed: seed >>> 0,
      rnd: rnd,
      t: 0,
      state: 'fly',            // fly | orbit | dead
      ship: { x: 0, y: 0, vx: 0, vy: 0, r: C.SHIP_R },
      bodies: [],
      sparks: [],
      powers: [],
      current: null,
      lastBody: null,
      needExit: null,          // тело, зону которого надо покинуть после отрыва
      leftAt: -99,
      comboBody: null,
      combo: 1,
      scoreBonus: 0,
      maxY: 0,
      focus: 1,
      focusActive: false,
      shield: false,
      invuln: 0,
      graceT: 0,
      magnetT: 0,
      events: [],
      deathReason: null,
      deathT: 0,
      shake: 0,
      timeScale: 1,
      gen: { tip: null, topY: -1e9 },
      powerCountdown: 3 + Math.floor(rnd() * 3),
      chainCount: 0,
      stats: { captures: 0, sparks: 0, deaths: 0, distance: 0 }
    };

    // стартовая планета
    var r0 = 42;
    var start = makeBody('planet', 0, 0, rnd, 0, r0);
    sim.bodies.push(start);
    sim.gen.tip = start;
    sim.gen.topY = 0;

    // корабль на захватной орбите сверху
    var rc = start.captureR;
    var v0 = Math.sqrt(start.gm / rc);
    sim.ship.x = 0; sim.ship.y = rc;
    sim.ship.vx = -v0; sim.ship.vy = 0;
    sim.current = start;
    sim.comboBody = start;
    sim.state = 'orbit';
    sim.lastBody = null;

    generateAhead(sim);
    return sim;
  }

  // ---------- типы тел ----------
  function makeBody(type, x, y, rnd, alt, forcedR) {
    var b = {
      type: type, x: x, y: y, r: 30, captureR: 0, gm: 0, infl: 460,
      seed: Math.floor(rnd() * 1e9),
      phase: rnd() * TAU,
      beams: null, pulse: null, drift: null, verts: null, ringed: false
    };
    if (type === 'planet') {
      b.r = forcedR || (24 + rnd() * 20);
      b.captureR = b.r + 19 + rnd() * 9;
      var T = 1.05 + rnd() * 0.5;
      b.gm = gmForPeriod(b.captureR, T);
      b.ringed = rnd() < 0.35;
      b.hue = 200 + rnd() * 140;
    } else if (type === 'star') {
      b.r = forcedR || (34 + rnd() * 24);
      b.captureR = b.r + 23 + rnd() * 8;
      b.gm = gmForPeriod(b.captureR, 1.15 + rnd() * 0.45);
      b.hue = 40 + rnd() * 15;
    } else if (type === 'blackhole') {
      b.r = 15 + rnd() * 9;
      b.captureR = 0;
      b.gm = gmForPeriod(90, 1.1) * (2.6 + rnd() * 1.4); // сильная гравитация
      b.infl = 620;
    } else if (type === 'pulsar') {
      b.r = 12 + rnd() * 6;
      b.captureR = b.r * 2.35;
      b.gm = gmForPeriod(b.captureR, 0.85 + rnd() * 0.25);
      b.beams = {
        len: b.r * 3.6, w: 7,
        speed: (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 0.45),
        angle: rnd() * TAU
      };
    } else if (type === 'redgiant') {
      b.r = 30 + rnd() * 15;           // базовый радиус
      b.captureR = 0;                   // динамический
      b.pulse = { amp: 0.30, period: 3.6 + rnd() * 1.2, phase: rnd() * TAU };
      b.gm = gmForPeriod(b.r * 1.2, 1.25 + rnd() * 0.3);
      b.hue = 12 + rnd() * 12;
    } else if (type === 'asteroid') {
      b.r = 9 + rnd() * 9;
      b.captureR = 0;
      b.gm = 0;
      b.infl = 0;
      // колеблется вокруг точки появления — не дрейфует по миру
      b.x0 = x; b.y0 = y;
      b.drift = {
        wx: 0.30 + rnd() * 0.40, wy: 0.22 + rnd() * 0.33,
        ax: 28 + rnd() * 30, ay: 14 + rnd() * 22,
        ph: rnd() * TAU, ph2: rnd() * TAU
      };
      var n = 8 + Math.floor(rnd() * 4);
      b.verts = [];
      for (var i = 0; i < n; i++) {
        var a = (i / n) * TAU;
        var rr = b.r * (0.78 + rnd() * 0.42);
        b.verts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
      }
      b.spin = (rnd() - 0.5) * 1.6;
      b.angle = rnd() * TAU;
    }
    return b;
  }

  function surfaceR(b, t) {
    if (b.type === 'redgiant') {
      var p = b.pulse;
      return b.r * (1 + p.amp * Math.sin(TAU * t / p.period + p.phase));
    }
    return b.r;
  }

  function effCaptureR(b, t) {
    if (b.type === 'redgiant') return surfaceR(b, t) + 18;
    return b.captureR;
  }

  // ---------- генерация ----------
  function altitudeOf(y) { return Math.max(0, y); }

  function typeRoll(rnd, alt) {
    // планеты/звёзды всегда; пульсар и красный гигант — с высоты
    var r = rnd();
    if (alt > 2800 && r < 0.14) return 'redgiant';
    if (alt > 1400 && r < 0.14 + 0.14) return 'pulsar';
    if (r < 0.42) return 'planet';
    return 'star';
  }

  function generateAhead(sim) {
    var guard = 0;
    while (sim.gen.topY < sim.ship.y + C.CHAIN_AHEAD && guard++ < 40) {
      addChainStep(sim);
    }
  }

  function addChainStep(sim) {
    var rnd = sim.rnd;
    var tip = sim.gen.tip;
    var alt = altitudeOf(tip.y);
    var hard = alt > 1500;
    var count = (alt > 1200 && rnd() < 0.6) ? 3 : 2;
    var gapMin = 88 + Math.min(50, alt * 0.012);
    var gapMax = gapMin + 60 + Math.min(60, alt * 0.018);

    var placed = [];
    var tries = 0;
    while (placed.length < count && tries++ < 30) {
      var ang = (rnd() * 2 - 1) * 0.95;           // от вертикали, ±54°
      var free = gapMin + rnd() * (gapMax - gapMin); // свободный пролёт между зонами
      var probe = makeBody(typeRoll(rnd, tip.y + 150), 0, 0, rnd, tip.y); // для расчёта размеров
      var dist = zoneR(tip) + zoneR(probe) + free;
      var dx = Math.sin(ang) * dist;
      var dy = Math.cos(ang) * dist;
      if (dy < dist * 0.5) continue;               // всегда вверх
      var x = tip.x + dx, y = tip.y + dy;
      // не пересекаться зонами с существующими телами
      var ok = true;
      for (var i = 0; i < sim.bodies.length; i++) {
        var o = sim.bodies[i];
        var d = Math.hypot(o.x - x, o.y - y);
        if (d < zoneR(o) + zoneR(probe) + 42) { ok = false; break; }
      }
      if (!ok) continue;
      var b = probe;
      b.x = x; b.y = y;
      sim.bodies.push(b);
      placed.push({ b: b, from: tip, dist: dist });
    }

    if (!placed.length) {
      // страховка: тело прямо вверх
      var probe2 = makeBody(rnd() < 0.5 ? 'planet' : 'star', 0, 0, rnd, tip.y + 150);
      var y2 = tip.y + zoneR(tip) + zoneR(probe2) + gapMin + 20;
      probe2.x = tip.x + (rnd() - 0.5) * 40;
      probe2.y = y2;
      sim.bodies.push(probe2);
      placed.push({ b: probe2, from: tip, dist: y2 - tip.y });
    }

    // украшения и опасности вдоль перехода
    for (var p = 0; p < placed.length; p++) {
      decorate(sim, placed[p]);
    }

    // следующий цепной узел — самый высокий
    var best = placed[0].b;
    for (var k = 1; k < placed.length; k++) if (placed[k].b.y > best.y) best = placed[k].b;
    sim.gen.tip = best;
    if (best.y > sim.gen.topY) sim.gen.topY = best.y;
    sim.chainCount++;

    // опасности вне коридора
    if (alt > 550 && rnd() < 0.35) addHazard(sim, placed);
  }

  function decorate(sim, entry) {
    var rnd = sim.rnd;
    var b = entry.b, from = entry.from;
    if (b.type === 'blackhole' || b.type === 'asteroid') return;

    // искры на переходе (смещение перпендикулярно — выбор риска)
    if (rnd() < 0.75) {
      var mx = (b.x + from.x) / 2, my = (b.y + from.y) / 2;
      var ux = b.x - from.x, uy = b.y - from.y;
      var L = Math.hypot(ux, uy) || 1;
      var px = -uy / L, py = ux / L;
      var side = rnd() < 0.5 ? -1 : 1;
      var off = (16 + rnd() * 34) * side;
      var n = 2 + Math.floor(rnd() * 3);
      for (var i = 0; i < n; i++) {
        var f = (i - (n - 1) / 2) * 24;
        sim.sparks.push({
          x: mx + px * off + (ux / L) * f,
          y: my + py * off + (uy / L) * f,
          got: false, ph: rnd() * TAU
        });
      }
    }
    // дуга искр вокруг тела (на стороне прилёта)
    if (rnd() < 0.45 && b.captureR > 0) {
      var base = Math.atan2(from.y - b.y, from.x - b.x);
      for (var j = -1; j <= 1; j++) {
        var a = base + j * 0.42;
        var rr = effCaptureR(b, 0) + 34;
        sim.sparks.push({ x: b.x + Math.cos(a) * rr, y: b.y + Math.sin(a) * rr, got: false, ph: rnd() * TAU });
      }
    }
    // усилитель
    sim.powerCountdown--;
    if (sim.powerCountdown <= 0 && b.captureR > 0 && sim.chainCount > 2) {
      sim.powerCountdown = 4 + Math.floor(sim.rnd() * 4);
      var kind;
      var kr = sim.rnd();
      if (kr < 0.42) kind = 'shield';
      else if (kr < 0.8) kind = 'magnet';
      else kind = 'warp';
      var d2 = effCaptureR(b, 0) + 55 + sim.rnd() * 45;
      var a2 = Math.atan2(from.y - b.y, from.x - b.x) + (sim.rnd() - 0.5) * 0.8;
      sim.powers.push({ x: b.x + Math.cos(a2) * d2, y: b.y + Math.sin(a2) * d2, kind: kind, got: false, ph: sim.rnd() * TAU });
    }
  }

  function addHazard(sim, placed) {
    var rnd = sim.rnd;
    var entry = placed[Math.floor(rnd() * placed.length)];
    var from = entry.from, b = entry.b;
    var ux = b.x - from.x, uy = b.y - from.y;
    var L = Math.hypot(ux, uy) || 1;
    var px = -uy / L, py = ux / L;
    var side = rnd() < 0.5 ? -1 : 1;
    var alt = b.y;

    if (alt > 900 && rnd() < 0.32) {
      // чёрная дыра сбоку от коридора
      var off = (100 + rnd() * 75) * side;
      var at = 0.35 + rnd() * 0.4;
      var x = from.x + ux * at + px * off;
      var y = from.y + uy * at + py * off;
      for (var i = 0; i < sim.bodies.length; i++) {
        var o = sim.bodies[i];
        if (Math.hypot(o.x - x, o.y - y) < o.r + 90) return;
      }
      sim.bodies.push(makeBody('blackhole', x, y, rnd, y));
    } else if (alt > 900 && rnd() < 0.6) {
      // скопление астероидов
      var n = 2 + Math.floor(rnd() * 3);
      var off2 = (60 + rnd() * 60) * side;
      var at2 = 0.3 + rnd() * 0.45;
      var cx = from.x + ux * at2 + px * off2;
      var cy = from.y + uy * at2 + py * off2;
      for (var k = 0; k < n; k++) {
        var ax = cx + (rnd() - 0.5) * 70;
        var ay = cy + (rnd() - 0.5) * 70;
        var a = makeBody('asteroid', ax, ay, rnd, ay);
        sim.bodies.push(a);
      }
    }
  }

  // ---------- события ----------
  function ev(sim, e) { sim.events.push(e); }
  function drain(sim) { var e = sim.events; sim.events = []; return e; }

  // ---------- захват ----------
  function doCapture(sim, body) {
    var s = sim.ship;
    var dx = s.x - body.x, dy = s.y - body.y;
    var d = Math.hypot(dx, dy) || 1;
    var gm = body.gm;
    var speed = Math.sqrt(gm / d);
    // знак угловой момента
    var cross = dx * s.vy - dy * s.vx;
    var sign = cross >= 0 ? 1 : -1;
    var tx = -dy / d, ty = dx / d;
    s.vx = tx * speed * sign;
    s.vy = ty * speed * sign;
    var wasComboBody = (sim.comboBody === body);
    sim.state = 'orbit';
    sim.current = body;
    sim.lastBody = body;
    sim.needExit = null;
    sim.leftAt = sim.t;
    if (!wasComboBody) {
      sim.combo = Math.min(C.COMBO_MAX, sim.combo + 1);
      sim.comboBody = body;
      sim.stats.captures++;
    }
    sim.focus = Math.min(1, sim.focus + C.FOCUS_REGEN);
    if (body.type === 'pulsar') sim.graceT = 1.0;  // шанс уйти от луча
    sim.shake = Math.min(sim.shake + 2.5, 8);
    ev(sim, { type: 'capture', x: body.x, y: body.y, combo: sim.combo, body: body, fresh: !wasComboBody });
  }

  // ---------- смерть ----------
  function kill(sim, reason) {
    if (sim.invuln > 0) return;
    if (sim.shield) {
      sim.shield = false;
      sim.invuln = 1.2;
      sim.shake = Math.min(sim.shake + 6, 12);
      ev(sim, { type: 'shieldbreak', x: sim.ship.x, y: sim.ship.y });
      return;
    }
    sim.state = 'dead';
    sim.deathReason = reason;
    sim.deathT = 0;
    sim.stats.deaths++;
    sim.focusActive = false;
    sim.timeScale = 1;
    ev(sim, { type: 'death', reason: reason, x: sim.ship.x, y: sim.ship.y, score: score(sim) });
  }

  // ---------- очки ----------
  function score(sim) {
    return Math.max(0, Math.floor(sim.maxY) + sim.scoreBonus);
  }

  // ---------- физика ----------
  // mode: 'full' (полё) — все тела; 'orbit' — только текущее (стабильная орбита)
  function accel(sim, x, y, out, mode) {
    var ax = 0, ay = 0;
    var bodies = sim.bodies;
    if (mode === 'orbit' && sim.current) {
      var c = sim.current;
      var dx0 = c.x - x, dy0 = c.y - y;
      var d20 = dx0 * dx0 + dy0 * dy0;
      var soft0 = c.r * 0.55;
      if (d20 < soft0 * soft0) d20 = soft0 * soft0;
      var dd0 = Math.sqrt(d20);
      var a0 = c.gm / (d20 * dd0);
      out.x = dx0 * a0; out.y = dy0 * a0;
      return out;
    }
    for (var i = 0; i < bodies.length; i++) {
      var b = bodies[i];
      if (b.gm <= 0) continue;
      var dx = b.x - x, dy = b.y - y;
      var d2 = dx * dx + dy * dy;
      if (d2 > b.infl * b.infl) continue;
      var soft = b.r * 0.55;
      if (d2 < soft * soft) d2 = soft * soft;
      var d = Math.sqrt(d2);
      var a = b.gm / (d2 * d);
      ax += dx * a; ay += dy * a;
    }
    out.x = ax; out.y = ay;
    return out;
  }

  var _a = { x: 0, y: 0 };

  function integrate(sim, h) {
    var s = sim.ship;
    var mode = (sim.state === 'orbit' && sim.current) ? 'orbit' : 'full';
    accel(sim, s.x, s.y, _a, mode);
    s.vx += _a.x * h;
    s.vy += _a.y * h;
    s.x += s.vx * h;
    s.y += s.vy * h;
  }

  function checkWorld(sim, h) {
    var s = sim.ship;
    var bodies = sim.bodies;
    var t = sim.t;
    var i, b, dx, dy, d;

    // столкновения, лучи, захват
    for (i = 0; i < bodies.length; i++) {
      b = bodies[i];
      dx = s.x - b.x; dy = s.y - b.y;
      d = Math.hypot(dx, dy);

      if (b.type === 'redgiant') {
        var surf = surfaceR(b, t);
        if (d < surf + s.r * 0.6) { kill(sim, 'giant'); return; }
      } else if (b.type !== 'pulsar' || d < b.r + s.r) {
        if (b.captureR === 0 && d < b.r + s.r * 0.55) {
          kill(sim, b.type === 'blackhole' ? 'blackhole' : b.type === 'asteroid' ? 'asteroid' : 'surface');
          return;
        }
      }

      // лучи пульсара (после захвата — 1с защиты)
      if (b.beams && sim.graceT <= 0 && d < b.beams.len + 12) {
        var ca = Math.cos(-b.beams.angle), sa = Math.sin(-b.beams.angle);
        var lx = dx * ca - dy * sa;
        var ly = dx * sa + dy * ca;
        if (Math.abs(ly) < b.beams.w + s.r * 0.7 && Math.abs(lx) < b.beams.len + s.r) {
          kill(sim, 'pulsar'); return;
        }
      }

      // захват
      if (sim.state === 'fly' && (b.captureR !== 0 || b.type === 'redgiant')) {
        if (b !== sim.needExit) {
          var cr = effCaptureR(b, t);
          if (d < cr + 5) {
            doCapture(sim, b);
            return;
          }
        } else if (d > effCaptureR(b, t) * 1.07 + s.r) {
          sim.needExit = null;   // покинули зону — можно возвращаться
        }
      }

      // близкий пролёт
      if (sim.state === 'fly' && b.type !== 'asteroid' && b.type !== 'blackhole') {
        var sr = (b.type === 'redgiant') ? surfaceR(b, t) : b.r;
        if (d > sr && d < sr * C.NEARMISS_MULT + 6 && !b._nm && sim.t - sim.leftAt > 0.15) {
          b._nm = true;
          var pts = 50 * sim.combo;
          sim.scoreBonus += pts;
          ev(sim, { type: 'nearmiss', x: s.x, y: s.y, pts: pts });
          sim.shake = Math.min(sim.shake + 1.5, 6);
        }
      }
    }

    // искры
    var pr = sim.magnetT > 0 ? C.PICKUP_R * 3.1 : C.PICKUP_R;
    for (i = 0; i < sim.sparks.length; i++) {
      var sp = sim.sparks[i];
      if (sp.got) continue;
      if (Math.abs(sp.x - s.x) > 90 || Math.abs(sp.y - s.y) > 90) continue;
      if (Math.hypot(sp.x - s.x, sp.y - s.y) < pr) {
        sp.got = true;
        var val = 40 * sim.combo;
        sim.scoreBonus += val;
        sim.stats.sparks++;
        ev(sim, { type: 'spark', x: sp.x, y: sp.y, pts: val });
      }
    }

    // усилители
    for (i = 0; i < sim.powers.length; i++) {
      var pw = sim.powers[i];
      if (pw.got) continue;
      if (Math.hypot(pw.x - s.x, pw.y - s.y) < C.POWER_R) {
        pw.got = true;
        applyPower(sim, pw);
      }
    }

    // отвязка (трос) — к ближайшему гравитационному телу
    if (sim.state === 'fly') {
      var best = 1e9;
      for (i = 0; i < bodies.length; i++) {
        b = bodies[i];
        if (b.gm <= 0) continue;
        var cr2 = (b.type === 'redgiant') ? surfaceR(b, t) : (b.captureR || b.r);
        var dd = Math.hypot(b.x - s.x, b.y - s.y) - cr2;
        if (dd < best) best = dd;
      }
      if (best > C.TETHER_MAX) { kill(sim, 'tether'); return; }
    }
  }

  function applyPower(sim, pw) {
    if (pw.kind === 'shield') {
      sim.shield = true;
    } else if (pw.kind === 'magnet') {
      sim.magnetT = 12;
    } else if (pw.kind === 'warp') {
      var s = sim.ship, best = null, bestD = 1e9;
      for (var i = 0; i < sim.bodies.length; i++) {
        var b = sim.bodies[i];
        if (b.captureR === 0 && b.type !== 'redgiant') continue;
        var dy = b.y - s.y;
        if (dy < 60 || dy > 560) continue;
        var dd = Math.hypot(b.x - s.x, b.y - s.y);
        if (dd < bestD) { bestD = dd; best = b; }
      }
      if (best) {
        var dx = s.x - best.x, dy2 = s.y - best.y;
        var d = Math.hypot(dx, dy2) || 1;
        var cr = effCaptureR(best, sim.t);
        s.x = best.x + (dx / d) * cr;
        s.y = best.y + (dy2 / d) * cr;
        // скорость — по направлению движения
        var speed = Math.sqrt(best.gm / cr);
        var cross = dx * s.vy - dy2 * s.vx;
        var sign = cross >= 0 ? 1 : -1;
        s.vx = (-dy2 / d) * speed * sign;
        s.vy = (dx / d) * speed * sign;
        sim.state = 'orbit';
        sim.current = best;
        sim.lastBody = best;
        sim.needExit = null;
        sim.leftAt = sim.t;
        sim.combo = Math.min(C.COMBO_MAX, sim.combo + 1);
        sim.comboBody = best;
        sim.stats.captures++;
        sim.scoreBonus += C.WARP_BONUS;
        ev(sim, { type: 'warp', x: best.x, y: best.y, combo: sim.combo, body: best, fresh: true });
      } else {
        s.vy += 550;
        sim.scoreBonus += 60;
        ev(sim, { type: 'warpboost', x: s.x, y: s.y });
      }
    }
    ev(sim, { type: 'power', kind: pw.kind, x: pw.x, y: pw.y });
  }

  // ---------- шаг ----------
  function step(sim, dt) {
    if (dt > 0.1) dt = 0.1;
    if (sim.state === 'dead') {
      sim.deathT += dt;
      sim.shake = Math.max(0, sim.shake - dt * 14);
      return;
    }

    sim.t += dt;
    if (sim.invuln > 0) sim.invuln -= dt;
    if (sim.graceT > 0) sim.graceT -= dt;
    if (sim.magnetT > 0) sim.magnetT -= dt;
    sim.shake = Math.max(0, sim.shake - dt * 14);

    // фокус (замедление времени)
    var wantFocus = sim.focusActive && sim.state === 'fly' && sim.focus > 0;
    sim.timeScale = wantFocus ? C.FOCUS_SCALE : 1;
    if (wantFocus) {
      sim.focus = Math.max(0, sim.focus - dt * C.FOCUS_DRAIN);
      if (sim.focus <= 0) sim.focusActive = false;
    }
    var wdt = dt * sim.timeScale;

    // вращение пульсаров и поверхность гиганта живут по «игровому» времени
    var sub = Math.max(1, Math.min(8, Math.ceil(wdt / C.DT)));
    var h = wdt / sub;
    for (var i = 0; i < sub; i++) {
      if (sim.state === 'dead') break;
      integrate(sim, h);
      sim.t += 0; // время уже учтено
      checkWorld(sim, h);
    }

    // дрейф астероидов (осцилляция вокруг точки) и вращение лучей
    for (var j = 0; j < sim.bodies.length; j++) {
      var b = sim.bodies[j];
      if (b.drift && b.x0 !== undefined) {
        b.x = b.x0 + Math.sin(sim.t * b.drift.wx + b.drift.ph) * b.drift.ax;
        b.y = b.y0 + Math.sin(sim.t * b.drift.wy + b.drift.ph2) * b.drift.ay;
        b.angle += b.spin * wdt;
      }
      if (b.beams) b.beams.angle += b.beams.speed * wdt;
    }

    if (sim.state === 'dead') return;

    // высота / очки
    if (sim.ship.y > sim.maxY) sim.maxY = sim.ship.y;

    // генерация впереди
    if (sim.gen.topY < sim.ship.y + C.CHAIN_AHEAD) generateAhead(sim);

    // чистка позади (с запасом)
    var cutoff = sim.ship.y - 1600;
    if (cutoff > 0) {
      sim.bodies = sim.bodies.filter(function (b) { return b.y > cutoff || b === sim.current; });
      sim.sparks = sim.sparks.filter(function (s) { return s.y > cutoff && !s.got; });
      sim.powers = sim.powers.filter(function (p) { return p.y > cutoff && !p.got; });
    }
  }

  // ---------- управление ----------
  // «зона» тела: радиус, который нужно пересечь для захвата
  function zoneR(b) {
    if (b.type === 'redgiant') return b.r * (1 + b.pulse.amp) + 18;
    return b.captureR || b.r;
  }

  function release(sim) {
    if (sim.state !== 'orbit' || !sim.current) return false;
    var b = sim.current;
    var s = sim.ship;
    // импульс отрыва: вдоль касательной (×1.45) + лёгкий толчок наружу
    var dx = s.x - b.x, dy = s.y - b.y;
    var d = Math.hypot(dx, dy) || 1;
    var vc = Math.sqrt(b.gm / d);
    var ux = dx / d, uy = dy / d;              // наружу
    s.vx = s.vx * 1.45 + ux * 0.1 * vc;
    s.vy = s.vy * 1.45 + uy * 0.1 * vc;
    sim.state = 'fly';
    sim.lastBody = b;
    sim.needExit = b;
    sim.current = null;
    sim.leftAt = sim.t;
    sim.shake = Math.min(sim.shake + 1.2, 6);
    ev(sim, { type: 'launch', x: s.x, y: s.y, dirx: ux, diry: uy });
    return true;
  }

  function setFocus(sim, on) {
    sim.focusActive = !!on && sim.state === 'fly';
  }

  // ---------- предсказание траектории ----------
  function predict(sim, seconds, dt) {
    dt = dt || 1 / 60;
    seconds = seconds || 1.6;
    var s = sim.ship;
    var x = s.x, y = s.y, vx = s.vx, vy = s.vy;
    // если сейчас на орбите — предсказываем путь ПОСЛЕ отрыва (с импульсом)
    if (sim.state === 'orbit' && sim.current) {
      var b0 = sim.current;
      var dx0 = x - b0.x, dy0 = y - b0.y;
      var d0 = Math.hypot(dx0, dy0) || 1;
      var vc0 = Math.sqrt(b0.gm / d0);
      vx = vx * 1.45 + (dx0 / d0) * 0.1 * vc0;
      vy = vy * 1.45 + (dy0 / d0) * 0.1 * vc0;
    }
    var pts = [];
    var entered = null;
    var steps = Math.ceil(seconds / dt);
    for (var i = 0; i < steps; i++) {
      accel(sim, x, y, _a, 'full');   // предсказание показывает полёт (после отрыва)
      vx += _a.x * dt; vy += _a.y * dt;
      x += vx * dt; y += vy * dt;
      pts.push({ x: x, y: y });
      if (entered === null) {
        for (var j = 0; j < sim.bodies.length; j++) {
          var b = sim.bodies[j];
          if (b.gm <= 0) continue;
          var cr = effCaptureR(b, sim.t);
          if (cr > 0 && Math.hypot(b.x - x, b.y - y) < cr) { entered = b; break; }
        }
      }
    }
    return { pts: pts, entered: entered };
  }

  // ---------- ближайший якорь (для троса) ----------
  function nearestAnchor(sim) {
    var s = sim.ship, best = null, bestD = 1e9;
    for (var i = 0; i < sim.bodies.length; i++) {
      var b = sim.bodies[i];
      if (b.gm <= 0) continue;
      var d = Math.hypot(b.x - s.x, b.y - s.y);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best ? { body: best, dist: bestD } : null;
  }

  return {
    create: create,
    step: step,
    release: release,
    setFocus: setFocus,
    drain: drain,
    score: score,
    predict: predict,
    nearestAnchor: nearestAnchor,
    surfaceR: surfaceR,
    effCaptureR: effCaptureR,
    angleDiff: angleDiff,
    C: C
  };
});
