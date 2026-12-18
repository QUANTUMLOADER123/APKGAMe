(() => {
  'use strict';

  // ---------------------------------------------------------------------------
  // Small utilities and persistent state
  // ---------------------------------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2;
  const WORLD_W = 1000;
  const WORLD_H = 1800;
  const LEVELS = window.ORBITA_LEVELS || [];
  const C = {
    space: '#050712', ink: '#070b18', panel: '#0d1426', text: '#f3f6fc',
    muted: '#8996b1', mint: '#72f1d1', violet: '#a78bfa', gold: '#ffcf70',
    coral: '#ff6b7a', blue: '#76a9ff', wall: '#17223a', line: '#33415f'
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const fmt = (n) => Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const timeText = (seconds) => {
    const s = Math.max(0, Math.floor(seconds || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const dateKey = () => new Date().toISOString().slice(0, 10);
  const hashString = (text) => {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  const mulberry32 = (seed) => () => {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const randomSeed = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

  const defaults = {
    unlocked: 1, stars: {}, bestEndless: 0, bestDaily: 0, totalScore: 0,
    sound: true, daily: {}, tutorialSeen: false
  };
  function loadSave() {
    try {
      const raw = localStorage.getItem('orbita-save-v1');
      if (!raw) return { ...defaults };
      const parsed = JSON.parse(raw);
      return {
        ...defaults, ...parsed,
        stars: parsed.stars && typeof parsed.stars === 'object' ? parsed.stars : {},
        daily: parsed.daily && typeof parsed.daily === 'object' ? parsed.daily : {}
      };
    } catch (_) {
      return { ...defaults };
    }
  }
  let save = loadSave();
  let saveTimer = 0;
  function persist() {
    clearTimeout(saveTimer);
    try { localStorage.setItem('orbita-save-v1', JSON.stringify(save)); } catch (_) { /* private mode */ }
  }
  function schedulePersist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 350);
  }

  const el = {};
  [
    'game', 'hud', 'pauseBtn', 'sectorKicker', 'sectorName', 'score', 'scoreDelta',
    'hearts', 'soundBtn', 'objective', 'objectiveIcon', 'objectiveText',
    'objectiveProgress', 'combo', 'comboValue', 'comboFill', 'dashMeter', 'dashPips',
    'menu', 'menuSound', 'campaignProgress', 'endlessBest', 'dailyBest', 'howBtn',
    'totalScore', 'levelSelect', 'levelBack', 'starTotal', 'levelGrid', 'overlay',
    'overlayEyebrow', 'overlayTitle', 'overlayText', 'overlayStats', 'overlayActions',
    'howto', 'howClose', 'howPlay', 'toast', 'rotateHint'
  ].forEach((id) => { el[id] = $(id); });
  const canvas = el.game;
  const ctx = canvas.getContext('2d');
  const modeButtons = Array.from(document.querySelectorAll('[data-mode]'));

  // ---------------------------------------------------------------------------
  // Audio: tiny synthesized cues, created only after a user gesture.
  // ---------------------------------------------------------------------------
  let audioContext = null;
  function ensureAudio() {
    if (!save.sound) return null;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return null;
    try {
      if (!audioContext) audioContext = new AudioCtor();
      if (audioContext.state === 'suspended') audioContext.resume().catch(() => {});
      return audioContext;
    } catch (_) { return null; }
  }
  function tone(frequency, duration = .1, type = 'sine', volume = .035, delay = 0) {
    if (!save.sound) return;
    const ac = ensureAudio();
    if (!ac) return;
    try {
      const start = ac.currentTime + delay;
      const oscillator = ac.createOscillator();
      const gain = ac.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + .008);
      gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
      oscillator.connect(gain);
      gain.connect(ac.destination);
      oscillator.start(start);
      oscillator.stop(start + duration + .025);
    } catch (_) { /* audio is an enhancement, never a requirement */ }
  }
  function chord(frequencies) {
    frequencies.forEach((f, i) => tone(f, .22, 'sine', .027, i * .065));
  }
  function vibrate(duration) {
    try { if (navigator.vibrate) navigator.vibrate(duration); } catch (_) { /* noop */ }
  }
  function updateSoundButtons() {
    [el.soundBtn, el.menuSound].forEach((button) => {
      if (!button) return;
      button.classList.toggle('muted', !save.sound);
      button.setAttribute('aria-pressed', String(save.sound));
      button.setAttribute('aria-label', save.sound ? 'Выключить звук' : 'Включить звук');
    });
  }
  function toggleSound() {
    save.sound = !save.sound;
    persist();
    updateSoundButtons();
    if (save.sound) { ensureAudio(); tone(660, .09, 'sine', .03); }
  }

  // ---------------------------------------------------------------------------
  // View and game state
  // ---------------------------------------------------------------------------
  const view = { w: 1, h: 1, dpr: 1, scale: 1, ox: 0, oy: 0 };
  let state = 'menu';
  let mode = 'campaign';
  let currentIndex = 0;
  let currentLevelData = null;
  let player = null;
  let run = {
    score: 0, lives: 3, levelIndex: 0, seed: '', levelStartScore: 0,
    levelStartLives: 3, maxLevels: Infinity
  };
  let collected = 0;
  let combo = 0;
  let comboTimer = 0;
  let bestChain = 0;
  let elapsed = 0;
  let hits = 0;
  let globalTime = 0;
  let lastFrame = 0;
  let shake = 0;
  let scoreDeltaValue = '';
  let scoreDeltaUntil = 0;
  let toastTimer = 0;
  let hasPointer = false;
  const pointers = new Map();
  const keys = Object.create(null);
  const lastPointerWorld = { x: WORLD_W / 2, y: WORLD_H * .7 };
  let particles = [];
  let floaters = [];

  const bgRandom = mulberry32(0x0B17A);
  const bgStars = Array.from({ length: 105 }, () => ({
    x: bgRandom() * WORLD_W, y: bgRandom() * WORLD_H,
    r: .7 + bgRandom() * 2.1, phase: bgRandom() * TAU,
    alpha: .12 + bgRandom() * .35
  }));

  function resize() {
    const rect = canvas.getBoundingClientRect();
    view.w = Math.max(1, rect.width || window.innerWidth);
    view.h = Math.max(1, rect.height || window.innerHeight);
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(view.w * view.dpr));
    canvas.height = Math.max(1, Math.round(view.h * view.dpr));
    view.scale = Math.min(view.w / WORLD_W, view.h / WORLD_H);
    view.ox = (view.w - WORLD_W * view.scale) / 2;
    view.oy = (view.h - WORLD_H * view.scale) / 2;
  }
  function pointerWorld(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left - view.ox) / view.scale,
      y: (event.clientY - rect.top - view.oy) / view.scale
    };
  }

  function showToast(text, duration = 1800) {
    clearTimeout(toastTimer);
    el.toast.textContent = text;
    el.toast.classList.remove('hidden');
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), duration);
  }
  function hideGameUI() {
    [el.hud, el.objective, el.combo, el.dashMeter].forEach((node) => node.classList.add('hidden'));
  }
  function showGameUI() {
    [el.hud, el.objective, el.dashMeter].forEach((node) => node.classList.remove('hidden'));
  }
  function hideOverlay() { el.overlay.classList.add('hidden'); }
  function showOverlay(config) {
    el.overlayEyebrow.textContent = config.eyebrow || '';
    el.overlayTitle.textContent = config.title || '';
    el.overlayText.textContent = config.text || '';
    el.overlayStats.innerHTML = (config.stats || []).map((stat) =>
      `<div class="result-stat${stat.accent ? ' accent' : ''}"><span>${stat.label}</span><strong>${stat.value}</strong></div>`
    ).join('');
    el.overlayActions.innerHTML = (config.actions || []).map((action) =>
      `<button type="button" class="${action.primary ? 'primary-button' : 'secondary-button'}" data-action="${action.action}">${action.label}</button>`
    ).join('');
    el.overlay.classList.remove('hidden');
  }

  function updateMenu() {
    const completed = LEVELS.reduce((sum, _level, index) => sum + (save.stars[index] ? 1 : 0), 0);
    el.campaignProgress.textContent = `${completed} / ${LEVELS.length}`;
    el.endlessBest.textContent = save.bestEndless ? fmt(save.bestEndless) : '—';
    el.dailyBest.textContent = save.daily[dateKey()] ? fmt(save.daily[dateKey()]) : '—';
    el.totalScore.textContent = fmt(save.totalScore);
    updateSoundButtons();
  }
  function showMenu() {
    state = 'menu';
    currentLevelData = null;
    player = null;
    pointers.clear();
    hideOverlay();
    el.howto.classList.add('hidden');
    el.levelSelect.classList.add('hidden');
    el.menu.classList.remove('hidden');
    hideGameUI();
    updateMenu();
  }
  function openLevelSelect() {
    state = 'levelSelect';
    currentLevelData = null;
    player = null;
    hideOverlay();
    el.menu.classList.add('hidden');
    el.levelSelect.classList.remove('hidden');
    hideGameUI();
    buildLevelGrid();
  }
  function buildLevelGrid() {
    const totalStars = Object.keys(save.stars).reduce((sum, key) => sum + (Number(save.stars[key]) || 0), 0);
    el.starTotal.textContent = `☆ ${totalStars}`;
    el.levelGrid.innerHTML = LEVELS.map((level, index) => {
      const locked = index >= save.unlocked;
      const stars = Number(save.stars[index]) || 0;
      const current = index === save.unlocked - 1 && !locked;
      return `<button type="button" class="level-card${locked ? ' locked' : ''}${current ? ' current' : ''}" data-level="${index}" ${locked ? 'disabled' : ''}>
        <span class="level-num">СЕКТОР ${String(index + 1).padStart(2, '0')} · ${level.tag}</span>
        ${locked ? '<span class="level-lock">⌑</span>' : ''}
        <strong>${level.name}</strong>
        <small>${locked ? 'Пройди предыдущий сектор' : level.intro}</small>
        <span class="level-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>
      </button>`;
    }).join('');
  }

  // ---------------------------------------------------------------------------
  // Level compilation and procedural sectors
  // ---------------------------------------------------------------------------
  function compileLevel(def, index) {
    const compiled = {
      def, index,
      walls: (def.walls || []).map((w) => ({
        x: w.x * WORLD_W, y: w.y * WORLD_H, w: w.w * WORLD_W, h: w.h * WORLD_H
      })),
      shards: (def.shards || []).map((p, i) => ({
        nx: p[0], ny: p[1], x: p[0] * WORLD_W, y: p[1] * WORLD_H,
        r: 17, phase: i * 1.73, collected: false
      })),
      wells: (def.wells || []).map((w) => ({
        nx: w.nx, ny: w.ny, x: w.nx * WORLD_W, y: w.ny * WORLD_H,
        r: w.r, strength: w.strength
      })),
      portals: (def.portals || []).map((p, i) => ({
        ax: p.a[0] * WORLD_W, ay: p.a[1] * WORLD_H,
        bx: p.b[0] * WORLD_W, by: p.b[1] * WORLD_H,
        r: 43, id: i, cooldown: 0
      })),
      bumpers: (def.bumpers || []).map((b) => ({
        nx: b.nx, ny: b.ny, x: b.nx * WORLD_W, y: b.ny * WORLD_H,
        r: b.r, cooldown: 0
      })),
      hazards: (def.hazards || []).map((h, i) => ({
        ...h, x: h.nx * WORLD_W, y: h.ny * WORLD_H,
        baseAngle: h.angle || 0, angle: h.angle || 0,
        phase: h.phase == null ? i : h.phase,
        nearCooldown: 0, phaseCooldown: 0
      })),
      exit: {
        nx: def.exit[0], ny: def.exit[1], x: def.exit[0] * WORLD_W,
        y: def.exit[1] * WORLD_H, r: 49, active: false
      }
    };
    return compiled;
  }

  function makePlayer(def) {
    return {
      x: def.start[0] * WORLD_W, y: def.start[1] * WORLD_H,
      vx: 0, vy: 0, r: 25, target: { x: def.start[0] * WORLD_W, y: def.start[1] * WORLD_H },
      steering: false, invuln: 0, dashTime: 0, portalCooldown: 0,
      charges: 3, recharge: 0, charge: 0, trail: []
    };
  }

  const proceduralNames = ['След', 'Вектор', 'Пульс', 'Перехват', 'Хаос', 'Финал'];
  function generateLevel(index, seed) {
    const random = mulberry32(hashString(`${seed}:sector:${index}`));
    const jitter = (value, amount = .045) => clamp(value + (random() - .5) * amount * 2, .1, .9);
    const required = Math.min(7, 4 + Math.floor(index / 2));
    const positions = [
      [.17, .21], [.83, .21], [.17, .49], [.83, .49],
      [.5, .34], [.5, .66], [.34, .16], [.66, .16]
    ];
    // Fisher–Yates makes each seeded sector different without making unfair walls.
    for (let i = positions.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [positions[i], positions[j]] = [positions[j], positions[i]];
    }
    const shards = positions.slice(0, required + 1).map((p) => [jitter(p[0]), jitter(p[1])]);
    const def = {
      name: proceduralNames[index % proceduralNames.length], tag: 'GEN', par: 42 + index * 3,
      intro: 'Генеративный сектор. Ищи свою линию.',
      start: [.5, .85], exit: [.5, .13], required, shards,
      walls: [], wells: [], portals: [], bumpers: [], hazards: []
    };
    if (index % 3 === 1) def.walls.push({ x: .13, y: .48, w: .74, h: .035 });
    if (index % 3 === 2) def.walls.push({ x: .48, y: .25, w: .045, h: .32 });
    if (index > 0) {
      def.wells.push({
        nx: .5, ny: .47, r: 190 + Math.min(100, index * 9),
        strength: (index % 2 ? -1 : 1) * (90 + Math.min(110, index * 12))
      });
    }
    if (index >= 2) def.portals.push({ a: [.12, .65], b: [.88, .32] });
    if (index >= 1) def.bumpers.push({ nx: .5, ny: .5, r: 32 });
    const hazardCount = Math.min(5, 1 + Math.floor(index / 2));
    const hazardPlaces = [[.24, .28], [.76, .28], [.24, .68], [.76, .68], [.5, .35]];
    for (let i = 0; i < hazardCount; i++) {
      const p = hazardPlaces[i];
      if (i % 3 === 2 && index >= 3) {
        def.hazards.push({ kind: 'bar', nx: p[0], ny: p[1], length: 150 + index * 12, thickness: 14, speed: (i % 2 ? -1 : 1) * (.55 + index * .05), angle: random() * TAU });
      } else {
        def.hazards.push({
          kind: 'drone', nx: p[0], ny: p[1], r: 23 + Math.min(7, index),
          rangeX: 55 + random() * 75, rangeY: 45 + random() * 80,
          speed: .65 + random() * .65 + index * .025, phase: random() * TAU
        });
      }
    }
    // Keep procedural pickups out of solid walls. If jitter puts one inside,
    // replace it with a deterministic safe fallback instead of making a sector
    // impossible to clear.
    const safeFromWalls = (p) => def.walls.every((w) =>
      p[0] < w.x - .07 || p[0] > w.x + w.w + .07 ||
      p[1] < w.y - .07 || p[1] > w.y + w.h + .07
    );
    def.shards = def.shards.filter(safeFromWalls);
    const fallbacks = [
      [.1, .1], [.9, .1], [.1, .9], [.9, .9], [.5, .1], [.5, .9],
      [.25, .35], [.75, .35], [.25, .7], [.75, .7], [.1, .5], [.9, .5]
    ];
    for (const p of fallbacks) {
      if (def.shards.length >= required + 1) break;
      if (safeFromWalls(p) && !def.shards.some((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) < .08)) {
        def.shards.push(p);
      }
    }
    for (let y = .1; y <= .9 && def.shards.length < required + 1; y += .1) {
      for (let x = .1; x <= .9 && def.shards.length < required + 1; x += .1) {
        const p = [x, y];
        if (safeFromWalls(p) && !def.shards.some((s) => Math.hypot(s[0] - x, s[1] - y) < .08)) def.shards.push(p);
      }
    }
    return def;
  }

  function startRun(newMode) {
    ensureAudio();
    mode = newMode;
    run = {
      score: 0, lives: 3, levelIndex: 0,
      seed: newMode === 'daily' ? `daily-${dateKey()}` : randomSeed(),
      levelStartScore: 0, levelStartLives: 3,
      maxLevels: newMode === 'daily' ? 3 : Infinity
    };
    el.menu.classList.add('hidden');
    el.levelSelect.classList.add('hidden');
    el.howto.classList.add('hidden');
    startLevel(0, false);
  }
  function startCampaign(index) {
    ensureAudio();
    mode = 'campaign';
    run = {
      score: 0, lives: 3, levelIndex: index, seed: 'campaign',
      levelStartScore: 0, levelStartLives: 3, maxLevels: LEVELS.length
    };
    el.menu.classList.add('hidden');
    el.levelSelect.classList.add('hidden');
    startLevel(index, false);
  }
  function startLevel(index, retry) {
    if (mode === 'campaign' && (index < 0 || index >= LEVELS.length)) { showMenu(); return; }
    if (!retry) {
      run.levelStartScore = run.score;
      run.levelStartLives = run.lives;
    } else {
      run.score = run.levelStartScore;
      run.lives = run.levelStartLives;
    }
    currentIndex = index;
    run.levelIndex = index;
    const def = mode === 'campaign' ? LEVELS[index] : generateLevel(index, run.seed);
    currentLevelData = compileLevel(def, index);
    player = makePlayer(def);
    collected = 0;
    combo = 0;
    comboTimer = 0;
    bestChain = 0;
    elapsed = 0;
    hits = 0;
    particles = [];
    floaters = [];
    shake = 0;
    pointers.clear();
    hasPointer = false;
    state = 'playing';
    hideOverlay();
    el.menu.classList.add('hidden');
    el.levelSelect.classList.add('hidden');
    el.howto.classList.add('hidden');
    showGameUI();
    updateHUD();
    updateObjective();
    const number = mode === 'campaign' ? String(index + 1).padStart(2, '0') : String(index + 1).padStart(2, '0');
    showToast(`СЕКТОР ${number} · ${def.name.toUpperCase()}`, 1700);
    if (!save.tutorialSeen && mode === 'campaign' && index === 0) {
      setTimeout(() => {
        if (state === 'playing' && currentIndex === 0) showToast('Тяни для полёта · короткий тап — рывок', 3300);
      }, 1900);
    }
    lastFrame = performance.now();
  }

  // ---------------------------------------------------------------------------
  // Scoring, UI and round flow
  // ---------------------------------------------------------------------------
  function updateBestScores() {
    if (mode === 'endless') save.bestEndless = Math.max(save.bestEndless || 0, run.score);
    if (mode === 'daily') {
      const key = dateKey();
      save.daily[key] = Math.max(save.daily[key] || 0, run.score);
      save.bestDaily = Math.max(save.bestDaily || 0, run.score);
    }
  }
  function addPoints(points, x, y, label) {
    const value = Math.max(0, Math.round(points));
    if (!value) return;
    run.score += value;
    save.totalScore = (save.totalScore || 0) + value;
    scoreDeltaValue = `+${fmt(value)}`;
    scoreDeltaUntil = globalTime + .65;
    updateBestScores();
    schedulePersist();
    if (x != null && y != null && label) floatText(x, y - 28, label, C.mint);
  }
  function updateHUD() {
    if (!player || !currentLevelData) return;
    const def = currentLevelData.def;
    el.sectorKicker.textContent = mode === 'campaign' ? `СЕКТОР ${String(currentIndex + 1).padStart(2, '0')}` : `${mode === 'daily' ? 'ЕЖЕДНЕВНАЯ' : 'БЕСКОНЕЧНОСТЬ'} · ${String(currentIndex + 1).padStart(2, '0')}`;
    el.sectorName.textContent = def.name;
    el.score.textContent = fmt(run.score);
    el.scoreDelta.textContent = globalTime < scoreDeltaUntil ? scoreDeltaValue : '';
    el.hearts.innerHTML = Array.from({ length: 3 }, (_, i) => `<span class="heart${i >= run.lives ? ' empty' : ''}">${i < run.lives ? '♥' : '♡'}</span>`).join('');
    el.dashPips.innerHTML = Array.from({ length: 3 }, (_, i) => {
      if (i < player.charges) return '<i class="full"></i>';
      if (i === player.charges) return `<i class="charging" style="--charge:${Math.round(player.charge * 100)}%"></i>`;
      return '<i></i>';
    }).join('');
    if (combo > 1 && comboTimer > 0) {
      el.combo.classList.remove('hidden');
      el.comboValue.textContent = `×${combo}`;
      el.comboFill.style.transform = `scaleX(${clamp(comboTimer / 2.6, 0, 1)})`;
    } else {
      el.combo.classList.add('hidden');
    }
  }
  function updateObjective() {
    if (!currentLevelData) return;
    const active = currentLevelData.exit.active;
    el.objective.classList.toggle('ready', active);
    el.objectiveIcon.textContent = active ? '◎' : '◇';
    el.objectiveText.textContent = active ? 'Долетись до золотых ворот' : 'Собери осколки';
    el.objectiveProgress.textContent = active ? 'ВЫХОД ОТКРЫТ' : `${collected} / ${currentLevelData.def.required}`;
  }
  function floatText(x, y, text, color) {
    floaters.push({ x, y, text, color: color || C.mint, life: .85, maxLife: .85 });
  }
  function burst(x, y, color, count = 12, speed = 180) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * TAU;
      const velocity = speed * (.35 + Math.random() * .75);
      particles.push({
        x, y, vx: Math.cos(angle) * velocity, vy: Math.sin(angle) * velocity,
        life: .35 + Math.random() * .45, maxLife: .8, color,
        size: 2 + Math.random() * 4, shape: Math.random() > .55 ? 'diamond' : 'dot'
      });
    }
  }
  function ring(x, y, color) {
    particles.push({ x, y, vx: 0, vy: 0, life: .38, maxLife: .38, color, size: 12, shape: 'ring' });
  }

  function completeLevel() {
    if (state !== 'playing' || !currentLevelData) return;
    const def = currentLevelData.def;
    const timeBonus = Math.max(0, Math.round((def.par - elapsed) * 18));
    const lifeBonus = run.lives * 125;
    const clearBonus = 400 + timeBonus + lifeBonus;
    addPoints(clearBonus, currentLevelData.exit.x, currentLevelData.exit.y - 60, `+${fmt(clearBonus)}`);
    let stars = 1;
    if (run.lives >= 2) stars = 2;
    if (hits === 0 && elapsed <= def.par) stars = 3;
    if (mode === 'campaign') {
      save.stars[currentIndex] = Math.max(Number(save.stars[currentIndex]) || 0, stars);
      save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, currentIndex + 2));
      save.tutorialSeen = true;
    }
    updateBestScores();
    persist();
    state = 'levelComplete';
    if (mode === 'campaign') run.lives = Math.min(3, run.lives + 1);
    else run.lives = Math.min(3, run.lives + 1);
    chord([440, 554, 659, 880]);
    vibrate([20, 35, 20]);

    const finalCampaign = mode === 'campaign' && currentIndex === LEVELS.length - 1;
    const finalDaily = mode === 'daily' && currentIndex + 1 >= run.maxLevels;
    const title = finalCampaign ? 'Кампания завершена' : finalDaily ? 'День пройден' : `Сектор ${currentIndex + 1} пройден`;
    const text = finalCampaign ? 'Весь путь пройден. Теперь попробуй улучшить каждую звезду.' :
      finalDaily ? 'Ежедневный результат сохранён. Завтра будет новый сид.' :
      mode === 'campaign' ? 'Следующий сектор уже открыт. Держи темп.' : 'Следующий сектор сложнее. Рекорд ждёт.';
    const actions = [];
    if (!finalCampaign && !finalDaily) actions.push({ label: mode === 'campaign' ? 'Следующий сектор' : 'Следующий раунд', action: 'next', primary: true });
    if (finalDaily) actions.push({ label: 'Повторить день', action: 'dailyRetry', primary: true });
    actions.push({ label: finalCampaign || finalDaily ? 'В меню' : 'Завершить забег', action: 'menu', primary: finalCampaign || finalDaily });
    if (!finalCampaign && !finalDaily) actions.push({ label: 'Пройти заново', action: 'retry' });
    showOverlay({
      eyebrow: finalCampaign ? 'CAMPAIGN / COMPLETE' : finalDaily ? 'DAILY / COMPLETE' : 'SECTOR CLEAR',
      title, text,
      stats: [
        { label: 'СЧЁТ', value: fmt(run.score), accent: true },
        { label: 'ВРЕМЯ', value: timeText(elapsed) },
        { label: 'ЗВЁЗДЫ', value: mode === 'campaign' ? `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}` : `×${Math.max(1, bestChain)}` }
      ],
      actions
    });
    updateMenu();
  }
  function gameOver() {
    if (state !== 'playing') return;
    state = 'gameOver';
    updateBestScores();
    persist();
    tone(130, .45, 'sawtooth', .035);
    showOverlay({
      eyebrow: 'SIGNAL LOST', title: 'Орбита разорвана',
      text: mode === 'daily' ? 'Дневной результат сохранён. Попробуй другую линию.' : 'Не теряй цепь: короткий рывок помогает пробить красное.',
      stats: [
        { label: 'СЧЁТ', value: fmt(run.score), accent: true },
        { label: 'СЕКТОР', value: String(currentIndex + 1).padStart(2, '0') },
        { label: 'ЛУЧШАЯ ЦЕПЬ', value: `×${Math.max(1, bestChain)}` }
      ],
      actions: [
        { label: 'Попробовать снова', action: 'retry', primary: true },
        { label: 'В меню', action: 'menu' }
      ]
    });
    updateMenu();
  }
  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    showOverlay({
      eyebrow: 'FLIGHT PAUSED', title: 'Пауза',
      text: 'Орбита подождёт. Вернись, когда будет удобно.',
      stats: [
        { label: 'СЧЁТ', value: fmt(run.score), accent: true },
        { label: 'СЕКТОР', value: String(currentIndex + 1).padStart(2, '0') },
        { label: 'ВРЕМЯ', value: timeText(elapsed) }
      ],
      actions: [
        { label: 'Продолжить', action: 'resume', primary: true },
        { label: 'Начать сектор заново', action: 'restart' },
        { label: 'В меню', action: 'menu' }
      ]
    });
  }
  function handleOverlayAction(action) {
    if (action === 'resume') {
      state = 'playing';
      hideOverlay();
      lastFrame = performance.now();
    } else if (action === 'retry' || action === 'restart') {
      startLevel(currentIndex, true);
    } else if (action === 'next') {
      startLevel(currentIndex + 1, false);
    } else if (action === 'dailyRetry') {
      startRun('daily');
    } else if (action === 'menu') {
      showMenu();
    }
  }

  // ---------------------------------------------------------------------------
  // Input
  // ---------------------------------------------------------------------------
  canvas.addEventListener('pointerdown', (event) => {
    if (state !== 'playing' || !player) return;
    event.preventDefault();
    ensureAudio();
    const p = pointerWorld(event);
    pointers.set(event.pointerId, {
      startX: p.x, startY: p.y, x: p.x, y: p.y,
      started: performance.now(), moved: false
    });
    lastPointerWorld.x = p.x;
    lastPointerWorld.y = p.y;
    hasPointer = true;
    player.target.x = p.x;
    player.target.y = p.y;
    player.steering = true;
    try { canvas.setPointerCapture(event.pointerId); } catch (_) { /* noop */ }
  });
  canvas.addEventListener('pointermove', (event) => {
    const pointer = pointers.get(event.pointerId);
    if (!pointer || state !== 'playing') return;
    event.preventDefault();
    const p = pointerWorld(event);
    pointer.x = p.x;
    pointer.y = p.y;
    if (Math.hypot(p.x - pointer.startX, p.y - pointer.startY) > 32) pointer.moved = true;
    lastPointerWorld.x = p.x;
    lastPointerWorld.y = p.y;
    hasPointer = true;
    if (player) { player.target.x = p.x; player.target.y = p.y; }
  });
  function releasePointer(event, cancelled) {
    const pointer = pointers.get(event.pointerId);
    if (!pointer) return;
    event.preventDefault();
    const p = pointerWorld(event);
    const quickTap = !cancelled && !pointer.moved && performance.now() - pointer.started < 270;
    pointers.delete(event.pointerId);
    if (quickTap && player) dash(p);
    if (!pointers.size) {
      hasPointer = false;
      if (player) player.steering = false;
    }
  }
  canvas.addEventListener('pointerup', (event) => releasePointer(event, false));
  canvas.addEventListener('pointercancel', (event) => releasePointer(event, true));
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  function dash(target) {
    if (state !== 'playing' || !player || player.charges <= 0 || player.dashTime > 0) return;
    let dx = 0;
    let dy = -1;
    if (target && hasPointer) {
      dx = target.x - player.x;
      dy = target.y - player.y;
    } else if (Math.hypot(player.vx, player.vy) > 25) {
      dx = player.vx;
      dy = player.vy;
    }
    let length = Math.hypot(dx, dy);
    if (length < 18) { dx = player.vx; dy = player.vy; length = Math.hypot(dx, dy); }
    if (length < 1) { dx = 0; dy = -1; length = 1; }
    dx /= length;
    dy /= length;
    player.vx = dx * 860;
    player.vy = dy * 860;
    player.dashTime = .23;
    player.invuln = Math.max(player.invuln, .34);
    player.charges--;
    player.recharge = 0;
    ring(player.x, player.y, C.violet);
    burst(player.x, player.y, C.violet, 8, 120);
    tone(190, .12, 'sawtooth', .025);
    tone(520, .08, 'sine', .022, .025);
    vibrate(12);
    updateHUD();
  }
  const controlledKeys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'KeyA', 'KeyD', 'KeyW', 'KeyS', 'Space']);
  window.addEventListener('keydown', (event) => {
    if (controlledKeys.has(event.code)) event.preventDefault();
    keys[event.code] = true;
    if (event.code === 'Space' && !event.repeat) dash(null);
    if (event.code === 'Escape') {
      if (!el.howto.classList.contains('hidden')) el.howto.classList.add('hidden');
      else if (state === 'playing') pauseGame();
      else if (state === 'paused') handleOverlayAction('resume');
    }
  });
  window.addEventListener('keyup', (event) => { keys[event.code] = false; });
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'playing') pauseGame();
  });

  // ---------------------------------------------------------------------------
  // Physics and collision
  // ---------------------------------------------------------------------------
  function updateHazards() {
    if (!currentLevelData) return;
    currentLevelData.hazards.forEach((h) => {
      if (h.kind === 'drone') {
        h.x = h.nx * WORLD_W + Math.cos(globalTime * h.speed + h.phase) * (h.rangeX || 0);
        h.y = h.ny * WORLD_H + Math.sin(globalTime * h.speed + h.phase) * (h.rangeY || 0);
      } else if (h.kind === 'bar') {
        h.angle = h.baseAngle + globalTime * h.speed;
      }
    });
  }
  function resolveBounds() {
    const p = player;
    if (p.x < p.r) { p.x = p.r; p.vx = Math.abs(p.vx) * .74; }
    if (p.x > WORLD_W - p.r) { p.x = WORLD_W - p.r; p.vx = -Math.abs(p.vx) * .74; }
    if (p.y < p.r) { p.y = p.r; p.vy = Math.abs(p.vy) * .74; }
    if (p.y > WORLD_H - p.r) { p.y = WORLD_H - p.r; p.vy = -Math.abs(p.vy) * .74; }
  }
  function resolveWall(wall) {
    const p = player;
    const nearestX = clamp(p.x, wall.x, wall.x + wall.w);
    const nearestY = clamp(p.y, wall.y, wall.y + wall.h);
    let dx = p.x - nearestX;
    let dy = p.y - nearestY;
    let d = Math.hypot(dx, dy);
    let nx = 0;
    let ny = 0;
    let overlap = 0;
    if (d < .001) {
      const left = p.x - wall.x;
      const right = wall.x + wall.w - p.x;
      const top = p.y - wall.y;
      const bottom = wall.y + wall.h - p.y;
      const smallest = Math.min(left, right, top, bottom);
      if (smallest === left) { nx = -1; p.x = wall.x - p.r; }
      else if (smallest === right) { nx = 1; p.x = wall.x + wall.w + p.r; }
      else if (smallest === top) { ny = -1; p.y = wall.y - p.r; }
      else { ny = 1; p.y = wall.y + wall.h + p.r; }
      overlap = p.r;
    } else if (d < p.r) {
      nx = dx / d;
      ny = dy / d;
      overlap = p.r - d;
      p.x += nx * overlap;
      p.y += ny * overlap;
    } else return;
    const into = p.vx * nx + p.vy * ny;
    if (into < 0) {
      p.vx -= 1.72 * into * nx;
      p.vy -= 1.72 * into * ny;
      p.vx *= .84;
      p.vy *= .84;
    }
  }
  function resolveBumpers() {
    currentLevelData.bumpers.forEach((b) => {
      const dx = player.x - b.x;
      const dy = player.y - b.y;
      const d = Math.max(.001, Math.hypot(dx, dy));
      const min = player.r + b.r;
      if (d >= min) return;
      const nx = dx / d;
      const ny = dy / d;
      player.x = b.x + nx * min;
      player.y = b.y + ny * min;
      const into = player.vx * nx + player.vy * ny;
      if (into < 0) {
        player.vx -= 2.12 * into * nx;
        player.vy -= 2.12 * into * ny;
      }
      const speed = Math.hypot(player.vx, player.vy);
      if (speed > 570) { player.vx *= 570 / speed; player.vy *= 570 / speed; }
      if (globalTime > b.cooldown) {
        b.cooldown = globalTime + .35;
        addPoints(40, b.x, b.y - b.r, '+40');
        ring(b.x, b.y, C.blue);
        tone(330, .07, 'triangle', .022);
      }
    });
  }
  function updatePlayer(dt) {
    const p = player;
    p.invuln = Math.max(0, p.invuln - dt);
    p.dashTime = Math.max(0, p.dashTime - dt);
    p.portalCooldown = Math.max(0, p.portalCooldown - dt);
    if (p.charges < 3) {
      p.recharge += dt;
      p.charge = clamp(p.recharge / 2.8, 0, 1);
      if (p.recharge >= 2.8) {
        p.charges++;
        p.recharge = 0;
        p.charge = 0;
        tone(620, .08, 'sine', .018);
      }
    } else p.charge = 0;

    const left = keys.ArrowLeft || keys.KeyA;
    const right = keys.ArrowRight || keys.KeyD;
    const up = keys.ArrowUp || keys.KeyW;
    const down = keys.ArrowDown || keys.KeyS;
    let keyX = (right ? 1 : 0) - (left ? 1 : 0);
    let keyY = (down ? 1 : 0) - (up ? 1 : 0);
    const keyLength = Math.hypot(keyX, keyY);
    const keyActive = keyLength > 0;
    if (keyActive) {
      keyX /= keyLength;
      keyY /= keyLength;
      p.target.x = p.x + keyX * 320;
      p.target.y = p.y + keyY * 320;
    } else if (pointers.size) {
      p.target.x = lastPointerWorld.x;
      p.target.y = lastPointerWorld.y;
    }
    p.steering = keyActive || pointers.size > 0;
    if (p.steering) {
      let dx = p.target.x - p.x;
      let dy = p.target.y - p.y;
      let desiredX = dx * 4.2;
      let desiredY = dy * 4.2;
      const desiredLength = Math.hypot(desiredX, desiredY);
      if (desiredLength > 370) { desiredX *= 370 / desiredLength; desiredY *= 370 / desiredLength; }
      const response = 1 - Math.exp(-dt * 8);
      p.vx += (desiredX - p.vx) * response;
      p.vy += (desiredY - p.vy) * response;
    } else {
      const drag = Math.exp(-dt * .32);
      p.vx *= drag;
      p.vy *= drag;
    }

    currentLevelData.wells.forEach((well) => {
      const dx = well.x - p.x;
      const dy = well.y - p.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      if (d >= well.r) return;
      const force = well.strength * (1 - d / well.r);
      p.vx += (dx / d) * force * dt;
      p.vy += (dy / d) * force * dt;
    });
    const maxSpeed = p.dashTime > 0 ? 900 : 540;
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > maxSpeed) { p.vx *= maxSpeed / speed; p.vy *= maxSpeed / speed; }

    const travel = Math.hypot(p.vx, p.vy) * dt;
    const steps = Math.min(8, Math.max(1, Math.ceil(travel / 14)));
    for (let i = 0; i < steps; i++) {
      p.x += p.vx * dt / steps;
      p.y += p.vy * dt / steps;
      resolveBounds();
      currentLevelData.walls.forEach(resolveWall);
    }
    resolveBumpers();
    if (speed > 35) {
      p.trail.unshift({ x: p.x, y: p.y });
      if (p.trail.length > 15) p.trail.pop();
    } else if (p.trail.length) p.trail.pop();
  }
  function pointSegmentDistance(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length2 = dx * dx + dy * dy;
    if (!length2) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / length2, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }
  function hazardDistance(h) {
    if (h.kind !== 'bar') return Math.hypot(player.x - h.x, player.y - h.y);
    const half = h.length / 2;
    const dx = Math.cos(h.angle) * half;
    const dy = Math.sin(h.angle) * half;
    return pointSegmentDistance(player.x, player.y, h.x - dx, h.y - dy, h.x + dx, h.y + dy);
  }
  function hitPlayer(source) {
    if (state !== 'playing' || player.invuln > 0 || player.dashTime > 0) return;
    run.lives--;
    hits++;
    combo = 0;
    comboTimer = 0;
    player.invuln = 1.35;
    shake = 16;
    let dx = player.x - source.x;
    let dy = player.y - source.y;
    const d = Math.max(1, Math.hypot(dx, dy));
    player.vx = dx / d * 430;
    player.vy = dy / d * 430;
    burst(player.x, player.y, C.coral, 22, 240);
    ring(player.x, player.y, C.coral);
    floatText(player.x, player.y - 45, 'ЦЕПЬ ПОТЕРЯНА', C.coral);
    tone(105, .32, 'sawtooth', .045);
    vibrate(70);
    if (run.lives <= 0) gameOver();
    else showToast(`ОСТАЛОСЬ ${run.lives} ${run.lives === 1 ? 'СЕРДЦЕ' : 'СЕРДЦА'}`, 1200);
    updateHUD();
  }
  function checkShards() {
    currentLevelData.shards.forEach((shard) => {
      if (shard.collected || Math.hypot(player.x - shard.x, player.y - shard.y) > player.r + shard.r + 5) return;
      shard.collected = true;
      collected++;
      combo = comboTimer > 0 ? Math.min(8, combo + 1) : 1;
      comboTimer = 2.6;
      bestChain = Math.max(bestChain, combo);
      const points = 100 * combo;
      addPoints(points, shard.x, shard.y, `+${points}`);
      player.charge = Math.min(1, player.charge + .28);
      if (player.charge >= 1 && player.charges < 3) {
        player.charges++;
        player.charge = 0;
        player.recharge = 0;
      }
      burst(shard.x, shard.y, C.mint, 14, 160);
      ring(shard.x, shard.y, C.mint);
      tone(420 + combo * 55, .09, 'sine', .026);
      vibrate(8);
      if (collected === currentLevelData.def.required) {
        currentLevelData.exit.active = true;
        showToast('ВОРОТА ОТКРЫТЫ · ЛЕТИ К ЗОЛОТУ', 2200);
        chord([523, 659, 784]);
      }
      updateObjective();
    });
  }
  function checkPortals() {
    if (player.portalCooldown > 0) return;
    for (const portal of currentLevelData.portals) {
      const a = { x: portal.ax, y: portal.ay };
      const b = { x: portal.bx, y: portal.by };
      let target = null;
      let source = null;
      if (Math.hypot(player.x - a.x, player.y - a.y) < portal.r + player.r * .35) { target = b; source = a; }
      else if (Math.hypot(player.x - b.x, player.y - b.y) < portal.r + player.r * .35) { target = a; source = b; }
      if (!target) continue;
      let dx = player.vx;
      let dy = player.vy;
      const speed = Math.hypot(dx, dy);
      if (speed < 20) { dx = target.x - source.x; dy = target.y - source.y; }
      const length = Math.max(1, Math.hypot(dx, dy));
      burst(source.x, source.y, C.blue, 16, 180);
      player.x = target.x + dx / length * 58;
      player.y = target.y + dy / length * 58;
      player.portalCooldown = .85;
      player.invuln = Math.max(player.invuln, .2);
      burst(target.x, target.y, C.violet, 16, 180);
      ring(target.x, target.y, C.violet);
      tone(260, .16, 'sine', .03);
      tone(520, .16, 'sine', .025, .07);
      break;
    }
  }
  function checkHazards() {
    currentLevelData.hazards.forEach((h) => {
      if (state !== 'playing') return;
      const d = hazardDistance(h);
      const hitRadius = h.kind === 'bar' ? player.r + h.thickness / 2 : player.r + h.r;
      if (d < hitRadius) {
        if (player.dashTime > 0) {
          if (globalTime > h.phaseCooldown) {
            h.phaseCooldown = globalTime + .75;
            addPoints(75 * Math.max(1, combo), h.x, h.y - 30, 'ПРОБИТИЕ');
            burst(player.x, player.y, C.violet, 12, 200);
            tone(740, .1, 'square', .02);
          }
        } else if (player.invuln <= 0) hitPlayer(h);
      } else if (d < hitRadius + 58 && globalTime > h.nearCooldown && player.invuln <= 0) {
        h.nearCooldown = globalTime + 1.15;
        addPoints(20 * Math.max(1, combo), player.x, player.y - 35, 'РИСК');
      }
    });
  }
  function checkExit() {
    const exit = currentLevelData.exit;
    if (exit.active && Math.hypot(player.x - exit.x, player.y - exit.y) < exit.r + player.r * .35) completeLevel();
  }
  function updateEffects(dt) {
    particles.forEach((p) => {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.exp(-dt * 2.5);
      p.vy *= Math.exp(-dt * 2.5);
      if (p.shape === 'ring') p.size += dt * 210;
    });
    particles = particles.filter((p) => p.life > 0);
    floaters.forEach((f) => { f.life -= dt; f.y -= dt * 42; });
    floaters = floaters.filter((f) => f.life > 0);
    shake *= Math.exp(-dt * 9);
  }
  function updateGame(dt) {
    elapsed += dt;
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 0;
    }
    updateHazards();
    updatePlayer(dt);
    if (state !== 'playing') return;
    checkShards();
    checkPortals();
    if (state !== 'playing') return;
    checkHazards();
    if (state !== 'playing') return;
    checkExit();
    updateHUD();
  }

  // ---------------------------------------------------------------------------
  // Canvas rendering
  // ---------------------------------------------------------------------------
  function roundedRect(x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
  function diamond(x, y, r, rotation = 0) {
    const cos = Math.cos(rotation);
    const sin = Math.sin(rotation);
    const point = (px, py) => ({ x: x + px * cos - py * sin, y: y + px * sin + py * cos });
    const top = point(0, -r);
    const right = point(r * .72, 0);
    const bottom = point(0, r);
    const left = point(-r * .72, 0);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(right.x, right.y);
    ctx.lineTo(bottom.x, bottom.y);
    ctx.lineTo(left.x, left.y);
    ctx.closePath();
  }
  function drawWorldBase() {
    const gradient = ctx.createLinearGradient(0, 0, WORLD_W, WORLD_H);
    gradient.addColorStop(0, '#080d1d');
    gradient.addColorStop(.52, '#070b18');
    gradient.addColorStop(1, '#091326');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    ctx.save();
    ctx.strokeStyle = 'rgba(112, 139, 184, .055)';
    ctx.lineWidth = 1;
    for (let x = 100; x < WORLD_W; x += 100) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, WORLD_H); ctx.stroke();
    }
    for (let y = 100; y < WORLD_H; y += 100) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WORLD_W, y); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(114, 241, 209, .10)';
    ctx.strokeRect(18, 18, WORLD_W - 36, WORLD_H - 36);
    bgStars.forEach((star) => {
      ctx.globalAlpha = star.alpha * (.65 + .35 * Math.sin(globalTime * .7 + star.phase));
      ctx.fillStyle = star.phase > 3 ? C.violet : '#b8c9e8';
      ctx.beginPath(); ctx.arc(star.x, star.y, star.r, 0, TAU); ctx.fill();
    });
    ctx.restore();
  }
  function drawMenuScene() {
    ctx.save();
    ctx.translate(WORLD_W / 2, WORLD_H * .47);
    ctx.rotate(globalTime * .025);
    [190, 285, 390].forEach((r, i) => {
      ctx.strokeStyle = i === 1 ? 'rgba(167,139,250,.13)' : 'rgba(114,241,209,.10)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3 + i * 2, 15 + i * 5]);
      ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    });
    ctx.setLineDash([]);
    ctx.rotate(-globalTime * .09);
    ctx.strokeStyle = 'rgba(167,139,250,.17)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, 360, 115, .45, 0, TAU); ctx.stroke();
    ctx.fillStyle = C.gold;
    ctx.shadowColor = C.gold; ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.arc(300, -135, 5, 0, TAU); ctx.fill();
    ctx.restore();
  }
  function drawWell(well) {
    const color = well.strength < 0 ? C.gold : C.violet;
    ctx.save();
    const g = ctx.createRadialGradient(well.x, well.y, 0, well.x, well.y, well.r);
    g.addColorStop(0, color); g.addColorStop(.25, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = .10;
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(well.x, well.y, well.r, 0, TAU); ctx.fill();
    ctx.globalAlpha = .45;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 13]);
    ctx.lineDashOffset = globalTime * (well.strength < 0 ? -18 : 18);
    ctx.beginPath(); ctx.arc(well.x, well.y, well.r * .72, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = .75;
    ctx.beginPath(); ctx.arc(well.x, well.y, 10 + Math.sin(globalTime * 2) * 2, 0, TAU); ctx.fillStyle = color; ctx.fill();
    ctx.globalAlpha = .35;
    ctx.beginPath(); ctx.arc(well.x, well.y, 24, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  function drawWall(wall) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 15; ctx.shadowOffsetY = 6;
    roundedRect(wall.x, wall.y, wall.w, wall.h, 8);
    ctx.fillStyle = C.wall; ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.stroke();
    ctx.strokeStyle = 'rgba(183,205,239,.15)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(wall.x + 8, wall.y + 4); ctx.lineTo(wall.x + wall.w - 8, wall.y + 4); ctx.stroke();
    ctx.restore();
  }
  function drawPortalRing(x, y, r, color, phase, label) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(globalTime * .7 + phase);
    ctx.strokeStyle = color;
    ctx.shadowColor = color; ctx.shadowBlur = 15;
    ctx.lineWidth = 3;
    ctx.setLineDash([18, 10]);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = .45;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, r - 9, 0, TAU); ctx.stroke();
    ctx.rotate(-globalTime * .7 - phase);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = .8;
    ctx.fillStyle = color;
    ctx.font = '700 13px Inter, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }
  function drawPortals() {
    currentLevelData.portals.forEach((portal) => {
      drawPortalRing(portal.ax, portal.ay, portal.r, C.blue, 0, 'A');
      drawPortalRing(portal.bx, portal.by, portal.r, C.violet, 2, 'B');
      ctx.save();
      ctx.globalAlpha = .16;
      ctx.strokeStyle = C.blue; ctx.lineWidth = 1; ctx.setLineDash([3, 14]);
      ctx.beginPath(); ctx.moveTo(portal.ax, portal.ay); ctx.lineTo(portal.bx, portal.by); ctx.stroke();
      ctx.restore();
    });
  }
  function drawExit() {
    const exit = currentLevelData.exit;
    const color = exit.active ? C.gold : '#46536d';
    ctx.save();
    ctx.translate(exit.x, exit.y);
    if (exit.active) { ctx.shadowColor = color; ctx.shadowBlur = 26; }
    ctx.strokeStyle = color;
    ctx.lineWidth = exit.active ? 4 : 2;
    ctx.setLineDash(exit.active ? [22, 9] : [5, 9]);
    ctx.lineDashOffset = exit.active ? -globalTime * 25 : 0;
    ctx.beginPath(); ctx.arc(0, 0, exit.r, 0, TAU); ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = exit.active ? .8 : .45;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, exit.r - 10, 0, TAU); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = color;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 12px Inter, sans-serif';
    ctx.fillText(exit.active ? 'ВЫХОД' : 'ЗАКРЫТО', 0, 1);
    if (exit.active) {
      ctx.globalAlpha = .65 + Math.sin(globalTime * 4) * .2;
      ctx.font = '22px Inter, sans-serif';
      ctx.fillText('↑', 0, -exit.r - 17);
    }
    ctx.restore();
  }
  function drawShard(shard) {
    if (shard.collected) return;
    const bob = Math.sin(globalTime * 2.2 + shard.phase) * 5;
    const rotation = globalTime * .8 + shard.phase;
    ctx.save();
    ctx.shadowColor = C.mint; ctx.shadowBlur = 18;
    ctx.fillStyle = C.mint;
    diamond(shard.x, shard.y + bob, shard.r, rotation); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#e6fff8';
    diamond(shard.x, shard.y + bob, shard.r * .38, rotation); ctx.fill();
    ctx.globalAlpha = .35;
    ctx.strokeStyle = C.mint; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(shard.x, shard.y + bob, shard.r + 8 + Math.sin(globalTime * 3 + shard.phase) * 2, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  function drawBumper(bumper) {
    ctx.save();
    ctx.translate(bumper.x, bumper.y);
    const pulse = 1 + Math.sin(globalTime * 3 + bumper.nx * 10) * .035;
    ctx.scale(pulse, pulse);
    ctx.fillStyle = '#14263c';
    ctx.strokeStyle = C.blue;
    ctx.lineWidth = 2;
    ctx.shadowColor = C.blue; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.arc(0, 0, bumper.r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.globalAlpha = .55;
    ctx.beginPath(); ctx.arc(0, 0, bumper.r * .55, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-bumper.r * .3, 0); ctx.lineTo(bumper.r * .3, 0); ctx.moveTo(0, -bumper.r * .3); ctx.lineTo(0, bumper.r * .3); ctx.stroke();
    ctx.restore();
  }
  function drawHazard(h) {
    ctx.save();
    ctx.strokeStyle = C.coral;
    ctx.fillStyle = C.coral;
    ctx.shadowColor = C.coral;
    ctx.shadowBlur = 16;
    if (h.kind === 'bar') {
      const half = h.length / 2;
      const dx = Math.cos(h.angle) * half;
      const dy = Math.sin(h.angle) * half;
      ctx.lineCap = 'round';
      ctx.lineWidth = h.thickness;
      ctx.globalAlpha = .85;
      ctx.beginPath(); ctx.moveTo(h.x - dx, h.y - dy); ctx.lineTo(h.x + dx, h.y + dy); ctx.stroke();
      ctx.globalAlpha = .35;
      ctx.lineWidth = h.thickness + 12;
      ctx.beginPath(); ctx.moveTo(h.x - dx, h.y - dy); ctx.lineTo(h.x + dx, h.y + dy); ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffd0d5';
      ctx.beginPath(); ctx.arc(h.x, h.y, 5, 0, TAU); ctx.fill();
    } else if (h.kind === 'drone') {
      ctx.translate(h.x, h.y);
      ctx.rotate(globalTime * 1.8 + h.phase);
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const angle = i / 16 * TAU;
        const radius = i % 2 ? h.r * .72 : h.r * 1.15;
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#371322';
      ctx.beginPath(); ctx.arc(0, 0, h.r * .48, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd0d5';
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
    } else {
      ctx.translate(h.x, h.y);
      ctx.beginPath(); ctx.moveTo(0, -h.r); ctx.lineTo(h.r, h.r); ctx.lineTo(-h.r, h.r); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  function drawPlayer() {
    if (!player) return;
    const p = player;
    ctx.save();
    if (p.invuln > 0 && Math.sin(globalTime * 28) > 0) ctx.globalAlpha = .42;
    if (p.trail.length > 1) {
      ctx.lineCap = 'round';
      for (let i = p.trail.length - 1; i > 0; i--) {
        const a = p.trail[i];
        const b = p.trail[i - 1];
        ctx.globalAlpha = (1 - i / p.trail.length) * .22;
        ctx.strokeStyle = C.mint;
        ctx.lineWidth = Math.max(1, p.r * (1 - i / p.trail.length) * .65);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    if (p.dashTime > 0) {
      ctx.strokeStyle = C.violet; ctx.lineWidth = 3; ctx.globalAlpha = p.dashTime / .23;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 18 + (1 - p.dashTime / .23) * 25, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.shadowColor = C.mint; ctx.shadowBlur = 28;
    ctx.fillStyle = C.mint;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#e9fff9';
    ctx.beginPath(); ctx.arc(p.x - 5, p.y - 6, p.r * .42, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(114,241,209,.65)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 8 + Math.sin(globalTime * 4) * 2, 0, TAU); ctx.stroke();
    const velocity = Math.hypot(p.vx, p.vy);
    if (velocity > 30) {
      ctx.strokeStyle = '#e9fff9'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(p.x + p.vx / velocity * 12, p.y + p.vy / velocity * 12); ctx.lineTo(p.x + p.vx / velocity * 31, p.y + p.vy / velocity * 31); ctx.stroke();
    }
    ctx.restore();
  }
  function drawEffects() {
    particles.forEach((p) => {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = p.color; ctx.fillStyle = p.color;
      ctx.shadowColor = p.color; ctx.shadowBlur = 10;
      if (p.shape === 'ring') {
        ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.stroke();
      } else if (p.shape === 'diamond') {
        diamond(p.x, p.y, p.size, globalTime * 3); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
      }
      ctx.restore();
    });
    floaters.forEach((f) => {
      ctx.save();
      ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
      ctx.fillStyle = f.color;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '800 15px Inter, sans-serif';
      ctx.shadowColor = f.color; ctx.shadowBlur = 8;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    });
  }
  function drawLevel() {
    if (!currentLevelData) return;
    currentLevelData.wells.forEach(drawWell);
    currentLevelData.walls.forEach(drawWall);
    drawPortals();
    drawExit();
    currentLevelData.shards.forEach(drawShard);
    currentLevelData.bumpers.forEach(drawBumper);
    currentLevelData.hazards.forEach(drawHazard);
    drawEffects();
    drawPlayer();
  }
  function draw() {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, view.w, view.h);
    const backdrop = ctx.createRadialGradient(view.w * .5, view.h * .1, 0, view.w * .5, view.h * .1, Math.max(view.w, view.h));
    backdrop.addColorStop(0, '#11152b');
    backdrop.addColorStop(.55, '#070b18');
    backdrop.addColorStop(1, C.space);
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, view.w, view.h);
    const shakeX = (Math.random() - .5) * shake;
    const shakeY = (Math.random() - .5) * shake;
    ctx.save();
    ctx.translate(view.ox + shakeX * view.scale, view.oy + shakeY * view.scale);
    ctx.scale(view.scale, view.scale);
    drawWorldBase();
    if (state === 'menu' || state === 'levelSelect') drawMenuScene();
    else drawLevel();
    ctx.restore();
  }
  function frame(timestamp) {
    const dt = lastFrame ? Math.min(.034, Math.max(0, (timestamp - lastFrame) / 1000)) : 0;
    lastFrame = timestamp;
    globalTime += dt;
    if (state === 'playing') updateGame(dt);
    if (state !== 'paused') updateEffects(dt);
    draw();
    requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------------------
  // Wire the interface
  // ---------------------------------------------------------------------------
  modeButtons.forEach((button) => button.addEventListener('click', () => {
    ensureAudio();
    const selected = button.dataset.mode;
    if (selected === 'campaign') openLevelSelect();
    else startRun(selected);
  }));
  el.levelBack.addEventListener('click', showMenu);
  el.levelGrid.addEventListener('click', (event) => {
    const card = event.target.closest('[data-level]');
    if (!card || card.disabled) return;
    startCampaign(Number(card.dataset.level));
  });
  el.howBtn.addEventListener('click', () => { ensureAudio(); el.howto.classList.remove('hidden'); });
  el.howClose.addEventListener('click', () => el.howto.classList.add('hidden'));
  el.howPlay.addEventListener('click', () => { el.howto.classList.add('hidden'); ensureAudio(); tone(660, .1, 'sine', .025); });
  el.pauseBtn.addEventListener('click', pauseGame);
  el.soundBtn.addEventListener('click', toggleSound);
  el.menuSound.addEventListener('click', toggleSound);
  el.overlayActions.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (button) handleOverlayAction(button.dataset.action);
  });
  el.howto.addEventListener('click', (event) => { if (event.target === el.howto) el.howto.classList.add('hidden'); });
  el.overlay.addEventListener('click', (event) => { if (event.target === el.overlay && state === 'paused') handleOverlayAction('resume'); });

  // A small read-only hook is useful for smoke tests and does not affect play.
  window.OrbitaStatus = () => ({
    state, mode, sector: currentIndex + 1, score: run.score, lives: run.lives,
    collected, required: currentLevelData ? currentLevelData.def.required : 0,
    combo, charges: player ? player.charges : 0
  });

  resize();
  updateMenu();
  updateSoundButtons();
  requestAnimationFrame(frame);
})();
