package ru.lastlight.beacon.game;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/** Draftable run modifiers. Each one changes a decision, not just a number on the HUD. */
final class Upgrade {
    final String id;
    final String title;
    final String description;
    final String tag;
    final int maxLevel;
    final UpgradeEffect effect;

    interface UpgradeEffect { void apply(GameEngine game); }

    Upgrade(String id, String title, String description, String tag, int maxLevel, UpgradeEffect effect) {
        this.id = id;
        this.title = title;
        this.description = description;
        this.tag = tag;
        this.maxLevel = maxLevel;
        this.effect = effect;
    }
}

final class Upgrades {
    private Upgrades() {}

    static List<Upgrade> all() {
        List<Upgrade> u = new ArrayList<>();
        u.add(new Upgrade("lens", "Собирающая линза", "Урон луча +25%. Точность важнее ширины.", "ЛУЧ", 4,
                g -> g.beamDamageMult *= 1.25f));
        u.add(new Upgrade("prism", "Веерная призма", "Сектор луча +35%, но урон −8%.", "ЛУЧ", 3,
                g -> { g.beamWidthMult *= 1.35f; g.beamDamageMult *= 0.92f; }));
        u.add(new Upgrade("capacitor", "Медный конденсатор", "Максимум заряда +25 и мгновенная заправка.", "ЕНЕРГИЯ", 4,
                g -> { g.maxCharge += 25; g.charge = g.maxCharge; }));
        u.add(new Upgrade("cooling", "Холодный контур", "Луч тратит на 20% меньше заряда.", "ЕНЕРГИЯ", 3,
                g -> g.beamDrainMult *= 0.80f));
        u.add(new Upgrade("phase", "Дополнительная фаза", "+1 мощность для свободного распределения.", "СИСТЕМА", 3,
                g -> { g.totalPower++; g.reservePower++; }));
        u.add(new Upgrade("harpoon", "Гарпунный замок", "Урон гарпунов +30%.", "ПУШКА", 4,
                g -> g.cannonDamageMult *= 1.30f));
        u.add(new Upgrade("ricochet", "Рикошет", "Гарпуны пробивают на одну цель больше.", "ПУШКА", 3,
                g -> g.bonusPierce++));
        u.add(new Upgrade("autoloader", "Автомат подачи", "Пушка перезаряжается на 18% быстрее.", "ПУШКА", 3,
                g -> g.cannonRateMult *= 0.82f));
        u.add(new Upgrade("hull", "Дубовый корпус", "Прочность +25 и ремонт на 25.", "КОРПУС", 4,
                g -> { g.maxHull += 25; g.hull = Math.min(g.maxHull, g.hull + 25); }));
        u.add(new Upgrade("aegis", "Солевой щит", "Щит +12 за фазу и быстрее восстановление.", "ЩИТ", 3,
                g -> { g.shieldBonus += 12; g.shieldRegenMult *= 1.25f; g.shield = g.shieldMax(); }));
        u.add(new Upgrade("pulse", "Громовый сердечник", "Разряд дешевле на 15% и быстрее на 20%.", "РАЗРЯД", 3,
                g -> { g.pulseCostMult *= 0.85f; g.pulseCooldownMult *= 0.80f; }));
        u.add(new Upgrade("resonance", "Резонанс", "Убийства возвращают +3 заряда; комбо живёт дольше.", "РИСК", 3,
                g -> { g.resonanceLevel++; g.comboWindowBonus += 0.45f; }));
        u.add(new Upgrade("orbital", "Чайка-сателлит", "Автономный спутник стреляет в ближайшую цель.", "СИСТЕМА", 3,
                g -> g.orbitalLevel++));
        u.add(new Upgrade("revive", "Последняя искра", "Один раз пережить смертельный удар и отбросить тварей.", "ШАНС", 1,
                g -> g.reviveAvailable = true));
        return u;
    }

    static List<Upgrade> offerThree(GameEngine game) {
        List<Upgrade> available = new ArrayList<>();
        for (Upgrade upgrade : all()) {
            int level = game.upgradeLevel(upgrade.id);
            if (level < upgrade.maxLevel) {
                if (!upgrade.id.equals("revive") || (game.wave >= 2 && !game.reviveAvailable)) {
                    available.add(upgrade);
                }
            }
        }
        Collections.shuffle(available, game.random);
        return new ArrayList<>(available.subList(0, Math.min(3, available.size())));
    }

    static Upgrade byId(String id) {
        for (Upgrade upgrade : all()) {
            if (upgrade.id.equals(id)) return upgrade;
        }
        throw new IllegalArgumentException("Unknown upgrade: " + id);
    }
}
