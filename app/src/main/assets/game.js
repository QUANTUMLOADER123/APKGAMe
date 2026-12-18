(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const ctx = canvas.getContext('2d');
  const TAU = Math.PI * 2;
  const SAVE_KEY = 'pulsevoid_save_v1';
  const CAMPAIGN_SECTORS = 5;
  const WAVES_PER_SECTOR = 3;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (min, max) => min + Math.random() * (max - min);
  const choice = (array) => array[Math.floor(Math.random() * array.length)];
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const pad = (number, length = 2) => String(number).padStart(length, '0');
  const formatScore = (number) => String(Math.max(0, Math.floor(number))).padStart(6, '0');

  function loadSave() {
    const fallback = { best: 0, runs: 0, wins: 0, sound: true };
    try {
      return Object.assign(fallback, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'));
    } catch (error) {
      return fallback;
    }
  }

  const save = loadSave();
  function persistSave() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (error) { /* Offline storage can be disabled. */ }
  }

  const ui = {
    hud: $('hud'), sector: $('sectorLabel'), wave: $('waveLabel'), score: $('scoreLabel'),
    combo: $('comboLabel'), healthFill: $('healthFill'), healthText: $('healthText'),
    joystick: $('joystick'), stick: $('stick'), pulse: $('pulseBtn'), pulsePercent: $('pulsePercent'),
    toast: $('toast'), pause: $('pauseBtn')
  };

  const state = {
    mode: 'menu', w: 0, h: 0, dpr: 1, time: 0, runTime: 0,
    player: null, enemies: [], bullets: [], enemyBullets: [], pickups: [], particles: [],
    floaters: [], shockwaves: [], stars: [], spawnQueue: [], waveActive: false,
    waveElapsed: 0, spawnTimer: 0, waveClearTimer: 0, sector: 1, wave: 1,
    endless: false, score: 0, combo: 1, comboTimer: 0, bestCombo: 1, kills: 0,
    shake: 0, flash: 0, toastTimer: null
  };

  const input = {
    keys: new Set(), joyX: 0, joyY: 0, joySource: null,
    dragPointer: null, dragStartX: 0, dragStartY: 0, dragX: 0, dragY: 0
  };

  const audio = { context: null, enabled: save.sound !== false };

  function ensureAudio() {
    if (!audio.enabled) return;
    try {
      if (!audio.context) {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (AudioContext) audio.context = new AudioContext();
      }
      if (audio.context && audio.context.state === 'suspended') audio.context.resume();
    } catch (error) { /* Audio is an enhancement, never a requirement. */ }
  }

  function tone(frequency, duration, type = 'sine', volume = 0.025, endFrequency = null) {
    if (!audio.enabled) return;
    ensureAudio();
    if (!audio.context) return;
    try {
      const now = audio.context.currentTime;
      const oscillator = audio.context.createOscillator();
      const gain = audio.context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, now);
      if (endFrequency) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, endFrequency), now + duration);
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      oscillator.connect(gain);
      gain.connect(audio.context.destination);
      oscillator.start(now);
      oscillator.stop(now + duration);
    } catch (error) { /* Ignore audio failures on older WebViews. */ }
  }

  function sfx(name) {
    if (name === 'shot') tone(520, 0.055, 'square', 0.012, 280);
    if (name === 'hit') { tone(110, 0.16, 'sawtooth', 0.035, 55); tone(70, 0.2, 'square', 0.018, 40); }
    if (name === 'kill') tone(180, 0.11, 'triangle', 0.025, 480);
    if (name === 'pickup') { tone(660, 0.08, 'sine', 0.025, 990); tone(990, 0.1, 'sine', 0.018, 1320); }
    if (name === 'pulse') { tone(90, 0.55, 'sawtooth', 0.04, 720); tone(440, 0.35, 'sine', 0.025, 110); }
    if (name === 'upgrade') { tone(440, 0.12, 'sine', 0.025, 660); tone(660, 0.18, 'sine', 0.02, 880); }
    if (name === 'boss') { tone(65, 0.7, 'sawtooth', 0.04, 35); }
    if (name === 'win') { [440, 554, 659, 880].forEach((note, i) => setTimeout(() => tone(note, 0.25, 'sine', 0.025), i * 110)); }
  }

  function vibrate(pattern) {
    if (navigator.vibrate) navigator.vibrate(pattern);
  }

  function resize() {
    state.w = Math.max(300, window.innerWidth || 360);
    state.h = Math.max(260, window.innerHeight || 640);
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(state.w * state.dpr);
    canvas.height = Math.round(state.h * state.dpr);
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    makeStars();
    if (state.player && state.mode === 'menu') state.player = null;
  }

  function makeStars() {
    state.stars = [];
    const count = Math.floor((state.w * state.h) / 12500);
    for (let i = 0; i < count; i += 1) {
      state.stars.push({ x: rand(0, state.w), y: rand(0, state.h), size: rand(0.4, 1.8), alpha: rand(0.15, 0.8), speed: rand(0.2, 1) });
    }
  }

  function showScreen(id) {
    document.querySelectorAll('.screen').forEach((screen) => screen.classList.add('hidden'));
    if (id) $(id).classList.remove('hidden');
  }

  function setGameChrome(visible) {
    ui.hud.classList.toggle('hidden', !visible);
    ui.joystick.classList.toggle('hidden', !visible);
    ui.pulse.classList.toggle('hidden', !visible);
  }

  function toast(text, duration = 1300) {
    ui.toast.textContent = text;
    ui.toast.classList.remove('hidden');
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => ui.toast.classList.add('hidden'), duration);
  }

  function updateMenuStats() {
    $('bestScore').textContent = formatScore(save.best);
    $('runCount').textContent = save.runs;
    $('winCount').textContent = save.wins;
    $('soundBtn').textContent = audio.enabled ? 'ЗВУК: ВКЛ' : 'ЗВУК: ВЫКЛ';
  }

  function makePlayer() {
    return {
      x: state.w / 2, y: state.h / 2, r: 14, angle: -Math.PI / 2,
      hp: 100, maxHp: 100, speed: 225, fireRate: 0.32, fireTimer: 0,
      damage: 18, multishot: 1, crit: 0.05, magnet: 105,
      pulse: 0, pulseMax: 100, pulsePower: 1, pulseGain: 1, pulseActive: 0,
      invuln: 0, engineTimer: 0
    };
  }

  function startRun(endless = false) {
    ensureAudio();
    state.endless = Boolean(endless);
    state.mode = 'playing';
    state.player = makePlayer();
    state.enemies = [];
    state.bullets = [];
    state.enemyBullets = [];
    state.pickups = [];
    state.particles = [];
    state.floaters = [];
    state.shockwaves = [];
    state.spawnQueue = [];
    state.sector = 1;
    state.wave = 1;
    state.score = 0;
    state.combo = 1;
    state.comboTimer = 0;
    state.bestCombo = 1;
    state.kills = 0;
    state.runTime = 0;
    state.shake = 0;
    state.flash = 0;
    state.waveActive = false;
    state.waveClearTimer = 0;
    save.runs += 1;
    persistSave();
    updateMenuStats();
    resetInput();
    showScreen(null);
    setGameChrome(true);
    beginWave();
    toast(state.endless ? 'ENDLESS // ОРБИТА БЕЗ КОНЦА' : 'СЕКТОР 01 // НАЧАЛО', 1600);
  }

  function returnToMenu() {
    state.mode = 'menu';
    state.player = null;
    state.enemies = [];
    state.bullets = [];
    state.enemyBullets = [];
    state.pickups = [];
    state.particles = [];
    state.floaters = [];
    state.shockwaves = [];
    state.spawnQueue = [];
    state.waveActive = false;
    resetInput();
    setGameChrome(false);
    showScreen('menuScreen');
    updateMenuStats();
  }

  function resetInput() {
    input.keys.clear();
    input.joyX = 0;
    input.joyY = 0;
    input.joySource = null;
    input.dragPointer = null;
    ui.stick.style.transform = 'translate(0px, 0px)';
  }

  function isBossWave() {
    if (state.endless) return state.wave % 5 === 0;
    return state.sector === CAMPAIGN_SECTORS && state.wave === WAVES_PER_SECTOR;
  }

  function enemyPool() {
    const pool = ['drone'];
    if (state.wave >= 2 || state.endless) pool.push('shooter');
    if (state.sector >= 2 || state.endless && state.wave >= 4) pool.push('orbiter');
    if (state.sector >= 3 || state.endless && state.wave >= 7) pool.push('splitter');
    if (state.sector >= 3 || state.endless && state.wave >= 9) pool.push('charger');
    if (state.sector >= 4 || state.endless && state.wave >= 12) pool.push('shooter', 'orbiter', 'charger');
    return pool;
  }

  function buildWave() {
    const boss = isBossWave();
    const baseCount = state.endless ? 5 + Math.floor(state.wave * 1.25) : 4 + state.sector * 2 + state.wave * 2;
    const count = Math.min(state.endless ? 20 : 15, baseCount);
    const pool = enemyPool();
    const queue = [];
    for (let i = 0; i < count; i += 1) {
      let type = choice(pool);
      if (i === 0 && state.sector === 1 && state.wave === 1) type = 'drone';
      queue.push({ type, delay: type === 'charger' ? 0.85 : rand(0.48, 0.78) });
    }
    if (boss) queue.push({ type: 'boss', delay: 1.1 });
    return queue;
  }

  function beginWave() {
    state.waveElapsed = 0;
    state.spawnTimer = 0.35;
    state.waveClearTimer = 0;
    state.waveActive = true;
    state.spawnQueue = buildWave();
    state.enemyBullets = [];
    updateHUD();
    if (isBossWave()) {
      toast(state.endless ? `ENDLESS // БОСС ${Math.floor(state.wave / 5)}` : 'ФИНАЛЬНЫЙ СЕКТОР // БОСС', 1800);
      sfx('boss');
    } else if (state.wave === 1) {
      toast(`СЕКТОР ${pad(state.sector)} // ВОЛНА 1`, 1100);
    }
  }

  function enemyScale() {
    return 1 + (state.sector - 1) * 0.16 + (state.endless ? state.wave * 0.045 : 0);
  }

  function makeEnemy(type, x, y, spawning = true) {
    const scale = enemyScale();
    const base = {
      type, x, y, vx: 0, vy: 0, angle: rand(0, TAU), spawn: spawning ? 0.65 : 0,
      hit: 0, dead: false, attackTimer: rand(0.5, 1.4), specialTimer: rand(2, 4),
      summonTimer: 5, chargeTimer: 0, dashTimer: 0, phase: 1
    };
    if (type === 'drone') return Object.assign(base, { r: 13, hp: 34 * scale, maxHp: 34 * scale, speed: 70 * scale, damage: 12, points: 100 });
    if (type === 'shooter') return Object.assign(base, { r: 15, hp: 48 * scale, maxHp: 48 * scale, speed: 58 * scale, damage: 10, points: 140 });
    if (type === 'orbiter') return Object.assign(base, { r: 17, hp: 64 * scale, maxHp: 64 * scale, speed: 75 * scale, damage: 12, points: 180 });
    if (type === 'splitter') return Object.assign(base, { r: 19, hp: 78 * scale, maxHp: 78 * scale, speed: 48 * scale, damage: 14, points: 210 });
    if (type === 'charger') return Object.assign(base, { r: 16, hp: 58 * scale, maxHp: 58 * scale, speed: 62 * scale, damage: 16, points: 190 });
    if (type === 'mini') return Object.assign(base, { r: 9, hp: 18 * scale, maxHp: 18 * scale, speed: 105 * scale, damage: 8, points: 55 });
    if (type === 'boss') return Object.assign(base, { r: 43, hp: 650 * scale, maxHp: 650 * scale, speed: 48, damage: 22, points: 5000, spawn: spawning ? 1.25 : 0 });
    return Object.assign(base, { r: 13, hp: 34 * scale, maxHp: 34 * scale, speed: 70, damage: 12, points: 100 });
  }

  function spawnEnemy(type) {
    let x;
    let y;
    if (type === 'boss') {
      x = state.w / 2;
      y = Math.max(90, state.h * 0.22);
    } else {
      const side = Math.floor(rand(0, 4));
      const margin = 32;
      if (side === 0) { x = rand(margin, state.w - margin); y = -margin; }
      if (side === 1) { x = state.w + margin; y = rand(margin, state.h - margin); }
      if (side === 2) { x = rand(margin, state.w - margin); y = state.h + margin; }
      if (side === 3) { x = -margin; y = rand(margin, state.h - margin); }
    }
    state.enemies.push(makeEnemy(type, x, y, true));
  }

  function spawnMinion(x, y) {
    const angle = rand(0, TAU);
    const enemy = makeEnemy('mini', x + Math.cos(angle) * 25, y + Math.sin(angle) * 25, false);
    enemy.spawn = 0.25;
    state.enemies.push(enemy);
  }

  function nearestEnemy() {
    let nearest = null;
    let best = Infinity;
    for (const enemy of state.enemies) {
      if (enemy.dead || enemy.spawn > 0) continue;
      const d = distance(state.player, enemy);
      if (d < best) { best = d; nearest = enemy; }
    }
    return nearest;
  }

  function firePlayer() {
    const player = state.player;
    const target = nearestEnemy();
    if (!target) { player.fireTimer = 0.1; return; }
    const baseAngle = Math.atan2(target.y - player.y, target.x - player.x);
    player.angle = baseAngle;
    const count = player.multishot;
    for (let i = 0; i < count; i += 1) {
      const offset = (i - (count - 1) / 2) * 0.14;
      const angle = baseAngle + offset;
      const critical = Math.random() < player.crit;
      state.bullets.push({
        x: player.x + Math.cos(angle) * 18, y: player.y + Math.sin(angle) * 18,
        vx: Math.cos(angle) * 540, vy: Math.sin(angle) * 540, r: critical ? 5 : 3.5,
        damage: player.damage * (critical ? 2 : 1), life: 1.8, critical, target, dead: false
      });
    }
    player.fireTimer = player.fireRate * (player.pulseActive > 0 ? 0.55 : 1);
    addParticles(player.x + Math.cos(baseAngle) * 18, player.y + Math.sin(baseAngle) * 18, '#55f6ff', 3, 45);
    sfx('shot');
  }

  function enemyShot(x, y, angle, speed = 170, damage = 10, color = '#ff4fd8', radius = 5) {
    if (state.enemyBullets.length > 300) return;
    state.enemyBullets.push({
      x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
      r: radius, damage, color, life: 8, near: false, dead: false
    });
  }

  function aimedShot(enemy, speed = 170, spread = 0, damage = 10) {
    const angle = Math.atan2(state.player.y - enemy.y, state.player.x - enemy.x) + spread;
    enemyShot(enemy.x, enemy.y, angle, speed, damage);
  }

  function radialShot(enemy, count, speed = 145, offset = 0, damage = 10) {
    for (let i = 0; i < count; i += 1) {
      enemyShot(enemy.x, enemy.y, offset + i * TAU / count, speed, damage, i % 2 ? '#ff4fd8' : '#9b8cff', 4.5);
    }
  }

  function updatePlayer(dt) {
    const player = state.player;
    player.invuln = Math.max(0, player.invuln - dt);
    player.pulseActive = Math.max(0, player.pulseActive - dt);
    let moveX = input.joyX;
    let moveY = input.joyY;
    if (input.keys.has('a') || input.keys.has('arrowleft')) moveX -= 1;
    if (input.keys.has('d') || input.keys.has('arrowright')) moveX += 1;
    if (input.keys.has('w') || input.keys.has('arrowup')) moveY -= 1;
    if (input.keys.has('s') || input.keys.has('arrowdown')) moveY += 1;
    const magnitude = Math.hypot(moveX, moveY);
    if (magnitude > 1) { moveX /= magnitude; moveY /= magnitude; }
    player.x = clamp(player.x + moveX * player.speed * dt, 24, state.w - 24);
    player.y = clamp(player.y + moveY * player.speed * dt, 24, state.h - 24);
    if (magnitude > 0.1) {
      player.engineTimer -= dt;
      if (player.engineTimer <= 0) {
        player.engineTimer = 0.045;
        addParticles(player.x - moveX * 13, player.y - moveY * 13, '#55f6ff', 1, 35);
      }
    }
    player.fireTimer -= dt;
    if (player.fireTimer <= 0) firePlayer();
  }

  function updateSpawning(dt) {
    state.waveElapsed += dt;
    if (!state.spawnQueue.length) return;
    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0) {
      const next = state.spawnQueue.shift();
      spawnEnemy(next.type);
      state.spawnTimer = next.delay;
    }
  }

  function updateEnemies(dt) {
    const player = state.player;
    const snapshot = state.enemies.slice();
    for (const enemy of snapshot) {
      if (enemy.dead) continue;
      enemy.hit = Math.max(0, enemy.hit - dt);
      if (enemy.spawn > 0) { enemy.spawn -= dt; continue; }
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const nx = dx / d;
      const ny = dy / d;

      if (enemy.type === 'drone' || enemy.type === 'mini') {
        enemy.x += nx * enemy.speed * dt;
        enemy.y += ny * enemy.speed * dt;
        enemy.angle = Math.atan2(dy, dx);
      } else if (enemy.type === 'shooter') {
        const direction = d > 245 ? 1 : d < 165 ? -1 : 0;
        enemy.x += (nx * direction + -ny * 0.35) * enemy.speed * dt;
        enemy.y += (ny * direction + nx * 0.35) * enemy.speed * dt;
        enemy.angle = Math.atan2(dy, dx);
        enemy.attackTimer -= dt;
        if (enemy.attackTimer <= 0) {
          aimedShot(enemy, 175 + state.sector * 8, 0, 10);
          enemy.attackTimer = rand(1.35, 1.9);
        }
      } else if (enemy.type === 'orbiter') {
        enemy.angle += dt * 1.25;
        const targetX = player.x + Math.cos(enemy.angle) * 175;
        const targetY = player.y + Math.sin(enemy.angle) * 175;
        enemy.x = lerp(enemy.x, targetX, clamp(dt * 2.2, 0, 1));
        enemy.y = lerp(enemy.y, targetY, clamp(dt * 2.2, 0, 1));
        enemy.attackTimer -= dt;
        if (enemy.attackTimer <= 0) {
          radialShot(enemy, 6, 135, enemy.angle, 9);
          enemy.attackTimer = 2.6;
        }
      } else if (enemy.type === 'splitter') {
        enemy.x += nx * enemy.speed * dt;
        enemy.y += ny * enemy.speed * dt;
        enemy.angle += dt * 0.8;
      } else if (enemy.type === 'charger') {
        if (enemy.chargeTimer > 0) {
          enemy.chargeTimer -= dt;
          if (enemy.chargeTimer <= 0) {
            enemy.dashTimer = 0.38;
            enemy.vx = nx * 470;
            enemy.vy = ny * 470;
          }
        } else if (enemy.dashTimer > 0) {
          enemy.dashTimer -= dt;
          enemy.x += enemy.vx * dt;
          enemy.y += enemy.vy * dt;
        } else {
          enemy.x += nx * enemy.speed * dt;
          enemy.y += ny * enemy.speed * dt;
          enemy.attackTimer -= dt;
          if (enemy.attackTimer <= 0 && d < 390) {
            enemy.chargeTimer = 0.65;
            enemy.attackTimer = 2.8;
          }
        }
        enemy.angle = Math.atan2(dy, dx);
      } else if (enemy.type === 'boss') {
        updateBoss(enemy, dt, nx, ny, d);
      }

      enemy.x = clamp(enemy.x, -70, state.w + 70);
      enemy.y = clamp(enemy.y, -70, state.h + 70);
      if (distance(player, enemy) < player.r + enemy.r && enemy.spawn <= 0) hurtPlayer(enemy.damage);
    }
    state.enemies = state.enemies.filter((enemy) => !enemy.dead);
  }

  function updateBoss(enemy, dt, nx, ny, d) {
    const player = state.player;
    const healthRatio = enemy.hp / enemy.maxHp;
    enemy.phase = healthRatio > 0.66 ? 1 : healthRatio > 0.33 ? 2 : 3;
    enemy.angle += dt * (0.35 + enemy.phase * 0.12);
    const orbit = 165 + enemy.phase * 18;
    const targetX = player.x + Math.cos(enemy.angle) * orbit;
    const targetY = player.y + Math.sin(enemy.angle) * orbit;
    enemy.x = lerp(enemy.x, targetX, clamp(dt * 1.25, 0, 1));
    enemy.y = lerp(enemy.y, targetY, clamp(dt * 1.25, 0, 1));
    enemy.attackTimer -= dt;
    enemy.specialTimer -= dt;
    enemy.summonTimer -= dt;
    if (enemy.attackTimer <= 0) {
      if (enemy.phase === 1) {
        aimedShot(enemy, 190, -0.18, 12);
        aimedShot(enemy, 190, 0, 12);
        aimedShot(enemy, 190, 0.18, 12);
        enemy.attackTimer = 1.35;
      } else if (enemy.phase === 2) {
        radialShot(enemy, 10, 155, enemy.angle, 11);
        aimedShot(enemy, 205, 0, 12);
        enemy.attackTimer = 1.55;
      } else {
        radialShot(enemy, 14, 175, enemy.angle * 1.7, 12);
        aimedShot(enemy, 220, -0.12, 12);
        aimedShot(enemy, 220, 0.12, 12);
        enemy.attackTimer = 1.15;
      }
    }
    if (enemy.specialTimer <= 0) {
      radialShot(enemy, enemy.phase === 1 ? 8 : 12, 115, -enemy.angle, 10);
      enemy.specialTimer = enemy.phase === 3 ? 2.1 : 3.2;
      state.shake = Math.max(state.shake, 5);
    }
    if (enemy.phase >= 2 && enemy.summonTimer <= 0) {
      spawnMinion(enemy.x - 35, enemy.y);
      spawnMinion(enemy.x + 35, enemy.y);
      enemy.summonTimer = 6;
      toast('БОСС // ДОПОЛНИТЕЛЬНЫЕ ЦЕЛИ', 800);
    }
    if (d < 80) hurtPlayer(enemy.damage);
  }

  function updateBullets(dt, enemyDt) {
    const player = state.player;
    for (const bullet of state.bullets) {
      if (bullet.dead) continue;
      bullet.x += bullet.vx * dt;
      bullet.y += bullet.vy * dt;
      bullet.life -= dt;
      if (bullet.life <= 0 || bullet.x < -40 || bullet.x > state.w + 40 || bullet.y < -40 || bullet.y > state.h + 40) {
        bullet.dead = true;
        continue;
      }
      // A little homing keeps the auto-aim reliable against orbiting targets.
      if (bullet.target && !bullet.target.dead && bullet.target.spawn <= 0) {
        const desired = Math.atan2(bullet.target.y - bullet.y, bullet.target.x - bullet.x);
        const current = Math.atan2(bullet.vy, bullet.vx);
        const difference = ((desired - current + Math.PI * 3) % TAU) - Math.PI;
        const angle = current + clamp(difference, -dt * 5.5, dt * 5.5);
        const speed = Math.hypot(bullet.vx, bullet.vy);
        bullet.vx = Math.cos(angle) * speed;
        bullet.vy = Math.sin(angle) * speed;
      }
      for (const enemy of state.enemies) {
        if (enemy.dead || enemy.spawn > 0) continue;
        if (distance(bullet, enemy) < bullet.r + enemy.r) {
          damageEnemy(enemy, bullet.damage, bullet.critical);
          addParticles(bullet.x, bullet.y, bullet.critical ? '#ff4fd8' : '#55f6ff', bullet.critical ? 8 : 4, 100);
          bullet.dead = true;
          break;
        }
      }
    }
    state.bullets = state.bullets.filter((bullet) => !bullet.dead);

    for (const bullet of state.enemyBullets) {
      if (bullet.dead) continue;
      bullet.x += bullet.vx * enemyDt;
      bullet.y += bullet.vy * enemyDt;
      bullet.life -= enemyDt;
      if (bullet.life <= 0 || bullet.x < -60 || bullet.x > state.w + 60 || bullet.y < -60 || bullet.y > state.h + 60) {
        bullet.dead = true;
        continue;
      }
      const d = distance(player, bullet);
      if (!bullet.near && d < 58 && d > player.r + bullet.r) {
        bullet.near = true;
        addCombo(0.08);
        player.pulse = clamp(player.pulse + 1.8 * player.pulseGain, 0, player.pulseMax);
      }
      if (d < player.r + bullet.r) {
        if (player.pulseActive > 0) {
          addParticles(bullet.x, bullet.y, '#55f6ff', 4, 90);
        } else {
          hurtPlayer(bullet.damage);
        }
        bullet.dead = true;
      }
    }
    state.enemyBullets = state.enemyBullets.filter((bullet) => !bullet.dead);
  }

  function damageEnemy(enemy, amount, critical = false) {
    if (enemy.dead || enemy.spawn > 0) return;
    enemy.hp -= amount;
    enemy.hit = 0.12;
    if (critical) addFloater(enemy.x, enemy.y - enemy.r, 'CRIT', '#ff4fd8');
    if (enemy.hp <= 0) killEnemy(enemy);
  }

  function killEnemy(enemy) {
    if (enemy.dead) return;
    enemy.dead = true;
    state.kills += 1;
    addCombo(0.25);
    const points = enemy.points || 100;
    state.score += Math.round(points * state.combo);
    state.player.pulse = clamp(state.player.pulse + (enemy.type === 'boss' ? 35 : 8) * state.player.pulseGain, 0, state.player.pulseMax);
    addParticles(enemy.x, enemy.y, enemy.type === 'boss' ? '#ff4fd8' : '#9b8cff', enemy.type === 'boss' ? 55 : 13, enemy.type === 'boss' ? 240 : 130);
    addFloater(enemy.x, enemy.y - enemy.r, `+${Math.round(points * state.combo)}`, '#55f6ff');
    state.shake = Math.max(state.shake, enemy.type === 'boss' ? 22 : 5);
    sfx('kill');
    if (enemy.type === 'splitter') {
      spawnMinion(enemy.x, enemy.y);
      spawnMinion(enemy.x, enemy.y);
    }
    if (enemy.type === 'boss') {
      state.enemyBullets = [];
      state.shockwaves.push({ x: enemy.x, y: enemy.y, radius: 15, maxRadius: 360, life: 1, color: '#ff4fd8' });
      toast('БОСС УНИЧТОЖЕН', 1600);
      sfx('win');
    }
    if (Math.random() < 0.14) state.pickups.push({ x: enemy.x, y: enemy.y, type: 'hp', r: 9, life: 12, vx: rand(-20, 20), vy: rand(-20, 20) });
    else if (Math.random() < 0.22) state.pickups.push({ x: enemy.x, y: enemy.y, type: 'charge', r: 9, life: 12, vx: rand(-20, 20), vy: rand(-20, 20) });
  }

  function addCombo(amount) {
    state.combo = Math.min(9, state.combo + amount);
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    state.comboTimer = 3.2;
  }

  function hurtPlayer(amount) {
    const player = state.player;
    if (!player || state.mode !== 'playing' || player.invuln > 0 || player.pulseActive > 0) return;
    player.hp -= amount;
    player.invuln = 0.7;
    state.combo = 1;
    state.comboTimer = 0;
    state.shake = 14;
    state.flash = 0.28;
    addParticles(player.x, player.y, '#ff5c7a', 18, 150);
    sfx('hit');
    vibrate(45);
    if (player.hp <= 0) gameOver();
  }

  function triggerPulse() {
    const player = state.player;
    if (state.mode !== 'playing' || !player || player.pulse < player.pulseMax || player.pulseActive > 0) return;
    ensureAudio();
    player.pulse = 0;
    player.pulseActive = 2.7;
    player.invuln = 2.8;
    for (const bullet of state.enemyBullets) addParticles(bullet.x, bullet.y, '#55f6ff', 3, 80);
    state.enemyBullets = [];
    state.shockwaves.push({ x: player.x, y: player.y, radius: 12, maxRadius: 260, life: 0.8, color: '#55f6ff' });
    for (const enemy of state.enemies.slice()) {
      if (distance(player, enemy) < 230) damageEnemy(enemy, 32 * player.pulsePower);
    }
    state.shake = 18;
    state.flash = 0.16;
    addParticles(player.x, player.y, '#55f6ff', 35, 220);
    sfx('pulse');
    vibrate([35, 35, 80]);
    toast('PULSE // ВРЕМЯ ЗАМЕДЛЕНО', 1000);
  }

  function updatePickups(dt) {
    const player = state.player;
    for (const pickup of state.pickups) {
      pickup.life -= dt;
      pickup.x += pickup.vx * dt;
      pickup.y += pickup.vy * dt;
      pickup.vx *= 0.97;
      pickup.vy *= 0.97;
      const d = distance(player, pickup);
      if (d < player.magnet) {
        const pull = clamp(1 - d / player.magnet, 0.15, 1);
        pickup.x += (player.x - pickup.x) * dt * (3 + pull * 5);
        pickup.y += (player.y - pickup.y) * dt * (3 + pull * 5);
      }
      if (d < player.r + pickup.r + 5) {
        pickup.life = 0;
        if (pickup.type === 'hp') {
          player.hp = Math.min(player.maxHp, player.hp + 24);
          addFloater(player.x, player.y - 25, '+24 HP', '#55f6ff');
        } else {
          player.pulse = clamp(player.pulse + 38 * player.pulseGain, 0, player.pulseMax);
          addFloater(player.x, player.y - 25, '+PULSE', '#ff4fd8');
        }
        state.score += 25;
        sfx('pickup');
      }
    }
    state.pickups = state.pickups.filter((pickup) => pickup.life > 0);
  }

  function addParticles(x, y, color, count = 8, speed = 100) {
    for (let i = 0; i < count && state.particles.length < 450; i += 1) {
      const angle = rand(0, TAU);
      const velocity = rand(speed * 0.25, speed);
      const life = rand(0.25, 0.75);
      state.particles.push({ x, y, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity, life, maxLife: life, size: rand(1, 3.5), color });
    }
  }

  function addFloater(x, y, text, color) {
    state.floaters.push({ x, y, text, color, life: 0.8, maxLife: 0.8 });
  }

  function updateParticles(dt) {
    for (const particle of state.particles) {
      particle.life -= dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= 0.96;
      particle.vy *= 0.96;
    }
    state.particles = state.particles.filter((particle) => particle.life > 0);
    for (const floater of state.floaters) {
      floater.life -= dt;
      floater.y -= 28 * dt;
    }
    state.floaters = state.floaters.filter((floater) => floater.life > 0);
    for (const wave of state.shockwaves) {
      wave.life -= dt;
      wave.radius = lerp(wave.radius, wave.maxRadius, dt * 5);
    }
    state.shockwaves = state.shockwaves.filter((wave) => wave.life > 0);
  }

  function checkWave(dt) {
    if (!state.waveActive) return;
    if (!state.spawnQueue.length && !state.enemies.length) {
      state.waveClearTimer += dt;
      if (state.waveClearTimer > 0.85) completeWave();
    } else {
      state.waveClearTimer = 0;
    }
  }

  function completeWave() {
    if (!state.waveActive) return;
    state.waveActive = false;
    state.enemyBullets = [];
    if (!state.endless && isBossWave()) {
      victory();
      return;
    }
    state.mode = 'upgrade';
    resetInput();
    ui.joystick.classList.add('hidden');
    ui.pulse.classList.add('hidden');
    showUpgrade();
  }

  const UPGRADES = [
    { id: 'damage', icon: '✦', name: 'ГИПЕРЗАРЯД', description: '+25% урона по всем целям.', rarity: 'OFFENSE', apply: (player) => { player.damage *= 1.25; } },
    { id: 'rate', icon: '≋', name: 'БЫСТРЫЙ ЦИКЛ', description: 'На 14% быстрее перезарядка.', rarity: 'OFFENSE', apply: (player) => { player.fireRate = Math.max(0.105, player.fireRate * 0.86); } },
    { id: 'multi', icon: '⋔', name: 'РАЗВИЛКА', description: '+1 снаряд в каждой залпе.', rarity: 'RARE', apply: (player) => { player.multishot = Math.min(5, player.multishot + 1); } },
    { id: 'speed', icon: '↗', name: 'ЛЁГКИЕ КРЫЛЬЯ', description: '+12% скорости движения.', rarity: 'MOBILITY', apply: (player) => { player.speed *= 1.12; } },
    { id: 'armor', icon: '◈', name: 'АБСОРБЕР', description: '+20 максимального HP и +35 HP.', rarity: 'DEFENSE', apply: (player) => { player.maxHp += 20; player.hp = Math.min(player.maxHp, player.hp + 35); } },
    { id: 'pulse', icon: '◎', name: 'ШИРОКИЙ ИМПУЛЬС', description: '+30% сила и зарядка PULSE.', rarity: 'TACTICAL', apply: (player) => { player.pulsePower *= 1.3; player.pulseGain *= 1.25; } },
    { id: 'crit', icon: '✧', name: 'ТОЧКА РАЗРУШЕНИЯ', description: '+12% шанс критического удара.', rarity: 'OFFENSE', apply: (player) => { player.crit = Math.min(0.75, player.crit + 0.12); } },
    { id: 'magnet', icon: '⌁', name: 'ГРАВИТАЦИОННЫЙ ЗАХВАТ', description: 'Больше радиус сбора бонусов.', rarity: 'UTILITY', apply: (player) => { player.magnet += 90; } },
    { id: 'repair', icon: '+', name: 'РЕМОНТНЫЙ НАБОР', description: 'Восстановить 45 единиц HP.', rarity: 'DEFENSE', apply: (player) => { player.hp = Math.min(player.maxHp, player.hp + 45); } }
  ];

  function showUpgrade() {
    const pool = UPGRADES.slice();
    if (state.player.hp < state.player.maxHp * 0.4) pool.unshift(UPGRADES[UPGRADES.length - 1]);
    const selected = [];
    while (selected.length < 3 && pool.length) {
      const index = Math.floor(Math.random() * pool.length);
      selected.push(pool.splice(index, 1)[0]);
    }
    $('upgradeKicker').textContent = state.endless ? `ENDLESS // ВОЛНА ${state.wave}` : `СЕКТОР ${pad(state.sector)} // ВОЛНА ${state.wave} ПРОЙДЕНА`;
    const container = $('upgradeCards');
    container.innerHTML = '';
    selected.forEach((upgrade) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'upgrade-card';
      button.innerHTML = `<span class="upgrade-icon">${upgrade.icon}</span><h3>${upgrade.name}</h3><p>${upgrade.description}</p><span class="upgrade-rarity">${upgrade.rarity}</span>`;
      button.addEventListener('click', () => chooseUpgrade(upgrade));
      container.appendChild(button);
    });
    showScreen('upgradeScreen');
  }

  function chooseUpgrade(upgrade) {
    if (state.mode !== 'upgrade') return;
    upgrade.apply(state.player);
    sfx('upgrade');
    if (state.endless) {
      state.wave += 1;
      state.sector = Math.floor((state.wave - 1) / WAVES_PER_SECTOR) + 1;
    } else if (state.wave < WAVES_PER_SECTOR) {
      state.wave += 1;
    } else {
      state.sector += 1;
      state.wave = 1;
    }
    state.mode = 'playing';
    showScreen(null);
    ui.joystick.classList.remove('hidden');
    ui.pulse.classList.remove('hidden');
    beginWave();
    toast(`${upgrade.name} // УСТАНОВЛЕН`, 1100);
  }

  function updateHUD() {
    const player = state.player;
    if (!player) return;
    ui.sector.textContent = state.endless ? `ENDLESS // ${pad(state.sector)}` : `СЕКТОР ${pad(state.sector)}`;
    ui.wave.textContent = isBossWave() ? 'БОСС // ОПАСНАЯ ЗОНА' : `ВОЛНА ${state.wave} / ${state.endless ? '∞' : WAVES_PER_SECTOR}`;
    ui.score.textContent = formatScore(state.score);
    ui.combo.textContent = `x${state.combo.toFixed(1)}`;
    const healthPercent = clamp(player.hp / player.maxHp * 100, 0, 100);
    ui.healthFill.style.width = `${healthPercent}%`;
    ui.healthText.textContent = Math.max(0, Math.ceil(player.hp));
    const charge = clamp(player.pulse / player.pulseMax * 100, 0, 100);
    ui.pulse.style.setProperty('--charge', `${charge}%`);
    ui.pulsePercent.textContent = player.pulseActive > 0 ? 'ACTIVE' : `${Math.floor(charge)}%`;
    ui.pulse.classList.toggle('ready', charge >= 100 && player.pulseActive <= 0);
    ui.pulse.classList.toggle('active', player.pulseActive > 0);
  }

  function gameOver() {
    if (state.mode !== 'playing') return;
    state.mode = 'gameover';
    state.waveActive = false;
    resetInput();
    setGameChrome(false);
    const previousBest = save.best;
    if (state.score > save.best) save.best = state.score;
    persistSave();
    $('finalScore').textContent = formatScore(state.score);
    $('finalWave').textContent = state.endless ? state.wave : `${state.sector}-${state.wave}`;
    $('finalKills').textContent = state.kills;
    $('finalCombo').textContent = `x${state.bestCombo.toFixed(1)}`;
    $('newRecord').classList.toggle('hidden', state.score <= previousBest || state.score === 0);
    showScreen('gameoverScreen');
    updateMenuStats();
    sfx('hit');
  }

  function victory() {
    state.mode = 'victory';
    state.waveActive = false;
    resetInput();
    setGameChrome(false);
    save.wins += 1;
    if (state.score > save.best) save.best = state.score;
    persistSave();
    $('victoryScore').textContent = formatScore(state.score);
    $('victoryKills').textContent = state.kills;
    $('victoryCombo').textContent = `x${state.bestCombo.toFixed(1)}`;
    showScreen('victoryScreen');
    updateMenuStats();
    sfx('win');
  }

  function update(dt) {
    if (state.mode !== 'playing' || !state.player) return;
    state.runTime += dt;
    state.shake = Math.max(0, state.shake - dt * 35);
    state.flash = Math.max(0, state.flash - dt);
    if (state.comboTimer > 0) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = Math.max(1, state.combo - 0.65);
    } else if (state.combo > 1) {
      state.combo = Math.max(1, state.combo - dt * 0.35);
    }
    updatePlayer(dt);
    if (state.mode !== 'playing') return;
    updateSpawning(dt);
    const enemyDt = dt * (state.player.pulseActive > 0 ? 0.34 : 1);
    updateEnemies(enemyDt);
    if (state.mode !== 'playing') return;
    updateBullets(dt, enemyDt);
    if (state.mode !== 'playing') return;
    updatePickups(dt);
    updateParticles(dt);
    checkWave(dt);
    if (state.mode === 'playing') updateHUD();
  }

  function drawBackground() {
    const { w, h } = state;
    ctx.fillStyle = '#050711';
    ctx.fillRect(0, 0, w, h);
    const gradient = ctx.createRadialGradient(w * 0.5, h * 0.42, 0, w * 0.5, h * 0.42, Math.max(w, h) * 0.75);
    gradient.addColorStop(0, 'rgba(24, 32, 73, .52)');
    gradient.addColorStop(0.45, 'rgba(9, 15, 35, .28)');
    gradient.addColorStop(1, 'rgba(5, 7, 17, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);
    for (const star of state.stars) {
      const alpha = star.alpha * (0.72 + Math.sin(state.time * star.speed + star.x) * 0.28);
      ctx.fillStyle = `rgba(174, 226, 255, ${alpha})`;
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.strokeStyle = 'rgba(85, 246, 255, .045)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i += 1) {
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(w, h) * (0.18 + i * 0.13), 0, TAU);
      ctx.stroke();
    }
    ctx.rotate(state.time * 0.015);
    ctx.strokeStyle = 'rgba(255, 79, 216, .06)';
    ctx.beginPath();
    ctx.arc(0, 0, Math.min(w, h) * 0.43, 0.2, 2.3);
    ctx.stroke();
    ctx.restore();
  }

  function drawMenuAmbient() {
    const { w, h } = state;
    ctx.save();
    ctx.translate(w / 2, h * 0.43);
    ctx.rotate(state.time * 0.08);
    ctx.strokeStyle = 'rgba(85, 246, 255, .16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.min(w, h) * 0.36, Math.min(w, h) * 0.14, 0, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 79, 216, .12)';
    ctx.beginPath();
    ctx.ellipse(0, 0, Math.min(w, h) * 0.25, Math.min(w, h) * 0.1, Math.PI / 2, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = 'rgba(85, 246, 255, .4)';
    ctx.beginPath();
    ctx.arc(Math.min(w, h) * 0.34, 0, 3, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawWorld() {
    const player = state.player;
    if (!player) return;
    ctx.save();
    if (state.shake > 0) ctx.translate(rand(-state.shake, state.shake) * 0.25, rand(-state.shake, state.shake) * 0.25);
    drawShockwaves();
    drawPickups();
    drawEnemyBullets();
    drawEnemies();
    drawPlayerBullets();
    drawPlayer();
    drawParticles();
    drawFloaters();
    ctx.restore();
    if (input.dragPointer !== null && state.mode === 'playing') drawDragJoystick();
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255, 79, 216, ${state.flash * 0.35})`;
      ctx.fillRect(0, 0, state.w, state.h);
    }
  }

  function drawShockwaves() {
    for (const wave of state.shockwaves) {
      ctx.save();
      ctx.globalAlpha = clamp(wave.life, 0, 1);
      ctx.strokeStyle = wave.color;
      ctx.lineWidth = 3;
      ctx.shadowColor = wave.color;
      ctx.shadowBlur = 15;
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, wave.radius, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawPickups() {
    for (const pickup of state.pickups) {
      ctx.save();
      ctx.translate(pickup.x, pickup.y);
      ctx.rotate(state.time * 2);
      ctx.shadowColor = pickup.type === 'hp' ? '#55f6ff' : '#ff4fd8';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = pickup.type === 'hp' ? '#55f6ff' : '#ff4fd8';
      ctx.lineWidth = 2;
      ctx.strokeRect(-6, -6, 12, 12);
      ctx.fillStyle = ctx.strokeStyle;
      if (pickup.type === 'hp') ctx.fillRect(-1.5, -5, 3, 10), ctx.fillRect(-5, -1.5, 10, 3);
      else { ctx.beginPath(); ctx.arc(0, 0, 3, 0, TAU); ctx.fill(); }
      ctx.restore();
    }
  }

  function drawEnemyBullets() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const bullet of state.enemyBullets) {
      ctx.fillStyle = bullet.color;
      ctx.shadowColor = bullet.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(bullet.x, bullet.y, bullet.r, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(bullet.x - bullet.vx * 0.025, bullet.y - bullet.vy * 0.025, bullet.r * 0.7, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function drawPlayerBullets() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const bullet of state.bullets) {
      ctx.strokeStyle = bullet.critical ? '#ff4fd8' : '#55f6ff';
      ctx.lineWidth = bullet.critical ? 4 : 2.5;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(bullet.x, bullet.y);
      ctx.lineTo(bullet.x - bullet.vx * 0.025, bullet.y - bullet.vy * 0.025);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawSpawnWarning(enemy) {
    const progress = clamp(1 - enemy.spawn / (enemy.type === 'boss' ? 1.25 : 0.65), 0, 1);
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.strokeStyle = enemy.type === 'boss' ? '#ff4fd8' : '#ff5c7a';
    ctx.globalAlpha = 0.35 + progress * 0.55;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.arc(0, 0, enemy.r + 13 + (1 - progress) * 20, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    ctx.arc(0, 0, 3 + progress * 3, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawEnemies() {
    for (const enemy of state.enemies) {
      if (enemy.spawn > 0) { drawSpawnWarning(enemy); continue; }
      if (enemy.type === 'charger' && enemy.chargeTimer > 0) {
        ctx.save();
        ctx.strokeStyle = `rgba(255, 92, 122, ${0.25 + Math.sin(state.time * 25) * 0.2})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(enemy.x, enemy.y);
        ctx.lineTo(state.player.x, state.player.y);
        ctx.stroke();
        ctx.restore();
      }
      ctx.save();
      ctx.translate(enemy.x, enemy.y);
      ctx.rotate(enemy.angle);
      const color = enemy.hit > 0 ? '#ffffff' : enemy.type === 'boss' ? '#ff4fd8' : enemy.type === 'orbiter' ? '#9b8cff' : '#ff5c7a';
      ctx.strokeStyle = color;
      ctx.fillStyle = enemy.type === 'boss' ? 'rgba(255, 79, 216, .18)' : 'rgba(255, 92, 122, .12)';
      ctx.lineWidth = enemy.type === 'boss' ? 3 : 2;
      ctx.shadowColor = color;
      ctx.shadowBlur = enemy.type === 'boss' ? 22 : 8;
      if (enemy.type === 'drone' || enemy.type === 'mini') {
        ctx.beginPath(); ctx.moveTo(enemy.r, 0); ctx.lineTo(-enemy.r * 0.75, -enemy.r * 0.7); ctx.lineTo(-enemy.r * 0.45, 0); ctx.lineTo(-enemy.r * 0.75, enemy.r * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (enemy.type === 'shooter') {
        ctx.beginPath(); ctx.moveTo(enemy.r, 0); ctx.lineTo(0, -enemy.r); ctx.lineTo(-enemy.r, 0); ctx.lineTo(0, enemy.r); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fillStyle = color; ctx.fill();
      } else if (enemy.type === 'orbiter') {
        ctx.beginPath(); ctx.arc(0, 0, enemy.r, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, enemy.r * 0.48, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.arc(enemy.r, 0, 3, 0, TAU); ctx.fillStyle = color; ctx.fill();
      } else if (enemy.type === 'splitter') {
        ctx.beginPath();
        for (let i = 0; i < 6; i += 1) { const a = i * TAU / 6; const x = Math.cos(a) * enemy.r; const y = Math.sin(a) * enemy.r; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.stroke();
      } else if (enemy.type === 'charger') {
        ctx.beginPath(); ctx.moveTo(enemy.r * 1.25, 0); ctx.lineTo(-enemy.r, -enemy.r * 0.8); ctx.lineTo(-enemy.r * 0.45, 0); ctx.lineTo(-enemy.r, enemy.r * 0.8); ctx.closePath(); ctx.fill(); ctx.stroke();
      } else if (enemy.type === 'boss') {
        ctx.beginPath(); ctx.arc(0, 0, enemy.r, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.rotate(-enemy.angle * 2.5);
        ctx.setLineDash([10, 8]);
        ctx.beginPath(); ctx.arc(0, 0, enemy.r + 12, 0, TAU); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(0, 0, 10 + Math.sin(state.time * 5) * 2, 0, TAU); ctx.fill();
      }
      ctx.restore();
      if (enemy.type === 'boss' || enemy.hp < enemy.maxHp) {
        const width = enemy.type === 'boss' ? 100 : 28;
        const y = enemy.y - enemy.r - 13;
        ctx.fillStyle = 'rgba(255,255,255,.12)';
        ctx.fillRect(enemy.x - width / 2, y, width, 3);
        ctx.fillStyle = enemy.type === 'boss' ? '#ff4fd8' : '#ff5c7a';
        ctx.fillRect(enemy.x - width / 2, y, width * clamp(enemy.hp / enemy.maxHp, 0, 1), 3);
      }
    }
  }

  function drawPlayer() {
    const player = state.player;
    if (!player) return;
    ctx.save();
    ctx.translate(player.x, player.y);
    if (player.invuln > 0 && Math.floor(state.time * 18) % 2 === 0) ctx.globalAlpha = 0.45;
    if (player.pulseActive > 0) {
      ctx.strokeStyle = '#55f6ff';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#55f6ff';
      ctx.shadowBlur = 20;
      ctx.beginPath(); ctx.arc(0, 0, 25 + Math.sin(state.time * 8) * 3, 0, TAU); ctx.stroke();
    }
    ctx.rotate(player.angle + Math.PI / 2);
    ctx.shadowColor = '#55f6ff';
    ctx.shadowBlur = 18;
    ctx.fillStyle = '#55f6ff';
    ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(13, 13); ctx.lineTo(0, 8); ctx.lineTo(-13, 13); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#eefcff';
    ctx.beginPath(); ctx.moveTo(0, -12); ctx.lineTo(5, 5); ctx.lineTo(0, 3); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ff4fd8';
    ctx.fillRect(-2, 10, 4, 5 + Math.sin(state.time * 20) * 2);
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const particle of state.particles) {
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1);
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x, particle.y, particle.size, particle.size);
    }
    ctx.restore();
  }

  function drawFloaters() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '10px monospace';
    for (const floater of state.floaters) {
      ctx.globalAlpha = clamp(floater.life / floater.maxLife, 0, 1);
      ctx.fillStyle = floater.color;
      ctx.fillText(floater.text, floater.x, floater.y);
    }
    ctx.restore();
  }

  function drawDragJoystick() {
    const dx = input.dragX - input.dragStartX;
    const dy = input.dragY - input.dragStartY;
    const length = Math.hypot(dx, dy);
    const max = 65;
    const scale = length > max ? max / length : 1;
    ctx.save();
    ctx.strokeStyle = 'rgba(85, 246, 255, .35)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(input.dragStartX, input.dragStartY, max, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(85, 246, 255, .22)';
    ctx.beginPath(); ctx.arc(input.dragStartX + dx * scale, input.dragStartY + dy * scale, 19, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function draw() {
    drawBackground();
    if (state.player && state.mode !== 'menu' && state.mode !== 'howto') drawWorld();
    else drawMenuAmbient();
  }

  function updateJoyFromPad(event) {
    const rect = ui.joystick.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    let dx = event.clientX - centerX;
    let dy = event.clientY - centerY;
    const max = rect.width * 0.32;
    const length = Math.hypot(dx, dy);
    if (length > max) { dx = dx / length * max; dy = dy / length * max; }
    input.joyX = clamp(dx / max, -1, 1);
    input.joyY = clamp(dy / max, -1, 1);
    ui.stick.style.transform = `translate(${dx / (rect.width / 104)}px, ${dy / (rect.height / 104)}px)`;
  }

  function bindControls() {
    ui.joystick.addEventListener('pointerdown', (event) => {
      if (state.mode !== 'playing') return;
      event.preventDefault();
      ensureAudio();
      input.joySource = 'pad';
      input.dragPointer = null;
      ui.joystick.setPointerCapture(event.pointerId);
      updateJoyFromPad(event);
    });
    ui.joystick.addEventListener('pointermove', (event) => {
      if (input.joySource === 'pad') updateJoyFromPad(event);
    });
    const releasePad = (event) => {
      if (input.joySource !== 'pad') return;
      input.joySource = null;
      input.joyX = 0;
      input.joyY = 0;
      ui.stick.style.transform = 'translate(0px, 0px)';
      if (ui.joystick.hasPointerCapture(event.pointerId)) ui.joystick.releasePointerCapture(event.pointerId);
    };
    ui.joystick.addEventListener('pointerup', releasePad);
    ui.joystick.addEventListener('pointercancel', releasePad);

    canvas.addEventListener('pointerdown', (event) => {
      if (state.mode !== 'playing' || input.joySource) return;
      event.preventDefault();
      ensureAudio();
      input.dragPointer = event.pointerId;
      input.dragStartX = event.clientX;
      input.dragStartY = event.clientY;
      input.dragX = event.clientX;
      input.dragY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (input.dragPointer !== event.pointerId) return;
      input.dragX = event.clientX;
      input.dragY = event.clientY;
      let dx = input.dragX - input.dragStartX;
      let dy = input.dragY - input.dragStartY;
      const max = 65;
      const length = Math.hypot(dx, dy);
      if (length > max) { dx = dx / length * max; dy = dy / length * max; }
      input.joyX = dx / max;
      input.joyY = dy / max;
    });
    const releaseDrag = (event) => {
      if (input.dragPointer !== event.pointerId) return;
      input.dragPointer = null;
      input.joyX = 0;
      input.joyY = 0;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    };
    canvas.addEventListener('pointerup', releaseDrag);
    canvas.addEventListener('pointercancel', releaseDrag);

    ui.pulse.addEventListener('pointerdown', (event) => { event.preventDefault(); triggerPulse(); });
    ui.pause.addEventListener('click', () => togglePause());
    $('startBtn').addEventListener('click', () => startRun(false));
    $('endlessMenuBtn').addEventListener('click', () => startRun(true));
    $('howBtn').addEventListener('click', () => { state.mode = 'howto'; showScreen('howScreen'); });
    $('howBackBtn').addEventListener('click', () => { state.mode = 'menu'; showScreen('menuScreen'); });
    $('resumeBtn').addEventListener('click', () => togglePause());
    $('restartBtn').addEventListener('click', () => startRun(state.endless));
    $('pauseMenuBtn').addEventListener('click', returnToMenu);
    $('retryBtn').addEventListener('click', () => startRun(state.endless));
    $('gameoverMenuBtn').addEventListener('click', returnToMenu);
    $('endlessBtn').addEventListener('click', () => startRun(true));
    $('victoryMenuBtn').addEventListener('click', returnToMenu);
    $('soundBtn').addEventListener('click', () => {
      audio.enabled = !audio.enabled;
      save.sound = audio.enabled;
      persistSave();
      updateMenuStats();
      if (audio.enabled) { ensureAudio(); sfx('pickup'); }
    });

    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'p', 'escape'].includes(key)) event.preventDefault();
      if (key === ' ') triggerPulse();
      if (key === 'p' || key === 'escape') togglePause();
      input.keys.add(key);
    });
    window.addEventListener('keyup', (event) => input.keys.delete(event.key.toLowerCase()));
    window.addEventListener('blur', () => { resetInput(); if (state.mode === 'playing') togglePause(); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && state.mode === 'playing') togglePause(); });
    window.addEventListener('resize', resize);
  }

  function togglePause() {
    if (state.mode === 'playing') {
      state.mode = 'paused';
      resetInput();
      ui.joystick.classList.add('hidden');
      ui.pulse.classList.add('hidden');
      showScreen('pauseScreen');
    } else if (state.mode === 'paused') {
      state.mode = 'playing';
      showScreen(null);
      ui.joystick.classList.remove('hidden');
      ui.pulse.classList.remove('hidden');
    }
  }

  window.handleAndroidBack = () => {
    if (state.mode === 'playing' || state.mode === 'paused') togglePause();
    else if (state.mode === 'howto' || state.mode === 'gameover' || state.mode === 'victory') returnToMenu();
  };

  let previousTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.033, Math.max(0, (now - previousTime) / 1000));
    previousTime = now;
    state.time += dt;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  resize();
  bindControls();
  updateMenuStats();
  setGameChrome(false);
  showScreen('menuScreen');
  requestAnimationFrame(frame);
})();
