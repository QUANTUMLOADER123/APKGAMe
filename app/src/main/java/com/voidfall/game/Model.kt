package com.voidfall.game

// Enemy types
const val T_CHASER = 0
const val T_DASHER = 1
const val T_TANK = 2
const val T_SPLITTER = 3
const val T_SHOOTER = 4
const val T_MINI = 5
const val T_BOSS = 6

class Enemy {
    var type = T_CHASER
    var x = 0f
    var y = 0f
    var vx = 0f
    var vy = 0f
    var r = 12f
    var hp = 10f
    var maxHp = 10f
    var speed = 100f
    var dmg = 10f
    var xp = 1
    var flashT = 0f
    var stateT = 0f      // dasher/shooter/boss timers
    var state = 0        // dasher: 0 roam, 1 telegraph, 2 dash ; boss: 0 chase, 1 telegraph, 2 charge
    var dashX = 0f
    var dashY = 0f
    var touchCd = 0f
    var bladeCd = 0f
    var shootT = 0f
    var elite = false
    var alive = true
    var rot = 0f
    var mass = 1f
}

class Bullet {
    var x = 0f
    var y = 0f
    var vx = 0f
    var vy = 0f
    var r = 5f
    var dmg = 10f
    var pierce = 0
    var life = 0f
    var kind = 0         // 0 bolt, 1 rocket
    var aoe = 0f
    var target: Enemy? = null
    var alive = true
}

class EBullet {
    var x = 0f
    var y = 0f
    var vx = 0f
    var vy = 0f
    var r = 6f
    var dmg = 10f
    var life = 0f
    var alive = true
}

class Particle {
    var x = 0f
    var y = 0f
    var vx = 0f
    var vy = 0f
    var life = 0f
    var maxLife = 1f
    var size = 3f
    var color = 0xFFFFFFFF.toInt()
    var drag = 0f
    var alive = true
}

class Gem {
    var x = 0f
    var y = 0f
    var vx = 0f
    var vy = 0f
    var value = 1
    var kind = 0         // 0 xp, 1 heal
    var mag = false
    var alive = true
}

class FloatText {
    var x = 0f
    var y = 0f
    var life = 0f
    var maxLife = 0.8f
    var text = ""
    var color = 0xFFFFFFFF.toInt()
    var size = 14f
    var alive = true
}

class Zap {
    var pts = FloatArray(0)
    var life = 0f
    var alive = true
}

class Ring {
    var x = 0f
    var y = 0f
    var r = 0f
    var maxR = 100f
    var life = 0f
    var maxLife = 0.35f
    var color = 0xFFA78BFA.toInt()
    var alive = true
}

class Star {
    var nx = 0f
    var ny = 0f
    var layer = 0
    var size = 2f
    var phase = 0f
}
