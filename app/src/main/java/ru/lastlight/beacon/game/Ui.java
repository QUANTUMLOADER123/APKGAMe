package ru.lastlight.beacon.game;

import android.graphics.RectF;

/** Shared logical-coordinate hit targets, kept in sync with GameRenderer. */
final class Ui {
    static final RectF MUTE = new RectF(38, 38, 112, 112);
    static final RectF PAUSE = new RectF(918, 38, 1042, 112);
    static final RectF PULSE = new RectF(818, 1360, 982, 1524);

    static final RectF MENU_CAMPAIGN = new RectF(140, 1030, 940, 1150);
    static final RectF MENU_ENDLESS = new RectF(140, 1180, 940, 1300);
    static final RectF MENU_HELP = new RectF(140, 1330, 940, 1435);
    static final RectF HELP_CLOSE = new RectF(190, 1650, 890, 1760);

    static final RectF DRAFT_0 = new RectF(70, 430, 1010, 730);
    static final RectF DRAFT_1 = new RectF(70, 780, 1010, 1080);
    static final RectF DRAFT_2 = new RectF(70, 1130, 1010, 1430);

    static final RectF OVERLAY_PRIMARY = new RectF(170, 1170, 910, 1290);
    static final RectF OVERLAY_SECONDARY = new RectF(170, 1320, 910, 1440);
    static final RectF OVERLAY_TERTIARY = new RectF(170, 1470, 910, 1570);

    private Ui() {}

    static RectF draftCard(int index) {
        switch (index) {
            case 0: return DRAFT_0;
            case 1: return DRAFT_1;
            default: return DRAFT_2;
        }
    }

    static float cardX(PowerSystem system) {
        switch (system) {
            case LIGHT: return 40f;
            case CANNON: return 380f;
            default: return 720f;
        }
    }

    static RectF powerMinus(PowerSystem system) {
        float x = cardX(system);
        return new RectF(x + 18, 1735, x + 102, 1810);
    }

    static RectF powerPlus(PowerSystem system) {
        float x = cardX(system);
        return new RectF(x + 218, 1735, x + 302, 1810);
    }

    static boolean isArena(float x, float y) {
        return y > 225f && y < 1270f && x >= 0f && x <= GameEngine.WIDTH;
    }
}
