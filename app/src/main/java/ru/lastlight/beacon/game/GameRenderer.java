package ru.lastlight.beacon.game;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.DashPathEffect;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Random;

/** Canvas presentation layer. All gameplay decisions remain in GameEngine. */
final class GameRenderer {
    private static final int INK = Color.rgb(7, 23, 28);
    private static final int DEEP = Color.rgb(10, 34, 40);
    private static final int SEA = Color.rgb(18, 58, 64);
    private static final int SEA_LIGHT = Color.rgb(44, 105, 107);
    private static final int PAPER = Color.rgb(244, 230, 196);
    private static final int MUTED = Color.rgb(143, 169, 164);
    private static final int AMBER = Color.rgb(255, 200, 102);
    private static final int TEAL = Color.rgb(91, 212, 199);
    private static final int CORAL = Color.rgb(255, 107, 95);
    private static final int GREEN = Color.rgb(158, 214, 128);

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path path = new Path();
    private final Random random = new Random(91274);
    private final List<Particle> particles = new ArrayList<>();
    private final List<Ring> rings = new ArrayList<>();
    private final List<FloatText> floaters = new ArrayList<>();
    private final LinearGradient background = new LinearGradient(0, 0, 0, GameEngine.HEIGHT,
            new int[]{Color.rgb(5, 18, 25), DEEP, Color.rgb(10, 42, 45)}, null, Shader.TileMode.CLAMP);
    private final DashPathEffect dash = new DashPathEffect(new float[]{8, 14}, 0);

    private float shake;
    private float flash;
    private int flashColor = PAPER;

    private static final class Particle {
        float x, y, vx, vy, life, maxLife, size;
        int color;
        boolean streak;
    }

    private static final class Ring {
        float x, y, radius, target, life, maxLife, width;
        int color;
    }

    private static final class FloatText {
        float x, y, life, maxLife, size;
        String text;
        int color;
    }

    void update(float dt, GameEngine game) {
        float step = Math.min(dt, 0.05f);
        shake = Math.max(0f, shake - step * 30f);
        flash = Math.max(0f, flash - step * 2.5f);
        Iterator<Particle> particleIterator = particles.iterator();
        while (particleIterator.hasNext()) {
            Particle p = particleIterator.next();
            p.life -= step;
            if (p.life <= 0f) {
                particleIterator.remove();
                continue;
            }
            p.x += p.vx * step;
            p.y += p.vy * step;
            p.vx *= 0.97f;
            p.vy *= 0.97f;
        }
        Iterator<Ring> ringIterator = rings.iterator();
        while (ringIterator.hasNext()) {
            Ring r = ringIterator.next();
            r.life -= step;
            if (r.life <= 0f) ringIterator.remove();
        }
        Iterator<FloatText> textIterator = floaters.iterator();
        while (textIterator.hasNext()) {
            FloatText t = textIterator.next();
            t.life -= step;
            t.y -= step * 34f;
            if (t.life <= 0f) textIterator.remove();
        }
        if (game.state == RunState.RUNNING && game.beamActive && random.nextFloat() < 0.45f) {
            float distance = 80f + random.nextFloat() * game.beamRange();
            float angle = game.aimAngle + (random.nextFloat() - 0.5f) * game.beamHalfAngle() * 1.5f;
            spawnParticle(GameEngine.CENTER_X + (float) Math.cos(angle) * distance,
                    GameEngine.CENTER_Y + (float) Math.sin(angle) * distance,
                    (random.nextFloat() - 0.5f) * 20f, (random.nextFloat() - 0.5f) * 20f,
                    0.35f, 2f + random.nextFloat() * 2f, AMBER, false);
        }
    }

    void handleEvent(GameEvent event) {
        switch (event.type) {
            case ENEMY_DEATH:
                int count = Math.min(30, 8 + (int) (event.value * 4f));
                for (int i = 0; i < count; i++) {
                    float a = random.nextFloat() * 6.283f;
                    float speed = 45f + random.nextFloat() * 170f * event.value;
                    spawnParticle(event.x, event.y, (float) Math.cos(a) * speed,
                            (float) Math.sin(a) * speed, 0.35f + random.nextFloat() * 0.55f,
                            2f + random.nextFloat() * 5f, i % 3 == 0 ? AMBER : CORAL, i % 2 == 0);
                }
                addRing(event.x, event.y, 8f, 35f + event.value * 8f, 0.35f, CORAL, 3f);
                if (event.value > 5f) {
                    shake = 22f;
                    flash = 0.65f;
                    flashColor = CORAL;
                }
                break;
            case ENEMY_HIT:
                if (event.value >= 2f || random.nextFloat() < 0.35f) {
                    for (int i = 0; i < (int) Math.min(5f, event.value); i++) {
                        spawnParticle(event.x, event.y, (random.nextFloat() - 0.5f) * 90f,
                                (random.nextFloat() - 0.5f) * 90f, 0.20f, 3f,
                                event.value == 2f ? TEAL : PAPER, true);
                    }
                }
                break;
            case SHOT:
                for (int i = 0; i < 5; i++) {
                    float a = event.value + (random.nextFloat() - 0.5f) * 0.35f;
                    spawnParticle(GameEngine.CENTER_X + (float) Math.cos(a) * 62f,
                            GameEngine.CENTER_Y + (float) Math.sin(a) * 62f,
                            (float) Math.cos(a) * 130f, (float) Math.sin(a) * 130f,
                            0.18f, 3f, AMBER, true);
                }
                break;
            case ORBITAL_SHOT:
                addRing(event.x, event.y, 3f, 18f, 0.22f, TEAL, 2f);
                break;
            case SHIELD_HIT:
                shake = Math.max(shake, 5f);
                addRing(GameEngine.CENTER_X, GameEngine.CENTER_Y, 72f, 105f, 0.35f, TEAL, 5f);
                break;
            case HULL_HIT:
                shake = Math.max(shake, 13f);
                flash = Math.max(flash, 0.38f);
                flashColor = CORAL;
                addFloater(GameEngine.CENTER_X, GameEngine.CENTER_Y - 95f,
                        "−" + Math.round(event.value), CORAL, 34f);
                break;
            case PULSE:
                shake = 18f;
                flash = 0.55f;
                flashColor = AMBER;
                addRing(GameEngine.CENTER_X, GameEngine.CENTER_Y, 35f, event.value, 0.65f, AMBER, 9f);
                addRing(GameEngine.CENTER_X, GameEngine.CENTER_Y, 20f, event.value * 0.75f, 0.48f, PAPER, 3f);
                break;
            case REVIVE:
                shake = 24f;
                flash = 1f;
                flashColor = PAPER;
                addRing(GameEngine.CENTER_X, GameEngine.CENTER_Y, 30f, 430f, 1.1f, TEAL, 12f);
                addFloater(GameEngine.CENTER_X, GameEngine.CENTER_Y - 130f, "ПОСЛЕДНЯЯ ИСКРА", AMBER, 30f);
                break;
            case HAZARD_DEATH:
                addRing(event.x, event.y, 5f, 32f, 0.3f, TEAL, 3f);
                break;
            case SPLIT:
                addRing(event.x, event.y, 12f, 55f, 0.35f, GREEN, 3f);
                break;
            case GAME_OVER:
                shake = 25f;
                flash = 0.8f;
                flashColor = CORAL;
                break;
            case VICTORY:
                flash = 0.8f;
                flashColor = AMBER;
                for (int i = 0; i < 70; i++) {
                    float a = random.nextFloat() * 6.283f;
                    float speed = 60f + random.nextFloat() * 240f;
                    spawnParticle(GameEngine.CENTER_X, GameEngine.CENTER_Y,
                            (float) Math.cos(a) * speed, (float) Math.sin(a) * speed,
                            1f + random.nextFloat(), 3f + random.nextFloat() * 5f,
                            i % 2 == 0 ? AMBER : TEAL, true);
                }
                break;
            default:
                break;
        }
    }

    private void spawnParticle(float x, float y, float vx, float vy, float life, float size, int color, boolean streak) {
        if (particles.size() > 420) particles.remove(0);
        Particle p = new Particle();
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.life = life;
        p.maxLife = life;
        p.size = size;
        p.color = color;
        p.streak = streak;
        particles.add(p);
    }

    private void addRing(float x, float y, float radius, float target, float life, int color, float width) {
        Ring r = new Ring();
        r.x = x;
        r.y = y;
        r.radius = radius;
        r.target = target;
        r.life = life;
        r.maxLife = life;
        r.color = color;
        r.width = width;
        rings.add(r);
    }

    private void addFloater(float x, float y, String text, int color, float size) {
        FloatText t = new FloatText();
        t.x = x;
        t.y = y;
        t.text = text;
        t.color = color;
        t.size = size;
        t.life = 1.1f;
        t.maxLife = 1.1f;
        floaters.add(t);
    }

    void draw(Canvas canvas, GameEngine game, boolean helpVisible, boolean muted,
              RecordStore.Stats records, boolean newRecord) {
        if (game.state == RunState.MENU) {
            drawMenu(canvas, game, muted, records);
        } else {
            drawBackground(canvas, game.visualTime);
            drawArena(canvas, game.visualTime);
            canvas.save();
            if (shake > 0f) canvas.translate((random.nextFloat() - 0.5f) * shake,
                    (random.nextFloat() - 0.5f) * shake);
            if (game.beamActive) {
                drawBeam(canvas, GameEngine.CENTER_X, GameEngine.CENTER_Y, game.aimAngle,
                        game.beamRange(), game.beamHalfAngle(), 1f, game.visualTime);
            }
            drawTethers(canvas, game);
            for (Hazard hazard : game.hazards) drawHazard(canvas, hazard);
            for (Shot shot : game.shots) drawShot(canvas, shot);
            for (Enemy enemy : game.enemies) drawEnemy(canvas, enemy, game.visualTime);
            drawLighthouse(canvas, game, game.aimAngle, false);
            drawEffects(canvas);
            canvas.restore();
            if (game.state == RunState.RUNNING) drawAimReticle(canvas, game);
            drawHud(canvas, game, muted);
            drawDamageVignette(canvas, game.damageFlash);
            switch (game.state) {
                case DRAFT: drawDraft(canvas, game); break;
                case PAUSED: drawPause(canvas, game, muted); break;
                case GAME_OVER: drawEnd(canvas, game, records, newRecord, false); break;
                case VICTORY: drawEnd(canvas, game, records, newRecord, true); break;
                default: break;
            }
        }
        if (flash > 0f) {
            paint.setShader(null);
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(withAlpha(flashColor, (int) (flash * 45f)));
            canvas.drawRect(0, 0, GameEngine.WIDTH, GameEngine.HEIGHT, paint);
        }
        if (helpVisible) drawHelp(canvas);
    }

    private void drawBackground(Canvas canvas, float time) {
        paint.setShader(background);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(Color.WHITE);
        canvas.drawRect(0, 0, GameEngine.WIDTH, GameEngine.HEIGHT, paint);
        paint.setShader(null);

        // Chart currents: imperfect lines rather than a generic neon grid.
        for (int row = 0; row < 8; row++) {
            path.reset();
            float baseY = 210f + row * 225f;
            path.moveTo(-30f, baseY);
            for (int i = 0; i <= 24; i++) {
                float x = -30f + i * 48f;
                float y = baseY + (float) Math.sin(i * 0.72f + row * 1.7f + time * 0.08f) * 18f;
                path.lineTo(x, y);
            }
            strokePath(canvas, withAlpha(SEA_LIGHT, 28), 2f);
        }
        for (int i = 0; i < 34; i++) {
            float speed = 210f + (i % 7) * 23f;
            float x = ((i * 197.3f + time * 31f) % 1190f) - 55f;
            float y = ((i * 331.7f + time * speed) % 2020f) - 50f;
            line(canvas, x, y, x - 13f, y + 42f, withAlpha(MUTED, 24 + i % 4 * 7), 2f);
        }
        float lightning = time % 13f;
        if (lightning < 0.11f) {
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(withAlpha(PAPER, (int) ((0.11f - lightning) * 90f)));
            canvas.drawRect(0, 0, GameEngine.WIDTH, GameEngine.HEIGHT, paint);
        }
    }

    private void drawArena(Canvas canvas, float time) {
        float cx = GameEngine.CENTER_X;
        float cy = GameEngine.CENTER_Y;
        for (int i = 0; i < 4; i++) {
            float radius = 145f + i * 122f;
            paint.setPathEffect(i == 2 ? dash : null);
            circle(canvas, cx, cy, radius, withAlpha(SEA_LIGHT, i == 2 ? 75 : 38), 2f, Paint.Style.STROKE);
        }
        paint.setPathEffect(null);
        for (int i = 0; i < 16; i++) {
            float a = i * 6.283f / 16f + 0.02f * (float) Math.sin(time * 0.1f);
            float inner = i % 4 == 0 ? 105f : 390f;
            float outer = i % 4 == 0 ? 515f : 420f;
            line(canvas, cx + (float) Math.cos(a) * inner, cy + (float) Math.sin(a) * inner,
                    cx + (float) Math.cos(a) * outer, cy + (float) Math.sin(a) * outer,
                    withAlpha(SEA_LIGHT, i % 4 == 0 ? 48 : 25), i % 4 == 0 ? 2f : 1f);
        }
        for (int i = 0; i < 60; i++) {
            float a = i * 6.283f / 60f;
            float r1 = GameEngine.ARENA_RADIUS + (i % 5 == 0 ? -12f : -5f);
            float r2 = GameEngine.ARENA_RADIUS + 4f;
            line(canvas, cx + (float) Math.cos(a) * r1, cy + (float) Math.sin(a) * r1,
                    cx + (float) Math.cos(a) * r2, cy + (float) Math.sin(a) * r2,
                    withAlpha(PAPER, i % 5 == 0 ? 85 : 35), 2f);
        }
        text(canvas, "N", cx, cy - 448f, 20f, withAlpha(PAPER, 100), Paint.Align.CENTER, Typeface.MONOSPACE);
        text(canvas, "ЧАСТЬ 07  //  СЕКТОР ТИШИНЫ", cx, cy + 458f, 16f,
                withAlpha(MUTED, 85), Paint.Align.CENTER, Typeface.MONOSPACE);
    }

    private void drawBeam(Canvas canvas, float cx, float cy, float angle, float range,
                          float halfAngle, float strength, float time) {
        float outer = halfAngle * 1.42f;
        RadialGradient gradient = new RadialGradient(cx, cy, range,
                new int[]{withAlpha(AMBER, (int) (68 * strength)), withAlpha(AMBER, (int) (30 * strength)),
                        withAlpha(AMBER, 0)}, new float[]{0f, 0.72f, 1f}, Shader.TileMode.CLAMP);
        paint.setShader(gradient);
        paint.setStyle(Paint.Style.FILL);
        path.reset();
        path.moveTo(cx, cy);
        path.lineTo(cx + (float) Math.cos(angle - outer) * range,
                cy + (float) Math.sin(angle - outer) * range);
        path.lineTo(cx + (float) Math.cos(angle + outer) * range,
                cy + (float) Math.sin(angle + outer) * range);
        path.close();
        canvas.drawPath(path, paint);
        paint.setShader(null);

        path.reset();
        path.moveTo(cx, cy);
        path.lineTo(cx + (float) Math.cos(angle - halfAngle) * range,
                cy + (float) Math.sin(angle - halfAngle) * range);
        path.lineTo(cx + (float) Math.cos(angle + halfAngle) * range,
                cy + (float) Math.sin(angle + halfAngle) * range);
        path.close();
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(withAlpha(AMBER, (int) (28 * strength)));
        canvas.drawPath(path, paint);
        for (int i = -1; i <= 1; i++) {
            float a = angle + i * halfAngle * 0.62f;
            line(canvas, cx + (float) Math.cos(a) * 55f, cy + (float) Math.sin(a) * 55f,
                    cx + (float) Math.cos(a) * range * (0.94f + 0.03f * (float) Math.sin(time * 9f + i)),
                    cy + (float) Math.sin(a) * range * (0.94f + 0.03f * (float) Math.sin(time * 9f + i)),
                    withAlpha(PAPER, (int) ((i == 0 ? 115 : 55) * strength)), i == 0 ? 3f : 2f);
        }
        for (int i = 0; i < 14; i++) {
            float d = 90f + ((i * 83f + time * 45f) % Math.max(100f, range - 90f));
            float a = angle + (float) Math.sin(i * 12.7f + time * 1.7f) * halfAngle * 0.85f;
            circle(canvas, cx + (float) Math.cos(a) * d, cy + (float) Math.sin(a) * d,
                    1.5f + i % 3, withAlpha(PAPER, 45 + i % 4 * 15), 1f, Paint.Style.FILL);
        }
    }

    private void drawTethers(Canvas canvas, GameEngine game) {
        for (Enemy e : game.enemies) {
            if (e.type == EnemyType.LEECH && e.latched && !e.dead) {
                line(canvas, e.x, e.y, GameEngine.CENTER_X, GameEngine.CENTER_Y,
                        withAlpha(GREEN, 115), 4f);
                float mx = (e.x + GameEngine.CENTER_X) * 0.5f;
                float my = (e.y + GameEngine.CENTER_Y) * 0.5f;
                circle(canvas, mx, my, 5f + (float) Math.sin(e.age * 8f) * 2f,
                        withAlpha(GREEN, 150), 1f, Paint.Style.FILL);
            }
        }
    }

    private void drawLighthouse(Canvas canvas, GameEngine game, float angle, boolean demo) {
        float cx = GameEngine.CENTER_X;
        float cy = GameEngine.CENTER_Y;
        float shieldRatio = demo ? 1f : game.shieldPower == 0 ? 0f : game.shield / Math.max(1f, game.shieldMax());
        float hullRatio = demo ? 1f : game.hull / Math.max(1f, game.maxHull);
        if (shieldRatio > 0f) {
            float radius = 73f + game.shieldPower * 3f;
            circle(canvas, cx, cy, radius, withAlpha(TEAL, 28), 9f, Paint.Style.STROKE);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(5f);
            paint.setStrokeCap(Paint.Cap.ROUND);
            paint.setColor(withAlpha(TEAL, 190));
            canvas.drawArc(new RectF(cx - radius, cy - radius, cx + radius, cy + radius),
                    -90f, 360f * shieldRatio, false, paint);
        }
        float hullRadius = 61f;
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(7f);
        paint.setStrokeCap(Paint.Cap.BUTT);
        paint.setColor(withAlpha(INK, 180));
        canvas.drawArc(new RectF(cx - hullRadius, cy - hullRadius, cx + hullRadius, cy + hullRadius), 0, 360, false, paint);
        paint.setColor(hullRatio > 0.35f ? withAlpha(PAPER, 210) : CORAL);
        canvas.drawArc(new RectF(cx - hullRadius, cy - hullRadius, cx + hullRadius, cy + hullRadius),
                -90f, 360f * hullRatio, false, paint);

        canvas.save();
        canvas.translate(cx, cy);
        path.reset();
        for (int i = 0; i < 8; i++) {
            float a = i * 6.283f / 8f + 3.141f / 8f;
            float x = (float) Math.cos(a) * 49f;
            float y = (float) Math.sin(a) * 49f;
            if (i == 0) path.moveTo(x, y); else path.lineTo(x, y);
        }
        path.close();
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(Color.rgb(20, 55, 59));
        canvas.drawPath(path, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(3f);
        paint.setColor(withAlpha(PAPER, 180));
        canvas.drawPath(path, paint);
        for (int i = 0; i < 4; i++) {
            float a = i * 3.141f / 2f + 3.141f / 4f;
            circle(canvas, (float) Math.cos(a) * 37f, (float) Math.sin(a) * 37f, 3f,
                    withAlpha(AMBER, 170), 1f, Paint.Style.FILL);
        }
        canvas.rotate((float) Math.toDegrees(angle) + 90f);
        path.reset();
        path.moveTo(0, -34f);
        path.lineTo(12f, 16f);
        path.lineTo(0, 26f);
        path.lineTo(-12f, 16f);
        path.close();
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(withAlpha(AMBER, 210));
        canvas.drawPath(path, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setColor(PAPER);
        paint.setStrokeWidth(2f);
        canvas.drawPath(path, paint);
        canvas.restore();

        RadialGradient lamp = new RadialGradient(cx, cy, 34f,
                new int[]{withAlpha(PAPER, 255), withAlpha(AMBER, 190), withAlpha(AMBER, 0)},
                null, Shader.TileMode.CLAMP);
        paint.setShader(lamp);
        paint.setStyle(Paint.Style.FILL);
        canvas.drawCircle(cx, cy, 34f, paint);
        paint.setShader(null);
        circle(canvas, cx, cy, 10f, PAPER, 1f, Paint.Style.FILL);
        if (game.invulnerableTimer > 0f && !demo) {
            circle(canvas, cx, cy, 88f + (float) Math.sin(game.visualTime * 12f) * 5f,
                    withAlpha(PAPER, 180), 4f, Paint.Style.STROKE);
        }
    }

    private void drawEnemy(Canvas canvas, Enemy e, float time) {
        if (e.dead) return;
        float angle = (float) Math.atan2(GameEngine.CENTER_Y - e.y, GameEngine.CENTER_X - e.x);
        int edge = e.marked > 0.15f ? AMBER : e.type == EnemyType.LEECH ? GREEN : CORAL;
        int fill = e.hitFlash > 0f ? PAPER : Color.rgb(35, 35, 42);
        canvas.save();
        canvas.translate(e.x, e.y);
        canvas.rotate((float) Math.toDegrees(angle) + 90f);
        float r = e.radius;
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setStrokeJoin(Paint.Join.ROUND);
        switch (e.type) {
            case DRIFTER:
                path.reset();
                path.moveTo(0, -r);
                path.cubicTo(r * 0.9f, -r * 0.55f, r * 0.85f, r * 0.35f, 0, r * 0.55f);
                path.cubicTo(-r * 0.85f, r * 0.35f, -r * 0.9f, -r * 0.55f, 0, -r);
                fillAndStroke(canvas, fill, edge, 3f);
                for (int i = -1; i <= 1; i++) {
                    float sway = (float) Math.sin(time * 5f + e.phase + i) * 5f;
                    line(canvas, i * r * 0.42f, r * 0.35f, i * r * 0.42f + sway, r * 1.25f,
                            withAlpha(edge, 190), 3f);
                }
                circle(canvas, 0, -r * 0.15f, r * 0.18f, withAlpha(edge, 220), 1f, Paint.Style.FILL);
                break;
            case SKITTER:
                path.reset();
                path.moveTo(0, -r * 1.15f);
                path.lineTo(r * 0.72f, r * 0.65f);
                path.lineTo(0, r * 0.35f);
                path.lineTo(-r * 0.72f, r * 0.65f);
                path.close();
                fillAndStroke(canvas, fill, edge, 3f);
                for (int side = -1; side <= 1; side += 2) {
                    for (int i = 0; i < 3; i++) {
                        float y = -r * 0.35f + i * r * 0.42f;
                        float kick = (float) Math.sin(time * 12f + i * 2f + e.phase) * 4f;
                        line(canvas, side * r * 0.45f, y, side * r * 1.15f, y + r * 0.35f + kick,
                                withAlpha(edge, 190), 2.5f);
                    }
                }
                break;
            case BRUTE:
                path.reset();
                for (int i = 0; i < 6; i++) {
                    float a = i * 6.283f / 6f;
                    float x = (float) Math.cos(a) * r;
                    float y = (float) Math.sin(a) * r;
                    if (i == 0) path.moveTo(x, y); else path.lineTo(x, y);
                }
                path.close();
                fillAndStroke(canvas, fill, edge, 4f);
                path.reset();
                path.moveTo(-r * 0.72f, -r * 0.25f);
                path.lineTo(0, -r * 0.75f);
                path.lineTo(r * 0.72f, -r * 0.25f);
                path.lineTo(r * 0.52f, r * 0.45f);
                path.lineTo(-r * 0.52f, r * 0.45f);
                path.close();
                paint.setStyle(Paint.Style.STROKE);
                paint.setStrokeWidth(5f);
                paint.setColor(withAlpha(PAPER, e.marked > 0.4f ? 80 : 150));
                canvas.drawPath(path, paint);
                circle(canvas, 0, 0, r * 0.20f, withAlpha(edge, 220), 1f, Paint.Style.FILL);
                break;
            case LEECH:
                for (int i = 0; i < 6; i++) {
                    float a = i * 6.283f / 6f + time * 0.7f;
                    line(canvas, (float) Math.cos(a) * r * 0.65f, (float) Math.sin(a) * r * 0.65f,
                            (float) Math.cos(a) * r * 1.35f, (float) Math.sin(a) * r * 1.35f,
                            withAlpha(edge, 180), 3f);
                }
                circle(canvas, 0, 0, r * 0.78f, fill, 4f, Paint.Style.FILL);
                circle(canvas, 0, 0, r * 0.78f, edge, 3f, Paint.Style.STROKE);
                circle(canvas, 0, 0, r * 0.34f + (float) Math.sin(time * 6f + e.phase) * 2f,
                        withAlpha(edge, 220), 1f, Paint.Style.FILL);
                circle(canvas, 0, 0, r * 0.15f, INK, 1f, Paint.Style.FILL);
                break;
            case SPLITTER:
                for (int i = 0; i < 3; i++) {
                    float a = i * 6.283f / 3f + e.phase;
                    float x = (float) Math.cos(a) * r * 0.42f;
                    float y = (float) Math.sin(a) * r * 0.42f;
                    circle(canvas, x, y, r * 0.58f, fill, 1f, Paint.Style.FILL);
                    circle(canvas, x, y, r * 0.58f, edge, 3f, Paint.Style.STROKE);
                    circle(canvas, x, y, r * 0.15f, withAlpha(edge, 200), 1f, Paint.Style.FILL);
                }
                break;
            case BOSS:
                drawBoss(canvas, e, time, fill, edge);
                break;
        }
        canvas.restore();
        if (e.type != EnemyType.BOSS && (e.hp < e.maxHp || e.marked > 0.1f)) {
            float width = Math.max(34f, e.radius * 1.8f);
            float y = e.y - e.radius - 18f;
            roundRect(canvas, new RectF(e.x - width / 2f, y, e.x + width / 2f, y + 6f), 3f,
                    withAlpha(INK, 210), null, 0f);
            roundRect(canvas, new RectF(e.x - width / 2f, y,
                    e.x - width / 2f + width * Math.max(0f, e.hp / e.maxHp), y + 6f), 3f,
                    e.marked > 0.15f ? AMBER : CORAL, null, 0f);
        }
    }

    private void drawBoss(Canvas canvas, Enemy e, float time, int fill, int edge) {
        float r = e.radius;
        for (int i = 0; i < 10; i++) {
            float a = i * 6.283f / 10f + time * (e.hp < e.maxHp * 0.5f ? 0.35f : 0.15f);
            float inner = r * 0.75f;
            float outer = r * (1.25f + 0.12f * (float) Math.sin(time * 3f + i));
            line(canvas, (float) Math.cos(a) * inner, (float) Math.sin(a) * inner,
                    (float) Math.cos(a + 0.18f) * outer, (float) Math.sin(a + 0.18f) * outer,
                    withAlpha(edge, 150), 6f);
        }
        circle(canvas, 0, 0, r, fill, 1f, Paint.Style.FILL);
        circle(canvas, 0, 0, r, edge, 5f, Paint.Style.STROKE);
        circle(canvas, 0, 0, r * 0.78f, withAlpha(PAPER, 80), 2f, Paint.Style.STROKE);
        path.reset();
        path.moveTo(-r * 0.72f, 0);
        path.quadTo(0, -r * 0.62f, r * 0.72f, 0);
        path.quadTo(0, r * 0.62f, -r * 0.72f, 0);
        path.close();
        fillAndStroke(canvas, withAlpha(PAPER, 230), edge, 3f);
        circle(canvas, 0, 0, r * 0.28f, withAlpha(edge, 255), 1f, Paint.Style.FILL);
        circle(canvas, 0, 0, r * 0.12f, INK, 1f, Paint.Style.FILL);
        circle(canvas, -r * 0.07f, -r * 0.08f, r * 0.045f, PAPER, 1f, Paint.Style.FILL);
    }

    private void drawHazard(Canvas canvas, Hazard h) {
        if (h.dead) return;
        float length = 0.09f;
        line(canvas, h.x - h.vx * length, h.y - h.vy * length, h.x, h.y,
                withAlpha(CORAL, 70), 8f);
        circle(canvas, h.x, h.y, h.radius + 5f, withAlpha(CORAL, 45), 2f, Paint.Style.FILL);
        circle(canvas, h.x, h.y, h.radius, Color.rgb(32, 24, 35), 3f, Paint.Style.FILL);
        circle(canvas, h.x, h.y, h.radius, CORAL, 3f, Paint.Style.STROKE);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(3f);
        paint.setColor(withAlpha(PAPER, 170));
        canvas.drawArc(new RectF(h.x - h.radius * 0.65f, h.y - h.radius * 0.65f,
                h.x + h.radius * 0.65f, h.y + h.radius * 0.65f), h.age * 90f, 210f, false, paint);
        circle(canvas, h.x, h.y, 5f, withAlpha(CORAL, 220), 1f, Paint.Style.FILL);
    }

    private void drawShot(Canvas canvas, Shot s) {
        if (s.dead) return;
        int color = s.orbital ? TEAL : AMBER;
        line(canvas, s.x - s.vx * 0.035f, s.y - s.vy * 0.035f, s.x, s.y,
                withAlpha(color, 90), s.orbital ? 4f : 6f);
        line(canvas, s.x - s.vx * 0.018f, s.y - s.vy * 0.018f, s.x, s.y,
                withAlpha(PAPER, 220), 2f);
        circle(canvas, s.x, s.y, s.radius * 0.65f, color, 1f, Paint.Style.FILL);
    }

    private void drawEffects(Canvas canvas) {
        for (Ring r : rings) {
            float progress = 1f - r.life / r.maxLife;
            float radius = r.radius + (r.target - r.radius) * progress;
            circle(canvas, r.x, r.y, radius, withAlpha(r.color, (int) ((1f - progress) * 200f)),
                    r.width * (1f - progress * 0.5f), Paint.Style.STROKE);
        }
        for (Particle p : particles) {
            float alpha = Math.max(0f, p.life / p.maxLife);
            if (p.streak) {
                line(canvas, p.x - p.vx * 0.035f, p.y - p.vy * 0.035f, p.x, p.y,
                        withAlpha(p.color, (int) (alpha * 220f)), Math.max(1f, p.size * alpha));
            } else {
                circle(canvas, p.x, p.y, Math.max(0.5f, p.size * alpha),
                        withAlpha(p.color, (int) (alpha * 220f)), 1f, Paint.Style.FILL);
            }
        }
        for (FloatText t : floaters) {
            text(canvas, t.text, t.x, t.y, t.size,
                    withAlpha(t.color, (int) (255f * Math.min(1f, t.life * 2f))),
                    Paint.Align.CENTER, Typeface.DEFAULT_BOLD);
        }
    }

    private void drawAimReticle(Canvas canvas, GameEngine game) {
        float distance = Math.min(game.beamRange() * 0.88f, 440f);
        float x = GameEngine.CENTER_X + (float) Math.cos(game.aimAngle) * distance;
        float y = GameEngine.CENTER_Y + (float) Math.sin(game.aimAngle) * distance;
        int color = game.aimLock ? TEAL : withAlpha(PAPER, 130);
        float radius = game.aimLock ? 18f : 13f;
        circle(canvas, x, y, radius, color, 2f, Paint.Style.STROKE);
        line(canvas, x - radius - 8f, y, x - radius + 2f, y, color, 2f);
        line(canvas, x + radius - 2f, y, x + radius + 8f, y, color, 2f);
        line(canvas, x, y - radius - 8f, x, y - radius + 2f, color, 2f);
        line(canvas, x, y + radius - 2f, x, y + radius + 8f, color, 2f);
        if (game.aimLock) text(canvas, "ЗАХВАТ", x, y - 30f, 15f, TEAL,
                Paint.Align.CENTER, Typeface.MONOSPACE);
    }

    private void drawHud(Canvas canvas, GameEngine game, boolean muted) {
        drawIconButton(canvas, Ui.MUTE, muted ? "ТИХО" : "ЗВУК", false);
        drawIconButton(canvas, Ui.PAUSE, "ПАУЗА", false);
        text(canvas, game.endless ? "БЕСКОНЕЧНОСТЬ" : "ВОЛНА " + game.wave + " / " + GameEngine.CAMPAIGN_WAVES,
                138f, 68f, 20f, PAPER, Paint.Align.LEFT, Typeface.DEFAULT_BOLD);
        text(canvas, game.storm.title, 138f, 100f, 17f, AMBER, Paint.Align.LEFT, Typeface.MONOSPACE);
        text(canvas, "ОЧКИ", 540f, 55f, 15f, MUTED, Paint.Align.CENTER, Typeface.MONOSPACE);
        text(canvas, String.format(Locale.getDefault(), "%,d", game.score), 540f, 103f, 38f,
                PAPER, Paint.Align.CENTER, Typeface.DEFAULT_BOLD);

        text(canvas, "ПРОЧНОСТЬ", 52f, 154f, 15f, MUTED, Paint.Align.LEFT, Typeface.MONOSPACE);
        text(canvas, Math.ceil(game.hull) + " / " + Math.round(game.maxHull), 488f, 154f, 16f,
                game.hull / game.maxHull < 0.3f ? CORAL : PAPER, Paint.Align.RIGHT, Typeface.MONOSPACE);
        bar(canvas, new RectF(52, 168, 488, 184), game.hull / game.maxHull,
                game.hull / game.maxHull < 0.3f ? CORAL : PAPER);
        text(canvas, "УГРОЗ", 1028f, 154f, 15f, MUTED, Paint.Align.RIGHT, Typeface.MONOSPACE);
        text(canvas, String.valueOf(game.threatsRemaining()), 1028f, 190f, 25f, CORAL,
                Paint.Align.RIGHT, Typeface.DEFAULT_BOLD);
        if (game.combo > 1) {
            float scale = 1f + Math.min(0.25f, game.comboTimer * 0.03f);
            canvas.save();
            canvas.translate(540f, 225f);
            canvas.scale(scale, scale);
            text(canvas, "КОМБО " + game.combo + "  ×" + String.format(Locale.ROOT, "%.1f", game.comboMultiplier()),
                    0, 0, 25f, AMBER, Paint.Align.CENTER, Typeface.DEFAULT_BOLD);
            canvas.restore();
        }

        if (game.waveIntro > 0f && game.state == RunState.RUNNING) {
            float alpha = Math.min(1f, game.waveIntro * 1.5f);
            roundRect(canvas, new RectF(150, 270, 930, 420), 22f,
                    withAlpha(INK, (int) (225 * alpha)), withAlpha(AMBER, (int) (120 * alpha)), 2f);
            text(canvas, game.isBossWave() ? " ПОЯВИЛСЯ ГЛАЗ ШТОРМА " : "ВОЛНА " + game.wave,
                    540f, 322f, 24f, withAlpha(AMBER, (int) (255 * alpha)),
                    Paint.Align.CENTER, Typeface.MONOSPACE);
            text(canvas, game.storm.title, 540f, 366f, 36f, withAlpha(PAPER, (int) (255 * alpha)),
                    Paint.Align.CENTER, Typeface.DEFAULT_BOLD);
            text(canvas, game.storm.description, 540f, 402f, 19f, withAlpha(MUTED, (int) (255 * alpha)),
                    Paint.Align.CENTER, Typeface.DEFAULT);
        }

        // Charge reservoir and the pulse reserve marker.
        text(canvas, "ОБЩИЙ ЗАРЯД", 52f, 1300f, 17f, MUTED, Paint.Align.LEFT, Typeface.MONOSPACE);
        text(canvas, Math.floor(game.charge) + " / " + Math.round(game.maxCharge), 1028f, 1300f, 18f,
                game.charge < game.pulseCost() ? CORAL : AMBER, Paint.Align.RIGHT, Typeface.MONOSPACE);
        bar(canvas, new RectF(52, 1318, 1028, 1352), game.charge / game.maxCharge, AMBER);
        float markerX = 52f + 976f * game.pulseCost() / game.maxCharge;
        line(canvas, markerX, 1312f, markerX, 1358f, withAlpha(PAPER, 190), 3f);
        text(canvas, "ДЕРЖИТЕ — ЛУЧ   •   ОТПУСТИТЕ — ЗАРЯД", 52f, 1400f, 20f,
                PAPER, Paint.Align.LEFT, Typeface.DEFAULT_BOLD);
        text(canvas, "Гарпуны стреляют автоматически по курсу", 52f, 1432f, 17f,
                MUTED, Paint.Align.LEFT, Typeface.DEFAULT);
        text(canvas, "Свободных фаз: " + game.reservePower, 52f, 1480f, 18f,
                game.reservePower > 0 ? TEAL : MUTED, Paint.Align.LEFT, Typeface.MONOSPACE);
        if (game.wave == 1 && game.runTime < 15f && game.state == RunState.RUNNING) {
            text(canvas, "Подсветите цель лучом — гарпун пробьёт её сильнее", 540f, 1245f, 19f,
                    withAlpha(PAPER, 190), Paint.Align.CENTER, Typeface.DEFAULT);
        }
        drawPulse(canvas, game);
        for (PowerSystem system : PowerSystem.values()) drawPowerCard(canvas, game, system);
    }

    private void drawPulse(Canvas canvas, GameEngine game) {
        float cx = 900f;
        float cy = 1442f;
        float radius = 64f;
        boolean ready = game.pulseCooldown <= 0f && game.charge >= game.pulseCost();
        int color = ready ? AMBER : withAlpha(MUTED, 100);
        circle(canvas, cx, cy, radius, withAlpha(INK, 230), 2f, Paint.Style.FILL);
        circle(canvas, cx, cy, radius, color, 3f, Paint.Style.STROKE);
        if (game.pulseCooldown > 0f) {
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(7f);
            paint.setColor(withAlpha(AMBER, 150));
            canvas.drawArc(new RectF(cx - radius - 7f, cy - radius - 7f, cx + radius + 7f, cy + radius + 7f),
                    -90f, 360f * (1f - game.pulseCooldown / game.pulseCooldownMax()), false, paint);
            text(canvas, String.format(Locale.ROOT, "%.1f", game.pulseCooldown), cx, cy + 8f, 30f,
                    PAPER, Paint.Align.CENTER, Typeface.DEFAULT_BOLD);
        } else {
            text(canvas, "РАЗРЯД", cx, cy - 4f, 19f, color, Paint.Align.CENTER, Typeface.DEFAULT_BOLD);
            text(canvas, Math.round(game.pulseCost()) + " заряда", cx, cy + 25f, 15f,
                    ready ? PAPER : MUTED, Paint.Align.CENTER, Typeface.MONOSPACE);
        }
    }

    private void drawPowerCard(Canvas canvas, GameEngine game, PowerSystem system) {
        float x = Ui.cardX(system);
        RectF card = new RectF(x, 1540, x + 320, 1830);
        int accent = system == PowerSystem.LIGHT ? AMBER : system == PowerSystem.CANNON ? PAPER : TEAL;
        roundRect(canvas, card, 20f, withAlpha(Color.rgb(12, 39, 44), 245), withAlpha(accent, 85), 2f);
        String title = system == PowerSystem.LIGHT ? "ЛУЧ" : system == PowerSystem.CANNON ? "ПУШКА" : "ЩИТ";
        String subtitle = system == PowerSystem.LIGHT ? "урон • дальность" : system == PowerSystem.CANNON ? "автоматический огонь" : "поглощение урона";
        text(canvas, title, x + 160f, 1585f, 27f, accent, Paint.Align.CENTER, Typeface.DEFAULT_BOLD);
        text(canvas, subtitle, x + 160f, 1615f, 15f, MUTED, Paint.Align.CENTER, Typeface.DEFAULT);
        drawSystemIcon(canvas, system, x + 160f, 1660f, accent);
        int value = game.power(system);
        int pipCount = Math.max(6, game.totalPower);
        float spacing = Math.min(25f, 250f / pipCount);
        float start = x + 160f - (pipCount - 1) * spacing / 2f;
        for (int i = 0; i < pipCount; i++) {
            circle(canvas, start + i * spacing, 1710f, 6f,
                    i < value ? accent : withAlpha(MUTED, 45), 1f, Paint.Style.FILL);
        }
        boolean canMinus = value > 0;
        boolean canPlus = game.reservePower > 0;
        drawSmallStep(canvas, Ui.powerMinus(system), "−", canMinus, accent);
        drawSmallStep(canvas, Ui.powerPlus(system), "+", canPlus, accent);
        text(canvas, String.valueOf(value), x + 160f, 1790f, 38f, PAPER,
                Paint.Align.CENTER, Typeface.DEFAULT_BOLD);
    }

    private void drawSystemIcon(Canvas canvas, PowerSystem system, float x, float y, int color) {
        if (system == PowerSystem.LIGHT) {
            path.reset();
            path.moveTo(x - 28f, y + 12f);
            path.lineTo(x, y - 20f);
            path.lineTo(x + 28f, y + 12f);
            path.close();
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(3f);
            paint.setColor(color);
            canvas.drawPath(path, paint);
            circle(canvas, x, y + 2f, 6f, color, 1f, Paint.Style.FILL);
        } else if (system == PowerSystem.CANNON) {
            line(canvas, x - 28f, y + 16f, x + 24f, y - 18f, color, 5f);
            path.reset();
            path.moveTo(x + 30f, y - 24f);
            path.lineTo(x + 12f, y - 20f);
            path.lineTo(x + 25f, y - 7f);
            path.close();
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(color);
            canvas.drawPath(path, paint);
            circle(canvas, x - 20f, y + 10f, 8f, withAlpha(color, 100), 2f, Paint.Style.STROKE);
        } else {
            path.reset();
            path.moveTo(x, y - 25f);
            path.lineTo(x + 25f, y - 14f);
            path.lineTo(x + 19f, y + 12f);
            path.quadTo(x, y + 30f, x - 19f, y + 12f);
            path.lineTo(x - 25f, y - 14f);
            path.close();
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(3f);
            paint.setColor(color);
            canvas.drawPath(path, paint);
        }
    }

    private void drawMenu(Canvas canvas, GameEngine game, boolean muted, RecordStore.Stats records) {
        drawBackground(canvas, game.visualTime);
        drawArena(canvas, game.visualTime);
        canvas.save();
        canvas.translate(0, -135f);
        float angle = game.visualTime * 0.17f - 1.2f;
        drawBeam(canvas, GameEngine.CENTER_X, GameEngine.CENTER_Y, angle, 510f, 0.16f, 0.75f, game.visualTime);
        drawLighthouse(canvas, game, angle, true);
        canvas.restore();
        drawEffects(canvas);
        drawIconButton(canvas, Ui.MUTE, muted ? "ТИХО" : "ЗВУК", false);

        text(canvas, "П О С Л Е Д Н И Й", 540f, 158f, 27f, AMBER,
                Paint.Align.CENTER, Typeface.MONOSPACE);
        text(canvas, "МАЯК", 540f, 290f, 112f, PAPER, Paint.Align.CENTER, Typeface.SERIF);
        text(canvas, "ночь, в которой море смотрит в ответ", 540f, 344f, 23f, MUTED,
                Paint.Align.CENTER, Typeface.SERIF);
        line(canvas, 340f, 385f, 740f, 385f, withAlpha(AMBER, 100), 2f);
        text(canvas, "ТАКТИЧЕСКИЙ SURVIVAL  •  7 ВОЛН  •  ОДИН МАЯК", 540f, 965f, 18f,
                MUTED, Paint.Align.CENTER, Typeface.MONOSPACE);
        drawButton(canvas, Ui.MENU_CAMPAIGN, "НАЧАТЬ НОЧНУЮ СМЕНУ", true, true);
        drawButton(canvas, Ui.MENU_ENDLESS, "БЕСКОНЕЧНЫЙ ШТОРМ", false, true);
        drawButton(canvas, Ui.MENU_HELP, "КАК ИГРАТЬ", false, true);

        roundRect(canvas, new RectF(140, 1490, 940, 1705), 20f,
                withAlpha(INK, 175), withAlpha(SEA_LIGHT, 80), 2f);
        text(canvas, "ЖУРНАЛ СМЕН", 540f, 1535f, 18f, AMBER, Paint.Align.CENTER, Typeface.MONOSPACE);
        text(canvas, "Лучший счёт", 190f, 1590f, 20f, MUTED, Paint.Align.LEFT, Typeface.DEFAULT);
        text(canvas, String.format(Locale.getDefault(), "%,d", records.bestScore), 890f, 1590f, 26f,
                PAPER, Paint.Align.RIGHT, Typeface.DEFAULT_BOLD);
        text(canvas, "Лучшая волна", 190f, 1635f, 20f, MUTED, Paint.Align.LEFT, Typeface.DEFAULT);
        text(canvas, String.valueOf(records.bestWave), 890f, 1635f, 26f, PAPER,
                Paint.Align.RIGHT, Typeface.DEFAULT_BOLD);
        text(canvas, "Побед: " + records.victories + "   •   Уничтожено: " + records.totalKills,
                540f, 1680f, 18f, MUTED, Paint.Align.CENTER, Typeface.DEFAULT);
        text(canvas, "Без рекламы • без интернета • прогресс только на устройстве", 540f, 1810f, 17f,
                withAlpha(MUTED, 150), Paint.Align.CENTER, Typeface.DEFAULT);
    }

    private void drawDraft(Canvas canvas, GameEngine game) {
        paint.setShader(null);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(withAlpha(INK, 235));
        // Keep the power deck visible and usable while choosing a module.
        canvas.drawRect(0, 0, GameEngine.WIDTH, 1500f, paint);
        text(canvas, "ШТОРМ СТИХАЕТ", 540f, 210f, 46f, PAPER, Paint.Align.CENTER, Typeface.SERIF);
        text(canvas, "Выберите один модуль. Остальные уйдут в море.", 540f, 265f, 22f,
                MUTED, Paint.Align.CENTER, Typeface.DEFAULT);
        text(canvas, "ВОЛНА " + game.wave + " ПРОЙДЕНА  •  БОНУС " + game.waveBonus,
                540f, 325f, 19f, AMBER, Paint.Align.CENTER, Typeface.MONOSPACE);
        List<Upgrade> offers = game.offers();
        for (int i = 0; i < offers.size(); i++) {
            Upgrade upgrade = offers.get(i);
            RectF rect = Ui.draftCard(i);
            roundRect(canvas, rect, 24f, withAlpha(DEEP, 255), withAlpha(i == 0 ? AMBER : SEA_LIGHT, 130), 2f);
            text(canvas, "0" + (i + 1), rect.left + 34f, rect.top + 55f, 20f, AMBER,
                    Paint.Align.LEFT, Typeface.MONOSPACE);
            text(canvas, upgrade.tag, rect.right - 34f, rect.top + 55f, 17f, TEAL,
                    Paint.Align.RIGHT, Typeface.MONOSPACE);
            text(canvas, upgrade.title, rect.left + 34f, rect.top + 112f, 37f, PAPER,
                    Paint.Align.LEFT, Typeface.DEFAULT_BOLD);
            drawWrapped(canvas, upgrade.description, rect.left + 34f, rect.top + 165f,
                    rect.width() - 68f, 24f, MUTED, 34f, 3, Typeface.DEFAULT);
            int level = game.upgradeLevel(upgrade.id);
            text(canvas, level == 0 ? "НОВЫЙ МОДУЛЬ" : "УРОВЕНЬ " + level + " → " + (level + 1),
                    rect.left + 34f, rect.bottom - 28f, 17f, AMBER, Paint.Align.LEFT, Typeface.MONOSPACE);
            text(canvas, "ВЗЯТЬ  →", rect.right - 34f, rect.bottom - 28f, 18f, PAPER,
                    Paint.Align.RIGHT, Typeface.DEFAULT_BOLD);
        }
        text(canvas, "Мощность можно перераспределить и во время выбора", 540f, 1510f, 18f,
                MUTED, Paint.Align.CENTER, Typeface.DEFAULT);
    }

    private void drawPause(Canvas canvas, GameEngine game, boolean muted) {
        dim(canvas, 225);
        text(canvas, "ПАУЗА", 540f, 480f, 72f, PAPER, Paint.Align.CENTER, Typeface.SERIF);
        text(canvas, game.storm.title + "  •  волна " + game.wave, 540f, 545f, 22f,
                AMBER, Paint.Align.CENTER, Typeface.MONOSPACE);
        text(canvas, "Счёт " + game.score + "   •   Уничтожено " + game.kills,
                540f, 620f, 24f, MUTED, Paint.Align.CENTER, Typeface.DEFAULT);
        drawButton(canvas, Ui.OVERLAY_PRIMARY, "ПРОДОЛЖИТЬ", true, true);
        drawButton(canvas, Ui.OVERLAY_SECONDARY, muted ? "ВКЛЮЧИТЬ ЗВУК" : "ВЫКЛЮЧИТЬ ЗВУК", false, true);
        drawButton(canvas, Ui.OVERLAY_TERTIARY, "ЗАВЕРШИТЬ СМЕНУ", false, true);
        text(canvas, "Текущая попытка будет потеряна", 540f, 1630f, 18f, MUTED,
                Paint.Align.CENTER, Typeface.DEFAULT);
    }

    private void drawEnd(Canvas canvas, GameEngine game, RecordStore.Stats records,
                         boolean newRecord, boolean victory) {
        dim(canvas, 232);
        int accent = victory ? AMBER : CORAL;
        text(canvas, victory ? "СВЕТ УСТОЯЛ" : "МАЯК ПОГАС", 540f, 400f, 68f,
                victory ? PAPER : CORAL, Paint.Align.CENTER, Typeface.SERIF);
        text(canvas, victory ? "Глаз шторма закрыт. До следующей ночи." : "Море забирает всё, кроме журнала.",
                540f, 460f, 23f, MUTED, Paint.Align.CENTER, Typeface.SERIF);
        if (newRecord) text(canvas, "НОВЫЙ РЕКОРД", 540f, 535f, 23f, AMBER,
                Paint.Align.CENTER, Typeface.DEFAULT_BOLD);
        roundRect(canvas, new RectF(150, 610, 930, 1010), 24f,
                withAlpha(DEEP, 245), withAlpha(accent, 100), 2f);
        text(canvas, "СЧЁТ", 210f, 675f, 18f, MUTED, Paint.Align.LEFT, Typeface.MONOSPACE);
        text(canvas, String.format(Locale.getDefault(), "%,d", game.score), 870f, 680f, 42f,
                PAPER, Paint.Align.RIGHT, Typeface.DEFAULT_BOLD);
        text(canvas, "Волна", 210f, 755f, 22f, MUTED, Paint.Align.LEFT, Typeface.DEFAULT);
        text(canvas, game.wave + (game.endless ? "" : " / " + GameEngine.CAMPAIGN_WAVES), 870f, 755f, 28f,
                PAPER, Paint.Align.RIGHT, Typeface.DEFAULT_BOLD);
        text(canvas, "Уничтожено", 210f, 825f, 22f, MUTED, Paint.Align.LEFT, Typeface.DEFAULT);
        text(canvas, String.valueOf(game.kills), 870f, 825f, 28f, PAPER,
                Paint.Align.RIGHT, Typeface.DEFAULT_BOLD);
        text(canvas, "Время смены", 210f, 895f, 22f, MUTED, Paint.Align.LEFT, Typeface.DEFAULT);
        text(canvas, formatTime(game.runTime), 870f, 895f, 28f, PAPER,
                Paint.Align.RIGHT, Typeface.MONOSPACE);
        text(canvas, "Лучший счёт: " + records.bestScore, 540f, 970f, 19f, AMBER,
                Paint.Align.CENTER, Typeface.MONOSPACE);
        drawButton(canvas, Ui.OVERLAY_PRIMARY, game.endless ? "НОВАЯ БЕСКОНЕЧНОСТЬ" : "ЕЩЁ ОДНА СМЕНА", true, true);
        drawButton(canvas, Ui.OVERLAY_SECONDARY, "В ГЛАВНОЕ МЕНЮ", false, true);
    }

    private void drawHelp(Canvas canvas) {
        dim(canvas, 248);
        text(canvas, "КАК ДЕРЖАТЬ СВЕТ", 540f, 165f, 48f, PAPER,
                Paint.Align.CENTER, Typeface.SERIF);
        text(canvas, "Три правила ночной смены", 540f, 220f, 21f, AMBER,
                Paint.Align.CENTER, Typeface.MONOSPACE);
        helpSection(canvas, 310f, "01", "ВЕДИТЕ ЛУЧ",
                "Держите палец в море и ведите вокруг маяка. Луч жжёт и помечает цели. Отпустите палец — общий заряд начнёт восстанавливаться.");
        helpSection(canvas, 650f, "02", "РАСПРЕДЕЛЯЙТЕ ФАЗЫ",
                "Кнопки + и − внизу делят общую мощность между лучом, пушкой и щитом. Пушка стреляет сама по курсу. Подсвеченные цели получают +30% урона гарпунов.");
        helpSection(canvas, 1010f, "03", "НЕ ДАЙТЕ ПОГАСНУТЬ",
                "Щит принимает первые удары. Разряд отбрасывает ближних тварей и уничтожает снаряды. Пожиратели присасываются к маяку и высасывают заряд — снимайте их лучом.");
        roundRect(canvas, new RectF(90, 1370, 990, 1575), 20f,
                withAlpha(DEEP, 255), withAlpha(SEA_LIGHT, 100), 2f);
        text(canvas, "КОГО ВЫ УВИДИТЕ", 130f, 1420f, 18f, TEAL, Paint.Align.LEFT, Typeface.MONOSPACE);
        text(canvas, "Сkitter — быстрый зигзаг  •  Бронь — слаба к гарпунам без света", 130f, 1470f, 20f,
                PAPER, Paint.Align.LEFT, Typeface.DEFAULT);
        text(canvas, "Делитель — распадается на двух  •  Глаз — босс со снарядами", 130f, 1515f, 20f,
                PAPER, Paint.Align.LEFT, Typeface.DEFAULT);
        text(canvas, "Между волнами выбирайте модули. Комбо ускоряет набор очков.", 130f, 1555f, 18f,
                MUTED, Paint.Align.LEFT, Typeface.DEFAULT);
        drawButton(canvas, Ui.HELP_CLOSE, "ПОНЯТНО. ЗАЖЕЧЬ МАЯК", true, true);
    }

    private void helpSection(Canvas canvas, float y, String number, String title, String body) {
        text(canvas, number, 90f, y, 42f, AMBER, Paint.Align.LEFT, Typeface.MONOSPACE);
        text(canvas, title, 175f, y, 28f, PAPER, Paint.Align.LEFT, Typeface.DEFAULT_BOLD);
        drawWrapped(canvas, body, 175f, y + 55f, 805f, 23f, MUTED, 34f, 4, Typeface.DEFAULT);
    }

    private void drawDamageVignette(Canvas canvas, float damage) {
        if (damage <= 0f) return;
        RadialGradient gradient = new RadialGradient(GameEngine.CENTER_X, GameEngine.CENTER_Y, 1050f,
                new int[]{withAlpha(CORAL, 0), withAlpha(CORAL, 0), withAlpha(CORAL, (int) (damage * 115f))},
                new float[]{0f, 0.58f, 1f}, Shader.TileMode.CLAMP);
        paint.setShader(gradient);
        paint.setStyle(Paint.Style.FILL);
        canvas.drawRect(0, 0, GameEngine.WIDTH, GameEngine.HEIGHT, paint);
        paint.setShader(null);
    }

    private void drawIconButton(Canvas canvas, RectF rect, String label, boolean primary) {
        roundRect(canvas, rect, 16f, withAlpha(primary ? AMBER : DEEP, 230),
                withAlpha(primary ? AMBER : SEA_LIGHT, 120), 2f);
        text(canvas, label, rect.centerX(), rect.centerY() + 6f, 15f,
                primary ? INK : MUTED, Paint.Align.CENTER, Typeface.MONOSPACE);
    }

    private void drawSmallStep(Canvas canvas, RectF rect, String label, boolean enabled, int accent) {
        roundRect(canvas, rect, 14f, withAlpha(enabled ? accent : MUTED, enabled ? 35 : 18),
                withAlpha(enabled ? accent : MUTED, enabled ? 150 : 45), 2f);
        text(canvas, label, rect.centerX(), rect.centerY() + 13f, 38f,
                enabled ? accent : withAlpha(MUTED, 55), Paint.Align.CENTER, Typeface.DEFAULT_BOLD);
    }

    private void drawButton(Canvas canvas, RectF rect, String label, boolean primary, boolean enabled) {
        int fill = primary ? withAlpha(AMBER, enabled ? 245 : 60) : withAlpha(DEEP, enabled ? 245 : 100);
        int stroke = primary ? AMBER : withAlpha(SEA_LIGHT, enabled ? 160 : 50);
        int textColor = primary ? withAlpha(INK, enabled ? 255 : 100) : withAlpha(PAPER, enabled ? 255 : 80);
        roundRect(canvas, rect, 18f, fill, stroke, 2f);
        text(canvas, label, rect.centerX(), rect.centerY() + 9f, primary ? 25f : 23f,
                textColor, Paint.Align.CENTER, Typeface.DEFAULT_BOLD);
    }

    private void bar(Canvas canvas, RectF rect, float ratio, int color) {
        roundRect(canvas, rect, rect.height() / 2f, withAlpha(INK, 220), withAlpha(MUTED, 45), 1f);
        float clamped = Math.max(0f, Math.min(1f, ratio));
        if (clamped > 0f) {
            roundRect(canvas, new RectF(rect.left, rect.top, rect.left + rect.width() * clamped, rect.bottom),
                    rect.height() / 2f, color, null, 0f);
        }
    }

    private void dim(Canvas canvas, int alpha) {
        paint.setShader(null);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(withAlpha(INK, alpha));
        canvas.drawRect(0, 0, GameEngine.WIDTH, GameEngine.HEIGHT, paint);
    }

    private void fillAndStroke(Canvas canvas, int fill, int stroke, float width) {
        paint.setShader(null);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(fill);
        canvas.drawPath(path, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(width);
        paint.setColor(stroke);
        canvas.drawPath(path, paint);
    }

    private void strokePath(Canvas canvas, int color, float width) {
        paint.setShader(null);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(width);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setColor(color);
        canvas.drawPath(path, paint);
    }

    private void line(Canvas canvas, float x1, float y1, float x2, float y2, int color, float width) {
        paint.setShader(null);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(width);
        paint.setStrokeCap(Paint.Cap.ROUND);
        paint.setColor(color);
        canvas.drawLine(x1, y1, x2, y2, paint);
    }

    private void circle(Canvas canvas, float x, float y, float radius, int color, float width, Paint.Style style) {
        paint.setShader(null);
        paint.setPathEffect(null);
        paint.setStyle(style);
        paint.setStrokeWidth(width);
        paint.setColor(color);
        canvas.drawCircle(x, y, Math.max(0f, radius), paint);
    }

    private void roundRect(Canvas canvas, RectF rect, float radius, Integer fill, Integer stroke, float width) {
        paint.setShader(null);
        paint.setPathEffect(null);
        if (fill != null) {
            paint.setStyle(Paint.Style.FILL);
            paint.setColor(fill);
            canvas.drawRoundRect(rect, radius, radius, paint);
        }
        if (stroke != null && width > 0f) {
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(width);
            paint.setColor(stroke);
            canvas.drawRoundRect(rect, radius, radius, paint);
        }
    }

    private void text(Canvas canvas, String value, float x, float y, float size, int color,
                      Paint.Align align, Typeface typeface) {
        paint.setShader(null);
        paint.setPathEffect(null);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(color);
        paint.setTextSize(size);
        paint.setTextAlign(align);
        paint.setTypeface(typeface);
        paint.setLetterSpacing(0f);
        paint.setStrokeWidth(1f);
        canvas.drawText(value, x, y, paint);
    }

    private void drawWrapped(Canvas canvas, String value, float x, float y, float maxWidth,
                             float size, int color, float lineHeight, int maxLines, Typeface typeface) {
        paint.setTextSize(size);
        paint.setTypeface(typeface);
        paint.setLetterSpacing(0f);
        String[] words = value.split(" ");
        StringBuilder line = new StringBuilder();
        int drawn = 0;
        for (String word : words) {
            String candidate = line.length() == 0 ? word : line + " " + word;
            if (paint.measureText(candidate) > maxWidth && line.length() > 0) {
                if (drawn >= maxLines) return;
                text(canvas, line.toString(), x, y + drawn * lineHeight, size, color, Paint.Align.LEFT, typeface);
                drawn++;
                line = new StringBuilder(word);
            } else {
                line = new StringBuilder(candidate);
            }
        }
        if (line.length() > 0 && drawn < maxLines) {
            text(canvas, line.toString(), x, y + drawn * lineHeight, size, color, Paint.Align.LEFT, typeface);
        }
    }

    private static String formatTime(float seconds) {
        int total = Math.round(seconds);
        return String.format(Locale.ROOT, "%02d:%02d", total / 60, total % 60);
    }

    private static int withAlpha(int color, int alpha) {
        return (color & 0x00ffffff) | (Math.max(0, Math.min(255, alpha)) << 24);
    }
}
