package ru.lastlight.beacon.game;

import java.util.HashSet;
import java.util.Set;

/** Pure Java model types. No Android classes are used in the simulation. */
enum RunState { MENU, RUNNING, DRAFT, PAUSED, GAME_OVER, VICTORY }

enum EnemyType {
    DRIFTER(30, 43, 24, 12, 100),
    SKITTER(19, 88, 17, 8, 140),
    BRUTE(155, 29, 38, 25, 300),
    LEECH(48, 57, 22, 7, 220),
    SPLITTER(72, 45, 30, 16, 240),
    BOSS(1850, 23, 78, 45, 5000);

    final float baseHp;
    final float baseSpeed;
    final float radius;
    final float damage;
    final int points;

    EnemyType(float baseHp, float baseSpeed, float radius, float damage, int points) {
        this.baseHp = baseHp;
        this.baseSpeed = baseSpeed;
        this.radius = radius;
        this.damage = damage;
        this.points = points;
    }
}

enum Storm {
    FIRST_LIGHT("ПЕРВЫЙ СВЕТ", "Шторм ещё спит. Проверьте системы."),
    VEIL("ПЕЛЕНА", "Дальность луча снижена на 22%."),
    CROSSWIND("ПОПЕРЕЧНЫЙ ВЕТЕР", "Гарпуны уводит в сторону."),
    DEAD_CHARGE("МЁРТВЫЙ ЗАРЯД", "Заряд восстанавливается на 35% медленнее."),
    RED_TIDE("КРАСНЫЙ ПРИЛИВ", "Бронь и делящиеся твари."),
    STATIC("СТАТИКА", "Щит заряжается на 45% медленнее."),
    EYE("ГЛАЗ ШТОРМА", "Чудовище вышло на охоту.");

    final String title;
    final String description;

    Storm(String title, String description) {
        this.title = title;
        this.description = description;
    }
}

enum PowerSystem { LIGHT, CANNON, SHIELD }

enum EventType {
    SHOT, ORBITAL_SHOT, ENEMY_HIT, ENEMY_DEATH, SHIELD_HIT, HULL_HIT,
    PULSE, WAVE_START, WAVE_CLEAR, UPGRADE, GAME_OVER, VICTORY, REVIVE,
    SPLIT, HAZARD_DEATH, UI, NO_CHARGE
}

final class GameEvent {
    final EventType type;
    final float x;
    final float y;
    final float value;

    GameEvent(EventType type, float x, float y, float value) {
        this.type = type;
        this.x = x;
        this.y = y;
        this.value = value;
    }
}

final class Enemy {
    final int id;
    final EnemyType type;
    float x;
    float y;
    float hp;
    final float maxHp;
    final float speed;
    final float radius;
    final float damage;
    final float phase;
    float age;
    float hitFlash;
    float marked;
    float attackTimer;
    float summonTimer;
    float orbitAngle;
    boolean latched;
    boolean dead;
    boolean suicide;

    Enemy(int id, EnemyType type, float x, float y, float hp, float speed, float phase) {
        this.id = id;
        this.type = type;
        this.x = x;
        this.y = y;
        this.hp = hp;
        this.maxHp = hp;
        this.speed = speed;
        this.radius = type.radius;
        this.damage = type.damage;
        this.phase = phase;
        this.orbitAngle = phase;
        this.attackTimer = 1.8f;
        this.summonTimer = 5.5f;
    }
}

final class Shot {
    float x;
    float y;
    float vx;
    float vy;
    float damage;
    float life;
    float radius = 7;
    int pierce;
    float curve;
    boolean orbital;
    boolean dead;
    final Set<Integer> hitIds = new HashSet<>();

    Shot(float x, float y, float vx, float vy, float damage, float life, int pierce) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.damage = damage;
        this.life = life;
        this.pierce = pierce;
    }
}

final class Hazard {
    float x;
    float y;
    float vx;
    float vy;
    float hp;
    float maxHp;
    float radius = 18;
    float age;
    boolean dead;

    Hazard(float x, float y, float vx, float vy, float hp) {
        this.x = x;
        this.y = y;
        this.vx = vx;
        this.vy = vy;
        this.hp = hp;
        this.maxHp = hp;
    }
}
