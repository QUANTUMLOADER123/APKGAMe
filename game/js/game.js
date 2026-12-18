/* SHIFT//ZERO — offline canvas game. No network, no external assets. */
(function () {
  'use strict';

  const LEVELS = window.SHIFT_LEVELS || [];
  const WORLD = 1000;
  const TAU = Math.PI * 2;
  const SAVE_KEY = 'shiftzero.save.v1';
  const $ = (id) => document.getElementById(id);
  const canvas = $('gameCanvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const ui = {
    hud: $('hud'), hudLevel: $('hudLevel'), hudName: $('hudName'), hudObjective: $('hudObjective'),
    hudTimer: $('hudTimer'), hudHp: $('hudHp'), pauseBtn: $('pauseBtn'),
    layerA: $('layerA'), layerB: $('layerB'), introBanner: $('introBanner'),
    introKicker: $('introKicker'), introTitle: $('introTitle'), introText: $('introText'),
    toast: $('toast'), titleScreen: $('titleScreen'), levelsScreen: $('levelsScreen'),
    howScreen: $('howScreen'), pauseScreen: $('pauseScreen'), resultScreen: $('resultScreen'),
    titleProgress: $('titleProgress'), progressLabel: $('progressLabel'), levelGrid: $('levelGrid'),
    soundBtn: $('soundBtn'), pauseLevel: $('pauseLevel'), resultKicker: $('resultKicker'),
    resultTitle: $('resultTitle'), resultStars: $('resultStars'), resultSubtitle: $('resultSubtitle'),
    resultStats: $('resultStats'), nextBtn: $('nextBtn'), retryBtn: $('retryBtn'),
    touchControls: $('touchControls'), joystick: $('joystick'), joystickKnob: $('joystickKnob'),
    shiftButton: $('shiftButton'), desktopHint: $('desktopHint')
  };
  const screens = {
    title: ui.titleScreen, levels: ui.levelsScreen, how: ui.howScreen,
    pause: ui.pauseScreen, result: ui.resultScreen
  };

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const matchesLayer = (objectLayer, currentLayer) => objectLayer === 2 || objectLayer === currentLayer;
  const layerColor = (objectLayer) => objectLayer === 1 ? '#ff62d4' : objectLayer === 0 ? '#63f3ff' : '#c4d5ff';
  const formatTime = (seconds) => {
    const safe = Math.max(0, Math.floor(seconds || 0));
    return String(Math.floor(safe / 60)).padStart(2, '0') + ':' + String(safe % 60).padStart(2, '0');
  };
  const random = (min, max) => min + Math.random() * (max - min);

  function loadSave() {
    const fallback = { unlocked: 1, levels: {}, settings: { sound: true, reducedMotion: false } };
    try {
      const parsed = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (!parsed || typeof parsed !== 'object') return fallback;
      return {
        unlocked: clamp(Number(parsed.unlocked) || 1, 1, LEVELS.length || 1),
        levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
        settings: { ...fallback.settings, ...(parsed.settings || {}) }
      };
    } catch (_) {
      return fallback;
    }
  }

  let save = loadSave();
  let phase = 'menu';
  let currentScreen = 'title';
  let currentLevel = 0;
  let level = null;
  let player = { x: 500, y: 500, r: 17, inv: 0, trail: [] };
  let layer = 0;
  let layerBlend = 0;
  let layerFlash = 0;
  let elapsed = 0;
  let hp = 3;
  let hits = 0;
  let shifts = 0;
  let perfectShifts = 0;
  let collected = 0;
  let introTimer = 0;
  let toastTimer = 0;
  let shiftCooldown = 0;
  let endTimer = 0;
  let endSuccess = false;
  let shake = 0;
  let flash = 0;
  let bullets = [];
  let particles = [];
  let floaters = [];
  let keys = Object.create(null);
  let touchMove = { x: 0, y: 0 };
  let touchActive = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window);
  let joystickPointer = null;
  let lastFrame = performance.now();
  let lastHudUpdate = 0;
  let attractTime = 0;
  let view = { w: 1, h: 1, dpr: 1, scale: 1, ox: 0, oy: 0 };
  let starsBackground = Array.from({ length: 70 }, () => ({
    x: Math.random(), y: Math.random(), size: random(.5, 1.8), phase: random(0, TAU)
  }));

  class AudioEngine {
    constructor() {
      this.context = null;
      this.master = null;
      this.drone = null;
      this.droneGain = null;
      this.enabled = save.settings.sound !== false;
    }
    ensure() {
      if (!this.enabled) return;
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      if (!this.context) {
        this.context = new AudioContext();
        this.master = this.context.createGain();
        this.master.gain.value = .7;
        this.master.connect(this.context.destination);
      }
      if (this.context.state === 'suspended') this.context.resume().catch(() => {});
    }
    setEnabled(enabled) {
      this.enabled = enabled;
      if (enabled) this.ensure();
      if (this.master && this.context) {
        this.master.gain.setTargetAtTime(enabled ? .7 : 0, this.context.currentTime, .03);
      }
      if (!enabled) this.setDrone(false);
    }
    tone(frequency, duration = .12, type = 'sine', volume = .045, slide = 0) {
      if (!this.enabled) return;
      this.ensure();
      if (!this.context || !this.master) return;
      const now = this.context.currentTime;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, now);
      if (slide) oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, frequency + slide), now + duration);
      gain.gain.setValueAtTime(.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + .012);
      gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
      oscillator.connect(gain);
      gain.connect(this.master);
      oscillator.start(now);
      oscillator.stop(now + duration + .02);
    }
    noise(duration = .12, volume = .035) {
      if (!this.enabled) return;
      this.ensure();
      if (!this.context || !this.master) return;
      const length = Math.max(1, Math.floor(this.context.sampleRate * duration));
      const buffer = this.context.createBuffer(1, length, this.context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const source = this.context.createBufferSource();
      const gain = this.context.createGain();
      source.buffer = buffer;
      gain.gain.value = volume;
      source.connect(gain);
      gain.connect(this.master);
      source.start();
    }
    startDrone() {
      if (!this.enabled) return;
      this.ensure();
      if (!this.context || this.drone) return;
      const now = this.context.currentTime;
      this.droneGain = this.context.createGain();
      this.droneGain.gain.value = .008;
      this.droneGain.connect(this.master);
      const filter = this.context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      filter.connect(this.droneGain);
      this.drone = [55, 82.5].map((frequency, index) => {
        const oscillator = this.context.createOscillator();
        oscillator.type = index ? 'triangle' : 'sine';
        oscillator.frequency.value = frequency;
        oscillator.connect(filter);
        oscillator.start(now);
        return oscillator;
      });
    }
    setDrone(active) {
      if (!this.context || !this.droneGain) return;
      this.droneGain.gain.setTargetAtTime(active && this.enabled ? .014 : .004, this.context.currentTime, .15);
    }
    shift(nextLayer) {
      this.tone(nextLayer ? 310 : 440, .11, 'triangle', .055, nextLayer ? 170 : -130);
      this.tone(nextLayer ? 620 : 880, .07, 'sine', .025, 80);
    }
    denied() { this.tone(95, .09, 'square', .025, -25); }
    core() { this.tone(660, .1, 'sine', .05, 220); this.tone(990, .16, 'triangle', .035, 180); }
    hit() { this.noise(.18, .07); this.tone(110, .2, 'sawtooth', .05, -60); }
    win() { [440, 554, 659, 880].forEach((note, i) => setTimeout(() => this.tone(note, .25, 'triangle', .045, 40), i * 85)); }
    fail() { this.tone(180, .35, 'sawtooth', .05, -110); this.noise(.25, .04); }
  }
  const audio = new AudioEngine();

  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (_) { /* file:// storage can be unavailable */ }
  }
  function haptic(pattern) {
    if (save.settings.reducedMotion) return;
    if (window.AndroidBridge && typeof window.AndroidBridge.vibrate === 'function') {
      window.AndroidBridge.vibrate(Array.isArray(pattern) ? pattern[0] : pattern);
    } else if (navigator.vibrate) navigator.vibrate(pattern);
  }
  function totalStars() {
    return Object.values(save.levels).reduce((sum, record) => sum + (Number(record.stars) || 0), 0);
  }
  function updateSoundLabel() {
    ui.soundBtn.textContent = 'ЗВУК: ' + (audio.enabled ? 'ВКЛ' : 'ВЫКЛ');
  }
  function toggleSound() {
    audio.setEnabled(!audio.enabled);
    save.settings.sound = audio.enabled;
    persist();
    updateSoundLabel();
    if (audio.enabled) { audio.startDrone(); audio.tone(520, .08, 'sine', .035, 100); }
  }

  function hideScreens() {
    Object.values(screens).forEach((screen) => screen.classList.add('hidden'));
  }
  function setGameChrome(visible) {
    ui.hud.classList.toggle('hidden', !visible);
    ui.touchControls.classList.toggle('hidden', !visible || !touchActive);
    ui.desktopHint.classList.toggle('hidden', !visible || touchActive);
  }
  function goTitle() {
    phase = 'menu'; currentScreen = 'title'; level = null;
    hideScreens(); ui.titleScreen.classList.remove('hidden'); setGameChrome(false);
    ui.introBanner.classList.add('hidden'); ui.toast.classList.add('hidden');
    ui.titleProgress.textContent = totalStars() + ' / ' + (LEVELS.length * 3) + ' ★';
    updateSoundLabel(); audio.setDrone(false);
  }
  function goLevels() {
    phase = 'menu'; currentScreen = 'levels'; level = null;
    renderLevelGrid(); hideScreens(); ui.levelsScreen.classList.remove('hidden'); setGameChrome(false);
    ui.introBanner.classList.add('hidden'); ui.toast.classList.add('hidden'); audio.setDrone(false);
  }
  function goHow() {
    phase = 'menu'; currentScreen = 'how'; level = null;
    hideScreens(); ui.howScreen.classList.remove('hidden'); setGameChrome(false); audio.setDrone(false);
  }
  function renderLevelGrid() {
    ui.progressLabel.textContent = totalStars() + ' / ' + (LEVELS.length * 3) + ' ★';
    ui.levelGrid.innerHTML = LEVELS.map((item, index) => {
      const unlocked = index < save.unlocked;
      const record = save.levels[item.id] || {};
      const starCount = Number(record.stars) || 0;
      const classes = ['level-card', unlocked ? '' : 'locked', index === save.unlocked - 1 && starCount < 3 ? 'current' : ''].join(' ');
      const best = record.bestTime ? 'ЛУЧШЕ ' + formatTime(record.bestTime) : (unlocked ? 'НЕ ПРОЙДЕН' : 'ЗАБЛОКИРОВАН');
      return '<button type="button" class="' + classes + '" data-level="' + index + '" ' + (unlocked ? '' : 'disabled') + '>' +
        '<span class="level-number">СЕКТОР ' + String(item.id).padStart(2, '0') + '</span>' +
        '<span class="level-title">' + item.name + '</span>' +
        '<span class="level-stars">' + '★'.repeat(starCount) + '☆'.repeat(3 - starCount) + '</span>' +
        '<span class="level-best">' + best + '</span></button>';
    }).join('');
  }

  function startLevel(index) {
    if (index < 0 || index >= LEVELS.length || index >= save.unlocked) return;
    audio.ensure(); audio.startDrone();
    currentLevel = index;
    level = JSON.parse(JSON.stringify(LEVELS[index]));
    level.walls.forEach((wall) => {
      wall.baseX = wall.x; wall.baseY = wall.y;
      if (wall.move) wall.move.phase = wall.move.phase || 0;
    });
    level.enemies.forEach((enemy) => {
      enemy.homeX = enemy.x; enemy.homeY = enemy.y;
      if (enemy.type === 'sentinel') {
        enemy.cooldown = enemy.cooldown == null ? enemy.rate * .65 : enemy.cooldown;
        enemy.charge = 0;
      }
      if (enemy.type === 'boss') { enemy.phase = 0; enemy.attack = 1.4; enemy.burst = 3.2; }
    });
    level.cores.forEach((core) => { core.collected = false; });
    player = { x: level.spawn.x, y: level.spawn.y, r: 17, inv: 0, trail: [] };
    layer = 0; layerBlend = 0; layerFlash = 0; elapsed = 0; hp = 3; hits = 0; shifts = 0;
    perfectShifts = 0; collected = 0; introTimer = 2.7; toastTimer = 0; shiftCooldown = 0;
    bullets = []; particles = []; floaters = []; shake = 0; flash = 0; endTimer = 0;
    phase = 'playing'; currentScreen = 'game';
    hideScreens(); setGameChrome(true);
    ui.introKicker.textContent = 'СЕКТОР ' + String(level.id).padStart(2, '0');
    ui.introTitle.textContent = level.name;
    ui.introText.textContent = level.hint;
    ui.introBanner.classList.remove('hidden');
    ui.toast.classList.add('hidden');
    updateHUD(true); audio.setDrone(true);
    lastFrame = performance.now();
  }

  function pauseGame() {
    if (phase !== 'playing') return;
    phase = 'paused'; currentScreen = 'pause';
    ui.pauseLevel.textContent = 'Сектор ' + String(level.id).padStart(2, '0') + ' · ' + level.name;
    hideScreens(); ui.pauseScreen.classList.remove('hidden'); setGameChrome(false);
    audio.setDrone(false);
  }
  function resumeGame() {
    if (phase !== 'paused') return;
    phase = 'playing'; currentScreen = 'game'; hideScreens(); setGameChrome(true);
    audio.setDrone(true); lastFrame = performance.now();
  }
  function togglePause() {
    if (phase === 'playing') pauseGame();
    else if (phase === 'paused') resumeGame();
  }

  function showToast(message, duration = 1.5) {
    ui.toast.textContent = message;
    ui.toast.classList.remove('hidden');
    toastTimer = duration;
  }
  function addFloater(text, x, y, color = '#63f3ff') {
    floaters.push({ text, x, y, color, life: 1.1, maxLife: 1.1 });
    if (floaters.length > 24) floaters.shift();
  }
  function burst(x, y, color, count = 14, speed = 150) {
    for (let i = 0; i < count; i++) {
      const angle = random(0, TAU);
      const velocity = random(speed * .25, speed);
      particles.push({
        x, y, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity,
        life: random(.25, .75), maxLife: .75, color, size: random(2, 5)
      });
    }
    if (particles.length > 320) particles.splice(0, particles.length - 320);
  }

  function updateHUD(force = false) {
    if (!level || (!force && elapsed - lastHudUpdate < .08)) return;
    lastHudUpdate = elapsed;
    const total = level.cores.length;
    ui.hudLevel.textContent = 'СЕКТОР ' + String(level.id).padStart(2, '0');
    ui.hudName.textContent = level.name;
    ui.hudObjective.textContent = collected === total ? 'ВЫХОД ОТКРЫТ' : 'ЯДРА ' + collected + ' / ' + total;
    ui.hudTimer.textContent = formatTime(elapsed);
    ui.hudHp.textContent = '◆ '.repeat(hp) + '◇ '.repeat(3 - hp);
    ui.layerA.classList.toggle('active', layer === 0);
    ui.layerB.classList.toggle('active', layer === 1);
  }

  function circleRectCollision(x, y, radius, rect) {
    const nearestX = clamp(x, rect.x, rect.x + rect.w);
    const nearestY = clamp(y, rect.y, rect.y + rect.h);
    return (x - nearestX) ** 2 + (y - nearestY) ** 2 < radius ** 2;
  }
  function collidesSolid(x, y, radius, targetLayer) {
    if (!level) return false;
    return level.walls.some((wall) => matchesLayer(wall.layer, targetLayer) && circleRectCollision(x, y, radius, wall));
  }
  function separateFromWalls() {
    if (!level) return;
    for (const wall of level.walls) {
      if (!matchesLayer(wall.layer, layer) || !circleRectCollision(player.x, player.y, player.r, wall)) continue;
      const choices = [
        { x: wall.x - player.r, y: player.y, d: Math.abs(player.x - (wall.x - player.r)) },
        { x: wall.x + wall.w + player.r, y: player.y, d: Math.abs(player.x - (wall.x + wall.w + player.r)) },
        { x: player.x, y: wall.y - player.r, d: Math.abs(player.y - (wall.y - player.r)) },
        { x: player.x, y: wall.y + wall.h + player.r, d: Math.abs(player.y - (wall.y + wall.h + player.r)) }
      ];
      choices.sort((a, b) => a.d - b.d);
      player.x = clamp(choices[0].x, player.r, WORLD - player.r);
      player.y = clamp(choices[0].y, player.r, WORLD - player.r);
    }
  }

  function laserState(laser) {
    const time = ((elapsed + (laser.offset || 0)) % laser.period + laser.period) % laser.period;
    return { on: time < laser.on, warning: time > laser.period - .48, time };
  }
  function rotorState(rotor) {
    const time = ((elapsed + (rotor.phase || 0)) % rotor.period + rotor.period) % rotor.period;
    return { on: time < rotor.on, warning: time > rotor.period - .45, angle: (rotor.phase || 0) + elapsed * rotor.speed };
  }
  function rotorEndpoints(rotor) {
    const state = rotorState(rotor);
    return { x1: rotor.x, y1: rotor.y, x2: rotor.x + Math.cos(state.angle) * rotor.length, y2: rotor.y + Math.sin(state.angle) * rotor.length };
  }
  function distanceToSegment(x, y, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1;
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) return Math.hypot(x - x1, y - y1);
    const t = clamp(((x - x1) * dx + (y - y1) * dy) / lengthSquared, 0, 1);
    return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
  }
  function dangerNear(x, y, radius, targetLayer) {
    if (!level) return false;
    for (const enemy of level.enemies) {
      if (matchesLayer(enemy.layer, targetLayer) && Math.hypot(x - enemy.x, y - enemy.y) < radius + enemy.r + 35) return true;
    }
    for (const bullet of bullets) {
      if (matchesLayer(bullet.layer, targetLayer) && Math.hypot(x - bullet.x, y - bullet.y) < radius + bullet.r + 30) return true;
    }
    for (const laser of level.lasers) {
      if (matchesLayer(laser.layer, targetLayer) && laserState(laser).on && distanceToSegment(x, y, laser.x1, laser.y1, laser.x2, laser.y2) < radius + 35) return true;
    }
    for (const rotor of level.rotors) {
      if (!matchesLayer(rotor.layer, targetLayer) || !rotorState(rotor).on) continue;
      const ends = rotorEndpoints(rotor);
      if (distanceToSegment(x, y, ends.x1, ends.y1, ends.x2, ends.y2) < radius + 35) return true;
    }
    return false;
  }

  function requestShift() {
    if (phase !== 'playing' || shiftCooldown > 0 || introTimer > 2.1) return;
    const target = layer === 0 ? 1 : 0;
    if (collidesSolid(player.x, player.y, player.r, target)) {
      showToast('ПОТОК ЗАБЛОКИРОВАН — НАЙДИ ДРУГОЙ ПУТЬ', 1.1);
      audio.denied(); shiftCooldown = .18; return;
    }
    const perfect = dangerNear(player.x, player.y, player.r, target);
    layer = target; shifts++; shiftCooldown = .24; layerFlash = .65;
    player.inv = Math.max(player.inv, .16);
    if (perfect) {
      perfectShifts++;
      addFloater('IDEAL SHIFT +75', player.x, player.y - 38, '#ffe278');
      burst(player.x, player.y, '#ffe278', 20, 190);
    } else burst(player.x, player.y, layerColor(layer), 12, 130);
    audio.shift(layer); haptic(8); updateHUD(true);
  }

  function fireBullet(x, y, angle, speed, bulletLayer, radius = 8) {
    if (bullets.length > 180) return;
    bullets.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, layer: bulletLayer, r: radius, life: 6 });
  }
  function updateBoss(boss, dt) {
    boss.phase += dt;
    boss.x = 500 + Math.cos(boss.phase * .42) * 250;
    boss.y = 500 + Math.sin(boss.phase * .42) * 250;
    boss.layer = Math.floor(elapsed / 5) % 2;
    boss.attack -= dt; boss.burst -= dt;
    if (introTimer > 0) return;
    if (boss.attack <= 0) {
      const base = Math.atan2(player.y - boss.y, player.x - boss.x);
      for (let i = -1; i <= 1; i++) fireBullet(boss.x, boss.y, base + i * .18, 195, boss.layer, 9);
      boss.attack = 1.25;
      audio.tone(130, .08, 'square', .018, 40);
    }
    if (boss.burst <= 0) {
      for (let i = 0; i < 12; i++) fireBullet(boss.x, boss.y, i * TAU / 12 + elapsed * .2, 145, 1 - boss.layer, 7);
      boss.burst = 3.8;
      burst(boss.x, boss.y, layerColor(1 - boss.layer), 18, 180);
    }
  }
  function updateEnemies(dt) {
    for (const enemy of level.enemies) {
      if (enemy.type === 'hunter') {
        const active = matchesLayer(enemy.layer, layer);
        const targetX = active ? player.x : enemy.homeX + Math.sin(elapsed * .7 + enemy.homeY) * 35;
        const targetY = active ? player.y : enemy.homeY + Math.cos(elapsed * .6 + enemy.homeX) * 35;
        const dx = targetX - enemy.x, dy = targetY - enemy.y;
        const length = Math.hypot(dx, dy) || 1;
        enemy.x += dx / length * enemy.speed * dt;
        enemy.y += dy / length * enemy.speed * dt;
        enemy.angle = Math.atan2(dy, dx);
      } else if (enemy.type === 'sentinel') {
        enemy.cooldown -= dt;
        if (enemy.charge > 0) {
          enemy.charge -= dt;
          if (enemy.charge <= 0 && matchesLayer(enemy.layer, layer)) {
            fireBullet(enemy.x, enemy.y, Math.atan2(player.y - enemy.y, player.x - enemy.x), 205, enemy.layer, 8);
            audio.tone(180, .07, 'square', .018, 50);
          }
        } else if (matchesLayer(enemy.layer, layer) && enemy.cooldown <= 0 && introTimer <= 0) {
          enemy.charge = .38; enemy.cooldown = enemy.rate;
        }
      } else if (enemy.type === 'orbiter') {
        enemy.phase += dt * enemy.speed;
        enemy.x = enemy.cx + Math.cos(enemy.phase) * enemy.radius;
        enemy.y = enemy.cy + Math.sin(enemy.phase) * enemy.radius;
      } else if (enemy.type === 'boss') updateBoss(enemy, dt);
    }
  }
  function updateWalls(dt) {
    for (const wall of level.walls) {
      if (!wall.move) continue;
      wall.move.phase += dt * wall.move.speed;
      const offset = Math.sin(wall.move.phase) * wall.move.range;
      wall.x = wall.baseX + (wall.move.axis === 'x' ? offset : 0);
      wall.y = wall.baseY + (wall.move.axis === 'y' ? offset : 0);
    }
  }
  function updatePlayer(dt) {
    let dx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + touchMove.x;
    let dy = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) + touchMove.y;
    const length = Math.hypot(dx, dy);
    if (length > 1) { dx /= length; dy /= length; }
    const speed = 285 * (introTimer > 1.8 ? .45 : 1);
    const nextX = player.x + dx * speed * dt;
    const nextY = player.y + dy * speed * dt;
    if (!collidesSolid(nextX, player.y, player.r, layer)) player.x = nextX;
    if (!collidesSolid(player.x, nextY, player.r, layer)) player.y = nextY;
    player.x = clamp(player.x, player.r, WORLD - player.r);
    player.y = clamp(player.y, player.r, WORLD - player.r);
    player.trail.unshift({ x: player.x, y: player.y });
    if (player.trail.length > 13) player.trail.pop();
  }
  function updateBullets(dt) {
    for (const bullet of bullets) {
      bullet.x += bullet.vx * dt; bullet.y += bullet.vy * dt; bullet.life -= dt;
    }
    bullets = bullets.filter((bullet) => bullet.life > 0 && bullet.x > -40 && bullet.x < WORLD + 40 && bullet.y > -40 && bullet.y < WORLD + 40);
  }
  function updateParticles(dt) {
    for (const particle of particles) {
      particle.x += particle.vx * dt; particle.y += particle.vy * dt;
      particle.vx *= Math.pow(.04, dt); particle.vy *= Math.pow(.04, dt); particle.life -= dt;
    }
    particles = particles.filter((particle) => particle.life > 0);
    for (const floater of floaters) { floater.y -= 35 * dt; floater.life -= dt; }
    floaters = floaters.filter((floater) => floater.life > 0);
  }
  function hitPlayer() {
    if (phase !== 'playing' || player.inv > 0) return;
    hp--; hits++; player.inv = 1.3; shake = 16; flash = 1;
    burst(player.x, player.y, '#ff5577', 28, 230); audio.hit(); haptic([35, 35, 70]);
    addFloater('−1 ЦЕЛОСТНОСТЬ', player.x, player.y - 35, '#ff5577');
    if (hp <= 0) beginEnd(false);
    else showToast('ЦЕЛОСТНОСТЬ ПОВРЕЖДЕНА', 1.0);
    updateHUD(true);
  }
  function checkDanger() {
    if (introTimer > 0 || player.inv > 0 || phase !== 'playing') return;
    for (const enemy of level.enemies) {
      if (matchesLayer(enemy.layer, layer) && distance(player, enemy) < player.r + enemy.r) { hitPlayer(); return; }
    }
    for (let i = 0; i < bullets.length; i++) {
      const bullet = bullets[i];
      if (matchesLayer(bullet.layer, layer) && distance(player, bullet) < player.r + bullet.r) {
        bullets.splice(i, 1); hitPlayer(); return;
      }
    }
    for (const laser of level.lasers) {
      if (matchesLayer(laser.layer, layer) && laserState(laser).on && distanceToSegment(player.x, player.y, laser.x1, laser.y1, laser.x2, laser.y2) < player.r + 6) { hitPlayer(); return; }
    }
    for (const rotor of level.rotors) {
      if (!matchesLayer(rotor.layer, layer) || !rotorState(rotor).on) continue;
      const ends = rotorEndpoints(rotor);
      if (distanceToSegment(player.x, player.y, ends.x1, ends.y1, ends.x2, ends.y2) < player.r + 7) { hitPlayer(); return; }
    }
  }
  function checkPickupsAndExit() {
    for (const core of level.cores) {
      if (core.collected || !matchesLayer(core.layer, layer)) continue;
      if (distance(player, core) < player.r + 25) {
        core.collected = true; collected++; scoreCore(core); updateHUD(true);
      }
    }
    if (collected === level.cores.length && distance(player, level.exit) < player.r + 35) beginEnd(true);
  }
  function scoreCore(core) {
    burst(core.x, core.y, layerColor(core.layer), 24, 180); audio.core(); haptic(18);
    addFloater('ЯДРО ' + collected + ' / ' + level.cores.length, core.x, core.y - 35, layerColor(core.layer));
    if (collected === level.cores.length) {
      showToast('ВЫХОД ОТКРЫТ — ИДИ К СИГНАЛУ', 2.0);
      burst(level.exit.x, level.exit.y, '#ffe278', 30, 200);
    }
  }
  function beginEnd(success) {
    if (phase !== 'playing') return;
    phase = 'ending'; endSuccess = success; endTimer = success ? .8 : .9;
    ui.introBanner.classList.add('hidden'); ui.toast.classList.add('hidden');
    if (success) {
      burst(player.x, player.y, '#63f3ff', 45, 260); audio.win(); haptic([20, 30, 20, 30, 60]);
    } else { audio.fail(); haptic([80, 50, 120]); }
  }

  function calculateResult() {
    if (!endSuccess) return { stars: 0, score: 0 };
    const stars = 1 + (elapsed <= level.par ? 1 : 0) + (hits === 0 ? 1 : 0);
    const timeBonus = Math.max(0, Math.round((level.par - elapsed) * 20));
    const score = Math.round(500 + collected * 150 + hp * 200 + timeBonus + perfectShifts * 75);
    return { stars, score };
  }
  function showResult() {
    phase = 'result'; currentScreen = 'result';
    const result = calculateResult();
    const record = save.levels[level.id] || {};
    if (endSuccess) {
      save.levels[level.id] = {
        stars: Math.max(Number(record.stars) || 0, result.stars),
        bestScore: Math.max(Number(record.bestScore) || 0, result.score),
        bestTime: record.bestTime ? Math.min(Number(record.bestTime), elapsed) : elapsed
      };
      save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, currentLevel + 2));
      persist();
    }
    ui.resultKicker.textContent = endSuccess ? 'СЕКТОР ПРОЙДЕН' : 'СИГНАЛ ПОТЕРЯН';
    ui.resultTitle.textContent = endSuccess ? (currentLevel === LEVELS.length - 1 ? 'КАМПАНИЯ ПРОЙДЕНА' : 'СИГНАЛ НАЙДЕН') : 'ЦЕЛОСТНОСТЬ НУЛЕВАЯ';
    ui.resultStars.textContent = endSuccess ? '★ '.repeat(result.stars) + '☆ '.repeat(3 - result.stars) : '☆ ☆ ☆';
    ui.resultSubtitle.textContent = endSuccess
      ? (hits === 0 ? 'Идеальный проход. Реальности покоряются.' : 'Сектор пройден. Можно улучшить результат.')
      : 'Попробуй другой маршрут. Переключение часто спасает лучше скорости.';
    ui.resultStats.innerHTML =
      '<div class="stat"><span>ВРЕМЯ</span><strong>' + formatTime(elapsed) + '</strong></div>' +
      '<div class="stat"><span>ЯДРА</span><strong>' + collected + ' / ' + level.cores.length + '</strong></div>' +
      '<div class="stat"><span>СЧЁТ</span><strong>' + (endSuccess ? result.score : '—') + '</strong></div>';
    ui.nextBtn.classList.toggle('hidden', !endSuccess || currentLevel === LEVELS.length - 1);
    ui.retryBtn.textContent = endSuccess ? 'ПРОЙТИ ЕЩЁ РАЗ' : 'ПОПРОБОВАТЬ СНОВА';
    hideScreens(); ui.resultScreen.classList.remove('hidden'); setGameChrome(false); audio.setDrone(false);
  }

  function update(dt) {
    attractTime += dt;
    updateParticles(dt);
    layerBlend += ((layer === 0 ? 0 : 1) - layerBlend) * Math.min(1, dt * 9);
    layerFlash = Math.max(0, layerFlash - dt * 2.5); shake = Math.max(0, shake - dt * 35); flash = Math.max(0, flash - dt * 2.8);
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) ui.toast.classList.add('hidden'); }
    if (introTimer > 0) { introTimer -= dt; if (introTimer <= 0) ui.introBanner.classList.add('hidden'); }
    if (phase === 'ending') {
      endTimer -= dt;
      if (endTimer <= 0) showResult();
      return;
    }
    if (phase !== 'playing' || !level) return;
    elapsed += dt; shiftCooldown = Math.max(0, shiftCooldown - dt); player.inv = Math.max(0, player.inv - dt);
    updateWalls(dt); updatePlayer(dt); updateEnemies(dt); updateBullets(dt); separateFromWalls();
    checkDanger();
    if (phase === 'playing') checkPickupsAndExit();
    updateHUD();
  }

  function roundedRect(x, y, w, h, radius) {
    const r = Math.min(radius, w / 2, h / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
  }
  function drawBackground(w, h, time) {
    const gradient = ctx.createLinearGradient(0, 0, w, h);
    gradient.addColorStop(0, '#070b18'); gradient.addColorStop(.55, '#0b1026'); gradient.addColorStop(1, '#090817');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
    const glow = ctx.createRadialGradient(w * .5, h * .45, 0, w * .5, h * .45, Math.max(w, h) * .7);
    glow.addColorStop(0, layer === 0 ? 'rgba(26, 116, 145, .13)' : 'rgba(145, 39, 119, .13)');
    glow.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(113, 151, 213, .045)'; ctx.lineWidth = 1;
    const grid = 72;
    for (let x = (time * 4) % grid; x < w; x += grid) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += grid) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    for (const star of starsBackground) {
      const alpha = .12 + (Math.sin(time * 1.4 + star.phase) + 1) * .09;
      ctx.fillStyle = 'rgba(177, 211, 255,' + alpha + ')';
      ctx.fillRect(star.x * w, star.y * h, star.size, star.size);
    }
  }
  function drawArena() {
    const arenaGradient = ctx.createRadialGradient(500, 500, 30, 500, 500, 720);
    arenaGradient.addColorStop(0, layer === 0 ? '#101b35' : '#251331'); arenaGradient.addColorStop(1, '#080d1d');
    ctx.fillStyle = arenaGradient; ctx.fillRect(0, 0, WORLD, WORLD);
    ctx.strokeStyle = 'rgba(126, 165, 224, .075)'; ctx.lineWidth = 1;
    for (let i = 50; i < WORLD; i += 50) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, WORLD); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(WORLD, i); ctx.stroke();
    }
    ctx.strokeStyle = layer === 0 ? 'rgba(99,243,255,.48)' : 'rgba(255,98,212,.48)'; ctx.lineWidth = 3;
    ctx.shadowColor = layerColor(layer); ctx.shadowBlur = 18; ctx.strokeRect(2, 2, WORLD - 4, WORLD - 4); ctx.shadowBlur = 0;
    for (const wall of level.walls) drawWall(wall);
    for (const laser of level.lasers) drawLaser(laser);
    for (const rotor of level.rotors) drawRotor(rotor);
    drawExit(); for (const core of level.cores) if (!core.collected) drawCore(core);
    for (const enemy of level.enemies) drawEnemy(enemy);
    for (const bullet of bullets) drawBullet(bullet);
    drawPlayer();
    for (const particle of particles) {
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1); ctx.fillStyle = particle.color;
      ctx.beginPath(); ctx.arc(particle.x, particle.y, particle.size, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const floater of floaters) {
      ctx.globalAlpha = clamp(floater.life / floater.maxLife, 0, 1); ctx.fillStyle = floater.color;
      ctx.font = '700 18px "Courier New", monospace'; ctx.textAlign = 'center'; ctx.fillText(floater.text, floater.x, floater.y);
    }
    ctx.globalAlpha = 1; ctx.textAlign = 'left';
  }
  function drawWall(wall) {
    const active = matchesLayer(wall.layer, layer);
    const color = layerColor(wall.layer);
    ctx.save(); ctx.globalAlpha = active ? 1 : .13;
    roundedRect(wall.x, wall.y, wall.w, wall.h, 7);
    ctx.fillStyle = active ? (wall.layer === 1 ? 'rgba(86, 30, 80, .78)' : 'rgba(20, 60, 92, .78)') : 'rgba(70,85,115,.25)';
    ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = active ? 2 : 1; ctx.stroke();
    if (active) {
      ctx.globalAlpha = .32; ctx.strokeStyle = color; ctx.lineWidth = 1;
      for (let x = wall.x + 12; x < wall.x + wall.w; x += 22) { ctx.beginPath(); ctx.moveTo(x, wall.y + 5); ctx.lineTo(x, wall.y + wall.h - 5); ctx.stroke(); }
    }
    ctx.restore();
  }
  function drawLaser(laser) {
    const activeLayer = matchesLayer(laser.layer, layer); const state = laserState(laser); const color = layerColor(laser.layer);
    ctx.save(); ctx.globalAlpha = activeLayer ? (state.on ? 1 : .3) : .08;
    ctx.strokeStyle = state.on ? color : state.warning ? '#ffe278' : color; ctx.lineWidth = state.on ? 8 : 2;
    ctx.shadowColor = color; ctx.shadowBlur = state.on ? 22 : 5;
    if (!state.on) ctx.setLineDash([12, 16]);
    ctx.beginPath(); ctx.moveTo(laser.x1, laser.y1); ctx.lineTo(laser.x2, laser.y2); ctx.stroke();
    if (state.on) { ctx.strokeStyle = '#f4ffff'; ctx.lineWidth = 2; ctx.setLineDash([]); ctx.stroke(); }
    ctx.restore();
  }
  function drawRotor(rotor) {
    const activeLayer = matchesLayer(rotor.layer, layer); const state = rotorState(rotor); const ends = rotorEndpoints(rotor); const color = layerColor(rotor.layer);
    ctx.save(); ctx.globalAlpha = activeLayer ? (state.on ? 1 : .28) : .08;
    ctx.strokeStyle = state.on ? color : state.warning ? '#ffe278' : color; ctx.lineWidth = state.on ? 7 : 2;
    ctx.shadowColor = color; ctx.shadowBlur = state.on ? 20 : 4; if (!state.on) ctx.setLineDash([10, 14]);
    ctx.beginPath(); ctx.moveTo(ends.x1, ends.y1); ctx.lineTo(ends.x2, ends.y2); ctx.stroke();
    ctx.setLineDash([]); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(rotor.x, rotor.y, 13, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function drawCore(core) {
    const active = matchesLayer(core.layer, layer); const color = layerColor(core.layer); const pulse = 1 + Math.sin(elapsed * 4 + core.x) * .12;
    ctx.save(); ctx.globalAlpha = active ? 1 : .16; ctx.translate(core.x, core.y); ctx.rotate(elapsed * 1.4 + core.y * .01); ctx.scale(pulse, pulse);
    ctx.shadowColor = color; ctx.shadowBlur = active ? 25 : 5; ctx.strokeStyle = color; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(17, 0); ctx.lineTo(0, 20); ctx.lineTo(-17, 0); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = color; ctx.globalAlpha *= .55; ctx.fill(); ctx.restore();
    if (active) { ctx.save(); ctx.globalAlpha = .35; ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(core.x, core.y, 29 + Math.sin(elapsed * 3) * 3, 0, TAU); ctx.stroke(); ctx.restore(); }
  }
  function drawExit() {
    const open = collected === level.cores.length; const color = open ? '#ffe278' : '#627089';
    ctx.save(); ctx.translate(level.exit.x, level.exit.y); ctx.globalAlpha = open ? 1 : .55;
    ctx.strokeStyle = color; ctx.lineWidth = open ? 4 : 2; ctx.shadowColor = color; ctx.shadowBlur = open ? 28 : 5;
    ctx.beginPath(); ctx.arc(0, 0, 37 + (open ? Math.sin(elapsed * 4) * 4 : 0), 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 23, 0, TAU); ctx.stroke();
    ctx.fillStyle = color; ctx.font = '700 12px "Courier New", monospace'; ctx.textAlign = 'center'; ctx.fillText(open ? 'ВЫХОД' : 'ЗАПЕРТ', 0, 58);
    ctx.restore(); ctx.textAlign = 'left';
  }
  function drawEnemy(enemy) {
    const active = matchesLayer(enemy.layer, layer); const color = layerColor(enemy.layer);
    ctx.save(); ctx.globalAlpha = active ? 1 : .14; ctx.translate(enemy.x, enemy.y); ctx.shadowColor = color; ctx.shadowBlur = active ? 18 : 3;
    if (enemy.type === 'hunter') {
      ctx.rotate(enemy.angle || 0); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(25, 0); ctx.lineTo(-17, -17); ctx.lineTo(-10, 0); ctx.lineTo(-17, 17); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#07111e'; ctx.beginPath(); ctx.arc(5, 0, 5, 0, TAU); ctx.fill();
    } else if (enemy.type === 'sentinel') {
      ctx.rotate(elapsed * .5); ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.strokeRect(-20, -20, 40, 40); ctx.rotate(-elapsed * .5);
      ctx.rotate(Math.atan2(player.y - enemy.y, player.x - enemy.x)); ctx.fillStyle = color; ctx.fillRect(0, -5, 34, 10);
      if (enemy.charge > 0) { ctx.globalAlpha = .7; ctx.strokeStyle = '#ffe278'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 31 + enemy.charge * 20, 0, TAU); ctx.stroke(); }
    } else if (enemy.type === 'orbiter') {
      ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(0, 0, 18, 0, TAU); ctx.stroke();
      ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill();
      ctx.globalAlpha *= .35; ctx.beginPath(); ctx.arc(0, 0, 29, 0, TAU); ctx.stroke();
    } else if (enemy.type === 'boss') {
      ctx.rotate(elapsed * .25); ctx.strokeStyle = color; ctx.lineWidth = 5;
      ctx.beginPath(); for (let i = 0; i < 6; i++) { const angle = i * TAU / 6; const x = Math.cos(angle) * 52, y = Math.sin(angle) * 52; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.closePath(); ctx.stroke();
      ctx.rotate(-elapsed * .25); ctx.fillStyle = color; ctx.globalAlpha *= .25; ctx.beginPath(); ctx.arc(0, 0, 42 + Math.sin(elapsed * 3) * 5, 0, TAU); ctx.fill();
      ctx.globalAlpha = active ? 1 : .14; ctx.fillStyle = '#f5eaff'; ctx.font = '700 13px "Courier New", monospace'; ctx.textAlign = 'center'; ctx.fillText('ХРАНИТЕЛЬ', 0, 5);
    }
    ctx.restore(); ctx.textAlign = 'left';
  }
  function drawBullet(bullet) {
    const active = matchesLayer(bullet.layer, layer); const color = layerColor(bullet.layer);
    ctx.save(); ctx.globalAlpha = active ? 1 : .12; ctx.fillStyle = color; ctx.shadowColor = color; ctx.shadowBlur = active ? 18 : 2;
    ctx.beginPath(); ctx.arc(bullet.x, bullet.y, bullet.r, 0, TAU); ctx.fill(); ctx.restore();
  }
  function drawPlayer() {
    for (let i = player.trail.length - 1; i >= 0; i--) {
      const point = player.trail[i]; ctx.globalAlpha = (1 - i / player.trail.length) * .16; ctx.fillStyle = layerColor(layer);
      ctx.beginPath(); ctx.arc(point.x, point.y, player.r * (1 - i / player.trail.length) * .7, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = player.inv > 0 && Math.floor(elapsed * 18) % 2 ? .35 : 1;
    ctx.save(); ctx.translate(player.x, player.y); ctx.rotate(elapsed * 2.2); ctx.shadowColor = layerColor(layer); ctx.shadowBlur = 28;
    ctx.strokeStyle = layerColor(layer); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(0, -21); ctx.lineTo(18, 0); ctx.lineTo(0, 21); ctx.lineTo(-18, 0); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = layerColor(layer); ctx.globalAlpha *= .3; ctx.fill(); ctx.restore(); ctx.globalAlpha = 1;
    ctx.fillStyle = '#efffff'; ctx.beginPath(); ctx.arc(player.x, player.y, 5, 0, TAU); ctx.fill();
  }
  function drawAttract(time) {
    ctx.save(); ctx.translate(view.w / 2, view.h / 2); ctx.rotate(time * .08);
    const size = Math.min(view.w, view.h) * .28;
    ctx.strokeStyle = 'rgba(99,243,255,.12)'; ctx.lineWidth = 2; ctx.strokeRect(-size / 2, -size / 2, size, size);
    ctx.rotate(-time * .16); ctx.strokeStyle = 'rgba(255,98,212,.1)'; ctx.strokeRect(-size * .35, -size * .35, size * .7, size * .7); ctx.restore();
  }
  function render(time) {
    const w = view.w, h = view.h;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0); ctx.clearRect(0, 0, w, h); drawBackground(w, h, time);
    if (level && phase !== 'menu') {
      const shakeX = shake ? random(-shake, shake) : 0, shakeY = shake ? random(-shake, shake) : 0;
      ctx.save(); ctx.translate(view.ox + shakeX, view.oy + shakeY); ctx.scale(view.scale, view.scale); drawArena(); ctx.restore();
    } else if (!level) drawAttract(time);
    if (layerFlash > 0) { ctx.fillStyle = layer === 0 ? 'rgba(99,243,255,' + layerFlash * .07 + ')' : 'rgba(255,98,212,' + layerFlash * .07 + ')'; ctx.fillRect(0, 0, w, h); }
    if (flash > 0) { ctx.fillStyle = 'rgba(255,50,100,' + flash * .22 + ')'; ctx.fillRect(0, 0, w, h); }
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
    view = { w, h, dpr, scale: Math.min(w / WORLD, h / WORLD) * .94, ox: 0, oy: 0 };
    view.ox = (w - WORLD * view.scale) / 2; view.oy = (h - WORLD * view.scale) / 2;
    canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr));
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
  }
  function frame(now) {
    const dt = Math.min(.034, Math.max(0, (now - lastFrame) / 1000)); lastFrame = now;
    update(dt); render(now / 1000); requestAnimationFrame(frame);
  }

  function setJoystickFromEvent(event) {
    const rect = ui.joystick.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2, centerY = rect.top + rect.height / 2;
    const max = rect.width * .32; let dx = event.clientX - centerX, dy = event.clientY - centerY;
    const length = Math.hypot(dx, dy); if (length > max) { dx = dx / length * max; dy = dy / length * max; }
    touchMove.x = clamp(dx / max, -1, 1); touchMove.y = clamp(dy / max, -1, 1);
    ui.joystickKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
  }
  function resetJoystick() {
    joystickPointer = null; touchMove.x = 0; touchMove.y = 0; ui.joystickKnob.style.transform = 'translate(0,0)';
  }
  function bindControls() {
    ui.joystick.addEventListener('pointerdown', (event) => {
      event.preventDefault(); audio.ensure(); joystickPointer = event.pointerId;
      try { ui.joystick.setPointerCapture(event.pointerId); } catch (_) {}
      setJoystickFromEvent(event);
    });
    ui.joystick.addEventListener('pointermove', (event) => { if (event.pointerId === joystickPointer) setJoystickFromEvent(event); });
    ui.joystick.addEventListener('pointerup', (event) => { if (event.pointerId === joystickPointer) resetJoystick(); });
    ui.joystick.addEventListener('pointercancel', resetJoystick);
    ui.shiftButton.addEventListener('pointerdown', (event) => { event.preventDefault(); audio.ensure(); requestShift(); });
    ui.shiftButton.addEventListener('click', (event) => { if (event.detail === 0) requestShift(); });
    window.addEventListener('keydown', (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
      keys[event.code] = true;
      if ((event.code === 'Space' || event.code === 'ShiftLeft' || event.code === 'ShiftRight') && !event.repeat) { audio.ensure(); requestShift(); }
      if ((event.code === 'Escape' || event.code === 'KeyP') && !event.repeat) togglePause();
      if (event.code === 'KeyR' && !event.repeat && (phase === 'playing' || phase === 'paused' || phase === 'result')) startLevel(currentLevel);
      if (event.code === 'KeyM' && !event.repeat) toggleSound();
      if (event.code === 'Enter' && phase === 'menu' && currentScreen === 'title') startLevel(Math.min(save.unlocked - 1, LEVELS.length - 1));
    });
    window.addEventListener('keyup', (event) => { keys[event.code] = false; });
    window.addEventListener('blur', () => { keys = Object.create(null); resetJoystick(); if (phase === 'playing') pauseGame(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && phase === 'playing') pauseGame(); });
    window.addEventListener('resize', resize);
    document.addEventListener('touchstart', () => {
      if (!touchActive) { touchActive = true; if (phase === 'playing') setGameChrome(true); }
    }, { passive: true });
  }

  function bindButtons() {
    $('playBtn').addEventListener('click', () => { audio.ensure(); startLevel(Math.min(save.unlocked - 1, LEVELS.length - 1)); });
    $('levelsBtn').addEventListener('click', goLevels);
    $('howBtn').addEventListener('click', goHow);
    $('levelsBackBtn').addEventListener('click', goTitle);
    $('howBackBtn').addEventListener('click', goTitle);
    ui.soundBtn.addEventListener('click', toggleSound);
    ui.pauseBtn.addEventListener('click', pauseGame);
    $('resumeBtn').addEventListener('click', resumeGame);
    $('restartBtn').addEventListener('click', () => startLevel(currentLevel));
    $('quitBtn').addEventListener('click', goLevels);
    ui.retryBtn.addEventListener('click', () => startLevel(currentLevel));
    ui.nextBtn.addEventListener('click', () => startLevel(currentLevel + 1));
    $('resultLevelsBtn').addEventListener('click', goLevels);
    ui.levelGrid.addEventListener('click', (event) => {
      const button = event.target.closest('[data-level]');
      if (button && !button.disabled) startLevel(Number(button.dataset.level));
    });
  }

  window.shiftZeroBack = function () {
    if (phase === 'playing') { pauseGame(); return true; }
    if (phase === 'paused') { resumeGame(); return true; }
    if (phase === 'result') { goLevels(); return true; }
    if (currentScreen === 'levels' || currentScreen === 'how') { goTitle(); return true; }
    return false;
  };
  // A small read-only hook is useful for smoke tests and accessibility tooling.
  window.SHIFT_ZERO = { levels: LEVELS, getState: () => ({ phase, level: currentLevel + 1, layer, hp, collected, elapsed }) };

  bindControls(); bindButtons(); resize(); updateSoundLabel(); goTitle(); requestAnimationFrame(frame);
})();
