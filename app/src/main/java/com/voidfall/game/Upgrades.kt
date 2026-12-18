package com.voidfall.game

// Upgrade definitions. kind: 0 = weapon, 1 = passive, 2 = instant heal
class UpgradeDef(val id: String, val name: String, val desc: String, val color: Int, val kind: Int, val idx: Int)

object Upgrades {
    val WEAPONS = listOf(
        UpgradeDef("pulse", "ИМПУЛЬС", "Автоматические импульсы по ближайшим врагам.", 0xFF22D3EE.toInt(), 0, 0),
        UpgradeDef("blades", "КЛИНКИ", "Клинки кружат вокруг корабля и ранят врагов.", 0xFFF472B6.toInt(), 0, 1),
        UpgradeDef("lightning", "МОЛНИЯ", "Разряд перескакивает между врагами.", 0xFFFDE047.toInt(), 0, 2),
        UpgradeDef("seekers", "РАКЕТЫ", "Самонаводящиеся ракеты с уроном по площади.", 0xFFFB923C.toInt(), 0, 3),
        UpgradeDef("nova", "НОВА", "Ударная волна с отбросом врагов.", 0xFFA78BFA.toInt(), 0, 4)
    )

    val PASSIVES = listOf(
        UpgradeDef("engine", "ДВИГАТЕЛЬ", "+8% к скорости полёта.", 0xFF34D399.toInt(), 1, 0),
        UpgradeDef("magnet", "МАГНИТ", "+35% к радиусу сбора осколков.", 0xFF60A5FA.toInt(), 1, 1),
        UpgradeDef("armor", "БРОНЯ", "+2 к броне: меньше входящего урона.", 0xFF94A3B8.toInt(), 1, 2),
        UpgradeDef("regen", "РЕГЕНЕРАЦИЯ", "+0.5 HP/сек к восстановлению.", 0xFF4ADE80.toInt(), 1, 3),
        UpgradeDef("crit", "КРИТ", "+8% шанс крита (двойной урон).", 0xFFF87171.toInt(), 1, 4),
        UpgradeDef("vitality", "ВИТАЛЬНОСТЬ", "+20 к макс. здоровью, лечение.", 0xFFF472B6.toInt(), 1, 5)
    )

    val HEAL = UpgradeDef("heal", "РЕМОНТ", "+40 HP прямо сейчас.", 0xFF4ADE80.toInt(), 2, 0)

    fun byId(id: String): UpgradeDef {
        for (w in WEAPONS) if (w.id == id) return w
        for (p in PASSIVES) if (p.id == id) return p
        return HEAL
    }
}

class Choice(val def: UpgradeDef, val fromLvl: Int, val toLvl: Int)
