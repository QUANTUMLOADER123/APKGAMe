package com.voidfall.game

import android.content.Context
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.view.Choreographer
import android.view.HapticFeedbackConstants
import android.view.MotionEvent
import android.view.View
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.random.Random
import java.util.Locale

enum class State { MENU, PLAYING, PAUSED, LEVELUP, OVER }

class GameView(ctx: Context) : View(ctx) {

    // ---------- config ----------
    private var S = 1f
    private var W = 0f
    private var H = 0f
    private var B = 1500f // half world size

    // ---------- state ----------
    private var state = State.MENU
    private var time = 0f
    private var lastT = 0L
    private var camX = 0f
    private var camY = 0f
    private var shake = 0f
    private var hurtFlash = 0f
    private var banner = ""
    private var bannerColor = 0xFFFFFFFF.toInt()
    private var bannerT = 0f
    private var score = 0
    private var kills = 0
    private var combo = 0
    private var comboT = 0f
    private var xp = 0
    private var level = 1
    private var pendingLevels = 0
    private var bossRef: Enemy? = null
    private var bossIndex = 0
    private var nextBossAt = 75f
    private var nextSurgeAt = 50f
    private var spawnT = 0f
    private var recordBeaten = false

    // ---------- player ----------
    private var px = 0f
    private var py = 0f
    private var pvx = 0f
    private var pvy = 0f
    private var face = -PI.toFloat() / 2f
    private var hp = 100f
    private var maxHp = 100f
    private var invulnT = 0f
    private var trailT = 0f

    // ---------- build ----------
    private val wLvl = IntArray(5)
    private val pLvl = IntArray(6)
    private var pulseT = 0f
    private var zapT = 0f
    private var rocketT = 0f
    private var novaT = 0f
    private var bladeAngle = 0f

    // ---------- entities ----------
    private val enemies = ArrayList<Enemy>()
    private val bullets = ArrayList<Bullet>()
    private val ebullets = ArrayList<EBullet>()
    private val particles = ArrayList<Particle>()
    private val gems = ArrayList<Gem>()
    private val texts = ArrayList<FloatText>()
    private val zaps = ArrayList<Zap>()
    private val rings = ArrayList<Ring>()
    private val stars = ArrayList<Star>()

    // ---------- input ----------
    private var joyId = -1
    private var joyOX = 0f
    private var joyOY = 0f
    private var joyDX = 0f
    private var joyDY = 0f

    // ---------- ui ----------
    private val btnPause = RectF()
    private val btnMute = RectF()
    private val btnPlay = RectF()
    private val btnResume = RectF()
    private val btnRestartP = RectF()
    private val btnMenuP = RectF()
    private val btnRetry = RectF()
    private val btnMenuO = RectF()
    private val cardRects = Array(3) { RectF() }
    private var choices = ArrayList<Choice>()

    // ---------- prefs / sound ----------
    private val prefs = ctx.getSharedPreferences("voidfall", Context.MODE_PRIVATE)
    private var bestScore = prefs.getInt("bestScore", 0)
    private var bestTime = prefs.getFloat("bestTime", 0f)
    private var bestKills = prefs.getInt("bestKills", 0)
    private val sound = SoundFx()

    // ---------- drawing ----------
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val textPaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val boldTf = Typeface.create("sans-serif", Typeface.BOLD)
    private val normalTf = Typeface.create("sans-serif", Typeface.NORMAL)
    private var vignette: RadialGradient? = null
    private val rnd = Random(System.currentTimeMillis())

    private val choreo = Choreographer.getInstance()
    private val frameCb = object : Choreographer.FrameCallback {
        override fun doFrame(frameTimeNanos: Long) {
            choreo.postFrameCallback(this)
            frame(frameTimeNanos)
        }
    }

    init {
        S = resources.displayMetrics.density
        B = 1500f * S
        sound.muted = prefs.getBoolean("muted", false)
        sound.init(ctx)
        genStars()
    }

    // ============================================================ lifecycle
    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        lastT = 0L
        choreo.postFrameCallback(frameCb)
    }

    override fun onDetachedFromWindow() {
        choreo.removeFrameCallback(frameCb)
        sound.release()
        super.onDetachedFromWindow()
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        W = w.toFloat()
        H = h.toFloat()
        val r = max(W, H) * 0.75f
        vignette = RadialGradient(
            W / 2f, H / 2f, r,
            intArrayOf(0x00000000, 0x00000000, 0xB0000000.toInt()),
            floatArrayOf(0f, 0.55f, 1f),
            Shader.TileMode.CLAMP
        )
    }

    fun onAppPause() {
        if (state == State.PLAYING) state = State.PAUSED
    }

    fun onBack(): Boolean {
        return when (state) {
            State.PLAYING -> { state = State.PAUSED; true }
            State.PAUSED, State.OVER -> { toMenu(); true }
            else -> false
        }
    }

    // ============================================================ main loop
    private fun frame(now: Long) {
        if (lastT == 0L) lastT = now
        var dt = (now - lastT) / 1e9f
        lastT = now
        if (dt > 0.05f) dt = 0.05f
        if (dt < 0f) dt = 0f
        update(dt)
        invalidate()
    }

    private fun update(dt: Float) {
        when (state) {
            State.MENU -> {
                time += dt
                camX += 24f * S * dt
                camY += 16f * S * dt
                if (rnd.nextFloat() < 0.35f) {
                    spawnParticle(
                        camX + (rnd.nextFloat() - 0.5f) * W,
                        camY + (rnd.nextFloat() - 0.5f) * H,
                        (rnd.nextFloat() - 0.5f) * 20f * S,
                        (rnd.nextFloat() - 0.5f) * 20f * S,
                        2.5f, (1.5f + rnd.nextFloat() * 2.5f) * S,
                        if (rnd.nextFloat() < 0.5f) 0xFF22D3EE.toInt() else 0xFFF472B6.toInt()
                    )
                }
                updateFx(dt)
            }
            State.PLAYING -> updatePlaying(dt)
            State.LEVELUP, State.OVER -> updateFx(dt)
            State.PAUSED -> { /* frozen */ }
        }
    }

    private fun updatePlaying(dt: Float) {
        time += dt
        if (comboT > 0f) { comboT -= dt; if (comboT <= 0f) combo = 0 }
        if (bannerT > 0f) bannerT -= dt
        if (hurtFlash > 0f) hurtFlash -= dt * 2f
        if (shake > 0f) shake = max(0f, shake - dt * 34f * S)
        if (invulnT > 0f) invulnT -= dt

        hp = min(hp + statRegen() * dt, maxHp)

        // movement
        var mx = 0f
        var my = 0f
        if (joyId >= 0) { mx = joyDX; my = joyDY }
        val sp = statSpeed()
        val k = min(1f, dt * 10f)
        pvx += (mx * sp - pvx) * k
        pvy += (my * sp - pvy) * k
        px = (px + pvx * dt).coerceIn(-B, B)
        py = (py + pvy * dt).coerceIn(-B, B)
        if (pvx * pvx + pvy * pvy > 900f) face = atan2(pvy, pvx)

        trailT -= dt
        if (trailT <= 0f && pvx * pvx + pvy * pvy > 1600f) {
            trailT = 0.03f
            spawnParticle(
                px - cos(face) * 14f * S, py - sin(face) * 14f * S,
                -pvx * 0.25f, -pvy * 0.25f, 0.3f, 3.5f * S, 0xFF22D3EE.toInt()
            )
        }

        updateWeapons(dt)
        updateSpawning(dt)
        updateEnemies(dt)
        updateBullets(dt)
        updateEBullets(dt)
        updateGems(dt)
        updateFx(dt)

        camX = px
        camY = py

        if (hp <= 0f) gameOver()
    }

    // ============================================================ stats
    private fun pr() = 13f * S
    private fun statSpeed() = 235f * S * (1f + 0.08f * pLvl[0])
    private fun statMagnet() = 100f * S * (1f + 0.35f * pLvl[1])
    private fun statArmor() = 2f * pLvl[2]
    private fun statRegen() = 0.5f * pLvl[3]
    private fun statCrit() = 0.05f + 0.08f * pLvl[4]
    private fun statMaxHp() = 100f + 20f * pLvl[5]
    private fun hpMul() = 1f + time / 55f + (time / 55f) * (time / 55f) * 0.10f
    private fun dmgMul() = 1f + min(1.5f, time / 240f)
    private fun speedMul() = 1f + min(0.3f, time * 0.001f)
    private fun xpNeed(l: Int) = (8 + l * 6 + l * l * 0.8f).toInt()

    private fun pulseDmg() = 12f + 4f * (wLvl[0] - 1)
    private fun pulseCount() = 1 + (if (wLvl[0] >= 3) 1 else 0) + (if (wLvl[0] >= 5) 1 else 0)
    private fun pulseInterval() = 0.5f - 0.04f * (wLvl[0] - 1)
    private fun pulsePierce() = when { wLvl[0] >= 5 -> 2; wLvl[0] >= 3 -> 1; else -> 0 }
    private fun bladeCount() = intArrayOf(2, 3, 4, 4, 5)[wLvl[1] - 1]
    private fun bladeDmg() = 10f + 3f * (wLvl[1] - 1)
    private fun bladeRadius() = (68f + 6f * (wLvl[1] - 1)) * S
    private fun bladeRot() = 2.6f + 0.25f * (wLvl[1] - 1)
    private fun zapChains() = 2 + wLvl[2]
    private fun zapDmg() = 14f + 4f * (wLvl[2] - 1)
    private fun zapInterval() = 1.1f - 0.12f * (wLvl[2] - 1)
    private fun rocketCount() = 1 + (if (wLvl[3] >= 2) 1 else 0) + (if (wLvl[3] >= 4) 1 else 0)
    private fun rocketDmg() = 26f + 6f * (wLvl[3] - 1)
    private fun rocketInterval() = 1.4f - 0.15f * (wLvl[3] - 1)
    private fun rocketAoe() = (70f + 8f * (wLvl[3] - 1)) * S
    private fun novaDmg() = 16f + 5f * (wLvl[4] - 1)
    private fun novaInterval() = 3.2f - 0.35f * (wLvl[4] - 1)
    private fun novaRadius() = (150f + 18f * (wLvl[4] - 1)) * S

    // ============================================================ weapons
    private fun updateWeapons(dt: Float) {
        if (wLvl[0] > 0) {
            pulseT -= dt
            if (pulseT <= 0f) { pulseT = pulseInterval(); firePulse() }
        }
        if (wLvl[1] > 0) {
            bladeAngle += bladeRot() * dt
            bladeHits()
        }
        if (wLvl[2] > 0) {
            zapT -= dt
            if (zapT <= 0f) { zapT = zapInterval(); fireZap() }
        }
        if (wLvl[3] > 0) {
            rocketT -= dt
            if (rocketT <= 0f) { rocketT = rocketInterval(); fireRockets() }
        }
        if (wLvl[4] > 0) {
            novaT -= dt
            if (novaT <= 0f) { novaT = novaInterval(); fireNova() }
        }
    }

    private fun nearestEnemy(x: Float, y: Float, maxD: Float, exclude: ArrayList<Enemy>?): Enemy? {
        var best: Enemy? = null
        var bestD2 = maxD * maxD
        for (e in enemies) {
            if (!e.alive) continue
            if (exclude != null && exclude.contains(e)) continue
            val dx = e.x - x
            val dy = e.y - y
            val d2 = dx * dx + dy * dy
            if (d2 < bestD2) { bestD2 = d2; best = e }
        }
        return best
    }

    private fun firePulse() {
        val used = ArrayList<Enemy>()
        for (i in 0 until pulseCount()) {
            val t = nearestEnemy(px, py, 100000f, used) ?: break
            used.add(t)
            val a = atan2(t.y - py, t.x - px) + (rnd.nextFloat() - 0.5f) * 0.05f
            val b = Bullet()
            b.x = px + cos(a) * 16f * S
            b.y = py + sin(a) * 16f * S
            b.vx = cos(a) * 640f * S
            b.vy = sin(a) * 640f * S
            b.r = 5f * S
            b.dmg = pulseDmg()
            b.pierce = pulsePierce()
            b.life = 1.3f
            b.kind = 0
            bullets.add(b)
        }
        if (used.isNotEmpty()) sound.play("shoot")
    }

    private fun bladeHits() {
        val n = bladeCount()
        val rad = bladeRadius()
        for (i in 0 until n) {
            val a = bladeAngle + i * 2f * PI.toFloat() / n
            val bx = px + cos(a) * rad
            val by = py + sin(a) * rad
            for (e in enemies) {
                if (!e.alive || e.bladeCd > 0f) continue
                val dx = e.x - bx
                val dy = e.y - by
                val rr = e.r + 13f * S
                if (dx * dx + dy * dy < rr * rr) {
                    e.bladeCd = 0.3f
                    val d = sqrt(dx * dx + dy * dy) + 0.001f
                    damage(e, bladeDmg(), dx / d * 220f * S, dy / d * 220f * S)
                    burst(bx, by, 0xFFF472B6.toInt(), 2)
                }
            }
        }
    }

    private fun fireZap() {
        var cur = nearestEnemy(px, py, 560f * S, null) ?: return
        val hit = ArrayList<Enemy>()
        val pts = ArrayList<Float>()
        pts.add(px); pts.add(py)
        var fromX = px
        var fromY = py
        for (i in 0 until zapChains()) {
            val dx = cur.x - fromX
            val dy = cur.y - fromY
            val d = sqrt(dx * dx + dy * dy) + 0.001f
            damage(cur, zapDmg(), dx / d * 120f * S, dy / d * 120f * S)
            pts.add(cur.x); pts.add(cur.y)
            hit.add(cur)
            fromX = cur.x; fromY = cur.y
            cur = nearestEnemy(fromX, fromY, 280f * S, hit) ?: break
        }
        val z = Zap()
        z.pts = FloatArray(pts.size) { pts[it] }
        z.life = 0.14f
        zaps.add(z)
        sound.play("zap")
    }

    private fun fireRockets() {
        var fired = false
        for (i in 0 until rocketCount()) {
            val t = nearestEnemy(px, py, 100000f, null) ?: break
            val a = rnd.nextFloat() * 2f * PI.toFloat()
            val b = Bullet()
            b.x = px
            b.y = py
            b.vx = cos(a) * 220f * S
            b.vy = sin(a) * 220f * S
            b.r = 7f * S
            b.dmg = rocketDmg()
            b.life = 2.6f
            b.kind = 1
            b.aoe = rocketAoe()
            b.target = t
            bullets.add(b)
            fired = true
        }
        if (fired) sound.play("rocket")
    }

    private fun fireNova() {
        val r = novaRadius()
        val ring = Ring()
        ring.x = px; ring.y = py; ring.r = 0f; ring.maxR = r; ring.life = 0.35f; ring.maxLife = 0.35f
        rings.add(ring)
        for (e in enemies) {
            if (!e.alive) continue
            val dx = e.x - px
            val dy = e.y - py
            val d = sqrt(dx * dx + dy * dy) + 0.001f
            if (d < r + e.r) {
                damage(e, novaDmg(), dx / d * 340f * S, dy / d * 340f * S)
            }
        }
        shake = max(shake, 4f * S)
        sound.play("nova")
    }

    // ============================================================ spawning
    private fun updateSpawning(dt: Float) {
        if (time >= nextBossAt) { spawnBoss(); nextBossAt += 75f }
        if (time >= nextSurgeAt) {
            setBanner("РОЙ!", 0xFFF87171.toInt(), 1.6f)
            spawnRing(18)
            nextSurgeAt += 50f
        }
        spawnT -= dt
        if (spawnT <= 0f) {
            spawnT = max(0.22f, 1.05f - time * 0.006f)
            val maxAlive = minOf(150, 36 + (time * 0.35f).toInt())
            if (enemies.size < maxAlive) {
                val n = minOf(4, 1 + (time / 90f).toInt())
                for (i in 0 until n) spawnEnemy(pickType())
            }
        }
    }

    private fun pickType(): Int {
        val types = ArrayList<Int>()
        val weights = ArrayList<Float>()
        types.add(T_CHASER); weights.add(100f)
        if (time > 25f) { types.add(T_DASHER); weights.add(35f) }
        if (time > 40f) { types.add(T_TANK); weights.add(22f) }
        if (time > 55f) { types.add(T_SHOOTER); weights.add(28f) }
        if (time > 80f) { types.add(T_SPLITTER); weights.add(25f) }
        var total = 0f
        for (w in weights) total += w
        var r = rnd.nextFloat() * total
        for (i in types.indices) {
            r -= weights[i]
            if (r <= 0f) return types[i]
        }
        return T_CHASER
    }

    private fun spawnPos(): FloatArray {
        val diag = sqrt(W * W + H * H)
        val dist = diag / 2f + 80f * S
        val a = rnd.nextFloat() * 2f * PI.toFloat()
        val x = (px + cos(a) * dist).coerceIn(-B, B)
        val y = (py + sin(a) * dist).coerceIn(-B, B)
        return floatArrayOf(x, y)
    }

    private fun spawnEnemy(type: Int) {
        val p = spawnPos()
        spawnEnemyAt(type, p[0], p[1])
    }

    private fun spawnEnemyAt(type: Int, x: Float, y: Float) {
        val e = Enemy()
        e.type = type
        e.x = x
        e.y = y
        e.rot = rnd.nextFloat() * 2f * PI.toFloat()
        e.stateT = rnd.nextFloat() * 0.8f
        e.shootT = 1f + rnd.nextFloat()
        when (type) {
            T_CHASER -> { e.hp = 22f; e.speed = 100f; e.dmg = 9f; e.xp = 1; e.r = 13f; e.mass = 1f }
            T_MINI -> { e.hp = 8f; e.speed = 150f; e.dmg = 5f; e.xp = 1; e.r = 8f; e.mass = 0.6f }
            T_DASHER -> { e.hp = 16f; e.speed = 85f; e.dmg = 11f; e.xp = 2; e.r = 12f; e.mass = 0.8f }
            T_TANK -> { e.hp = 130f; e.speed = 48f; e.dmg = 22f; e.xp = 4; e.r = 27f; e.mass = 4f }
            T_SPLITTER -> { e.hp = 34f; e.speed = 75f; e.dmg = 10f; e.xp = 2; e.r = 16f; e.mass = 1.2f }
            T_SHOOTER -> { e.hp = 26f; e.speed = 80f; e.dmg = 9f; e.xp = 3; e.r = 14f; e.mass = 1f }
            T_BOSS -> { e.hp = 650f; e.speed = 55f; e.dmg = 30f; e.xp = 40; e.r = 46f; e.mass = 10f }
        }
        e.hp *= hpMul()
        e.dmg *= dmgMul()
        e.speed *= speedMul()
        e.r *= S
        if (type == T_BOSS) {
            e.hp *= (1f + bossIndex * 0.8f)
        } else if (time > 50f && rnd.nextFloat() < 0.02f + time * 0.00002f) {
            e.elite = true
            e.hp *= 8f
            e.r *= 1.5f
            e.xp *= 5
            e.speed *= 0.92f
            e.mass *= 3f
        }
        e.maxHp = e.hp
        enemies.add(e)
    }

    private fun spawnBoss() {
        val p = spawnPos()
        spawnEnemyAt(T_BOSS, p[0], p[1])
        bossRef = enemies[enemies.size - 1]
        bossIndex++
        setBanner("⚠ ХРАНИТЕЛЬ ⚠", 0xFFF87171.toInt(), 2f)
        sound.play("boss")
        shake = max(shake, 8f * S)
    }

    private fun spawnRing(n: Int) {
        val diag = sqrt(W * W + H * H)
        val dist = diag / 2f + 60f * S
        for (i in 0 until n) {
            val a = i * 2f * PI.toFloat() / n + rnd.nextFloat() * 0.2f
            val x = (px + cos(a) * dist).coerceIn(-B, B)
            val y = (py + sin(a) * dist).coerceIn(-B, B)
            spawnEnemyAt(T_CHASER, x, y)
        }
    }

    // ============================================================ enemies
    private fun updateEnemies(dt: Float) {
        for (e in enemies) {
            if (!e.alive) continue
            if (e.flashT > 0f) e.flashT -= dt
            if (e.touchCd > 0f) e.touchCd -= dt
            if (e.bladeCd > 0f) e.bladeCd -= dt
            val dx = px - e.x
            val dy = py - e.y
            val dist = sqrt(dx * dx + dy * dy) + 0.001f
            val ux = dx / dist
            val uy = dy / dist
            when (e.type) {
                T_CHASER, T_MINI, T_TANK, T_SPLITTER -> {
                    val k = min(1f, dt * 3f)
                    e.vx += (ux * e.speed - e.vx) * k
                    e.vy += (uy * e.speed - e.vy) * k
                    e.rot += dt * 2f
                }
                T_DASHER -> {
                    e.stateT -= dt
                    when (e.state) {
                        0 -> {
                            val k = min(1f, dt * 3f)
                            e.vx += (ux * e.speed - e.vx) * k
                            e.vy += (uy * e.speed - e.vy) * k
                            if (dist < 430f * S && e.stateT <= 0f) { e.state = 1; e.stateT = 0.45f }
                        }
                        1 -> {
                            val k = min(1f, dt * 6f)
                            e.vx *= (1f - k); e.vy *= (1f - k)
                            if (e.stateT <= 0f) {
                                e.state = 2; e.stateT = 0.32f
                                e.dashX = ux; e.dashY = uy
                                e.vx = ux * 430f * S; e.vy = uy * 430f * S
                            }
                        }
                        2 -> if (e.stateT <= 0f) { e.state = 0; e.stateT = 1.1f }
                    }
                }
                T_SHOOTER -> {
                    e.shootT -= dt
                    val want = 280f * S
                    val dir = if (dist > want + 40f * S) 1f else if (dist < want - 40f * S) -1f else 0f
                    val k = min(1f, dt * 2.5f)
                    e.vx += (ux * e.speed * dir + (-uy) * e.speed * 0.4f - e.vx) * k
                    e.vy += (uy * e.speed * dir + ux * e.speed * 0.4f - e.vy) * k
                    e.rot += dt * 1.5f
                    if (e.shootT <= 0f && dist < 620f * S) {
                        e.shootT = 2.2f + rnd.nextFloat() * 0.6f
                        val b = EBullet()
                        b.x = e.x; b.y = e.y
                        b.vx = ux * 310f * S; b.vy = uy * 310f * S
                        b.r = 6f * S
                        b.dmg = 13f * dmgMul()
                        b.life = 3f
                        ebullets.add(b)
                    }
                }
                T_BOSS -> {
                    e.stateT -= dt
                    e.rot += dt * 0.8f
                    when (e.state) {
                        0 -> {
                            val k = min(1f, dt * 2f)
                            e.vx += (ux * e.speed - e.vx) * k
                            e.vy += (uy * e.speed - e.vy) * k
                            if (e.stateT <= 0f) {
                                if (rnd.nextFloat() < 0.5f) { e.state = 1; e.stateT = 0.6f }
                                else {
                                    for (i in 0 until 4) {
                                        spawnEnemyAt(T_CHASER, e.x + (rnd.nextFloat() - 0.5f) * 120f * S, e.y + (rnd.nextFloat() - 0.5f) * 120f * S)
                                    }
                                    e.stateT = 3.5f
                                }
                            }
                        }
                        1 -> {
                            val k = min(1f, dt * 5f)
                            e.vx *= (1f - k); e.vy *= (1f - k)
                            if (e.stateT <= 0f) {
                                e.state = 2; e.stateT = 0.5f
                                e.dashX = ux; e.dashY = uy
                                e.vx = ux * 380f * S; e.vy = uy * 380f * S
                            }
                        }
                        2 -> if (e.stateT <= 0f) { e.state = 0; e.stateT = 3f }
                    }
                }
            }
            e.x = (e.x + e.vx * dt).coerceIn(-B, B)
            e.y = (e.y + e.vy * dt).coerceIn(-B, B)
            if (dist < e.r + pr() && e.touchCd <= 0f) {
                damagePlayer(e.dmg)
                e.touchCd = 0.6f
                e.vx -= ux * 120f * S
                e.vy -= uy * 120f * S
            }
        }
        // separation
        for (i in enemies.indices) {
            val a = enemies[i]
            if (!a.alive) continue
            for (j in i + 1 until enemies.size) {
                val b = enemies[j]
                if (!b.alive) continue
                val dx = b.x - a.x
                val dy = b.y - a.y
                val rr = a.r + b.r
                val d2 = dx * dx + dy * dy
                if (d2 < rr * rr && d2 > 0.01f) {
                    val d = sqrt(d2)
                    val push = (rr - d) * 0.5f / d
                    val am = 1f / a.mass
                    val bm = 1f / b.mass
                    a.x -= dx * push * am; a.y -= dy * push * am
                    b.x += dx * push * bm; b.y += dy * push * bm
                }
            }
        }
        enemies.removeAll { !it.alive }
    }

    // ============================================================ combat
    private fun damage(e: Enemy, dmg: Float, kx: Float, ky: Float) {
        if (!e.alive) return
        var d = dmg
        var crit = false
        if (rnd.nextFloat() < statCrit()) { d *= 2f; crit = true }
        e.hp -= d
        e.flashT = 0.08f
        e.vx += kx / e.mass
        e.vy += ky / e.mass
        addText(
            e.x + (rnd.nextFloat() - 0.5f) * 10f * S, e.y - e.r - 4f * S,
            d.toInt().toString(),
            if (crit) 0xFFFDE047.toInt() else 0xFFFFFFFF.toInt(),
            (if (crit) 17f else 13f) * S
        )
        if (e.hp <= 0f) killEnemy(e)
    }

    private fun killEnemy(e: Enemy) {
        e.alive = false
        kills++
        combo++
        comboT = 2.5f
        score += 10 + minOf(combo, 50)
        val col = colorOf(e.type)
        burst(e.x, e.y, col, if (e.type == T_BOSS) 60 else if (e.elite) 26 else 10)
        if (e.type == T_SPLITTER) {
            for (i in 0 until 3) {
                spawnEnemyAt(T_MINI, e.x + (rnd.nextFloat() - 0.5f) * 30f * S, e.y + (rnd.nextFloat() - 0.5f) * 30f * S)
            }
        }
        if (e.type == T_BOSS) {
            setBanner("ХРАНИТЕЛЬ УНИЧТОЖЕН!", 0xFFFDE047.toInt(), 2.5f)
            score += 500
            dropGems(e.x, e.y, 5, 8)
            dropHeal(e.x, e.y)
            shake = max(shake, 14f * S)
            sound.play("boom")
            if (bossRef === e) bossRef = null
        } else if (e.elite) {
            dropGems(e.x, e.y, 3, 5)
            if (rnd.nextFloat() < 0.5f) dropHeal(e.x, e.y)
            sound.play("boom", 1f, 0.7f)
        } else {
            if (!(e.type == T_MINI && rnd.nextFloat() > 0.4f)) {
                dropGems(e.x, e.y, 1, e.xp)
            }
            sound.play("hit", 1f, 0.6f)
        }
    }

    private fun damagePlayer(d: Float) {
        if (invulnT > 0f || state != State.PLAYING) return
        val actual = max(1f, d - statArmor())
        hp -= actual
        invulnT = 0.25f
        hurtFlash = 0.6f
        shake = max(shake, 7f * S)
        sound.play("hurt")
        addText(px, py - 26f * S, "-" + actual.toInt(), 0xFFF87171.toInt(), 15f * S)
        try { performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) } catch (_: Exception) { }
    }

    private fun updateBullets(dt: Float) {
        for (b in bullets) {
            if (!b.alive) continue
            b.life -= dt
            if (b.life <= 0f) {
                if (b.kind == 1) explode(b)
                b.alive = false
                continue
            }
            if (b.kind == 1) {
                val t = b.target
                if (t != null && t.alive) {
                    val want = atan2(t.y - b.y, t.x - b.x)
                    val cur = atan2(b.vy, b.vx)
                    var diff = want - cur
                    while (diff > PI) diff -= 2f * PI.toFloat()
                    while (diff < -PI) diff += 2f * PI.toFloat()
                    val nd = cur + diff.coerceIn(-6f * dt, 6f * dt)
                    val sp = min(560f * S, sqrt(b.vx * b.vx + b.vy * b.vy) + 500f * S * dt)
                    b.vx = cos(nd) * sp
                    b.vy = sin(nd) * sp
                }
                if (rnd.nextFloat() < 0.6f) spawnParticle(b.x, b.y, 0f, 0f, 0.25f, 3f * S, 0xFFFB923C.toInt())
            }
            b.x += b.vx * dt
            b.y += b.vy * dt
            for (e in enemies) {
                if (!e.alive) continue
                val dx = e.x - b.x
                val dy = e.y - b.y
                val rr = e.r + b.r
                if (dx * dx + dy * dy < rr * rr) {
                    if (b.kind == 1) { explode(b); b.alive = false; break }
                    val kl = sqrt(b.vx * b.vx + b.vy * b.vy) + 0.001f
                    damage(e, b.dmg, b.vx / kl * 160f * S, b.vy / kl * 160f * S)
                    burst(b.x, b.y, 0xFF22D3EE.toInt(), 3)
                    sound.play("hit", 1f, 0.5f)
                    if (b.pierce > 0) b.pierce-- else { b.alive = false; break }
                }
            }
        }
        bullets.removeAll { !it.alive }
    }

    private fun explode(b: Bullet) {
        for (e in enemies) {
            if (!e.alive) continue
            val dx = e.x - b.x
            val dy = e.y - b.y
            val d = sqrt(dx * dx + dy * dy) + 0.001f
            if (d < b.aoe + e.r) {
                damage(e, b.dmg, dx / d * 240f * S, dy / d * 240f * S)
            }
        }
        burst(b.x, b.y, 0xFFFB923C.toInt(), 14)
        sound.play("boom", 1f, 0.5f)
    }

    private fun updateEBullets(dt: Float) {
        for (b in ebullets) {
            if (!b.alive) continue
            b.life -= dt
            if (b.life <= 0f) { b.alive = false; continue }
            b.x += b.vx * dt
            b.y += b.vy * dt
            val dx = px - b.x
            val dy = py - b.y
            val rr = pr() + b.r
            if (dx * dx + dy * dy < rr * rr) {
                damagePlayer(b.dmg)
                b.alive = false
            }
        }
        ebullets.removeAll { !it.alive }
    }

    // ============================================================ gems / xp
    private fun updateGems(dt: Float) {
        val magR = statMagnet()
        val collectR = pr() + 14f * S
        for (g in gems) {
            if (!g.alive) continue
            val dx = px - g.x
            val dy = py - g.y
            val d2 = dx * dx + dy * dy
            if (d2 < magR * magR) g.mag = true
            if (g.mag) {
                val d = sqrt(d2) + 0.001f
                g.vx += dx / d * 1500f * S * dt
                g.vy += dy / d * 1500f * S * dt
                val sp = sqrt(g.vx * g.vx + g.vy * g.vy)
                val mx = 720f * S
                if (sp > mx) { g.vx = g.vx / sp * mx; g.vy = g.vy / sp * mx }
            } else {
                val k = min(1f, dt * 3f)
                g.vx *= (1f - k); g.vy *= (1f - k)
            }
            g.x += g.vx * dt
            g.y += g.vy * dt
            if (d2 < collectR * collectR) {
                g.alive = false
                if (g.kind == 0) {
                    addXp(g.value)
                    sound.play("pickup", 1f + minOf(combo, 20) * 0.02f, 0.8f)
                } else {
                    hp = min(hp + g.value, maxHp)
                    addText(px, py - 30f * S, "+" + g.value, 0xFF4ADE80.toInt(), 16f * S)
                    sound.play("heal")
                }
            }
        }
        gems.removeAll { !it.alive }
    }

    private fun addXp(v: Int) {
        xp += v
        while (xp >= xpNeed(level)) {
            xp -= xpNeed(level)
            level++
            pendingLevels++
        }
        if (pendingLevels > 0 && state == State.PLAYING) openLevelUp()
    }

    private fun dropGems(x: Float, y: Float, count: Int, value: Int) {
        for (i in 0 until count) {
            val g = Gem()
            g.x = x; g.y = y
            g.vx = (rnd.nextFloat() - 0.5f) * 120f * S
            g.vy = (rnd.nextFloat() - 0.5f) * 120f * S
            g.value = value
            g.kind = 0
            gems.add(g)
        }
    }

    private fun dropHeal(x: Float, y: Float) {
        val g = Gem()
        g.x = x; g.y = y
        g.vx = (rnd.nextFloat() - 0.5f) * 60f * S
        g.vy = (rnd.nextFloat() - 0.5f) * 60f * S
        g.value = 25
        g.kind = 1
        gems.add(g)
    }

    // ============================================================ level up
    private fun openLevelUp() {
        state = State.LEVELUP
        buildChoices()
        sound.play("levelup")
    }

    private fun buildChoices() {
        val pool = ArrayList<Choice>()
        for (def in Upgrades.WEAPONS) {
            val l = wLvl[def.idx]
            if (l < 5) pool.add(Choice(def, l, l + 1))
        }
        for (def in Upgrades.PASSIVES) {
            val l = pLvl[def.idx]
            if (l < 5) pool.add(Choice(def, l, l + 1))
        }
        pool.shuffle(rnd)
        choices = ArrayList()
        for (i in 0 until minOf(3, pool.size)) choices.add(pool[i])
        while (choices.size < 3) choices.add(Choice(Upgrades.HEAL, 0, 0))
    }

    private fun applyChoice(c: Choice) {
        when (c.def.kind) {
            0 -> wLvl[c.def.idx] = c.toLvl
            1 -> {
                pLvl[c.def.idx] = c.toLvl
                if (c.def.id == "vitality") {
                    maxHp = statMaxHp()
                    hp = min(hp + 20f, maxHp)
                }
            }
            2 -> hp = min(hp + 40f, maxHp)
        }
        sound.play("click")
        pendingLevels--
        if (pendingLevels > 0) buildChoices() else state = State.PLAYING
    }

    // ============================================================ fx
    private fun updateFx(dt: Float) {
        for (p in particles) {
            if (!p.alive) continue
            p.life -= dt
            if (p.life <= 0f) { p.alive = false; continue }
            val k = min(1f, dt * p.drag)
            p.vx *= (1f - k); p.vy *= (1f - k)
            p.x += p.vx * dt
            p.y += p.vy * dt
        }
        particles.removeAll { !it.alive }
        for (t in texts) {
            if (!t.alive) continue
            t.life -= dt
            if (t.life <= 0f) { t.alive = false; continue }
            t.y -= 42f * S * dt
        }
        texts.removeAll { !it.alive }
        for (z in zaps) {
            if (!z.alive) continue
            z.life -= dt
            if (z.life <= 0f) z.alive = false
        }
        zaps.removeAll { !it.alive }
        for (r in rings) {
            if (!r.alive) continue
            r.life -= dt
            if (r.life <= 0f) { r.alive = false; continue }
            r.r = r.maxR * (1f - r.life / r.maxLife)
        }
        rings.removeAll { !it.alive }
    }

    private fun spawnParticle(x: Float, y: Float, vx: Float, vy: Float, life: Float, size: Float, color: Int) {
        if (particles.size > 700) return
        val p = Particle()
        p.x = x; p.y = y; p.vx = vx; p.vy = vy
        p.life = life; p.maxLife = life; p.size = size; p.color = color
        p.drag = 2f
        particles.add(p)
    }

    private fun burst(x: Float, y: Float, color: Int, n: Int) {
        for (i in 0 until n) {
            val a = rnd.nextFloat() * 2f * PI.toFloat()
            val sp = (60f + rnd.nextFloat() * 200f) * S
            spawnParticle(x, y, cos(a) * sp, sin(a) * sp, 0.3f + rnd.nextFloat() * 0.4f, (2f + rnd.nextFloat() * 3f) * S, color)
        }
    }

    private fun addText(x: Float, y: Float, text: String, color: Int, size: Float) {
        if (texts.size > 70) return
        val t = FloatText()
        t.x = x; t.y = y; t.text = text; t.color = color; t.size = size
        t.life = 0.8f; t.maxLife = 0.8f
        texts.add(t)
    }

    private fun setBanner(text: String, color: Int, dur: Float) {
        banner = text
        bannerColor = color
        bannerT = dur
    }

    private fun colorOf(type: Int): Int = when (type) {
        T_CHASER -> 0xFF22D3EE.toInt()
        T_MINI -> 0xFF67E8F9.toInt()
        T_DASHER -> 0xFFF472B6.toInt()
        T_TANK -> 0xFFFB923C.toInt()
        T_SPLITTER -> 0xFFA3E635.toInt()
        T_SHOOTER -> 0xFFC084FC.toInt()
        T_BOSS -> 0xFFEF4444.toInt()
        else -> 0xFFFFFFFF.toInt()
    }

    // ============================================================ run control
    private fun resetRun() {
        enemies.clear(); bullets.clear(); ebullets.clear(); particles.clear()
        gems.clear(); texts.clear(); zaps.clear(); rings.clear()
        px = 0f; py = 0f; pvx = 0f; pvy = 0f
        face = -PI.toFloat() / 2f
        hp = 100f; maxHp = 100f
        invulnT = 0f; trailT = 0f
        time = 0f; score = 0; kills = 0; combo = 0; comboT = 0f
        xp = 0; level = 1; pendingLevels = 0
        wLvl.fill(0); pLvl.fill(0)
        wLvl[0] = 1
        pulseT = 0f; zapT = 0f; rocketT = 0f; novaT = 0f; bladeAngle = 0f
        bossRef = null; bossIndex = 0; nextBossAt = 75f; nextSurgeAt = 50f; spawnT = 0.5f
        bannerT = 0f; shake = 0f; hurtFlash = 0f; recordBeaten = false
        camX = 0f; camY = 0f
        joyId = -1; joyDX = 0f; joyDY = 0f
    }

    private fun startRun() {
        resetRun()
        state = State.PLAYING
        sound.play("click")
    }

    private fun toMenu() {
        enemies.clear(); bullets.clear(); ebullets.clear(); gems.clear()
        texts.clear(); zaps.clear(); rings.clear()
        bossRef = null
        joyId = -1; joyDX = 0f; joyDY = 0f
        state = State.MENU
    }

    private fun gameOver() {
        state = State.OVER
        burst(px, py, 0xFF22D3EE.toInt(), 50)
        burst(px, py, 0xFFFFFFFF.toInt(), 30)
        shake = max(shake, 16f * S)
        sound.play("die")
        sound.play("boom")
        if (score > bestScore) { bestScore = score; recordBeaten = true }
        if (time > bestTime) bestTime = time
        if (kills > bestKills) bestKills = kills
        prefs.edit()
            .putInt("bestScore", bestScore)
            .putFloat("bestTime", bestTime)
            .putInt("bestKills", bestKills)
            .apply()
    }

    private fun toggleMute() {
        sound.muted = !sound.muted
        prefs.edit().putBoolean("muted", sound.muted).apply()
        sound.play("click")
    }

    // ============================================================ input
    override fun onTouchEvent(ev: MotionEvent): Boolean {
        val action = ev.actionMasked
        val idx = ev.actionIndex
        when (action) {
            MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                val x = ev.getX(idx)
                val y = ev.getY(idx)
                if (handleUiTap(x, y)) return true
                if (state == State.PLAYING && joyId == -1) {
                    joyId = ev.getPointerId(idx)
                    joyOX = x; joyOY = y; joyDX = 0f; joyDY = 0f
                    return true
                }
            }
            MotionEvent.ACTION_MOVE -> {
                if (joyId >= 0) {
                    val i = ev.findPointerIndex(joyId)
                    if (i >= 0) {
                        val dx = ev.getX(i) - joyOX
                        val dy = ev.getY(i) - joyOY
                        val d = sqrt(dx * dx + dy * dy)
                        val mx = 60f * S
                        if (d > 0.001f) {
                            val cl = min(d, mx)
                            joyDX = dx / d * (cl / mx)
                            joyDY = dy / d * (cl / mx)
                        } else { joyDX = 0f; joyDY = 0f }
                    }
                }
            }
            MotionEvent.ACTION_POINTER_UP -> {
                if (ev.getPointerId(idx) == joyId) { joyId = -1; joyDX = 0f; joyDY = 0f }
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                joyId = -1; joyDX = 0f; joyDY = 0f
            }
        }
        return true
    }

    private fun handleUiTap(x: Float, y: Float): Boolean {
        when (state) {
            State.MENU -> {
                if (btnPlay.contains(x, y)) { startRun(); return true }
                if (btnMute.contains(x, y)) { toggleMute(); return true }
            }
            State.PLAYING -> {
                if (btnPause.contains(x, y)) { state = State.PAUSED; sound.play("click"); return true }
                if (btnMute.contains(x, y)) { toggleMute(); return true }
            }
            State.PAUSED -> {
                if (btnResume.contains(x, y)) { state = State.PLAYING; sound.play("click"); return true }
                if (btnRestartP.contains(x, y)) { startRun(); return true }
                if (btnMenuP.contains(x, y)) { toMenu(); sound.play("click"); return true }
                if (btnMute.contains(x, y)) { toggleMute(); return true }
            }
            State.LEVELUP -> {
                for (i in cardRects.indices) {
                    if (cardRects[i].contains(x, y) && i < choices.size) {
                        applyChoice(choices[i])
                        return true
                    }
                }
            }
            State.OVER -> {
                if (btnRetry.contains(x, y)) { startRun(); return true }
                if (btnMenuO.contains(x, y)) { toMenu(); sound.play("click"); return true }
            }
        }
        return false
    }

    // ============================================================ drawing
    override fun onDraw(canvas: Canvas) {
        if (W <= 0f) return
        canvas.drawColor(0xFF04050D.toInt())
        drawStars(canvas)
        drawGrid(canvas)
        val shX = if (shake > 0f) (rnd.nextFloat() - 0.5f) * shake else 0f
        val shY = if (shake > 0f) (rnd.nextFloat() - 0.5f) * shake else 0f
        canvas.save()
        canvas.translate(-camX + shX, -camY + shY)
        drawBounds(canvas)
        drawGems(canvas)
        drawEnemies(canvas)
        drawEBullets(canvas)
        drawBullets(canvas)
        drawBlades(canvas)
        if (state == State.PLAYING || state == State.PAUSED || state == State.LEVELUP) drawPlayer(canvas)
        drawParticles(canvas)
        drawZaps(canvas)
        drawRings(canvas)
        drawTexts(canvas)
        canvas.restore()

        val vg = vignette
        if (vg != null) {
            paint.shader = vg
            paint.style = Paint.Style.FILL
            canvas.drawRect(0f, 0f, W, H, paint)
            paint.shader = null
        }
        if (hurtFlash > 0f) {
            paint.style = Paint.Style.FILL
            paint.color = 0xFFFF2222.toInt()
            paint.alpha = (hurtFlash * 90f).toInt().coerceIn(0, 255)
            canvas.drawRect(0f, 0f, W, H, paint)
            paint.alpha = 255
        }

        when (state) {
            State.MENU -> drawMenu(canvas)
            State.PLAYING -> drawHud(canvas)
            State.PAUSED -> { drawHud(canvas); drawPause(canvas) }
            State.LEVELUP -> { drawHud(canvas); drawLevelUp(canvas) }
            State.OVER -> { drawHud(canvas); drawOver(canvas) }
        }
        if (state == State.PLAYING && joyId >= 0) drawJoystick(canvas)
    }

    private fun mod(a: Float, m: Float) = ((a % m) + m) % m

    private fun drawStars(canvas: Canvas) {
        paint.style = Paint.Style.FILL
        for (st in stars) {
            val f = when (st.layer) { 0 -> 0.15f; 1 -> 0.35f; else -> 0.6f }
            val sx = mod(st.nx * W - camX * f, W)
            val sy = mod(st.ny * H - camY * f, H)
            val tw = 0.55f + 0.45f * sin(time * 2.5f + st.phase)
            paint.alpha = (tw * (120 + st.layer * 50)).toInt().coerceIn(0, 255)
            paint.color = if (st.layer == 2) 0xFFBFE9FF.toInt() else 0xFF7FA8D9.toInt()
            canvas.drawCircle(sx, sy, st.size * S * (0.7f + st.layer * 0.5f), paint)
        }
        paint.alpha = 255
    }

    private fun drawGrid(canvas: Canvas) {
        val spacing = 90f * S
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 1f
        paint.color = 0xFF5A82FF.toInt()
        paint.alpha = 16
        val ox = mod(-camX, spacing)
        val oy = mod(-camY, spacing)
        var x = ox
        while (x < W) { canvas.drawLine(x, 0f, x, H, paint); x += spacing }
        var y = oy
        while (y < H) { canvas.drawLine(0f, y, W, y, paint); y += spacing }
        paint.alpha = 255
    }

    private fun drawBounds(canvas: Canvas) {
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 3f * S
        paint.color = 0xFF22D3EE.toInt()
        paint.alpha = 50
        canvas.drawRect(-B, -B, B, B, paint)
        paint.alpha = 255
    }

    private fun drawGems(canvas: Canvas) {
        for (g in gems) {
            val bob = sin(time * 4f + g.x * 0.01f) * 2f * S
            if (g.kind == 0) {
                val sz = (if (g.value >= 5) 8f else 5f) * S
                paint.style = Paint.Style.FILL
                paint.color = if (g.value >= 5) 0xFFE879F9.toInt() else 0xFF22D3EE.toInt()
                val p = Path()
                p.moveTo(g.x, g.y - sz + bob)
                p.lineTo(g.x + sz * 0.7f, g.y + bob)
                p.lineTo(g.x, g.y + sz + bob)
                p.lineTo(g.x - sz * 0.7f, g.y + bob)
                p.close()
                canvas.drawPath(p, paint)
            } else {
                paint.style = Paint.Style.FILL
                paint.color = 0xFF4ADE80.toInt()
                canvas.drawCircle(g.x, g.y + bob, 9f * S, paint)
                paint.color = 0xFF052E16.toInt()
                canvas.drawRect(g.x - 2f * S, g.y - 5f * S + bob, g.x + 2f * S, g.y + 5f * S + bob, paint)
                canvas.drawRect(g.x - 5f * S, g.y - 2f * S + bob, g.x + 5f * S, g.y + 2f * S + bob, paint)
            }
        }
    }

    private fun polyPath(cx: Float, cy: Float, r: Float, sides: Int, rot: Float): Path {
        val p = Path()
        for (i in 0 until sides) {
            val a = rot + i * 2f * PI.toFloat() / sides
            val x = cx + cos(a) * r
            val y = cy + sin(a) * r
            if (i == 0) p.moveTo(x, y) else p.lineTo(x, y)
        }
        p.close()
        return p
    }

    private fun drawEnemies(canvas: Canvas) {
        for (e in enemies) {
            if (!e.alive) continue
            val col = colorOf(e.type)
            // telegraphs
            if ((e.type == T_DASHER && e.state == 1) || (e.type == T_BOSS && e.state == 1)) {
                val tdx = px - e.x
                val tdy = py - e.y
                val td = sqrt(tdx * tdx + tdy * tdy) + 0.001f
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 3f * S
                paint.color = 0xFFEF4444.toInt()
                paint.alpha = (140 + 100 * sin(time * 30f)).toInt().coerceIn(0, 255)
                canvas.drawLine(e.x, e.y, e.x + tdx / td * 220f * S, e.y + tdy / td * 220f * S, paint)
                paint.alpha = 255
            }
            val shape: Path = when (e.type) {
                T_CHASER, T_MINI -> {
                    val a = atan2(py - e.y, px - e.x)
                    polyPath(e.x, e.y, e.r, 3, a)
                }
                T_DASHER -> polyPath(e.x, e.y, e.r, 4, e.rot)
                T_TANK -> polyPath(e.x, e.y, e.r, 5, e.rot)
                T_SPLITTER -> polyPath(e.x, e.y, e.r, 4, e.rot + PI.toFloat() / 4f)
                T_SHOOTER -> polyPath(e.x, e.y, e.r, 6, e.rot)
                T_BOSS -> polyPath(e.x, e.y, e.r, 5, e.rot)
                else -> polyPath(e.x, e.y, e.r, 3, e.rot)
            }
            // glow
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 7f * S
            paint.color = col
            paint.alpha = 60
            canvas.drawPath(shape, paint)
            // body
            paint.style = Paint.Style.FILL
            paint.color = 0xFF0A0F1E.toInt()
            canvas.drawPath(shape, paint)
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 2.5f * S
            paint.color = col
            paint.alpha = 255
            canvas.drawPath(shape, paint)
            // flash
            if (e.flashT > 0f) {
                paint.style = Paint.Style.FILL
                paint.color = 0xFFFFFFFF.toInt()
                paint.alpha = (e.flashT / 0.08f * 200f).toInt().coerceIn(0, 255)
                canvas.drawPath(shape, paint)
                paint.alpha = 255
            }
            if (e.type == T_BOSS) {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 3f * S
                paint.color = col
                paint.alpha = 150
                canvas.drawCircle(e.x, e.y, e.r + 12f * S, paint)
                paint.alpha = 255
                paint.style = Paint.Style.FILL
                paint.color = 0xFFEF4444.toInt()
                canvas.drawCircle(e.x, e.y, e.r * 0.35f, paint)
            }
            if (e.elite) {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 2.5f * S
                paint.color = 0xFFFACC15.toInt()
                canvas.drawCircle(e.x, e.y, e.r + 6f * S, paint)
            }
            // mini hp bar
            if (e.hp < e.maxHp && (e.type == T_TANK || e.elite || e.type == T_BOSS)) {
                val w = e.r * 2f
                val frac = (e.hp / e.maxHp).coerceIn(0f, 1f)
                paint.style = Paint.Style.FILL
                paint.color = 0xFF1F2937.toInt()
                canvas.drawRect(e.x - w / 2f, e.y - e.r - 10f * S, e.x + w / 2f, e.y - e.r - 5f * S, paint)
                paint.color = 0xFFEF4444.toInt()
                canvas.drawRect(e.x - w / 2f, e.y - e.r - 10f * S, e.x - w / 2f + w * frac, e.y - e.r - 5f * S, paint)
            }
        }
    }

    private fun drawEBullets(canvas: Canvas) {
        paint.style = Paint.Style.FILL
        for (b in ebullets) {
            if (!b.alive) continue
            paint.color = 0xFFF472B6.toInt()
            paint.alpha = 70
            canvas.drawCircle(b.x, b.y, b.r * 1.9f, paint)
            paint.alpha = 255
            paint.color = 0xFFFBCFE8.toInt()
            canvas.drawCircle(b.x, b.y, b.r, paint)
        }
    }

    private fun drawBullets(canvas: Canvas) {
        for (b in bullets) {
            if (!b.alive) continue
            if (b.kind == 0) {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 3f * S
                paint.color = 0xFF22D3EE.toInt()
                canvas.drawLine(b.x - b.vx * 0.018f, b.y - b.vy * 0.018f, b.x, b.y, paint)
                paint.style = Paint.Style.FILL
                paint.color = 0xFFCFFAFE.toInt()
                canvas.drawCircle(b.x, b.y, 3f * S, paint)
            } else {
                val a = atan2(b.vy, b.vx)
                val p = Path()
                p.moveTo(b.x + cos(a) * 10f * S, b.y + sin(a) * 10f * S)
                p.lineTo(b.x + cos(a + 2.4f) * 7f * S, b.y + sin(a + 2.4f) * 7f * S)
                p.lineTo(b.x + cos(a - 2.4f) * 7f * S, b.y + sin(a - 2.4f) * 7f * S)
                p.close()
                paint.style = Paint.Style.FILL
                paint.color = 0xFFFB923C.toInt()
                canvas.drawPath(p, paint)
            }
        }
    }

    private fun drawBlades(canvas: Canvas) {
        if (wLvl[1] <= 0) return
        val n = bladeCount()
        val rad = bladeRadius()
        for (i in 0 until n) {
            val a = bladeAngle + i * 2f * PI.toFloat() / n
            val bx = px + cos(a) * rad
            val by = py + sin(a) * rad
            val p = polyPath(bx, by, 11f * S, 3, bladeAngle * 3f)
            paint.style = Paint.Style.FILL
            paint.color = 0xFFF472B6.toInt()
            paint.alpha = 70
            canvas.drawPath(p, paint)
            paint.alpha = 255
            paint.color = 0xFFFBCFE8.toInt()
            canvas.drawPath(p, paint)
        }
    }

    private fun drawPlayer(canvas: Canvas) {
        // magnet radius hint
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 1.5f * S
        paint.color = 0xFF22D3EE.toInt()
        paint.alpha = 22
        canvas.drawCircle(px, py, statMagnet(), paint)
        paint.alpha = 255
        // ship
        canvas.save()
        canvas.translate(px, py)
        canvas.rotate(face * 180f / PI.toFloat())
        val r = pr()
        val p = Path()
        p.moveTo(r * 1.3f, 0f)
        p.lineTo(-r * 0.9f, r * 0.85f)
        p.lineTo(-r * 0.45f, 0f)
        p.lineTo(-r * 0.9f, -r * 0.85f)
        p.close()
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 6f * S
        paint.color = 0xFF22D3EE.toInt()
        paint.alpha = 70
        canvas.drawPath(p, paint)
        paint.style = Paint.Style.FILL
        paint.color = 0xFF082F3A.toInt()
        canvas.drawPath(p, paint)
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 2.5f * S
        paint.color = 0xFFA5F3FC.toInt()
        paint.alpha = 255
        canvas.drawPath(p, paint)
        // flame
        val fl = (0.6f + rnd.nextFloat() * 0.6f) * r
        val fp = Path()
        fp.moveTo(-r * 0.9f, r * 0.3f)
        fp.lineTo(-r * 0.9f - fl, 0f)
        fp.lineTo(-r * 0.9f, -r * 0.3f)
        fp.close()
        paint.style = Paint.Style.FILL
        paint.color = 0xFFFB923C.toInt()
        canvas.drawPath(fp, paint)
        canvas.restore()
        // shield ring while invulnerable
        if (invulnT > 0f) {
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 2f * S
            paint.color = 0xFFFFFFFF.toInt()
            paint.alpha = (invulnT / 0.25f * 160f).toInt().coerceIn(0, 255)
            canvas.drawCircle(px, py, pr() + 7f * S, paint)
            paint.alpha = 255
        }
    }

    private fun drawParticles(canvas: Canvas) {
        paint.style = Paint.Style.FILL
        for (p in particles) {
            if (!p.alive) continue
            paint.color = p.color
            paint.alpha = (p.life / p.maxLife * 255f).toInt().coerceIn(0, 255)
            canvas.drawCircle(p.x, p.y, p.size, paint)
        }
        paint.alpha = 255
    }

    private fun drawZaps(canvas: Canvas) {
        for (z in zaps) {
            if (!z.alive) continue
            val a = (z.life / 0.14f * 255f).toInt().coerceIn(0, 255)
            val path = Path()
            path.moveTo(z.pts[0], z.pts[1])
            var i = 2
            while (i < z.pts.size) {
                path.lineTo(z.pts[i], z.pts[i + 1])
                i += 2
            }
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 5f * S
            paint.color = 0xFF22D3EE.toInt()
            paint.alpha = (a * 0.5f).toInt()
            canvas.drawPath(path, paint)
            paint.strokeWidth = 2f * S
            paint.color = 0xFFFFFFFF.toInt()
            paint.alpha = a
            canvas.drawPath(path, paint)
            paint.alpha = 255
        }
    }

    private fun drawRings(canvas: Canvas) {
        for (r in rings) {
            if (!r.alive) continue
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 4f * S
            paint.color = r.color
            paint.alpha = (r.life / r.maxLife * 200f).toInt().coerceIn(0, 255)
            canvas.drawCircle(r.x, r.y, r.r, paint)
            paint.alpha = 255
        }
    }

    private fun drawTexts(canvas: Canvas) {
        textPaint.textAlign = Paint.Align.CENTER
        textPaint.typeface = boldTf
        for (t in texts) {
            if (!t.alive) continue
            textPaint.textSize = t.size
            textPaint.color = t.color
            textPaint.alpha = (t.life / t.maxLife * 255f).toInt().coerceIn(0, 255)
            canvas.drawText(t.text, t.x, t.y, textPaint)
        }
        textPaint.alpha = 255
    }

    // ---------- HUD & screens ----------
    private fun txt(canvas: Canvas, s: String, x: Float, y: Float, size: Float, color: Int, bold: Boolean = true, align: Paint.Align = Paint.Align.CENTER, alpha: Int = 255) {
        textPaint.textAlign = align
        textPaint.textSize = size
        textPaint.typeface = if (bold) boldTf else normalTf
        textPaint.color = color
        textPaint.alpha = alpha
        val fm = textPaint.fontMetrics
        canvas.drawText(s, x, y - (fm.ascent + fm.descent) / 2f, textPaint)
        textPaint.alpha = 255
    }

    private fun roundBtn(canvas: Canvas, r: RectF, text: String, accent: Int, size: Float) {
        paint.style = Paint.Style.FILL
        paint.color = 0xCC0B1026.toInt()
        paint.alpha = 255
        canvas.drawRoundRect(r, 14f * S, 14f * S, paint)
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 2f * S
        paint.color = accent
        canvas.drawRoundRect(r, 14f * S, 14f * S, paint)
        txt(canvas, text, r.centerX(), r.centerY(), size, 0xFFFFFFFF.toInt())
    }

    private fun circleBtn(canvas: Canvas, r: RectF, kind: Int) {
        paint.style = Paint.Style.FILL
        paint.color = 0xCC0B1026.toInt()
        paint.alpha = 255
        canvas.drawOval(r, paint)
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 2f * S
        paint.color = 0xFF22D3EE.toInt()
        canvas.drawOval(r, paint)
        val cx = r.centerX()
        val cy = r.centerY()
        val u = S
        paint.style = Paint.Style.FILL
        paint.color = 0xFFA5F3FC.toInt()
        if (kind == 0) { // pause
            canvas.drawRect(cx - 6f * u, cy - 7f * u, cx - 2f * u, cy + 7f * u, paint)
            canvas.drawRect(cx + 2f * u, cy - 7f * u, cx + 6f * u, cy + 7f * u, paint)
        } else { // speaker
            val p = Path()
            p.moveTo(cx - 8f * u, cy - 3f * u)
            p.lineTo(cx - 3f * u, cy - 3f * u)
            p.lineTo(cx + 2f * u, cy - 8f * u)
            p.lineTo(cx + 2f * u, cy + 8f * u)
            p.lineTo(cx - 3f * u, cy + 3f * u)
            p.lineTo(cx - 8f * u, cy + 3f * u)
            p.close()
            canvas.drawPath(p, paint)
            if (sound.muted) {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 2.5f * u
                paint.color = 0xFFF87171.toInt()
                canvas.drawLine(cx + 4f * u, cy - 5f * u, cx + 10f * u, cy + 5f * u, paint)
                canvas.drawLine(cx + 10f * u, cy - 5f * u, cx + 4f * u, cy + 5f * u, paint)
            } else {
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = 2f * u
                paint.color = 0xFFA5F3FC.toInt()
                canvas.drawArc(RectF(cx + 3f * u, cy - 6f * u, cx + 11f * u, cy + 6f * u), -60f, 120f, false, paint)
            }
        }
    }

    private fun drawHud(canvas: Canvas) {
        // HP bar
        val bx = 12f * S
        val by = 12f * S
        val bw = min(W * 0.44f, 280f * S)
        val bh = 15f * S
        paint.style = Paint.Style.FILL
        paint.color = 0xFF111827.toInt()
        paint.alpha = 220
        canvas.drawRoundRect(RectF(bx, by, bx + bw, by + bh), 7f * S, 7f * S, paint)
        paint.alpha = 255
        val frac = (hp / maxHp).coerceIn(0f, 1f)
        val hpCol = when {
            frac > 0.5f -> 0xFF34D399.toInt()
            frac > 0.25f -> 0xFFFB923C.toInt()
            else -> 0xFFEF4444.toInt()
        }
        paint.color = hpCol
        if (frac > 0f) canvas.drawRoundRect(RectF(bx, by, bx + bw * frac, by + bh), 7f * S, 7f * S, paint)
        txt(canvas, hp.toInt().toString() + " / " + maxHp.toInt(), bx + bw / 2f, by + bh / 2f, 11f * S, 0xFFFFFFFF.toInt())

        // timer + level
        txt(canvas, formatTime(time), W / 2f, 26f * S, 22f * S, 0xFFFFFFFF.toInt())
        txt(canvas, "УР. " + level, W / 2f, 50f * S, 13f * S, 0xFF22D3EE.toInt())

        // boss bar
        val boss = bossRef
        if (boss != null && boss.alive) {
            val bw2 = W * 0.66f
            val bx2 = (W - bw2) / 2f
            val by2 = 66f * S
            paint.style = Paint.Style.FILL
            paint.color = 0xFF111827.toInt()
            canvas.drawRoundRect(RectF(bx2, by2, bx2 + bw2, by2 + 10f * S), 5f * S, 5f * S, paint)
            paint.color = 0xFFEF4444.toInt()
            val bf = (boss.hp / boss.maxHp).coerceIn(0f, 1f)
            if (bf > 0f) canvas.drawRoundRect(RectF(bx2, by2, bx2 + bw2 * bf, by2 + 10f * S), 5f * S, 5f * S, paint)
            txt(canvas, "ХРАНИТЕЛЬ", W / 2f, by2 - 8f * S, 11f * S, 0xFFF87171.toInt())
        }

        // buttons
        val bs = 22f * S
        btnPause.set(W - 12f * S - bs * 2f, 12f * S, W - 12f * S, 12f * S + bs * 2f)
        btnMute.set(W - 12f * S - bs * 4f - 8f * S, 12f * S, W - 12f * S - bs * 2f - 8f * S, 12f * S + bs * 2f)
        circleBtn(canvas, btnPause, 0)
        circleBtn(canvas, btnMute, 1)

        // score
        txt(canvas, "СЧЁТ " + score, W - 12f * S, 70f * S, 14f * S, 0xFFFDE047.toInt(), true, Paint.Align.RIGHT)
        txt(canvas, "УБИЙСТВ " + kills, W - 12f * S, 90f * S, 11f * S, 0xFF94A3B8.toInt(), false, Paint.Align.RIGHT)

        // combo
        if (combo >= 5) {
            val pulse = 1f + 0.08f * sin(time * 10f)
            txt(canvas, "КОМБО x" + combo, W / 2f, 104f * S, 18f * S * pulse, 0xFFFDE047.toInt())
        }

        // xp bar
        paint.style = Paint.Style.FILL
        paint.color = 0xFF111827.toInt()
        canvas.drawRect(0f, H - 9f * S, W, H, paint)
        val xf = (xp.toFloat() / xpNeed(level)).coerceIn(0f, 1f)
        paint.color = 0xFF22D3EE.toInt()
        canvas.drawRect(0f, H - 9f * S, W * xf, H, paint)

        // banner
        if (bannerT > 0f) {
            val a = min(1f, bannerT)
            textPaint.alpha = (a * 255f).toInt().coerceIn(0, 255)
            val scale = 1f + max(0f, bannerT - 1.6f) * 0.3f
            txt(canvas, banner, W / 2f, H * 0.28f, 26f * S * scale, bannerColor)
            textPaint.alpha = 255
        }
    }

    private fun drawMenu(canvas: Canvas) {
        // decorative rotating shapes
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 2f * S
        paint.color = 0xFF22D3EE.toInt()
        paint.alpha = 40
        canvas.drawPath(polyPath(W * 0.16f, H * 0.30f, 60f * S, 3, time * 0.4f), paint)
        paint.color = 0xFFF472B6.toInt()
        canvas.drawPath(polyPath(W * 0.84f, H * 0.30f, 50f * S, 4, -time * 0.5f), paint)
        paint.alpha = 255

        // title with glow
        textPaint.textAlign = Paint.Align.CENTER
        textPaint.typeface = boldTf
        textPaint.textSize = 56f * S
        textPaint.color = 0xFF22D3EE.toInt()
        textPaint.alpha = 60
        canvas.drawText("ПУСТОТА", W / 2f, H * 0.30f + 3f * S, textPaint)
        textPaint.alpha = 255
        textPaint.color = 0xFFFFFFFF.toInt()
        canvas.drawText("ПУСТОТА", W / 2f, H * 0.30f, textPaint)
        textPaint.letterSpacing = 0.35f
        txt(canvas, "NEON SURVIVAL", W / 2f, H * 0.30f + 34f * S, 14f * S, 0xFF67E8F9.toInt())
        textPaint.letterSpacing = 0f

        if (bestScore > 0) {
            txt(canvas, "РЕКОРД · СЧЁТ " + bestScore + " · ВРЕМЯ " + formatTime(bestTime), W / 2f, H * 0.30f + 62f * S, 13f * S, 0xFF94A3B8.toInt(), false)
        }

        val bw = min(W * 0.62f, 260f * S)
        val bh = 62f * S
        btnPlay.set((W - bw) / 2f, H * 0.50f, (W + bw) / 2f, H * 0.50f + bh)
        roundBtn(canvas, btnPlay, "ИГРАТЬ", 0xFF22D3EE.toInt(), 22f * S)

        val bs = 22f * S
        btnMute.set(W - 12f * S - bs * 2f, 12f * S, W - 12f * S, 12f * S + bs * 2f)
        circleBtn(canvas, btnMute, 1)

        txt(canvas, "Веди пальцем — корабль летит за ним.", W / 2f, H * 0.50f + bh + 44f * S, 13f * S, 0xFF94A3B8.toInt(), false)
        txt(canvas, "Оружие стреляет само. Собирай осколки и выживай.", W / 2f, H * 0.50f + bh + 66f * S, 13f * S, 0xFF94A3B8.toInt(), false)
    }

    private fun drawPause(canvas: Canvas) {
        paint.style = Paint.Style.FILL
        paint.color = 0xFF000000.toInt()
        paint.alpha = 150
        canvas.drawRect(0f, 0f, W, H, paint)
        paint.alpha = 255
        txt(canvas, "ПАУЗА", W / 2f, H * 0.26f, 34f * S, 0xFFFFFFFF.toInt())
        val bw = min(W * 0.62f, 260f * S)
        val bh = 54f * S
        val gap = 14f * S
        var y = H * 0.34f
        btnResume.set((W - bw) / 2f, y, (W + bw) / 2f, y + bh)
        roundBtn(canvas, btnResume, "ПРОДОЛЖИТЬ", 0xFF22D3EE.toInt(), 18f * S)
        y += bh + gap
        btnRestartP.set((W - bw) / 2f, y, (W + bw) / 2f, y + bh)
        roundBtn(canvas, btnRestartP, "ЗАНОВО", 0xFFA78BFA.toInt(), 18f * S)
        y += bh + gap
        btnMenuP.set((W - bw) / 2f, y, (W + bw) / 2f, y + bh)
        roundBtn(canvas, btnMenuP, "В МЕНЮ", 0xFF94A3B8.toInt(), 18f * S)
    }

    private fun drawLevelUp(canvas: Canvas) {
        paint.style = Paint.Style.FILL
        paint.color = 0xFF000000.toInt()
        paint.alpha = 165
        canvas.drawRect(0f, 0f, W, H, paint)
        paint.alpha = 255
        txt(canvas, "УРОВЕНЬ ПОВЫШЕН!", W / 2f, H * 0.16f, 26f * S, 0xFF22D3EE.toInt())
        txt(canvas, "Выбери улучшение", W / 2f, H * 0.16f + 30f * S, 14f * S, 0xFF94A3B8.toInt(), false)

        val cardW = min(W * 0.86f, 400f * S)
        val cardH = 94f * S
        val gap = 12f * S
        val totalH = cardH * 3f + gap * 2f
        var y = (H - totalH) / 2f + 24f * S
        for (i in 0 until 3) {
            val r = RectF((W - cardW) / 2f, y, (W + cardW) / 2f, y + cardH)
            cardRects[i].set(r)
            val c = if (i < choices.size) choices[i] else Choice(Upgrades.HEAL, 0, 0)
            paint.style = Paint.Style.FILL
            paint.color = 0xF20B1026.toInt()
            canvas.drawRoundRect(r, 14f * S, 14f * S, paint)
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 2f * S
            paint.color = c.def.color
            canvas.drawRoundRect(r, 14f * S, 14f * S, paint)
            // stripe
            paint.style = Paint.Style.FILL
            paint.color = c.def.color
            canvas.drawRoundRect(RectF(r.left, r.top, r.left + 8f * S, r.bottom), 4f * S, 4f * S, paint)
            // icon
            val ix = r.left + 34f * S
            val iy = r.centerY()
            if (c.def.kind == 2) {
                paint.color = c.def.color
                canvas.drawRect(ix - 3f * S, iy - 10f * S, ix + 3f * S, iy + 10f * S, paint)
                canvas.drawRect(ix - 10f * S, iy - 3f * S, ix + 10f * S, iy + 3f * S, paint)
            } else if (c.def.kind == 0) {
                canvas.drawPath(polyPath(ix, iy, 13f * S, 3, -PI.toFloat() / 2f), paint)
            } else {
                canvas.drawCircle(ix, iy, 11f * S, paint)
            }
            val tx = r.left + 58f * S
            txt(canvas, c.def.name, tx, r.top + 26f * S, 17f * S, 0xFFFFFFFF.toInt(), true, Paint.Align.LEFT)
            val lvlText = if (c.fromLvl == 0) {
                if (c.def.kind == 0) "НОВОЕ ОРУЖИЕ" else "НОВАЯ ПАССИВКА"
            } else "УР. " + c.fromLvl + " → " + c.toLvl
            txt(canvas, lvlText, tx, r.top + 48f * S, 12f * S, c.def.color, true, Paint.Align.LEFT)
            txt(canvas, c.def.desc, tx, r.top + 70f * S, 12f * S, 0xFFCBD5E1.toInt(), false, Paint.Align.LEFT)
            y += cardH + gap
        }
    }

    private fun drawOver(canvas: Canvas) {
        paint.style = Paint.Style.FILL
        paint.color = 0xFF000000.toInt()
        paint.alpha = 175
        canvas.drawRect(0f, 0f, W, H, paint)
        paint.alpha = 255
        txt(canvas, "КОРАБЛЬ УНИЧТОЖЕН", W / 2f, H * 0.22f, 28f * S, 0xFFF87171.toInt())
        if (recordBeaten) {
            val pulse = 1f + 0.06f * sin(time * 6f)
            txt(canvas, "НОВЫЙ РЕКОРД!", W / 2f, H * 0.22f + 38f * S, 18f * S * pulse, 0xFFFDE047.toInt())
        }
        val sy = H * 0.34f
        txt(canvas, "ВРЕМЯ   " + formatTime(time), W / 2f, sy, 17f * S, 0xFFFFFFFF.toInt())
        txt(canvas, "УРОВЕНЬ   " + level, W / 2f, sy + 30f * S, 17f * S, 0xFFFFFFFF.toInt())
        txt(canvas, "УБИЙСТВ   " + kills, W / 2f, sy + 60f * S, 17f * S, 0xFFFFFFFF.toInt())
        txt(canvas, "СЧЁТ   " + score, W / 2f, sy + 90f * S, 20f * S, 0xFFFDE047.toInt())
        txt(canvas, "РЕКОРД: " + bestScore + " · " + formatTime(bestTime), W / 2f, sy + 122f * S, 13f * S, 0xFF94A3B8.toInt(), false)

        val bw = min(W * 0.62f, 260f * S)
        val bh = 56f * S
        var y = sy + 150f * S
        btnRetry.set((W - bw) / 2f, y, (W + bw) / 2f, y + bh)
        roundBtn(canvas, btnRetry, "ЕЩЁ РАЗ", 0xFF22D3EE.toInt(), 19f * S)
        y += bh + 14f * S
        btnMenuO.set((W - bw) / 2f, y, (W + bw) / 2f, y + bh)
        roundBtn(canvas, btnMenuO, "В МЕНЮ", 0xFF94A3B8.toInt(), 19f * S)
    }

    private fun drawJoystick(canvas: Canvas) {
        val r = 52f * S
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 2.5f * S
        paint.color = 0xFF22D3EE.toInt()
        paint.alpha = 110
        canvas.drawCircle(joyOX, joyOY, r, paint)
        paint.alpha = 255
        paint.style = Paint.Style.FILL
        paint.color = 0xFF22D3EE.toInt()
        paint.alpha = 150
        canvas.drawCircle(joyOX + joyDX * r, joyOY + joyDY * r, 22f * S, paint)
        paint.alpha = 255
    }

    private fun formatTime(t: Float): String {
        val s = t.toInt()
        return String.format("%02d:%02d", s / 60, s % 60)
    }

    private fun genStars() {
        for (i in 0 until 150) {
            val st = Star()
            st.nx = rnd.nextFloat()
            st.ny = rnd.nextFloat()
            st.layer = rnd.nextInt(3)
            st.size = 1f + rnd.nextFloat() * 1.6f
            st.phase = rnd.nextFloat() * 6.28f
            stars.add(st)
        }
    }
}
* 1.6f
            st.phase = rnd.nextFloat() * 6.28f
            stars.add(st)
        }
    }
}
