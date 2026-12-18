package ru.lastlight.beacon.game;

import android.content.Context;
import android.content.SharedPreferences;

/** Local-only records and settings. The app has no analytics or network permission. */
final class RecordStore {
    private static final String PREFS = "last_light_records";
    private final SharedPreferences preferences;

    static final class Stats {
        int bestScore;
        int bestWave;
        int totalKills;
        int runs;
        int victories;
        boolean muted;
        boolean tutorialSeen;
    }

    RecordStore(Context context) {
        preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    Stats load() {
        Stats stats = new Stats();
        stats.bestScore = preferences.getInt("best_score", 0);
        stats.bestWave = preferences.getInt("best_wave", 0);
        stats.totalKills = preferences.getInt("total_kills", 0);
        stats.runs = preferences.getInt("runs", 0);
        stats.victories = preferences.getInt("victories", 0);
        stats.muted = preferences.getBoolean("muted", false);
        stats.tutorialSeen = preferences.getBoolean("tutorial_seen", false);
        return stats;
    }

    void save(Stats stats) {
        preferences.edit()
                .putInt("best_score", stats.bestScore)
                .putInt("best_wave", stats.bestWave)
                .putInt("total_kills", stats.totalKills)
                .putInt("runs", stats.runs)
                .putInt("victories", stats.victories)
                .putBoolean("muted", stats.muted)
                .putBoolean("tutorial_seen", stats.tutorialSeen)
                .apply();
    }
}
