/* Authored campaign sectors. Coordinates are normalized so the same layout
   works on phones with different aspect ratios. Sizes are in world units. */
window.ORBITA_LEVELS = [
  {
    name: 'Первый свет', tag: 'БАЗА', par: 35,
    intro: 'Тяни, чтобы лететь. Короткий тап — рывок.',
    start: [.5, .84], exit: [.5, .14], required: 4,
    shards: [[.2, .25], [.8, .25], [.2, .58], [.8, .58]],
    walls: [{ x: .38, y: .42, w: .24, h: .035 }],
    wells: [], portals: [], bumpers: [], hazards: []
  },
  {
    name: 'Перекрёсток', tag: 'ОТСКОК', par: 45,
    intro: 'Белые отбойники ускоряют искру и цепь.',
    start: [.5, .85], exit: [.5, .14], required: 4,
    shards: [[.18, .2], [.82, .2], [.18, .52], [.82, .52], [.5, .35]],
    walls: [{ x: .06, y: .36, w: .12, h: .035 }, { x: .82, y: .36, w: .12, h: .035 }],
    wells: [], portals: [],
    bumpers: [{ nx: .5, ny: .5, r: 42 }, { nx: .25, ny: .35, r: 30 }, { nx: .75, ny: .65, r: 30 }],
    hazards: [{ kind: 'drone', nx: .5, ny: .27, r: 27, rangeX: 180, rangeY: 35, speed: .8, phase: 0 }]
  },
  {
    name: 'Пул', tag: 'ГРАВИТАЦИЯ', par: 50,
    intro: 'Фиолетовое поле тянет. Используй инерцию.',
    start: [.5, .85], exit: [.5, .13], required: 5,
    shards: [[.18, .22], [.82, .22], [.18, .55], [.82, .55], [.5, .35]],
    walls: [{ x: .08, y: .72, w: .19, h: .035 }, { x: .73, y: .72, w: .19, h: .035 }],
    wells: [{ nx: .5, ny: .48, r: 250, strength: 150 }], portals: [],
    bumpers: [{ nx: .5, ny: .48, r: 30 }],
    hazards: [{ kind: 'drone', nx: .5, ny: .48, r: 25, rangeX: 135, rangeY: 135, speed: .65, phase: 1.2 }]
  },
  {
    name: 'Дверь', tag: 'ПОРТАЛЫ', par: 55,
    intro: 'Связанные кольца переносят искру через стену.',
    start: [.22, .84], exit: [.78, .14], required: 5,
    shards: [[.18, .22], [.42, .35], [.75, .25], [.82, .55], [.22, .52]],
    walls: [{ x: .48, y: .25, w: .055, h: .48 }],
    wells: [], portals: [{ a: [.14, .62], b: [.86, .35] }],
    bumpers: [{ nx: .5, ny: .18, r: 32 }],
    hazards: [{ kind: 'bar', nx: .5, ny: .82, length: 180, thickness: 14, speed: -.5, angle: 0 }, { kind: 'drone', nx: .72, ny: .55, r: 25, rangeX: 65, rangeY: 80, speed: .9, phase: 2 }]
  },
  {
    name: 'Игла', tag: 'РИТМ', par: 55,
    intro: 'Красные лучи вращаются. Рывок пробивает их.',
    start: [.5, .86], exit: [.5, .12], required: 5,
    shards: [[.16, .22], [.84, .22], [.16, .52], [.84, .52], [.5, .36]],
    walls: [{ x: .08, y: .25, w: .035, h: .4 }, { x: .885, y: .25, w: .035, h: .4 }],
    wells: [], portals: [], bumpers: [{ nx: .5, ny: .72, r: 30 }],
    hazards: [
      { kind: 'bar', nx: .5, ny: .48, length: 300, thickness: 15, speed: .65, angle: .2 },
      { kind: 'bar', nx: .5, ny: .22, length: 220, thickness: 13, speed: -.9, angle: 1.1 },
      { kind: 'drone', nx: .5, ny: .72, r: 24, rangeX: 220, rangeY: 25, speed: 1.1, phase: 0 }
    ]
  },
  {
    name: 'Вихрь', tag: 'ПОЛЯ', par: 60,
    intro: 'Притяжение и отталкивание меняют траекторию.',
    start: [.5, .86], exit: [.5, .12], required: 6,
    shards: [[.15, .2], [.85, .2], [.15, .48], [.85, .48], [.35, .7], [.65, .7]],
    walls: [{ x: .06, y: .32, w: .13, h: .035 }, { x: .81, y: .32, w: .13, h: .035 }],
    wells: [{ nx: .5, ny: .43, r: 260, strength: 210 }, { nx: .5, ny: .72, r: 180, strength: -130 }],
    portals: [], bumpers: [{ nx: .5, ny: .25, r: 38 }],
    hazards: [
      { kind: 'drone', nx: .25, ny: .3, r: 26, rangeX: 80, rangeY: 65, speed: .9, phase: 0 },
      { kind: 'drone', nx: .75, ny: .3, r: 26, rangeX: 80, rangeY: 65, speed: .9, phase: 3 },
      { kind: 'bar', nx: .5, ny: .52, length: 200, thickness: 14, speed: -.55, angle: .5 }
    ]
  },
  {
    name: 'Лабиринт', tag: 'МАРШРУТ', par: 65,
    intro: 'Ищи путь через стены или используй порталы.',
    start: [.15, .85], exit: [.85, .14], required: 6,
    shards: [[.15, .2], [.4, .2], [.75, .2], [.85, .48], [.55, .52], [.2, .52]],
    walls: [
      { x: .25, y: .35, w: .5, h: .04 }, { x: .25, y: .35, w: .04, h: .25 },
      { x: .71, y: .35, w: .04, h: .25 },
      { x: .25, y: .60, w: .18, h: .04 }, { x: .57, y: .60, w: .18, h: .04 },
      { x: .48, y: .68, w: .04, h: .10 }
    ],
    wells: [], portals: [{ a: [.12, .7], b: [.88, .3] }], bumpers: [{ nx: .5, ny: .25, r: 30 }],
    hazards: [
      { kind: 'bar', nx: .5, ny: .48, length: 180, thickness: 14, speed: .8, angle: 0 },
      { kind: 'drone', nx: .5, ny: .25, r: 25, rangeX: 160, rangeY: 35, speed: 1, phase: 1 }
    ]
  },
  {
    name: 'Ядро', tag: 'ФИНАЛ', par: 75,
    intro: 'Все механики в одном ядре. Держи цепь.',
    start: [.5, .87], exit: [.5, .1], required: 6,
    shards: [[.14, .2], [.86, .2], [.14, .48], [.86, .48], [.35, .68], [.65, .68]],
    walls: [{ x: .06, y: .34, w: .12, h: .035 }, { x: .82, y: .34, w: .12, h: .035 }],
    wells: [{ nx: .5, ny: .43, r: 280, strength: 180 }, { nx: .5, ny: .72, r: 170, strength: -120 }],
    portals: [{ a: [.12, .6], b: [.88, .3] }],
    bumpers: [{ nx: .5, ny: .25, r: 38 }, { nx: .25, ny: .5, r: 30 }],
    hazards: [
      { kind: 'bar', nx: .5, ny: .43, length: 280, thickness: 15, speed: .75, angle: .3 },
      { kind: 'drone', nx: .25, ny: .25, r: 25, rangeX: 120, rangeY: 80, speed: 1.1, phase: 0 },
      { kind: 'drone', nx: .75, ny: .25, r: 25, rangeX: 120, rangeY: 80, speed: 1.1, phase: 3 }
    ]
  }
];
