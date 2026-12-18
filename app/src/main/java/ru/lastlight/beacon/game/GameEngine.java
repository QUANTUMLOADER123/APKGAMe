package ru.lastlight.beacon.game;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Random;

/**
 * Deterministic, Android-free game simulation.
 *
 * The player aims a charge-driven beam, routes a finite number of power phases,
 * and survives a finite spawn budget in each wave. All distances are in a fixed
 * 1080 x 1920 logical canvas; the Android renderer scales that canvas to the screen.
 */
public final class GameEngine {
    public static final float WIDTH = 1080f;
    public static final float HEIGHT = 1920f;
    public static final float CENTER_X = 540f;
    public static final float CENTER_Y = 790f;
    public static final float ARENA_RADIUS = 410f;
    public static final float SPAWN_RADIUS = 510f;
    public static final int CAMPAIGN_WAVES = 7;

    private enum DamageSource { BEAM, CANNON, PULSE, ORBITAL }

    RunState state = RunState.MENU;
    boolean endless;
    long seed;
    Random random = new Random(1);

    final List<Enemy> enemies = new ArrayList<>();
    final List<Shot> shots = new ArrayList<>();
    final List<Hazard> hazards = new ArrayList<>();
    private final List<Enemy> pendingEnemies = new ArrayList<>();
    private final List<GameEvent> events = new ArrayList<>();
    final Map<String, Integer> upgradeLevels = new HashMap<>();
    List<Upgrade> offers = new ArrayList<>();

    int wave;
    Storm storm = Storm.FIRST_LIGHT;
    float waveTime;
    float waveIntro;
    float runTime;
    float visualTime;
    int spawnsRemaining;
    float spawnTimer;
    float spawnInterval;
    float hpScale = 1f;
    float speedScale = 1f;
    private int nextEnemyId = 1;

    float aimAngle = (float) (-Math.PI / 2);
    float aimAssistAngle = aimAngle;
    boolean aimHeld;
    boolean beamActive;
    boolean aimLock;
    private boolean noChargeNotified;

    int lightPower = 3;
    int cannonPower = 2;
    int shieldPower = 1;
    int totalPower = 6;
    int reservePower;

    float maxCharge = 100f;
    float charge = 100f;
    float maxHull = 100f;
    float hull = 100f;
    float shield = 24f;
    float shieldBonus;
    float sinceDamage = 10f;
    float invulnerableTimer;
    float damageFlash;

    float beamDamageMult = 1f;
    float beamRangeMult = 1f;
    float beamWidthMult = 1f;
    float beamDrainMult = 1f;
    float cannonDamageMult = 1f;
    float cannonRateMult = 1f;
    float chargeRegenMult = 1f;
    float shieldRegenMult = 1f;
    float pulseCostMult = 1f;
    float pulseCooldownMult = 1f;
    float comboWindowBonus;
    int bonusPierce;
    int resonanceLevel;
    int orbitalLevel;
    boolean reviveAvailable;

    float cannonCooldown;
    float pulseCooldown;
    float orbitalCooldown;
    float orbitalAngle;

    int score;
    int kills;
    int combo;
    float comboTimer;
    int waveBonus;

    // Per-wave storm modifiers are separate so they never stack with upgrades.
    float stormBeamRange = 1f;
    float stormChargeRegen = 1f;
    float stormShieldRegen = 1f;
    float stormEnemySpeed = 1f;

    public GameEngine(long seed) {
        this.seed = seed;
        this.random = new Random(seed);
    }

    public void startNewRun(boolean endlessMode, long newSeed) {
        seed = newSeed;
        random = new Random(newSeed);
        endless = endlessMode;
        state = RunState.RUNNING;
        enemies.clear();
        shots.clear();
        hazards.clear();
        pendingEnemies.clear();
        events.clear();
        upgradeLevels.clear();
        offers = new ArrayList<>();

        wave = 0;
        waveTime = 0f;
        runTime = 0f;
        nextEnemyId = 1;
        aimAngle = (float) (-Math.PI / 2);
        aimAssistAngle = aimAngle;
        aimHeld = false;
        beamActive = false;
        aimLock = false;
        noChargeNotified = false;

        lightPower = 3;
        cannonPower = 2;
        shieldPower = 1;
        totalPower = 6;
        reservePower = 0;

        maxCharge = 100f;
        charge = maxCharge;
        maxHull = 100f;
        hull = maxHull;
        shieldBonus = 0f;
        shield = shieldMax();
        sinceDamage = 10f;
        invulnerableTimer = 0f;
        damageFlash = 0f;

        beamDamageMult = 1f;
        beamRangeMult = 1f;
        beamWidthMult = 1f;
        beamDrainMult = 1f;
        cannonDamageMult = 1f;
        cannonRateMult = 1f;
        chargeRegenMult = 1f;
        shieldRegenMult = 1f;
        pulseCostMult = 1f;
        pulseCooldownMult = 1f;
        comboWindowBonus = 0f;
        bonusPierce = 0;
        resonanceLevel = 0;
        orbitalLevel = 0;
        reviveAvailable = false;

        cannonCooldown = 0f;
        pulseCooldown = 0f;
        orbitalCooldown = 1f;
        orbitalAngle = 0f;
        score = 0;
        kills = 0;
        combo = 0;
        comboTimer = 0f;
        waveBonus = 0;
        startWave(1);
    }

    public void returnToMenu() {
        state = RunState.MENU;
        aimHeld = false;
        beamActive = false;
        enemies.clear();
        shots.clear();
        hazards.clear();
        pendingEnemies.clear();
        offers = new ArrayList<>();
        events.clear();
    }

    public void pause() {
        if (state == RunState.RUNNING) {
            state = RunState.PAUSED;
            aimHeld = false;
            beamActive = false;
        }
    }

    public void resume() {
        if (state == RunState.PAUSED) state = RunState.RUNNING;
    }

    private void startWave(int number) {
        wave = number;
        state = RunState.RUNNING;
        waveTime = 0f;
        waveIntro = number == 1 ? 3.4f : 2.7f;
        spawnsRemaining = isBossWave() ? 8 + number : 10 + number * 4;
        spawnInterval = Math.max(0.34f, 1.28f - number * 0.09f);
        spawnTimer = Math.min(2.0f, waveIntro - 0.4f);
        hpScale = 1f + (number - 1) * 0.13f + (endless && number > 7 ? (number - 7) * 0.16f : 0f);
        speedScale = Math.min(1.65f, 1f + (number - 1) * 0.035f);
        storm = stormForWave(number);
        stormBeamRange = storm == Storm.VEIL ? 0.78f : 1f;
        stormChargeRegen = storm == Storm.DEAD_CHARGE ? 0.65f : 1f;
        stormShieldRegen = storm == Storm.STATIC ? 0.55f : 1f;
        stormEnemySpeed = storm == Storm.CROSSWIND ? 1.08f : 1f;
        shots.clear();
        hazards.clear();
        charge = Math.min(maxCharge, charge + 16f);
        shield = Math.min(shieldMax(), shield + 12f);
        cannonCooldown = 0.35f;
        pulseCooldown = Math.min(pulseCooldown, 1f);
        emit(EventType.WAVE_START, CENTER_X, CENTER_Y, number);
        if (isBossWave()) {
            Enemy boss = makeEnemy(EnemyType.BOSS,
                    CENTER_X + (float) Math.cos(-Math.PI / 2) * 490f,
                    CENTER_Y + (float) Math.sin(-Math.PI / 2) * 490f);
            enemies.add(boss);
        }
    }

    private Storm stormForWave(int number) {
        if (isBossWave()) return Storm.EYE;
        if (!endless) {
            Storm[] campaign = {Storm.FIRST_LIGHT, Storm.VEIL, Storm.CROSSWIND,
                    Storm.DEAD_CHARGE, Storm.RED_TIDE, Storm.STATIC};
            return campaign[Math.min(campaign.length - 1, number - 1)];
        }
        Storm[] cycle = {Storm.FIRST_LIGHT, Storm.VEIL, Storm.CROSSWIND,
                Storm.DEAD_CHARGE, Storm.RED_TIDE, Storm.STATIC};
        return cycle[(number - 1) % cycle.length];
    }

    boolean isBossWave() {
        return endless ? wave > 0 && wave % 5 == 0 : wave == CAMPAIGN_WAVES;
    }

    public void update(float deltaSeconds) {
        float raw = Math.max(0f, deltaSeconds);
        visualTime += Math.min(raw, 0.1f);
        if (state != RunState.RUNNING) return;
        float dt = Math.min(raw, 0.05f);
        if (dt <= 0f) return;

        runTime += dt;
        waveTime += dt;
        damageFlash = Math.max(0f, damageFlash - dt * 2.8f);
        invulnerableTimer = Math.max(0f, invulnerableTimer - dt);
        cannonCooldown = Math.max(0f, cannonCooldown - dt);
        pulseCooldown = Math.max(0f, pulseCooldown - dt);
        orbitalCooldown = Math.max(0f, orbitalCooldown - dt);
        orbitalAngle += dt * (0.7f + orbitalLevel * 0.15f);
        if (comboTimer > 0f) {
            comboTimer -= dt;
            if (comboTimer <= 0f) combo = 0;
        }
        waveIntro = Math.max(0f, waveIntro - dt);
        sinceDamage += dt;
        updateEnergy(dt);
        updateShield(dt);
        updateAimAssist();

        if (waveIntro <= 0f) {
            updateSpawning(dt);
            updateEnemies(dt);
            if (state != RunState.RUNNING) return;
            updateBeam(dt);
            updateCannon();
            updateShots(dt);
            updateHazards(dt);
            updateOrbital();
            cleanupDead();
            checkWaveEnd();
        } else {
            cleanupDead();
        }
    }

    private void updateEnergy(float dt) {
        // The introductory banner is a planning window, not a charge tax.
        if (waveIntro > 0f) {
            beamActive = false;
            charge = Math.min(maxCharge, charge + 13f * chargeRegenMult * stormChargeRegen * dt);
            noChargeNotified = false;
            return;
        }
        beamActive = aimHeld && lightPower > 0 && charge > 0f && state == RunState.RUNNING;
        if (beamActive) {
            float drain = (5.5f + lightPower * 2.1f) * beamDrainMult;
            charge = Math.max(0f, charge - drain * dt);
            if (charge <= 0f) {
                beamActive = false;
                if (!noChargeNotified) {
                    emit(EventType.NO_CHARGE, CENTER_X, CENTER_Y, 0f);
                    noChargeNotified = true;
                }
            }
        } else if (!aimHeld || lightPower == 0) {
            float regen = 13f * chargeRegenMult * stormChargeRegen;
            charge = Math.min(maxCharge, charge + regen * dt);
            if (charge > 15f) noChargeNotified = false;
        }
    }

    private void updateShield(float dt) {
        if (shieldPower > 0 && sinceDamage > 2.2f && shield < shieldMax()) {
            float regen = (3f + shieldPower * 2.2f) * shieldRegenMult * stormShieldRegen;
            shield = Math.min(shieldMax(), shield + regen * dt);
        }
    }

    private void updateSpawning(float dt) {
        if (spawnsRemaining <= 0) return;
        spawnTimer -= dt;
        if (spawnTimer <= 0f) {
            spawnRandomEnemy();
            spawnsRemaining--;
            spawnTimer += spawnInterval;
            if (spawnTimer < 0f) spawnTimer = spawnInterval;
        }
    }

    private void spawnRandomEnemy() {
        float angle = random.nextFloat() * (float) (Math.PI * 2);
        float distance = SPAWN_RADIUS + random.nextFloat() * 38f;
        EnemyType type = chooseEnemyType();
        enemies.add(makeEnemy(type,
                CENTER_X + (float) Math.cos(angle) * distance,
                CENTER_Y + (float) Math.sin(angle) * distance));
    }

    private EnemyType chooseEnemyType() {
        float r = random.nextFloat();
        if (wave == 1 && !endless) return r < 0.78f ? EnemyType.DRIFTER : EnemyType.SKITTER;
        switch (storm) {
            case VEIL:
                return r < 0.38f ? EnemyType.DRIFTER : r < 0.72f ? EnemyType.SKITTER : EnemyType.LEECH;
            case CROSSWIND:
                return r < 0.43f ? EnemyType.SKITTER : r < 0.70f ? EnemyType.DRIFTER : EnemyType.SPLITTER;
            case DEAD_CHARGE:
                return r < 0.36f ? EnemyType.LEECH : r < 0.62f ? EnemyType.DRIFTER : r < 0.82f ? EnemyType.SKITTER : EnemyType.BRUTE;
            case RED_TIDE:
                return r < 0.27f ? EnemyType.BRUTE : r < 0.57f ? EnemyType.SPLITTER : r < 0.78f ? EnemyType.DRIFTER : EnemyType.SKITTER;
            case STATIC:
                return r < 0.36f ? EnemyType.LEECH : r < 0.60f ? EnemyType.SKITTER : r < 0.80f ? EnemyType.BRUTE : EnemyType.SPLITTER;
            case EYE:
                return r < 0.42f ? EnemyType.SKITTER : r < 0.72f ? EnemyType.DRIFTER : EnemyType.LEECH;
            default:
                if (wave >= 6 || endless && wave >= 4) {
                    return r < 0.25f ? EnemyType.DRIFTER : r < 0.48f ? EnemyType.SKITTER : r < 0.66f ? EnemyType.LEECH : r < 0.84f ? EnemyType.SPLITTER : EnemyType.BRUTE;
                }
                return r < 0.48f ? EnemyType.DRIFTER : r < 0.78f ? EnemyType.SKITTER : EnemyType.LEECH;
        }
    }

    private Enemy makeEnemy(EnemyType type, float x, float y) {
        float hp = type.baseHp * hpScale;
        float speed = type.baseSpeed * speedScale;
        if (type == EnemyType.BOSS && endless) {
            hp *= 1f + Math.max(0, wave - 5) * 0.22f;
        }
        return new Enemy(nextEnemyId++, type, x, y, hp, speed, random.nextFloat() * 6.283f);
    }

    /** Useful for deterministic tests and for future content tools. */
    Enemy addEnemyAt(EnemyType type, float x, float y) {
        Enemy enemy = makeEnemy(type, x, y);
        enemies.add(enemy);
        return enemy;
    }

    private void updateEnemies(float dt) {
        for (Enemy e : enemies) {
            if (e.dead) continue;
            e.age += dt;
            e.hitFlash = Math.max(0f, e.hitFlash - dt);
            e.marked = Math.max(0f, e.marked - dt * 0.32f);
            float dx = CENTER_X - e.x;
            float dy = CENTER_Y - e.y;
            float distance = Math.max(0.001f, (float) Math.sqrt(dx * dx + dy * dy));
            float nx = dx / distance;
            float ny = dy / distance;

            if (e.type == EnemyType.LEECH && distance < 112f) {
                e.latched = true;
                e.orbitAngle += dt * 0.85f;
                float targetX = CENTER_X + (float) Math.cos(e.orbitAngle) * 86f;
                float targetY = CENTER_Y + (float) Math.sin(e.orbitAngle) * 86f;
                e.x += (targetX - e.x) * Math.min(1f, dt * 3.5f);
                e.y += (targetY - e.y) * Math.min(1f, dt * 3.5f);
                charge = Math.max(0f, charge - 4.2f * dt);
                e.attackTimer -= dt;
                if (e.attackTimer <= 0f) {
                    e.attackTimer = 1.45f;
                    damageLighthouse(3f + wave * 0.25f);
                }
                continue;
            } else if (e.type == EnemyType.LEECH) {
                e.latched = false;
            }

            if (e.type == EnemyType.BOSS) {
                updateBoss(e, dt, distance, nx, ny);
            } else {
                float moveX = nx;
                float moveY = ny;
                if (e.type == EnemyType.SKITTER) {
                    float wobble = (float) Math.sin(e.age * 7f + e.phase) * 0.82f;
                    moveX += -ny * wobble;
                    moveY += nx * wobble;
                    float length = (float) Math.sqrt(moveX * moveX + moveY * moveY);
                    moveX /= length;
                    moveY /= length;
                }
                float speed = e.speed * stormEnemySpeed;
                e.x += moveX * speed * dt;
                e.y += moveY * speed * dt;
            }

            float newDx = CENTER_X - e.x;
            float newDy = CENTER_Y - e.y;
            float newDistance = (float) Math.sqrt(newDx * newDx + newDy * newDy);
            if (e.type != EnemyType.BOSS && newDistance < e.radius + 52f) {
                e.dead = true;
                e.suicide = true;
                damageLighthouse(e.damage * (1f + Math.max(0, wave - 7) * 0.035f));
                if (state != RunState.RUNNING) return;
            }
        }
        enemies.addAll(pendingEnemies);
        pendingEnemies.clear();
        separateEnemies();
    }

    private void updateBoss(Enemy e, float dt, float distance, float nx, float ny) {
        boolean enraged = e.hp < e.maxHp * 0.5f;
        if (distance > 275f) {
            e.x += nx * e.speed * (enraged ? 1.35f : 1f) * dt;
            e.y += ny * e.speed * (enraged ? 1.35f : 1f) * dt;
        } else {
            e.orbitAngle += dt * (enraged ? 0.34f : 0.20f);
            float targetX = CENTER_X + (float) Math.cos(e.orbitAngle) * 275f;
            float targetY = CENTER_Y + (float) Math.sin(e.orbitAngle) * 275f;
            e.x += (targetX - e.x) * dt * 0.8f;
            e.y += (targetY - e.y) * dt * 0.8f;
        }
        e.attackTimer -= dt;
        if (e.attackTimer <= 0f && distance < 610f) {
            e.attackTimer = enraged ? 1.65f : 2.55f;
            fireBossVolley(e, enraged ? 7 : 5);
        }
        e.summonTimer -= dt;
        if (e.summonTimer <= 0f) {
            e.summonTimer = enraged ? 5f : 7f;
            for (int i = 0; i < (enraged ? 3 : 2); i++) {
                float a = e.orbitAngle + i * 2.1f;
                pendingEnemies.add(makeEnemy(EnemyType.SKITTER,
                        e.x + (float) Math.cos(a) * 90f,
                        e.y + (float) Math.sin(a) * 90f));
            }
            emit(EventType.SPLIT, e.x, e.y, 3f);
        }
    }

    private void fireBossVolley(Enemy boss, int count) {
        float base = (float) Math.atan2(CENTER_Y - boss.y, CENTER_X - boss.x);
        for (int i = 0; i < count; i++) {
            float offset = (i - (count - 1) / 2f) * 0.12f;
            float angle = base + offset;
            float speed = 128f + wave * 3f;
            float hp = 22f + wave * 4f;
            hazards.add(new Hazard(boss.x, boss.y,
                    (float) Math.cos(angle) * speed,
                    (float) Math.sin(angle) * speed, hp));
        }
        emit(EventType.ENEMY_HIT, boss.x, boss.y, 8f);
    }

    private void separateEnemies() {
        for (int i = 0; i < enemies.size(); i++) {
            Enemy a = enemies.get(i);
            if (a.dead || a.latched || a.type == EnemyType.BOSS) continue;
            for (int j = i + 1; j < enemies.size(); j++) {
                Enemy b = enemies.get(j);
                if (b.dead || b.latched || b.type == EnemyType.BOSS) continue;
                float dx = b.x - a.x;
                float dy = b.y - a.y;
                float min = (a.radius + b.radius) * 0.72f;
                float d2 = dx * dx + dy * dy;
                if (d2 > 0.01f && d2 < min * min) {
                    float d = (float) Math.sqrt(d2);
                    float push = (min - d) * 0.08f;
                    float px = dx / d * push;
                    float py = dy / d * push;
                    a.x -= px;
                    a.y -= py;
                    b.x += px;
                    b.y += py;
                }
            }
        }
    }

    private void updateBeam(float dt) {
        if (!beamActive) return;
        float range = beamRange();
        float halfAngle = beamHalfAngle();
        float dps = (16f + lightPower * 15f) * beamDamageMult;
        for (Enemy e : enemies) {
            if (e.dead) continue;
            float dx = e.x - CENTER_X;
            float dy = e.y - CENTER_Y;
            float distance = Math.max(1f, (float) Math.sqrt(dx * dx + dy * dy));
            if (distance > range + e.radius) continue;
            float angle = (float) Math.atan2(dy, dx);
            float tolerance = halfAngle + (float) Math.atan2(e.radius * 0.65f, distance);
            if (Math.abs(angleDelta(angle, aimAngle)) <= tolerance) {
                boolean wasHit = e.hitFlash > 0f;
                e.marked = Math.min(1f, e.marked + dt * 2.8f);
                damageEnemy(e, dps * dt, DamageSource.BEAM);
                if (!wasHit && !e.dead) emit(EventType.ENEMY_HIT, e.x, e.y, 1f);
                if (e.type == EnemyType.SKITTER && !e.dead) {
                    e.x += dx / distance * 15f * dt;
                    e.y += dy / distance * 15f * dt;
                }
            }
        }
        for (Hazard h : hazards) {
            if (h.dead) continue;
            float dx = h.x - CENTER_X;
            float dy = h.y - CENTER_Y;
            float distance = Math.max(1f, (float) Math.sqrt(dx * dx + dy * dy));
            float angle = (float) Math.atan2(dy, dx);
            if (distance < range + h.radius && Math.abs(angleDelta(angle, aimAngle)) < halfAngle + 0.05f) {
                h.hp -= (20f + lightPower * 10f) * dt;
                if (h.hp <= 0f) killHazard(h);
            }
        }
    }

    private void updateAimAssist() {
        float best = 0.14f;
        aimLock = false;
        aimAssistAngle = aimAngle;
        for (Enemy e : enemies) {
            if (e.dead) continue;
            float dx = e.x - CENTER_X;
            float dy = e.y - CENTER_Y;
            float distance = (float) Math.sqrt(dx * dx + dy * dy);
            if (distance > 680f) continue;
            float angle = (float) Math.atan2(dy, dx);
            float difference = Math.abs(angleDelta(angle, aimAngle));
            if (difference < best) {
                best = difference;
                aimAssistAngle = angle;
                aimLock = true;
            }
        }
    }

    private boolean hasCannonTarget() {
        for (Enemy e : enemies) {
            if (e.dead) continue;
            float dx = e.x - CENTER_X;
            float dy = e.y - CENTER_Y;
            float distance = (float) Math.sqrt(dx * dx + dy * dy);
            if (distance < 700f && Math.abs(angleDelta((float) Math.atan2(dy, dx), aimAngle)) < 0.30f) {
                return true;
            }
        }
        for (Hazard h : hazards) {
            if (h.dead) continue;
            float dx = h.x - CENTER_X;
            float dy = h.y - CENTER_Y;
            float distance = (float) Math.sqrt(dx * dx + dy * dy);
            if (distance < 650f && Math.abs(angleDelta((float) Math.atan2(dy, dx), aimAngle)) < 0.25f) {
                return true;
            }
        }
        return false;
    }

    private void updateCannon() {
        if (cannonPower <= 0 || cannonCooldown > 0f || !hasCannonTarget()) return;
        float cost = cannonShotCost();
        if (charge < cost) return;
        int count = 1 + (cannonPower >= 5 ? 1 : 0) + (cannonPower >= 8 ? 2 : 0);
        float baseAngle = aimLock ? aimAssistAngle : aimAngle;
        float damage = (10f + cannonPower * 8f) * cannonDamageMult;
        for (int i = 0; i < count; i++) {
            float spread = (i - (count - 1) / 2f) * 0.085f;
            float angle = baseAngle + spread;
            Shot shot = new Shot(
                    CENTER_X + (float) Math.cos(angle) * 62f,
                    CENTER_Y + (float) Math.sin(angle) * 62f,
                    (float) Math.cos(angle) * 720f,
                    (float) Math.sin(angle) * 720f,
                    damage, 1.35f, bonusPierce);
            if (storm == Storm.CROSSWIND) shot.curve = (i % 2 == 0 ? 1f : -1f) * 0.32f;
            shots.add(shot);
        }
        charge = Math.max(0f, charge - cost);
        cannonCooldown = Math.max(0.18f, (0.92f - cannonPower * 0.085f) * cannonRateMult);
        emit(EventType.SHOT, CENTER_X, CENTER_Y, baseAngle);
    }

    private void updateOrbital() {
        if (orbitalLevel <= 0 || orbitalCooldown > 0f) return;
        Enemy target = null;
        float bestDistance = 650f;
        for (Enemy e : enemies) {
            if (e.dead) continue;
            float dx = e.x - CENTER_X;
            float dy = e.y - CENTER_Y;
            float d = (float) Math.sqrt(dx * dx + dy * dy);
            if (d < bestDistance) {
                bestDistance = d;
                target = e;
            }
        }
        if (target == null) return;
        float sx = CENTER_X + (float) Math.cos(orbitalAngle) * 105f;
        float sy = CENTER_Y + (float) Math.sin(orbitalAngle) * 105f;
        float angle = (float) Math.atan2(target.y - sy, target.x - sx);
        Shot shot = new Shot(sx, sy, (float) Math.cos(angle) * 640f,
                (float) Math.sin(angle) * 640f, 12f + orbitalLevel * 9f, 1.5f, 0);
        shot.orbital = true;
        shot.radius = 6f;
        shots.add(shot);
        orbitalCooldown = Math.max(0.55f, 1.55f - orbitalLevel * 0.20f);
        emit(EventType.ORBITAL_SHOT, sx, sy, angle);
    }

    private void updateShots(float dt) {
        for (Shot s : shots) {
            if (s.dead) continue;
            s.life -= dt;
            if (s.life <= 0f) {
                s.dead = true;
                continue;
            }
            if (s.curve != 0f) {
                float angle = (float) Math.atan2(s.vy, s.vx) + s.curve * dt;
                float speed = (float) Math.sqrt(s.vx * s.vx + s.vy * s.vy);
                s.vx = (float) Math.cos(angle) * speed;
                s.vy = (float) Math.sin(angle) * speed;
            }
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            if (s.x < -140f || s.x > WIDTH + 140f || s.y < -140f || s.y > HEIGHT + 140f) {
                s.dead = true;
                continue;
            }
            for (Enemy e : enemies) {
                if (e.dead || s.hitIds.contains(e.id)) continue;
                float dx = e.x - s.x;
                float dy = e.y - s.y;
                float r = e.radius + s.radius;
                if (dx * dx + dy * dy <= r * r) {
                    s.hitIds.add(e.id);
                    damageEnemy(e, s.damage, s.orbital ? DamageSource.ORBITAL : DamageSource.CANNON);
                    emit(EventType.ENEMY_HIT, s.x, s.y, s.orbital ? 2f : 3f);
                    if (s.pierce > 0) s.pierce--;
                    else {
                        s.dead = true;
                        break;
                    }
                }
            }
            if (s.dead) continue;
            for (Hazard h : hazards) {
                if (h.dead) continue;
                float dx = h.x - s.x;
                float dy = h.y - s.y;
                float r = h.radius + s.radius;
                if (dx * dx + dy * dy <= r * r) {
                    h.hp -= s.damage;
                    if (h.hp <= 0f) killHazard(h);
                    if (s.pierce > 0) s.pierce--;
                    else {
                        s.dead = true;
                        break;
                    }
                }
            }
        }
        removeDeadShots();
    }

    private void updateHazards(float dt) {
        for (Hazard h : hazards) {
            if (h.dead) continue;
            h.age += dt;
            h.x += h.vx * dt;
            h.y += h.vy * dt;
            float dx = CENTER_X - h.x;
            float dy = CENTER_Y - h.y;
            if (dx * dx + dy * dy < 62f * 62f) {
                h.dead = true;
                damageLighthouse(11f + wave * 0.8f);
                if (state != RunState.RUNNING) return;
            } else if (h.age > 7f) {
                h.dead = true;
            }
        }
        removeDeadHazards();
    }

    private void damageEnemy(Enemy e, float amount, DamageSource source) {
        if (e.dead || amount <= 0f) return;
        float dealt = amount;
        if (source == DamageSource.CANNON) {
            dealt *= 1f + e.marked * 0.30f;
            if (e.type == EnemyType.BRUTE) dealt *= 0.55f + e.marked * 0.45f;
        }
        e.hp -= dealt;
        e.hitFlash = 0.11f;
        if (e.hp <= 0f) onEnemyKilled(e);
    }

    private void onEnemyKilled(Enemy e) {
        if (e.dead) return;
        e.dead = true;
        kills++;
        combo = comboTimer > 0f ? combo + 1 : 1;
        comboTimer = 2.6f + comboWindowBonus;
        float multiplier = comboMultiplier();
        score += Math.round(e.type.points * multiplier);
        float restored = 3f + resonanceLevel * 3f + (e.type == EnemyType.BOSS ? 25f : 0f);
        charge = Math.min(maxCharge, charge + restored);
        emit(EventType.ENEMY_DEATH, e.x, e.y, e.type == EnemyType.BOSS ? 12f : e.radius / 24f);
    }

    private void killHazard(Hazard h) {
        if (h.dead) return;
        h.dead = true;
        score += 25;
        charge = Math.min(maxCharge, charge + 1.5f);
        emit(EventType.HAZARD_DEATH, h.x, h.y, 1f);
    }

    private void cleanupDead() {
        List<Enemy> babies = new ArrayList<>();
        Iterator<Enemy> iterator = enemies.iterator();
        while (iterator.hasNext()) {
            Enemy e = iterator.next();
            if (!e.dead) continue;
            iterator.remove();
            if (e.type == EnemyType.SPLITTER && !e.suicide) {
                for (int i = 0; i < 2; i++) {
                    float a = e.phase + i * (float) Math.PI;
                    Enemy child = new Enemy(nextEnemyId++, EnemyType.SKITTER,
                            e.x + (float) Math.cos(a) * 24f,
                            e.y + (float) Math.sin(a) * 24f,
                            15f * hpScale, e.speed * 1.35f, random.nextFloat() * 6.283f);
                    babies.add(child);
                }
                emit(EventType.SPLIT, e.x, e.y, 2f);
            }
        }
        enemies.addAll(babies);
        enemies.addAll(pendingEnemies);
        pendingEnemies.clear();
        removeDeadShots();
        removeDeadHazards();
    }

    private void removeDeadShots() {
        Iterator<Shot> iterator = shots.iterator();
        while (iterator.hasNext()) if (iterator.next().dead) iterator.remove();
    }

    private void removeDeadHazards() {
        Iterator<Hazard> iterator = hazards.iterator();
        while (iterator.hasNext()) if (iterator.next().dead) iterator.remove();
    }

    private void checkWaveEnd() {
        if (state != RunState.RUNNING || waveIntro > 0f || spawnsRemaining > 0f
                || !enemies.isEmpty() || !hazards.isEmpty() || waveTime < 2f) return;
        waveBonus = Math.max(0, Math.round((240f - waveTime * 2f) * (1f + wave * 0.15f)));
        score += waveBonus;
        charge = Math.min(maxCharge, charge + 18f);
        if (!endless && wave >= CAMPAIGN_WAVES) {
            state = RunState.VICTORY;
            aimHeld = false;
            beamActive = false;
            emit(EventType.VICTORY, CENTER_X, CENTER_Y, score);
        } else {
            state = RunState.DRAFT;
            aimHeld = false;
            beamActive = false;
            offers = Upgrades.offerThree(this);
            emit(EventType.WAVE_CLEAR, CENTER_X, CENTER_Y, waveBonus);
        }
    }

    public void chooseUpgrade(int index) {
        if (state != RunState.DRAFT || index < 0 || index >= offers.size()) return;
        Upgrade selected = offers.get(index);
        selected.effect.apply(this);
        upgradeLevels.put(selected.id, upgradeLevel(selected.id) + 1);
        emit(EventType.UPGRADE, CENTER_X, CENTER_Y, index);
        offers = new ArrayList<>();
        startWave(wave + 1);
    }

    public void setAiming(boolean held, Float angle) {
        if (state != RunState.RUNNING) {
            aimHeld = false;
            beamActive = false;
            return;
        }
        aimHeld = held;
        if (angle != null) aimAngle = angle;
        if (!held) beamActive = false;
        if (held && angle != null) updateAimAssist();
    }

    public void adjustPower(PowerSystem system, int delta) {
        if (state != RunState.RUNNING && state != RunState.DRAFT && state != RunState.PAUSED) return;
        if (delta > 0) {
            if (reservePower <= 0) return;
            reservePower--;
            switch (system) {
                case LIGHT: lightPower++; break;
                case CANNON: cannonPower++; break;
                case SHIELD:
                    shieldPower++;
                    shield = Math.min(shieldMax(), shield + 12f);
                    break;
            }
        } else if (delta < 0) {
            int current = power(system);
            if (current <= 0) return;
            switch (system) {
                case LIGHT:
                    lightPower--;
                    if (lightPower == 0) beamActive = false;
                    break;
                case CANNON: cannonPower--; break;
                case SHIELD:
                    shieldPower--;
                    shield = Math.min(shield, shieldMax());
                    break;
            }
            reservePower++;
        }
        emit(EventType.UI, CENTER_X, CENTER_Y, system.ordinal());
    }

    public int power(PowerSystem system) {
        switch (system) {
            case LIGHT: return lightPower;
            case CANNON: return cannonPower;
            case SHIELD: return shieldPower;
            default: return 0;
        }
    }

    public boolean triggerPulse() {
        if (state != RunState.RUNNING || pulseCooldown > 0f || charge < pulseCost()) return false;
        charge -= pulseCost();
        pulseCooldown = pulseCooldownMax();
        float radius = pulseRadius();
        float damage = 34f + cannonPower * 9f;
        for (Enemy e : enemies) {
            if (e.dead) continue;
            float dx = e.x - CENTER_X;
            float dy = e.y - CENTER_Y;
            float distance = Math.max(1f, (float) Math.sqrt(dx * dx + dy * dy));
            if (distance <= radius + e.radius) {
                damageEnemy(e, damage, DamageSource.PULSE);
                if (!e.dead && e.type != EnemyType.BOSS) {
                    float push = e.type == EnemyType.BRUTE ? 45f : 95f;
                    e.x += dx / distance * push;
                    e.y += dy / distance * push;
                    if (e.type == EnemyType.LEECH) e.latched = false;
                }
            }
        }
        for (Hazard h : hazards) {
            float dx = h.x - CENTER_X;
            float dy = h.y - CENTER_Y;
            if (dx * dx + dy * dy <= radius * radius) killHazard(h);
        }
        cleanupDead();
        emit(EventType.PULSE, CENTER_X, CENTER_Y, radius);
        return true;
    }

    void damageLighthouse(float amount) {
        if (state != RunState.RUNNING || invulnerableTimer > 0f || amount <= 0f) return;
        sinceDamage = 0f;
        damageFlash = 1f;
        float remaining = amount;
        if (shieldPower > 0 && shield > 0f) {
            float absorbed = Math.min(shield, remaining);
            shield -= absorbed;
            remaining -= absorbed;
            if (absorbed > 0f) emit(EventType.SHIELD_HIT, CENTER_X, CENTER_Y, absorbed);
        }
        if (remaining > 0f) {
            hull = Math.max(0f, hull - remaining);
            emit(EventType.HULL_HIT, CENTER_X, CENTER_Y, remaining);
        }
        if (hull <= 0f) {
            if (reviveAvailable) {
                reviveAvailable = false;
                hull = maxHull * 0.35f;
                charge = maxCharge;
                shield = shieldMax();
                invulnerableTimer = 2.5f;
                for (Enemy e : enemies) {
                    float dx = e.x - CENTER_X;
                    float dy = e.y - CENTER_Y;
                    if (dx * dx + dy * dy < 370f * 370f && e.type != EnemyType.BOSS) {
                        e.dead = true;
                        e.suicide = true;
                    } else if (e.type == EnemyType.BOSS) {
                        float d = Math.max(1f, (float) Math.sqrt(dx * dx + dy * dy));
                        e.x += dx / d * 150f;
                        e.y += dy / d * 150f;
                    }
                }
                for (Hazard h : hazards) h.dead = true;
                // Removal is deferred to the simulation's cleanup phase. Cleaning here
                // could mutate the enemy list while updateEnemies() is iterating it.
                emit(EventType.REVIVE, CENTER_X, CENTER_Y, 1f);
            } else {
                state = RunState.GAME_OVER;
                aimHeld = false;
                beamActive = false;
                emit(EventType.GAME_OVER, CENTER_X, CENTER_Y, score);
            }
        }
    }

    public float shieldMax() {
        return shieldPower * (24f + shieldBonus);
    }

    public float beamRange() {
        return (390f + lightPower * 38f) * beamRangeMult * stormBeamRange;
    }

    public float beamHalfAngle() {
        return (0.075f + lightPower * 0.014f) * beamWidthMult;
    }

    public float pulseCost() {
        return 30f * pulseCostMult;
    }

    public float pulseCooldownMax() {
        return 7f * pulseCooldownMult;
    }

    public float pulseRadius() {
        return 250f + lightPower * 16f;
    }

    public float cannonShotCost() {
        return 1.2f + cannonPower * 0.25f;
    }

    public float comboMultiplier() {
        return 1f + Math.min(4f, (combo / 4) * 0.5f);
    }

    public int upgradeLevel(String id) {
        Integer level = upgradeLevels.get(id);
        return level == null ? 0 : level;
    }

    public int threatsRemaining() {
        return spawnsRemaining + enemies.size() + hazards.size();
    }

    public List<Upgrade> offers() {
        return offers;
    }

    /** Drains presentation events; the simulation never depends on the renderer consuming them. */
    public List<GameEvent> pollEvents() {
        if (events.isEmpty()) return new ArrayList<>();
        List<GameEvent> result = new ArrayList<>(events);
        events.clear();
        return result;
    }

    private void emit(EventType type, float x, float y, float value) {
        if (events.size() > 240) events.remove(0);
        events.add(new GameEvent(type, x, y, value));
    }

    static float angleDelta(float a, float b) {
        float d = a - b;
        while (d > Math.PI) d -= (float) (Math.PI * 2);
        while (d < -Math.PI) d += (float) (Math.PI * 2);
        return d;
    }
}
