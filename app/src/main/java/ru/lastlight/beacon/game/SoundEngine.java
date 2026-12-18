package ru.lastlight.beacon.game;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.SoundPool;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

import ru.lastlight.beacon.R;

/** Small original PCM sound set, loaded locally through SoundPool. */
final class SoundEngine implements SoundPool.OnLoadCompleteListener {
    private final SoundPool pool;
    private final Map<Integer, Integer> samples = new HashMap<>();
    private final Set<Integer> loaded = new HashSet<>();
    private boolean muted;
    private boolean released;
    private boolean ambientRequested = true;
    private boolean beamRequested;
    private int ambientStream;
    private int beamStream;

    SoundEngine(Context context) {
        AudioAttributes attributes = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_GAME)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build();
        pool = new SoundPool.Builder().setMaxStreams(10).setAudioAttributes(attributes).build();
        pool.setOnLoadCompleteListener(this);
        int[] ids = {R.raw.ambient, R.raw.beam, R.raw.shot, R.raw.orbital, R.raw.hit,
                R.raw.explosion, R.raw.hull, R.raw.shield, R.raw.pulse, R.raw.wave,
                R.raw.upgrade, R.raw.revive, R.raw.ui, R.raw.no_charge};
        for (int id : ids) samples.put(id, pool.load(context, id, 1));
    }

    @Override
    public void onLoadComplete(SoundPool soundPool, int sampleId, int status) {
        if (status != 0 || released) return;
        loaded.add(sampleId);
        if (sampleId == samples.get(R.raw.ambient) && ambientRequested && !muted) {
            ambientStream = playLoop(R.raw.ambient, 0.24f);
        }
        if (sampleId == samples.get(R.raw.beam) && beamRequested && !muted) {
            beamStream = playLoop(R.raw.beam, 0.20f);
        }
    }

    private int playLoop(int resource, float volume) {
        Integer sample = samples.get(resource);
        if (muted || sample == null || !loaded.contains(sample)) return 0;
        return pool.play(sample, volume, volume, 1f, -1, 1f);
    }

    void play(int resource, float volume) {
        play(resource, volume, 1f);
    }

    void play(int resource, float volume, float rate) {
        Integer sample = samples.get(resource);
        if (muted || released || sample == null || !loaded.contains(sample)) return;
        pool.play(sample, volume, volume, 1f, 0, rate);
    }

    void setBeam(boolean active) {
        beamRequested = active;
        if (released) return;
        if (!active || muted) {
            if (beamStream != 0) pool.stop(beamStream);
            beamStream = 0;
        } else if (beamStream == 0) {
            beamStream = playLoop(R.raw.beam, 0.20f);
        }
    }

    void setAmbient(boolean active) {
        ambientRequested = active;
        if (released) return;
        if (!active || muted) {
            if (ambientStream != 0) pool.stop(ambientStream);
            ambientStream = 0;
        } else if (ambientStream == 0) {
            ambientStream = playLoop(R.raw.ambient, 0.24f);
        }
    }

    void setMuted(boolean value) {
        muted = value;
        if (muted) {
            setBeam(false);
            if (ambientStream != 0) pool.stop(ambientStream);
            ambientStream = 0;
        } else {
            if (ambientRequested && ambientStream == 0) ambientStream = playLoop(R.raw.ambient, 0.24f);
            if (beamRequested && beamStream == 0) beamStream = playLoop(R.raw.beam, 0.20f);
        }
    }

    void pause() {
        setBeam(false);
        if (!released) pool.autoPause();
    }

    void resume() {
        if (!released) pool.autoResume();
    }

    void release() {
        if (released) return;
        released = true;
        pool.release();
        samples.clear();
        loaded.clear();
    }
}
