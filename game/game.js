/*
 * ОРБИТА — вид, звук, ввод, экраны.
 * Классические скрипты (file:// в WebView не даёт ES-модулей).
 */
(function () {
  'use strict';

  var SIM = window.OrbitSim;

  // ================= хранилище =================
  var Store = (function () {
    var mem = {};
    var android = (typeof window.AndroidStorage !== 'undefined');
    return {
      get: function (k, def) {
        try {
          if (android) {
            var v = window.AndroidStorage.get(k);
            return (v === null || v === undefined || v === '') ? def : v;
          }
          var lv = localStorage.getItem(k);
          return lv === null ? def : lv;
        } catch (e) { return (k in mem) ? mem[k] : def; }
      },
      set: function (k, v) {
        try {
          if (android) { window.AndroidStorage.set(k, String(v)); return; }
          localStorage.setItem(k, String(v));
        } catch (e) { mem[k] = String(v); }
      }
    };
  })();

  var best = parseInt(Store.get('o_best', '0'), 10) || 0;
  var total = parseInt(Store.get('o_total', '0'), 10) || 0;
  var runs = parseInt(Store.get('o_runs', '0'), 10) || 0;
  var soundOn = Store.get('o_sound', '1') !== '0';
  var skinIdx = parseInt(Store.get('o_skin', '0'), 10) || 0;

  // ================= скины =================
  var SKINS = [
    { name: 'Белый',    c1: '#f2f5ff', c2: '#93a7cc', shape: 0, need: 0 },
    { name: 'Неон',     c1: '#3df2ff', c2: '#0e9fc4', shape: 1, need: 4000 },
    { name: 'Огненный', c1: '#ff9440', c2: '#ff4a2c', shape: 2, need: 15000 },
    { name: 'Токсичный',c1: '#8dff57', c2: '#2fbf4a', shape: 3, need: 40000 },
    { name: 'Пульсар',  c1: '#ffffff', c2: '#b06bff', shape: 4, need: 100000 }
  ];
  function skinUnlocked(i) { return total >= SKINS[i].need; }
  function curSkin() {
    if (!skinUnlocked(skinIdx)) skinIdx = 0;
    return SKINS[skinIdx];
  }

  // ================= звук =================
  var SND = (function () {
    var ctx = null, master = null, comp = null;
    var noiseBuf = null, focusGain = null, focusSrc = null;
    var padOscs = [], padGain = null, padFilter = null;
    var blipTimer = 0, started = false;
    var CHORDS = [
      [110.0, 164.81, 261.63, 329.63],   // Am add-ish
      [87.31, 130.81, 220.0, 329.63],    // F
      [98.0, 146.83, 246.94, 392.0],     // G-ish
      [130.81, 196.0, 329.63, 493.88]    // C-ish
    ];
    var chordI = 0, chordT = 0;

    function ensure() {
      if (!ctx) {
        try {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return false;
          ctx = new AC();
          master = ctx.createGain();
          master.gain.value = soundOn ? 1 : 0;
          comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -18; comp.ratio.value = 6;
          master.connect(comp); comp.connect(ctx.destination);

          // белый шум
          var len = ctx.sampleRate;
          noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
          var d = noiseBuf.getChannelData(0);
          for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

          // эмбиент-подложка
          padFilter = ctx.createBiquadFilter();
          padFilter.type = 'lowpass'; padFilter.frequency.value = 700; padFilter.Q.value = 0.7;
          padGain = ctx.createGain(); padGain.gain.value = 0.05;
          padFilter.connect(padGain); padGain.connect(master);
          var types = ['sine', 'triangle', 'sine', 'triangle'];
          for (var j = 0; j < 4; j++) {
            var o = ctx.createOscillator();
            o.type = types[j];
            o.frequency.value = CHORDS[0][j];
            var g = ctx.createGain(); g.gain.value = j === 0 ? 0.5 : 0.28;
            o.connect(g); g.connect(padFilter); o.start();
            padOscs.push(o);
          }
          // «космический ветер»
          var wind = ctx.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
          var wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.4;
          var wg = ctx.createGain(); wg.gain.value = 0.012;
          wind.connect(wf); wf.connect(wg); wg.connect(master); wind.start();

          // шум для фокуса
          focusSrc = ctx.createBufferSource(); focusSrc.buffer = noiseBuf; focusSrc.loop = true;
          var ff = ctx.createBiquadFilter(); ff.type = 'lowpass'; ff.frequency.value = 900;
          focusGain = ctx.createGain(); focusGain.gain.value = 0;
          focusSrc.connect(ff); ff.connect(focusGain); focusGain.connect(master); focusSrc.start();

          started = true;
        } catch (e) { return false; }
      }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e2) {} }
      return true;
    }

    function env(node, t0, a, peak, rel) {
      var g = node.gain;
      g.cancelScheduledValues(t0);
      g.setValueAtTime(0.0001, t0);
      g.exponentialRampToValueAtTime(peak, t0 + a);
      g.exponentialRampToValueAtTime(0.0001, t0 + a + rel);
    }

    function tone(freq, type, peak, a, rel, slideTo) {
      if (!ensure() || !soundOn) return;
      var t0 = ctx.currentTime;
      var o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + a + rel);
      var g = ctx.createGain(); env(g, t0, a, peak, rel);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + a + rel + 0.05);
    }

    function noise(peak, a, rel, freqFrom, freqTo, q) {
      if (!ensure() || !soundOn) return;
      var t0 = ctx.currentTime;
      var s = ctx.createBufferSource(); s.buffer = noiseBuf;
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q || 1;
      f.frequency.setValueAtTime(freqFrom, t0);
      if (freqTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, freqTo), t0 + a + rel);
      var g = ctx.createGain(); env(g, t0, a, peak, rel);
      s.connect(f); f.connect(g); g.connect(master);
      s.start(t0); s.stop(t0 + a + rel + 0.05);
    }

    var PENTA = [0, 3, 5, 7, 10];
    return {
      ensure: ensure,
      setOn: function (v) {
        soundOn = v; Store.set('o_sound', v ? '1' : '0');
        if (master) master.gain.setTargetAtTime(v ? 1 : 0, ctx.currentTime, 0.05);
      },
      isOn: function () { return soundOn; },
      launch: function () { noise(0.22, 0.02, 0.22, 1500, 260, 1.2); tone(160, 'sine', 0.18, 0.01, 0.18, 70); },
      capture: function (combo) {
        var base = 420 * Math.pow(1.059, Math.min(combo, 12));
        tone(base, 'sine', 0.24, 0.02, 0.16, base * 2);
        noise(0.1, 0.03, 0.2, 500, 1800, 2);
      },
      spark: function (combo) {
        var n = PENTA[(combo + Math.floor(Math.random() * 3)) % 5];
        tone(520 * Math.pow(2, n / 12), 'square', 0.08, 0.01, 0.09);
      },
      nearmiss: function () { tone(1500, 'sine', 0.1, 0.02, 0.2, 2300); },
      power: function (kind) {
        if (kind === 'shield') { tone(330, 'triangle', 0.2, 0.03, 0.3, 660); tone(660, 'sine', 0.12, 0.1, 0.3); }
        else if (kind === 'magnet') { tone(220, 'square', 0.1, 0.02, 0.12); tone(440, 'square', 0.1, 0.08, 0.16); }
        else { tone(880, 'sine', 0.16, 0.02, 0.4, 220); noise(0.12, 0.05, 0.4, 300, 3000, 3); }
      },
      shieldBreak: function () { noise(0.3, 0.02, 0.35, 2600, 300, 1.5); tone(200, 'sawtooth', 0.15, 0.02, 0.3, 90); },
      death: function () {
        noise(0.4, 0.03, 0.7, 1400, 60, 0.8);
        tone(220, 'sawtooth', 0.25, 0.02, 0.7, 42);
        tone(110, 'sine', 0.3, 0.05, 0.8, 35);
      },
      tick: function () { tone(700, 'square', 0.07, 0.01, 0.06); },
      focus: function (active) {
        if (!ensure() || !focusGain) return;
        focusGain.gain.setTargetAtTime(active && soundOn ? 0.05 : 0, ctx.currentTime, 0.08);
      },
      music: function (dt) {
        if (!started || !soundOn) return;
        chordT += dt;
        if (chordT > 7.5) {
          chordT = 0; chordI = (chordI + 1) % CHORDS.length;
          var ch = CHORDS[chordI], t0 = ctx.currentTime;
          for (var i = 0; i < padOscs.length && i < ch.length; i++) {
            padOscs[i].frequency.setTargetAtTime(ch[i], t0, 1.8);
          }
        }
        blipTimer -= dt;
        if (blipTimer <= 0) {
          blipTimer = 2.6 + Math.random() * 3.4;
          var oct = [0, 12, 12, 24][Math.floor(Math.random() * 4)];
          var n = PENTA[Math.floor(Math.random() * 5)];
          tone(261.6 * Math.pow(2, (n + oct) / 12), 'sine', 0.045, 0.4, 1.6);
        }
      }
    };
  })();

  // ================= канвас =================
  var cv = document.getElementById('cv');
  var ctx = cv.getContext('2d', { alpha: false });
  var W = 0, H = 0, DPR = 1, S = 1;

  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    S = Math.max(0.55, Math.min(W / 430, H / 700));
  }
  window.addEventListener('resize', resize);
  resize();

  // ================= состояние =================
  var mode = 'menu';           // menu | playing | paused | dead
  var sim = null;
  var demo = null;
  var cam = { x: 0, y: 0 };
  var trail = [];
  var rings = [], parts = [], pops = [];
  var flash = 0, flashColor = '255,255,255';
  var shake = 0;
  var focusHeld = false;
  var runStart = 0;
  var deadShown = false;
  var hintShown = Store.get('o_hint', '0') === '1';
  var demoAI_t = 0;

  // DOM
  var el = {};
  ['hud', 'score', 'best', 'combo', 'focusBar', 'focusWrap', 'hint', 'menu', 'dead', 'pause',
   'menuBest', 'skinName', 'soundBtn', 'pauseSoundBtn', 'deadTitle', 'newBest', 'deadScore',
   'deadBest', 'deadCaps', 'powerBox'].forEach(function (id) { el[id] = document.getElementById(id); });

  // ================= демо-ИИ (меню) =================
  function demoStep(s, dt) {
    if (s.state === 'orbit') {
      var p = SIM.predict(s, 1.7, 1 / 60);
      var t = p.entered;
      if (t && t !== s.current && t.y > s.ship.y + 25) SIM.release(s);
      else if (s.current && (s.current.type === 'pulsar' || s.current.type === 'redgiant') && s.t - s.leftAt > 1.4) {
        SIM.release(s);
      }
      SIM.setFocus(s, false);
    } else if (s.state === 'fly') {
      SIM.setFocus(s, true);
    } else if (s.state === 'dead') {
      if (s.deathT > 1.4) startDemo();
    }
  }

  function startDemo() {
    demo = SIM.create((Math.random() * 1e9) >>> 0);
    cam.x = demo.ship.x; cam.y = demo.ship.y;
    trail = [];
    rings = []; parts = []; pops = [];
  }

  // ================= игра =================
  function startGame() {
    sim = SIM.create((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
    mode = 'playing';
    deadShown = false;
    trail = []; rings = []; parts = []; pops = [];
    flash = 0; shake = 0; focusHeld = false;
    runStart = performance.now();
    cam.x = sim.ship.x; cam.y = sim.ship.y;
    el.menu.classList.add('hidden');
    el.dead.classList.add('hidden');
    el.pause.classList.add('hidden');
    el.hud.classList.remove('hidden');
    if (!hintShown) el.hint.classList.remove('hidden');
    el.best.textContent = best;
    updateHud(true);
    SND.ensure(); SND.tick();
  }

  function toMenu() {
    mode = 'menu';
    el.hud.classList.add('hidden');
    el.dead.classList.add('hidden');
    el.pause.classList.add('hidden');
    el.menu.classList.remove('hidden');
    el.menuBest.textContent = best;
    refreshSkinLabel();
    startDemo();
    SND.focus(false);
  }

  function gameOver() {
    if (mode !== 'playing') return;
    mode = 'dead';
    focusHeld = false;
    SIM.setFocus(sim, false);
    SND.focus(false);
    SND.death();
    var sc = SIM.score(sim);
    var isBest = sc > best;
    if (isBest) { best = sc; Store.set('o_best', best); }
    total += sc; Store.set('o_total', total);
    runs++; Store.set('o_runs', runs);
    el.deadTitle.textContent = deathTitle(sim.deathReason);
    el.deadScore.textContent = sc;
    el.deadBest.textContent = best;
    el.deadCaps.textContent = sim.stats.captures;
    el.newBest.classList.toggle('hidden', !isBest);
  }

  function deathTitle(r) {
    switch (r) {
      case 'tether': return 'СВЯЗЬ ПОТЕРЯНА';
      case 'blackhole': return 'ПОГЛОЩЁН ЧЁРНОЙ ДЫРОЙ';
      case 'pulsar': return 'УДАРИЛ ЛУЧ ПУЛЬСАРА';
      case 'asteroid': return 'СТОЛКНОВЕНИЕ С АСТЕРОИДОМ';
      case 'giant': return 'ПОВЕРХНОСТЬ ВЗОРВАЛАСЬ';
      default: return 'УДАРИЛСЯ О ПОВЕРХНОСТЬ';
    }
  }

  function pauseGame() {
    if (mode !== 'playing') return;
    mode = 'paused';
    focusHeld = false;
    SIM.setFocus(sim, false); SND.focus(false);
    el.pause.classList.remove('hidden');
    el.pauseSoundBtn.textContent = SND.isOn() ? 'ЗВУК: ВКЛ' : 'ЗВУК: ВЫКЛ';
  }

  function resumeGame() {
    if (mode !== 'paused') return;
    mode = 'playing';
    el.pause.classList.add('hidden');
    SND.tick();
  }

  // ================= ввод =================
  function pointerDown(e) {
    e.preventDefault();
    SND.ensure();
    if (mode !== 'playing') return;
    if (sim.state === 'orbit') {
      if (SIM.release(sim)) SND.launch();
      if (!hintShown) { hintShown = true; Store.set('o_hint', '1'); el.hint.classList.add('hidden'); }
    }
    focusHeld = true;
    SIM.setFocus(sim, true);
    if (sim.state === 'fly') SND.focus(true);
  }
  function pointerUp(e) {
    if (e) e.preventDefault();
    focusHeld = false;
    if (sim) SIM.setFocus(sim, false);
    SND.focus(false);
  }

  cv.addEventListener('pointerdown', pointerDown, { passive: false });
  window.addEventListener('pointerup', pointerUp, { passive: false });
  window.addEventListener('pointercancel', pointerUp, { passive: false });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden && mode === 'playing') pauseGame();
  });

  // кнопки
  function bind(id, fn) {
    var n = document.getElementById(id);
    if (!n) return;
    n.addEventListener('click', function (e) { e.stopPropagation(); SND.ensure(); fn(); });
  }
  bind('playBtn', startGame);
  bind('retryBtn', startGame);
  bind('menuBtn', toMenu);
  bind('pauseBtn', pauseGame);
  bind('resumeBtn', resumeGame);
  bind('restartBtn', startGame);
  bind('soundBtn', function () {
    SND.setOn(!SND.isOn());
    el.soundBtn.textContent = SND.isOn() ? '🔊' : '🔇';
  });
  bind('pauseSoundBtn', function () {
    SND.setOn(!SND.isOn());
    el.pauseSoundBtn.textContent = SND.isOn() ? 'ЗВУК: ВКЛ' : 'ЗВУК: ВЫКЛ';
  });
  bind('skinPrev', function () { cycleSkin(-1); });
  bind('skinNext', function () { cycleSkin(1); });

  function cycleSkin(d) {
    var i = skinIdx;
    for (var n = 0; n < SKINS.length; n++) {
      i = (i + d + SKINS.length) % SKINS.length;
      if (skinUnlocked(i)) { skinIdx = i; break; }
    }
    Store.set('o_skin', skinIdx);
    refreshSkinLabel();
    SND.tick();
  }
  function refreshSkinLabel() {
    var s = SKINS[skinIdx];
    var lock = skinUnlocked(skinIdx) ? '' : ' 🔒';
    el.skinName.textContent = s.name + lock +
      (skinUnlocked(skinIdx) ? '' : ' (' + SKINS[skinIdx].need + ' очков)');
    el.skinName.style.color = s.c1;
  }

  // ================= HUD =================
  var lastScore = -1, lastCombo = -1;
  function updateHud(force) {
    if (!sim) return;
    var sc = SIM.score(sim);
    if (force || sc !== lastScore) { el.score.textContent = sc; lastScore = sc; }
    if (force || sim.combo !== lastCombo) {
      lastCombo = sim.combo;
      if (sim.combo > 1) {
        el.combo.textContent = '×' + sim.combo;
        el.combo.classList.remove('hidden');
        el.combo.classList.remove('pulse');
        void el.combo.offsetWidth;
        el.combo.classList.add('pulse');
      } else el.combo.classList.add('hidden');
    }
    el.focusBar.style.width = Math.round(sim.focus * 100) + '%';
    el.focusWrap.classList.toggle('draining', focusHeld && sim.state === 'fly');
    // усилители
    var pw = '';
    if (sim.shield) pw += '<span class="chip shield">🛡 ЩИТ</span>';
    if (sim.magnetT > 0) pw += '<span class="chip magnet">Магнит ' + Math.ceil(sim.magnetT) + 'с</span>';
    if (el.powerBox.innerHTML !== pw) el.powerBox.innerHTML = pw;
  }

  // ================= эффекты =================
  function spawnBurst(x, y, n, color, spd, life) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2;
      var v = spd * (0.35 + Math.random() * 0.75);
      parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: life * (0.6 + Math.random() * 0.6), t: 0, color: color, r: 1.5 + Math.random() * 2.5 });
    }
  }
  function addRing(x, y, max, color, life) {
    rings.push({ x: x, y: y, r: 6, max: max, t: 0, life: life, color: color });
  }
  function addPop(x, y, txt, color) {
    pops.push({ x: x, y: y, txt: txt, t: 0, life: 1.1, color: color || '#fff' });
  }

  function handleEvents() {
    if (!sim) return;
    var evs = SIM.drain(sim);
    for (var i = 0; i < evs.length; i++) {
      var e = evs[i];
      switch (e.type) {
        case 'launch':
          spawnBurst(e.x, e.y, 8, '#ffd9a0', 90, 0.5);
          break;
        case 'capture':
          addRing(e.x, e.y, e.body.captureR ? e.body.captureR + 40 : 70, '#7fd4ff', 0.55);
          spawnBurst(e.x, e.y, 12, '#bfe9ff', 130, 0.6);
          SND.capture(e.combo);
          if (e.fresh) addPop(e.x, e.y + 30, '×' + e.combo, '#7fd4ff');
          break;
        case 'spark':
          spawnBurst(e.x, e.y, 5, '#ffe07a', 70, 0.4);
          addPop(e.x, e.y, '+' + e.pts, '#ffe07a');
          SND.spark(sim.combo);
          break;
        case 'nearmiss':
          addPop(e.x, e.y, 'БЛИЗКО! +' + e.pts, '#9dff9d');
          spawnBurst(e.x, e.y, 6, '#9dff9d', 60, 0.45);
          SND.nearmiss();
          shake = Math.min(shake + 2, 7);
          break;
        case 'power':
          addPop(e.x, e.y + 24, e.kind === 'shield' ? 'ЩИТ' : e.kind === 'magnet' ? 'МАГНИТ' : 'ВАРП',
            e.kind === 'shield' ? '#8fd0ff' : e.kind === 'magnet' ? '#ff8fd0' : '#d08fff');
          spawnBurst(e.x, e.y, 14, '#ffffff', 120, 0.6);
          SND.power(e.kind);
          break;
        case 'shieldbreak':
          addRing(e.x, e.y, 80, '#8fd0ff', 0.5);
          spawnBurst(e.x, e.y, 18, '#8fd0ff', 160, 0.7);
          SND.shieldBreak();
          shake = Math.min(shake + 6, 12);
          break;
        case 'warp':
          addRing(e.x, e.y, 140, '#d08fff', 0.8);
          spawnBurst(e.x, e.y, 22, '#d08fff', 170, 0.8);
          addPop(e.x, e.y + 40, '+' + SIM.C.WARP_BONUS, '#d08fff');
          SND.power('warp');
          shake = Math.min(shake + 5, 12);
          break;
        case 'warpboost':
          spawnBurst(e.x, e.y, 16, '#d08fff', 150, 0.7);
          SND.power('warp');
          break;
        case 'death':
          spawnBurst(e.x, e.y, 34, '#ff9a6a', 240, 1.0);
          spawnBurst(e.x, e.y, 18, '#ffffff', 160, 0.7);
          addRing(e.x, e.y, 130, '#ff7a5a', 0.7);
          flash = 1; flashColor = '255,120,90';
          shake = 15;
          gameOver();
          break;
      }
    }
  }

  // ================= рисование =================
  function hash2(x, y) {
    var h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return h - Math.floor(h);
  }

  function drawBackground(cx, cy) {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#04050d');
    g.addColorStop(0.55, '#070812');
    g.addColorStop(1, '#0a0a17');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // туманности (параллакс)
    var nebulas = [
      { par: 0.12, r: 460, c: '80,40,160', x: 140, step: 2200 },
      { par: 0.2, r: 560, c: '30,90,140', x: -220, step: 2600 },
      { par: 0.16, r: 420, c: '150,50,90', x: 320, step: 3100 }
    ];
    for (var n = 0; n < nebulas.length; n++) {
      var nb = nebulas[n];
      var wy = cy * nb.par;
      var k0 = Math.floor((wy - nb.r) / nb.step);
      for (var k = k0; k < k0 + 3; k++) {
        var yy = k * nb.step + (k % 2 ? 400 : 0);
        var sx = nb.x + W * 0.5 - cx * nb.par;
        var sy = H * 0.5 - (yy - wy);
        if (sy < -nb.r || sy > H + nb.r) continue;
        var rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, nb.r);
        rg.addColorStop(0, 'rgba(' + nb.c + ',0.075)');
        rg.addColorStop(1, 'rgba(' + nb.c + ',0)');
        ctx.fillStyle = rg;
        ctx.fillRect(sx - nb.r, sy - nb.r, nb.r * 2, nb.r * 2);
      }
    }

    // звёзды: 3 слоя
    var layers = [
      { par: 0.25, cell: 130, sz: 0.9, a: 0.5 },
      { par: 0.45, cell: 95, sz: 1.2, a: 0.7 },
      { par: 0.7, cell: 70, sz: 1.6, a: 0.95 }
    ];
    for (var li = 0; li < layers.length; li++) {
      var L = layers[li];
      var ox = cx * L.par, oy = cy * L.par;
      var x0 = Math.floor((ox - W / 2) / L.cell) - 1;
      var x1 = Math.floor((ox + W / 2) / L.cell) + 1;
      var y0 = Math.floor((oy - H / 2) / L.cell) - 1;
      var y1 = Math.floor((oy + H / 2) / L.cell) + 1;
      for (var gx = x0; gx <= x1; gx++) {
        for (var gy = y0; gy <= y1; gy++) {
          var h1 = hash2(gx * 3.7 + li * 13.1, gy * 5.3 + li * 7.7);
          var h2 = hash2(gx * 9.1 + li * 3.3, gy * 2.9 + li * 11.3);
          var h3 = hash2(gx * 5.7 + li * 17.9, gy * 7.1 + li * 5.1);
          var sx2 = (gx * L.cell + h1 * L.cell - ox) + W / 2;
          var sy2 = (gy * L.cell + h2 * L.cell - oy) + H / 2;
          if (sx2 < 0 || sx2 > W || sy2 < 0 || sy2 > H) continue;
          var tw = 0.65 + 0.35 * Math.sin(simT * (1.5 + h3 * 3) + h1 * 20);
          ctx.globalAlpha = L.a * tw * (0.4 + h3 * 0.6);
          ctx.fillStyle = h3 > 0.85 ? '#ffe9c9' : (h3 > 0.6 ? '#cfe0ff' : '#ffffff');
          ctx.fillRect(sx2, sy2, L.sz, L.sz);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawBody(b, t) {
    ctx.save();
    ctx.translate(b.x, b.y);

    if (b.type === 'planet') {
      if (b.ringed) {
        ctx.save();
        ctx.rotate(-0.5);
        ctx.strokeStyle = 'rgba(210,200,170,0.55)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 0, b.r * 1.75, b.r * 0.5, 0, Math.PI, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      var hue = b.hue || 210;
      var pg = ctx.createRadialGradient(-b.r * 0.35, -b.r * 0.35, b.r * 0.1, 0, 0, b.r);
      pg.addColorStop(0, 'hsl(' + hue + ',58%,66%)');
      pg.addColorStop(1, 'hsl(' + hue + ',52%,34%)');
      ctx.fillStyle = pg;
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      // полосы
      ctx.save();
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = 'hsla(' + hue + ',50%,72%,0.35)';
      ctx.fillRect(-b.r, -b.r * 0.35, b.r * 2, b.r * 0.28);
      ctx.fillRect(-b.r, b.r * 0.18, b.r * 2, b.r * 0.2);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(-b.r, b.r * 0.52, b.r * 2, b.r * 0.6);
      ctx.restore();
      if (b.ringed) {
        ctx.save();
        ctx.rotate(-0.5);
        ctx.strokeStyle = 'rgba(230,220,190,0.8)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(0, 0, b.r * 1.75, b.r * 0.5, 0, 0, Math.PI);
        ctx.stroke();
        ctx.restore();
      }
    } else if (b.type === 'star') {
      var hue2 = b.hue || 48;
      var rr = b.r * (1 + 0.025 * Math.sin(t * 6 + b.phase));
      var glow = ctx.createRadialGradient(0, 0, rr * 0.4, 0, 0, rr * 2.3);
      glow.addColorStop(0, 'hsla(' + hue2 + ',100%,72%,0.55)');
      glow.addColorStop(0.45, 'hsla(' + hue2 + ',95%,60%,0.22)');
      glow.addColorStop(1, 'hsla(' + hue2 + ',95%,55%,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, rr * 2.3, 0, Math.PI * 2); ctx.fill();
      var sg = ctx.createRadialGradient(0, 0, 0, 0, 0, rr);
      sg.addColorStop(0, '#ffffff');
      sg.addColorStop(0.55, 'hsl(' + hue2 + ',100%,80%)');
      sg.addColorStop(1, 'hsl(' + hue2 + ',95%,62%)');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(0, 0, rr, 0, Math.PI * 2); ctx.fill();
    } else if (b.type === 'blackhole') {
      // диск аккреции
      ctx.save();
      ctx.rotate(t * 0.7 + b.phase);
      for (var i = 0; i < 3; i++) {
        var rr2 = b.r * (1.7 + i * 0.55);
        ctx.strokeStyle = ['rgba(255,170,80,0.75)', 'rgba(255,110,190,0.5)', 'rgba(150,120,255,0.4)'][i];
        ctx.lineWidth = 5 - i;
        ctx.beginPath();
        ctx.ellipse(0, 0, rr2, rr2 * 0.42, 0, i * 0.7, i * 0.7 + Math.PI * 1.35);
        ctx.stroke();
      }
      ctx.restore();
      // фотонное кольцо
      ctx.strokeStyle = 'rgba(255,240,210,0.9)';
      ctx.lineWidth = 2;
      ctx.shadowColor = 'rgba(255,220,160,0.9)';
      ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.arc(0, 0, b.r * 1.16, 0, Math.PI * 2); ctx.stroke();
      ctx.shadowBlur = 0;
      // ядро
      ctx.fillStyle = '#000005';
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
    } else if (b.type === 'pulsar') {
      var pg2 = ctx.createRadialGradient(0, 0, 0, 0, 0, b.r * 3.4);
      pg2.addColorStop(0, 'rgba(200,230,255,0.5)');
      pg2.addColorStop(1, 'rgba(120,170,255,0)');
      ctx.fillStyle = pg2;
      ctx.beginPath(); ctx.arc(0, 0, b.r * 3.4, 0, Math.PI * 2); ctx.fill();
      if (b.beams) {
        for (var s2 = 0; s2 < 2; s2++) {
          var ang = b.beams.angle + s2 * Math.PI;
          ctx.save();
          ctx.rotate(ang);
          var bg = ctx.createLinearGradient(0, 0, b.beams.len, 0);
          bg.addColorStop(0, 'rgba(255,255,255,0.95)');
          bg.addColorStop(0.6, 'rgba(150,200,255,0.55)');
          bg.addColorStop(1, 'rgba(120,170,255,0)');
          ctx.fillStyle = bg;
          ctx.beginPath();
          ctx.moveTo(0, -b.beams.w);
          ctx.lineTo(b.beams.len, -b.beams.w * 0.35);
          ctx.lineTo(b.beams.len, b.beams.w * 0.35);
          ctx.lineTo(0, b.beams.w);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.fillStyle = '#ffffff';
      ctx.shadowColor = '#bfe4ff';
      ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
    } else if (b.type === 'redgiant') {
      var rr3 = SIM.surfaceR(b, t);
      var maxR = b.r * (1 + b.pulse.amp);
      // предупреждающее кольцо максимального размера
      ctx.strokeStyle = 'rgba(255,120,70,0.22)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 8]);
      ctx.beginPath(); ctx.arc(0, 0, maxR, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      var glow2 = ctx.createRadialGradient(0, 0, rr3 * 0.5, 0, 0, rr3 * 1.9);
      glow2.addColorStop(0, 'hsla(' + (b.hue || 18) + ',100%,60%,0.5)');
      glow2.addColorStop(1, 'hsla(' + (b.hue || 18) + ',100%,50%,0)');
      ctx.fillStyle = glow2;
      ctx.beginPath(); ctx.arc(0, 0, rr3 * 1.9, 0, Math.PI * 2); ctx.fill();
      var rg2 = ctx.createRadialGradient(-rr3 * 0.2, -rr3 * 0.2, 0, 0, 0, rr3);
      rg2.addColorStop(0, '#fff2d0');
      rg2.addColorStop(0.5, 'hsl(' + (b.hue || 18) + ',95%,62%)');
      rg2.addColorStop(1, 'hsl(' + (b.hue || 18) + ',90%,42%)');
      ctx.fillStyle = rg2;
      ctx.beginPath(); ctx.arc(0, 0, rr3, 0, Math.PI * 2); ctx.fill();
    } else if (b.type === 'asteroid') {
      ctx.rotate(b.angle || 0);
      var ag = ctx.createLinearGradient(-b.r, -b.r, b.r, b.r);
      ag.addColorStop(0, '#8d8d99');
      ag.addColorStop(1, '#4a4a56');
      ctx.fillStyle = ag;
      ctx.strokeStyle = '#33333d';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      var vs = b.verts || [[b.r, 0], [0, b.r], [-b.r, 0], [0, -b.r]];
      ctx.moveTo(vs[0][0], vs[0][1]);
      for (var v = 1; v < vs.length; v++) ctx.lineTo(vs[v][0], vs[v][1]);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    }

    // индикатор зоны захвата
    if (b.captureR > 0 || b.type === 'redgiant') {
      var zr = (b.type === 'redgiant') ? b.r * (1 + b.pulse.amp) + 18 : b.captureR;
      ctx.strokeStyle = 'rgba(130,200,255,0.16)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 7]);
      ctx.beginPath(); ctx.arc(0, 0, zr, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawShip(x, y, ang, skin, t, opts) {
    opts = opts || {};
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    var c1 = skin.c1, c2 = skin.c2;
    if (skin.shape === 4) {
      var hue = (t * 90) % 360;
      c1 = 'hsl(' + hue + ',90%,85%)';
      c2 = 'hsl(' + (hue + 70) + ',90%,60%)';
    }
    if (opts.thrust) {
      var fl = 6 + Math.random() * 7;
      ctx.fillStyle = 'rgba(255,190,90,0.85)';
      ctx.beginPath();
      ctx.moveTo(-8, -3.5);
      ctx.lineTo(-8 - fl, 0);
      ctx.lineTo(-8, 3.5);
      ctx.closePath();
      ctx.fill();
    }
    var g = ctx.createLinearGradient(12, 0, -8, 0);
    g.addColorStop(0, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    switch (skin.shape) {
      case 0:
        ctx.moveTo(13, 0); ctx.lineTo(-8, 7); ctx.lineTo(-4, 0); ctx.lineTo(-8, -7);
        break;
      case 1:
        ctx.moveTo(15, 0); ctx.lineTo(-7, 5.5); ctx.lineTo(-3, 0); ctx.lineTo(-7, -5.5);
        break;
      case 2:
        ctx.moveTo(14, 0); ctx.lineTo(-4, 8); ctx.lineTo(-9, 3); ctx.lineTo(-6, 0); ctx.lineTo(-9, -3); ctx.lineTo(-4, -8);
        break;
      case 3:
        ctx.moveTo(12, 0); ctx.lineTo(0, 8); ctx.lineTo(-10, 0); ctx.lineTo(0, -8);
        break;
      default:
        ctx.moveTo(13, 0); ctx.lineTo(-6, 7); ctx.lineTo(-2, 0); ctx.lineTo(-6, -7);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // кабина
    ctx.fillStyle = 'rgba(10,20,40,0.85)';
    ctx.beginPath(); ctx.arc(3, 0, 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    if (opts.shield) {
      ctx.strokeStyle = 'rgba(140,210,255,' + (0.55 + 0.3 * Math.sin(t * 8)) + ')';
      ctx.lineWidth = 2;
      ctx.shadowColor = 'rgba(140,210,255,0.8)';
      ctx.shadowBlur = 8;
      ctx.beginPath(); ctx.arc(x, y, 16, 0, Math.PI * 2); ctx.stroke();
      ctx.shadowBlur = 0;
    }
  }

  function drawSpark(sp, t) {
    var bob = Math.sin(t * 3 + sp.ph) * 2;
    var x = sp.x, y = sp.y + bob;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 1.5 + sp.ph);
    ctx.fillStyle = '#ffe07a';
    ctx.shadowColor = '#ffcf4a';
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.moveTo(0, -5.5); ctx.lineTo(1.8, -1.8); ctx.lineTo(5.5, 0); ctx.lineTo(1.8, 1.8);
    ctx.lineTo(0, 5.5); ctx.lineTo(-1.8, 1.8); ctx.lineTo(-5.5, 0); ctx.lineTo(-1.8, -1.8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.shadowBlur = 0;
  }

  function drawPower(p, t) {
    var bob = Math.sin(t * 2.6 + p.ph) * 3;
    ctx.save();
    ctx.translate(p.x, p.y + bob);
    var col = p.kind === 'shield' ? '#8fd0ff' : p.kind === 'magnet' ? '#ff8fd0' : '#d08fff';
    ctx.strokeStyle = col;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.shadowColor = col;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = Math.PI / 3 * i - Math.PI / 6;
      var xx = Math.cos(a) * 11, yy = Math.sin(a) * 11;
      if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy);
    }
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (p.kind === 'shield') {
      ctx.moveTo(-4, -5); ctx.lineTo(0, -7); ctx.lineTo(4, -5); ctx.lineTo(4, 1);
      ctx.quadraticCurveTo(0, 6, -4, 1); ctx.closePath();
    } else if (p.kind === 'magnet') {
      ctx.arc(0, 1, 5, Math.PI, 0);
      ctx.moveTo(-5, 1); ctx.lineTo(-5, -3);
      ctx.moveTo(5, 1); ctx.lineTo(5, -3);
    } else {
      ctx.moveTo(-5, 5); ctx.quadraticCurveTo(6, 0, -5, -5);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawPrediction(sw) {
    var p = SIM.predict(sw, 1.7, 1 / 60);
    var pts = p.pts;
    ctx.save();
    for (var i = 0; i < pts.length; i += 2) {
      var a = 0.5 * (1 - i / pts.length) + 0.06;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#9fd8ff';
      ctx.beginPath();
      ctx.arc(pts[i].x, pts[i].y, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // подсветка зоны, в которую ведёт линия
    if (p.entered && p.entered !== sw.current) {
      var b = p.entered;
      var zr = SIM.effCaptureR(b, sw.t);
      var pu = 0.45 + 0.3 * Math.sin(sw.t * 6);
      ctx.strokeStyle = 'rgba(160,255,220,' + pu + ')';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.arc(b.x, b.y, zr + 6, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawTether(sw) {
    if (sw.state !== 'fly') return;
    var na = SIM.nearestAnchor(sw);
    if (!na) return;
    var d = na.dist;
    if (d < 240) return;
    var ratio = Math.min(1, Math.max(0, (d - 240) / (SIM.C.TETHER_MAX - 240)));
    var col = 'rgba(' + Math.round(255 * ratio) + ',' + Math.round(255 * (1 - ratio)) + ',90,0.75)';
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    ctx.moveTo(sw.ship.x, sw.ship.y);
    ctx.lineTo(na.body.x, na.body.y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  var simT = 0;

  function render(t) {
    var cx, cy, sx, sy;
    var s = (mode === 'menu') ? demo : sim;
    if (s) {
      // камера
      var lead = 0.12 * (H / S) + Math.max(0, Math.min(s.ship.vy * 0.3, 0.22 * (H / S)));
      var tx = s.ship.x;
      var ty = s.ship.y - lead;
      if (mode === 'menu') {
        cam.x += (tx - cam.x) * 0.06;
        cam.y += (ty - cam.y) * 0.06;
      } else {
        cam.x += (tx - cam.x) * 0.14;
        cam.y += (ty - cam.y) * 0.14;
      }
    }
    var shx = 0, shy = 0;
    if (shake > 0.1) {
      shx = (Math.random() - 0.5) * shake * 2;
      shy = (Math.random() - 0.5) * shake * 2;
    }
    var rcx = cam.x + shx, rcy = cam.y + shy;

    // фон в экранных координатах
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    drawBackground(rcx, rcy);

    // мир
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(S, S);
    ctx.translate(-rcx, -rcy);

    if (s) {
      var world = s;
      var t2 = simT;

      // тела (сначала дальние/низкие — порядок массива и так снизу вверх)
      for (var i = 0; i < world.bodies.length; i++) {
        var b = world.bodies[i];
        if (Math.abs(b.x - rcx) > W / S / 2 + 300 || Math.abs(b.y - rcy) > H / S / 2 + 340) continue;
        drawBody(b, t2);
      }

      // искры и усилители
      for (var j = 0; j < world.sparks.length; j++) {
        var sp = world.sparks[j];
        if (sp.got) continue;
        if (Math.abs(sp.x - rcx) > W / S / 2 + 40 || Math.abs(sp.y - rcy) > H / S / 2 + 40) continue;
        drawSpark(sp, t2);
      }
      for (var k = 0; k < world.powers.length; k++) {
        var pw = world.powers[k];
        if (pw.got) continue;
        drawPower(pw, t2);
      }

      // прицельная линия и трос
      if (world.state === 'orbit' || world.state === 'fly') drawPrediction(world);
      drawTether(world);

      // след
      if (trail.length > 1) {
        var sk = curSkin();
        for (var m = 1; m < trail.length; m++) {
          var a = (m / trail.length) * 0.5;
          ctx.globalAlpha = a;
          ctx.strokeStyle = sk.shape === 4 ? 'hsl(' + ((t2 * 90) % 360) + ',90%,75%)' : sk.c1;
          ctx.lineWidth = (m / trail.length) * 3.4;
          ctx.beginPath();
          ctx.moveTo(trail[m - 1].x, trail[m - 1].y);
          ctx.lineTo(trail[m].x, trail[m].y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      // корабль
      if (world.state !== 'dead') {
        var ang = Math.atan2(world.ship.vy, world.ship.vx);
        drawShip(world.ship.x, world.ship.y, ang, curSkin(), t2, {
          thrust: world.state === 'fly',
          shield: world.shield
        });
      }

      // кольца, частицы, всплывающие очки (мировые)
      for (var r = 0; r < rings.length; r++) {
        var rg = rings[r];
        var pr = rg.t / rg.life;
        if (pr >= 1) continue;
        ctx.globalAlpha = (1 - pr) * 0.85;
        ctx.strokeStyle = rg.color;
        ctx.lineWidth = 2.5 * (1 - pr) + 0.5;
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r + (rg.max - rg.r) * pr, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      for (var q = 0; q < parts.length; q++) {
        var pa = parts[q];
        var la = 1 - pa.t / pa.life;
        if (la <= 0) continue;
        ctx.globalAlpha = la;
        ctx.fillStyle = pa.color;
        ctx.beginPath();
        ctx.arc(pa.x, pa.y, pa.r * la + 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.textAlign = 'center';
      ctx.font = 'bold 15px system-ui, sans-serif';
      for (var z = 0; z < pops.length; z++) {
        var pp = pops[z];
        var lp = pp.t / pp.life;
        if (lp >= 1) continue;
        ctx.globalAlpha = 1 - lp * lp;
        ctx.fillStyle = pp.color;
        ctx.fillText(pp.txt, pp.x, pp.y - lp * 34);
      }
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    // виньетка и вспышка (экран)
    var vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.max(W, H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);

    if (mode === 'playing' && sim && sim.focusActive) {
      ctx.fillStyle = 'rgba(70,120,255,0.07)';
      ctx.fillRect(0, 0, W, H);
    }
    if (flash > 0.01) {
      ctx.fillStyle = 'rgba(' + flashColor + ',' + (flash * 0.55) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  }

  // ================= цикл =================
  var lastT = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (!lastT) lastT = now;
    var dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    simT += dt;

    if (mode === 'menu') {
      if (!demo) startDemo();
      demoStep(demo, dt);
      if (demo) {
        SIM.step(demo, dt);
        var evs = SIM.drain(demo);
        for (var i = 0; i < evs.length; i++) {
          var e = evs[i];
          if (e.type === 'capture') { addRing(e.x, e.y, 60, '#7fd4ff', 0.5); }
          if (e.type === 'death') { spawnBurst(e.x, e.y, 26, '#ff9a6a', 200, 0.9); flash = 0.7; flashColor = '255,120,90'; }
        }
      }
      SND.music(dt);
    } else if (mode === 'playing') {
      SIM.step(sim, dt);
      handleEvents();
      updateHud(false);
      SND.music(dt);
    } else if (mode === 'dead') {
      if (sim) SIM.step(sim, dt);   // deathT тикает
      handleEvents();
      SND.music(dt);
      if (sim && !deadShown && sim.deathT > 0.85) {
        deadShown = true;
        el.dead.classList.remove('hidden');
        el.hud.classList.add('hidden');
      }
    }
    // paused: ничего не двигаем

    // общие обновления эффектов
    for (var r = rings.length - 1; r >= 0; r--) {
      rings[r].t += dt;
      if (rings[r].t >= rings[r].life) rings.splice(r, 1);
    }
    for (var p = parts.length - 1; p >= 0; p--) {
      var pa = parts[p];
      pa.t += dt;
      pa.x += pa.vx * dt; pa.y += pa.vy * dt;
      pa.vx *= 0.94; pa.vy *= 0.94;
      if (pa.t >= pa.life) parts.splice(p, 1);
    }
    for (var z = pops.length - 1; z >= 0; z--) {
      pops[z].t += dt;
      if (pops[z].t >= pops[z].life) pops.splice(z, 1);
    }
    if (flash > 0) flash = Math.max(0, flash - dt * 1.6);
    shake = Math.max(0, shake - dt * 16);

    // след корабля
    var active = (mode === 'playing' || mode === 'menu') ? (mode === 'menu' ? demo : sim) : null;
    if (active && active.state !== 'dead') {
      trail.push({ x: active.ship.x, y: active.ship.y });
      if (trail.length > 26) trail.shift();
    } else if (trail.length && mode === 'playing' && sim && sim.state === 'dead') {
      trail.shift();
    }

    render(dt);
  }

  // ================= старт =================
  el.soundBtn.textContent = soundOn ? '🔊' : '🔇';
  el.menuBest.textContent = best;
  refreshSkinLabel();
  startDemo();
  toMenu();
  requestAnimationFrame(frame);

  // безопасный сброс для отладки
  window.__orbita = { get mode() { return mode; }, get sim() { return sim; } };
})();
