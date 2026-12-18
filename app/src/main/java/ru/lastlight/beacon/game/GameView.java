package ru.lastlight.beacon.game;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.os.SystemClock;
import android.util.Log;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;

import java.util.List;
import java.util.Random;

import ru.lastlight.beacon.R;

/** Touch input, frame clock, local records and sound/event wiring. */
public final class GameView extends View {
    private static final int NO_POINTER = -1;

    private final GameEngine engine;
    private final GameRenderer renderer;
    private final SoundEngine sound;
    private final RecordStore recordStore;
    private RecordStore.Stats records;
    private final Random seedRandom = new Random();

    private float viewScale = 1f;
    private float offsetX;
    private float offsetY;
    private long lastFrameNanos;
    private int aimPointer = NO_POINTER;
    private boolean helpVisible;
    private boolean lifecyclePaused;
    private boolean runRecorded;
    private boolean newRecord;
    private RunState lastLoggedState;

    public GameView(Context context) {
        super(context);
        setFocusable(true);
        setFocusableInTouchMode(true);
        setKeepScreenOn(true);
        setBackgroundColor(Color.rgb(7, 23, 28));
        engine = new GameEngine(SystemClock.elapsedRealtimeNanos());
        renderer = new GameRenderer();
        sound = new SoundEngine(context);
        recordStore = new RecordStore(context);
        records = recordStore.load();
        sound.setMuted(records.muted);
        sound.setAmbient(true);
        lastFrameNanos = System.nanoTime();
        setContentDescription("Последний маяк. Держите палец в море, чтобы направлять луч. Enter начинает игру, Space включает разряд.");
    }

    @Override
    protected void onSizeChanged(int width, int height, int oldWidth, int oldHeight) {
        super.onSizeChanged(width, height, oldWidth, oldHeight);
        viewScale = Math.min(width / GameEngine.WIDTH, height / GameEngine.HEIGHT);
        offsetX = (width - GameEngine.WIDTH * viewScale) * 0.5f;
        offsetY = (height - GameEngine.HEIGHT * viewScale) * 0.5f;
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        long now = System.nanoTime();
        float dt = (now - lastFrameNanos) / 1_000_000_000f;
        lastFrameNanos = now;
        if (dt < 0f || dt > 0.25f) dt = 1f / 60f;
        if (!lifecyclePaused) {
            engine.update(dt);
            renderer.update(dt, engine);
            processEvents();
            sound.setBeam(engine.beamActive && !helpVisible);
            if (lastLoggedState != engine.state) {
                // Local, non-networked state markers make device smoke tests meaningful.
                Log.i("LastLightSMOKE", "state=" + engine.state + " wave=" + engine.wave);
                lastLoggedState = engine.state;
            }
        }
        canvas.drawColor(Color.rgb(7, 23, 28));
        canvas.save();
        canvas.translate(offsetX, offsetY);
        canvas.scale(viewScale, viewScale);
        renderer.draw(canvas, engine, helpVisible, records.muted, records, newRecord);
        canvas.restore();
        postInvalidateOnAnimation();
    }

    private void processEvents() {
        List<GameEvent> events = engine.pollEvents();
        for (GameEvent event : events) {
            renderer.handleEvent(event);
            switch (event.type) {
                case SHOT:
                    sound.play(R.raw.shot, 0.24f, 0.96f + seedRandom.nextFloat() * 0.08f);
                    break;
                case ORBITAL_SHOT:
                    sound.play(R.raw.orbital, 0.16f);
                    break;
                case ENEMY_HIT:
                    if (event.value >= 2f || seedRandom.nextFloat() < 0.12f) {
                        sound.play(R.raw.hit, event.value >= 2f ? 0.18f : 0.07f,
                                0.9f + seedRandom.nextFloat() * 0.2f);
                    }
                    break;
                case ENEMY_DEATH:
                    sound.play(R.raw.explosion, Math.min(0.52f, 0.18f + event.value * 0.04f),
                            event.value > 5f ? 0.65f : 0.9f + seedRandom.nextFloat() * 0.18f);
                    break;
                case SHIELD_HIT:
                    sound.play(R.raw.shield, 0.34f);
                    break;
                case HULL_HIT:
                    sound.play(R.raw.hull, 0.52f);
                    performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
                    break;
                case PULSE:
                    sound.play(R.raw.pulse, 0.68f);
                    performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
                    break;
                case WAVE_START:
                    sound.play(R.raw.wave, 0.38f);
                    break;
                case WAVE_CLEAR:
                    sound.play(R.raw.upgrade, 0.30f);
                    break;
                case UPGRADE:
                    sound.play(R.raw.upgrade, 0.48f);
                    performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                    break;
                case REVIVE:
                    sound.play(R.raw.revive, 0.72f);
                    performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
                    break;
                case HAZARD_DEATH:
                case SPLIT:
                    sound.play(R.raw.hit, 0.20f, 0.72f);
                    break;
                case NO_CHARGE:
                    sound.play(R.raw.no_charge, 0.32f);
                    break;
                case UI:
                    sound.play(R.raw.ui, 0.16f);
                    break;
                case GAME_OVER:
                    sound.play(R.raw.hull, 0.72f, 0.62f);
                    recordRun();
                    break;
                case VICTORY:
                    sound.play(R.raw.revive, 0.62f, 0.85f);
                    recordRun();
                    break;
                default:
                    break;
            }
        }
    }

    private void recordRun() {
        if (runRecorded || engine.state == RunState.MENU) return;
        runRecorded = true;
        int oldScore = records.bestScore;
        int oldWave = records.bestWave;
        newRecord = engine.score > oldScore || engine.wave > oldWave;
        records.bestScore = Math.max(oldScore, engine.score);
        records.bestWave = Math.max(oldWave, engine.wave);
        records.totalKills += engine.kills;
        records.runs++;
        if (engine.state == RunState.VICTORY) records.victories++;
        recordStore.save(records);
    }

    private void startRun(boolean endless) {
        helpVisible = false;
        runRecorded = false;
        newRecord = false;
        aimPointer = NO_POINTER;
        engine.startNewRun(endless, seedRandom.nextLong());
        Log.i("LastLightSMOKE", "run_started endless=" + endless);
        records.tutorialSeen = true;
        recordStore.save(records);
        sound.resume();
        sound.setAmbient(true);
        performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
        requestFocus();
    }

    private void returnToMenu() {
        if (engine.state != RunState.MENU) recordRun();
        engine.returnToMenu();
        helpVisible = false;
        aimPointer = NO_POINTER;
        newRecord = false;
        sound.setBeam(false);
    }

    private void toggleMute() {
        records.muted = !records.muted;
        recordStore.save(records);
        sound.setMuted(records.muted);
        if (!records.muted) sound.play(R.raw.ui, 0.22f);
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
        int action = event.getActionMasked();
        int index = event.getActionIndex();
        switch (action) {
            case MotionEvent.ACTION_DOWN:
            case MotionEvent.ACTION_POINTER_DOWN: {
                float x = logicalX(event, index);
                float y = logicalY(event, index);
                if (handleDown(x, y)) return true;
                if (!helpVisible && engine.state == RunState.RUNNING && aimPointer == NO_POINTER
                        && Ui.isArena(x, y)) {
                    aimPointer = event.getPointerId(index);
                    engine.setAiming(true, angleAt(x, y));
                    requestFocus();
                }
                return true;
            }
            case MotionEvent.ACTION_MOVE: {
                if (aimPointer != NO_POINTER) {
                    int pointerIndex = event.findPointerIndex(aimPointer);
                    if (pointerIndex >= 0) {
                        engine.setAiming(true, angleAt(logicalX(event, pointerIndex), logicalY(event, pointerIndex)));
                    }
                }
                return true;
            }
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_POINTER_UP: {
                if (event.getPointerId(index) == aimPointer) {
                    aimPointer = NO_POINTER;
                    engine.setAiming(false, null);
                }
                if (action == MotionEvent.ACTION_UP) {
                    aimPointer = NO_POINTER;
                    engine.setAiming(false, null);
                }
                return true;
            }
            case MotionEvent.ACTION_CANCEL:
                aimPointer = NO_POINTER;
                engine.setAiming(false, null);
                return true;
            default:
                return true;
        }
    }

    /** Returns true when the down was consumed by UI or by a non-arena region. */
    private boolean handleDown(float x, float y) {
        if (Ui.MUTE.contains(x, y)) {
            toggleMute();
            return true;
        }
        if (helpVisible) {
            if (Ui.HELP_CLOSE.contains(x, y)) {
                helpVisible = false;
                sound.play(R.raw.ui, 0.22f);
            }
            return true;
        }
        switch (engine.state) {
            case MENU:
                if (Ui.MENU_CAMPAIGN.contains(x, y)) startRun(false);
                else if (Ui.MENU_ENDLESS.contains(x, y)) startRun(true);
                else if (Ui.MENU_HELP.contains(x, y)) {
                    helpVisible = true;
                    sound.play(R.raw.ui, 0.20f);
                }
                return true;
            case RUNNING:
                if (Ui.PAUSE.contains(x, y)) {
                    engine.pause();
                    sound.setBeam(false);
                    return true;
                }
                if (Ui.PULSE.contains(x, y)) {
                    if (!engine.triggerPulse()) sound.play(R.raw.no_charge, 0.18f);
                    return true;
                }
                if (handlePowerButton(x, y)) return true;
                return !Ui.isArena(x, y);
            case DRAFT:
                if (handlePowerButton(x, y)) return true;
                for (int i = 0; i < engine.offers().size(); i++) {
                    if (Ui.draftCard(i).contains(x, y)) {
                        engine.chooseUpgrade(i);
                        return true;
                    }
                }
                return true;
            case PAUSED:
                if (Ui.OVERLAY_PRIMARY.contains(x, y) || Ui.PAUSE.contains(x, y)) {
                    engine.resume();
                    sound.resume();
                } else if (Ui.OVERLAY_SECONDARY.contains(x, y)) {
                    toggleMute();
                } else if (Ui.OVERLAY_TERTIARY.contains(x, y)) {
                    returnToMenu();
                }
                return true;
            case GAME_OVER:
            case VICTORY:
                if (Ui.OVERLAY_PRIMARY.contains(x, y)) startRun(engine.endless);
                else if (Ui.OVERLAY_SECONDARY.contains(x, y)) returnToMenu();
                return true;
            default:
                return true;
        }
    }

    private boolean handlePowerButton(float x, float y) {
        for (PowerSystem system : PowerSystem.values()) {
            if (Ui.powerMinus(system).contains(x, y)) {
                engine.adjustPower(system, -1);
                performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                return true;
            }
            if (Ui.powerPlus(system).contains(x, y)) {
                engine.adjustPower(system, 1);
                performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
                return true;
            }
        }
        return false;
    }

    private float angleAt(float x, float y) {
        float dx = x - GameEngine.CENTER_X;
        float dy = y - GameEngine.CENTER_Y;
        if (dx * dx + dy * dy < 400f) return engine.aimAngle;
        return (float) Math.atan2(dy, dx);
    }

    private float logicalX(MotionEvent event, int index) {
        return (event.getX(index) - offsetX) / viewScale;
    }

    private float logicalY(MotionEvent event, int index) {
        return (event.getY(index) - offsetY) / viewScale;
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_M) {
            toggleMute();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_SPACE && engine.state == RunState.RUNNING && !helpVisible) {
            engine.triggerPulse();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_P) {
            handleBack();
            return true;
        }
        if (keyCode == KeyEvent.KEYCODE_ENTER || keyCode == KeyEvent.KEYCODE_DPAD_CENTER) {
            if (helpVisible) helpVisible = false;
            else if (engine.state == RunState.MENU) startRun(false);
            else if (engine.state == RunState.PAUSED) engine.resume();
            else if (engine.state == RunState.DRAFT && !engine.offers().isEmpty()) engine.chooseUpgrade(0);
            else if (engine.state == RunState.GAME_OVER || engine.state == RunState.VICTORY) startRun(engine.endless);
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    /** Returns false only when the host should perform its normal back action. */
    public boolean handleBack() {
        if (helpVisible) {
            helpVisible = false;
            return true;
        }
        switch (engine.state) {
            case RUNNING:
                engine.pause();
                sound.setBeam(false);
                return true;
            case PAUSED:
                engine.resume();
                sound.resume();
                return true;
            case GAME_OVER:
            case VICTORY:
                returnToMenu();
                return true;
            case DRAFT:
                return true;
            case MENU:
            default:
                return false;
        }
    }

    public void onHostPause() {
        lifecyclePaused = true;
        aimPointer = NO_POINTER;
        engine.pause();
        sound.pause();
    }

    public void onHostResume() {
        lifecyclePaused = false;
        lastFrameNanos = System.nanoTime();
        sound.resume();
        postInvalidateOnAnimation();
    }

    public void onHostDestroy() {
        sound.release();
    }
}
