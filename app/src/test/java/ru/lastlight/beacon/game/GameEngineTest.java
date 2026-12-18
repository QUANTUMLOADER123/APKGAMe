package ru.lastlight.beacon.game;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Before;
import org.junit.Test;

public class GameEngineTest {
    private GameEngine game;

    @Before
    public void setUp() {
        game = new GameEngine(42L);
        game.startNewRun(false, 42L);
        neutralizeSpawner();
    }

    private void neutralizeSpawner() {
        game.waveIntro = 0f;
        game.spawnsRemaining = 999;
        game.spawnTimer = 999f;
        game.enemies.clear();
        game.hazards.clear();
        game.shots.clear();
        game.pollEvents();
    }

    private static void step(GameEngine engine, float seconds) {
        int frames = (int) Math.ceil(seconds / 0.05f);
        for (int i = 0; i < frames; i++) engine.update(0.05f);
    }

    @Test
    public void powerRoutingConservesFinitePhases() {
        assertEquals(6, game.lightPower + game.cannonPower + game.shieldPower + game.reservePower);
        game.adjustPower(PowerSystem.LIGHT, 1);
        assertEquals(3, game.lightPower);
        game.adjustPower(PowerSystem.CANNON, -1);
        assertEquals(1, game.cannonPower);
        assertEquals(1, game.reservePower);
        game.adjustPower(PowerSystem.SHIELD, 1);
        assertEquals(2, game.shieldPower);
        assertEquals(0, game.reservePower);
        assertEquals(6, game.lightPower + game.cannonPower + game.shieldPower + game.reservePower);
    }

    @Test
    public void beamDamagesOnlyInsideAimedSectorAndMarksTarget() {
        game.cannonPower = 0;
        Enemy inside = game.addEnemyAt(EnemyType.DRIFTER, GameEngine.CENTER_X + 210f, GameEngine.CENTER_Y);
        Enemy outside = game.addEnemyAt(EnemyType.DRIFTER, GameEngine.CENTER_X - 210f, GameEngine.CENTER_Y);
        float insideHp = inside.hp;
        float outsideHp = outside.hp;
        game.setAiming(true, 0f);
        step(game, 0.20f);
        assertTrue("beam should damage target in front", inside.hp < insideHp);
        assertTrue("beam should mark target", inside.marked > 0f);
        assertEquals("target behind the lighthouse must be safe", outsideHp, outside.hp, 0.001f);
    }

    @Test
    public void chargeDrainsWhileHeldAndRegeneratesAfterRelease() {
        game.cannonPower = 0;
        game.setAiming(true, 0f);
        float initial = game.charge;
        step(game, 0.50f);
        assertTrue(game.charge < initial);
        float drained = game.charge;
        game.setAiming(false, null);
        step(game, 0.50f);
        assertTrue(game.charge > drained);
    }

    @Test
    public void shieldAbsorbsBeforeHull() {
        game.shieldPower = 1;
        game.shield = game.shieldMax();
        float shield = game.shield;
        game.damageLighthouse(10f);
        assertEquals(100f, game.hull, 0.001f);
        assertEquals(shield - 10f, game.shield, 0.001f);
        game.damageLighthouse(1000f);
        assertEquals(RunState.GAME_OVER, game.state);
        assertEquals(0f, game.hull, 0.001f);
    }

    @Test
    public void splitterCreatesTwoSkittersWhenKilledByLight() {
        game.cannonPower = 0;
        Enemy splitter = game.addEnemyAt(EnemyType.SPLITTER, GameEngine.CENTER_X + 190f, GameEngine.CENTER_Y);
        splitter.hp = 1f;
        game.setAiming(true, 0f);
        step(game, 0.15f);
        assertEquals(2, game.enemies.size());
        assertEquals(EnemyType.SKITTER, game.enemies.get(0).type);
        assertEquals(EnemyType.SKITTER, game.enemies.get(1).type);
    }

    @Test
    public void pulseSpendsChargeAndHasCooldown() {
        game.cannonPower = 0;
        // A high-HP target isolates the pulse cost from the charge refund for kills.
        Enemy enemy = game.addEnemyAt(EnemyType.BRUTE, GameEngine.CENTER_X + 100f, GameEngine.CENTER_Y);
        float hp = enemy.hp;
        assertTrue(game.triggerPulse());
        assertEquals(100f - game.pulseCost(), game.charge, 0.001f);
        assertTrue(game.pulseCooldown > 0f);
        assertTrue(enemy.hp < hp || enemy.dead);
        assertFalse(game.triggerPulse());
    }

    @Test
    public void clearingWaveOffersThreeUpgradesAndChoiceStartsNextWave() {
        game.spawnsRemaining = 0;
        game.waveTime = 3f;
        game.update(0.05f);
        assertEquals(RunState.DRAFT, game.state);
        assertEquals(3, game.offers().size());
        game.chooseUpgrade(0);
        assertEquals(RunState.RUNNING, game.state);
        assertEquals(2, game.wave);
        assertEquals(1, game.upgradeLevels.size());
    }

    @Test
    public void lastSparkRevivesOnlyOnce() {
        game.shieldPower = 0;
        game.reviveAvailable = true;
        game.hull = 1f;
        game.damageLighthouse(10f);
        assertEquals(RunState.RUNNING, game.state);
        assertTrue(game.hull > 0f);
        assertFalse(game.reviveAvailable);
        assertTrue(game.invulnerableTimer > 0f);
        game.invulnerableTimer = 0f;
        game.hull = 1f;
        game.damageLighthouse(10f);
        assertEquals(RunState.GAME_OVER, game.state);
    }

    @Test
    public void sameSeedProducesSameFirstSpawn() {
        GameEngine first = new GameEngine(1234L);
        GameEngine second = new GameEngine(1234L);
        first.startNewRun(true, 1234L);
        second.startNewRun(true, 1234L);
        first.waveIntro = second.waveIntro = 0f;
        first.spawnTimer = second.spawnTimer = 0f;
        first.cannonPower = second.cannonPower = 0;
        first.update(0.05f);
        second.update(0.05f);
        assertEquals(first.enemies.size(), second.enemies.size());
        Enemy a = first.enemies.get(0);
        Enemy b = second.enemies.get(0);
        assertEquals(a.type, b.type);
        assertEquals(a.x, b.x, 0.001f);
        assertEquals(a.y, b.y, 0.001f);
        assertEquals(a.hp, b.hp, 0.001f);
    }
}
