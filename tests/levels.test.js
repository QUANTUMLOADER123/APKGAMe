'use strict';

const assert = require('node:assert/strict');
const levels = require('../game/js/levels.js');

assert.equal(levels.length, 12, 'campaign should contain twelve handcrafted sectors');
assert.deepEqual(levels.map((level) => level.id), Array.from({ length: 12 }, (_, i) => i + 1));

function overlapsCircleWithRect(point, radius, rect) {
  const x = Math.max(rect.x, Math.min(point.x, rect.x + rect.w));
  const y = Math.max(rect.y, Math.min(point.y, rect.y + rect.h));
  return Math.hypot(point.x - x, point.y - y) < radius;
}

for (const level of levels) {
  assert.ok(level.name && level.hint && level.par > 0, `level ${level.id} needs presentation data`);
  assert.ok(level.spawn.x >= 0 && level.spawn.x <= 1000 && level.spawn.y >= 0 && level.spawn.y <= 1000);
  assert.ok(level.exit.x >= 0 && level.exit.x <= 1000 && level.exit.y >= 0 && level.exit.y <= 1000);
  assert.ok(level.cores.length >= 3, `level ${level.id} needs a route`);
  for (const key of ['walls', 'enemies', 'lasers', 'rotors']) assert.ok(Array.isArray(level[key]), `level ${level.id} ${key}`);
  for (const core of level.cores) {
    assert.ok([0, 1, 2].includes(core.layer), `level ${level.id} core layer`);
    assert.ok(core.x >= 0 && core.x <= 1000 && core.y >= 0 && core.y <= 1000);
  }
  for (const wall of level.walls) {
    assert.ok(wall.w > 0 && wall.h > 0 && [0, 1, 2].includes(wall.layer));
    if (!wall.move) {
      assert.equal(overlapsCircleWithRect(level.spawn, 17, wall) && (wall.layer === 2 || wall.layer === 0), false,
        `level ${level.id} spawn is blocked`);
      for (const core of level.cores) {
        assert.equal(overlapsCircleWithRect(core, 25, wall) && (wall.layer === 2 || wall.layer === core.layer), false,
          `level ${level.id} core is blocked`);
      }
    }
  }
}

assert.ok(levels.at(-1).enemies.some((enemy) => enemy.type === 'boss'), 'final sector needs a boss');
console.log(`✓ ${levels.length} sectors validated; ${levels.reduce((n, level) => n + level.cores.length, 0)} cores; final boss present`);
