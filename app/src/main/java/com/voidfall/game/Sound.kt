package com.voidfall.game

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import kotlin.math.PI
import kotlin.math.floor
import kotlin.math.min
import kotlin.math.sin
import kotlin.random.Random

// Synthesized sound effects: PCM buffers generated in code, played via SoundPool.
class SoundFx {
    private var pool: SoundPool? = null
    private val ids = HashMap<String, Int>()
    private val lastPlay = HashMap<String, Long>()
    private val rnd = Random(42)
    private lateinit var cacheDir: java.io.File
    var muted = false

    fun init(ctx: Context) {
        cacheDir = ctx.cacheDir
        val attrs = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_GAME)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        pool = SoundPool.Builder().setMaxStreams(12).setAudioAttributes(attrs).build()
        add("shoot", makeTone(920f, 620f, 0.06f, WAVE_SQUARE, 0.16f))
        add("hit", makeTone(0f, 0f, 0.05f, WAVE_NOISE, 0.20f))
        add("pickup", makeTone(700f, 1180f, 0.08f, WAVE_SINE, 0.22f))
        add("levelup", makeArp(floatArrayOf(523f, 659f, 784f, 1046f), 0.09f, WAVE_SINE, 0.30f))
        add("hurt", makeTone(180f, 70f, 0.16f, WAVE_SAW, 0.32f))
        add("boom", makeBoom())
        add("click", makeTone(1250f, 1250f, 0.035f, WAVE_SINE, 0.20f))
        add("zap", makeTone(1500f, 180f, 0.09f, WAVE_SAW, 0.18f))
        add("nova", makeTone(200f, 520f, 0.22f, WAVE_SINE, 0.30f))
        add("heal", makeTone(520f, 880f, 0.16f, WAVE_SINE, 0.26f))
        add("die", makeTone(320f, 40f, 0.7f, WAVE_SAW, 0.35f))
        add("boss", makeTone(110f, 55f, 0.5f, WAVE_SAW, 0.35f))
        add("rocket", makeTone(300f, 900f, 0.12f, WAVE_NOISE, 0.14f))
    }

    private fun add(name: String, pcm: ShortArray) {
        val wav = toWav(pcm)
        val file = java.io.File(cacheDir, "voidfall_$name.wav")
        file.writeBytes(wav)
        val id = pool?.load(file.absolutePath, 1) ?: 0
        if (id != 0) ids[name] = id
    }

    fun play(name: String, rate: Float = 1f, vol: Float = 1f) {
        if (muted) return
        val p = pool ?: return
        val id = ids[name] ?: return
        val now = System.currentTimeMillis()
        val last = lastPlay[name] ?: 0L
        val minGap = when (name) {
            "shoot" -> 55L
            "hit" -> 45L
            "pickup" -> 40L
            else -> 0L
        }
        if (now - last < minGap) return
        lastPlay[name] = now
        val v = (0.55f * vol).coerceIn(0f, 1f)
        p.play(id, v, v, 1, 0, rate.coerceIn(0.5f, 2f))
    }

    fun release() {
        pool?.release()
        pool = null
    }

    private fun toWav(pcm: ShortArray): ByteArray {
        val sr = 44100
        val dataSize = pcm.size * 2
        val out = ByteArray(44 + dataSize)
        fun w32(off: Int, v: Int) {
            out[off] = (v and 0xFF).toByte()
            out[off + 1] = ((v shr 8) and 0xFF).toByte()
            out[off + 2] = ((v shr 16) and 0xFF).toByte()
            out[off + 3] = ((v shr 24) and 0xFF).toByte()
        }
        fun w16(off: Int, v: Int) {
            out[off] = (v and 0xFF).toByte()
            out[off + 1] = ((v shr 8) and 0xFF).toByte()
        }
        out[0] = 'R'.code.toByte(); out[1] = 'I'.code.toByte()
        out[2] = 'F'.code.toByte(); out[3] = 'F'.code.toByte()
        w32(4, 36 + dataSize)
        out[8] = 'W'.code.toByte(); out[9] = 'A'.code.toByte()
        out[10] = 'V'.code.toByte(); out[11] = 'E'.code.toByte()
        out[12] = 'f'.code.toByte(); out[13] = 'm'.code.toByte()
        out[14] = 't'.code.toByte(); out[15] = ' '.code.toByte()
        w32(16, 16)
        w16(20, 1)          // PCM
        w16(22, 1)          // mono
        w32(24, sr)
        w32(28, sr * 2)
        w16(32, 2)
        w16(34, 16)
        out[36] = 'd'.code.toByte(); out[37] = 'a'.code.toByte()
        out[38] = 't'.code.toByte(); out[39] = 'a'.code.toByte()
        w32(40, dataSize)
        for (i in pcm.indices) {
            val v = pcm[i].toInt()
            out[44 + i * 2] = (v and 0xFF).toByte()
            out[44 + i * 2 + 1] = ((v shr 8) and 0xFF).toByte()
        }
        return out
    }

    private fun makeTone(fA: Float, fB: Float, dur: Float, wave: Int, vol: Float): ShortArray {
        val sr = 44100
        val n = (sr * dur).toInt()
        val buf = ShortArray(n)
        var phase = 0.0
        for (i in 0 until n) {
            val t = i.toFloat() / n
            val f = if (wave == WAVE_NOISE) 0f else fA + (fB - fA) * t
            phase += 2 * PI * f / sr
            val env = (1 - t) * (1 - t) * min(1f, t * 30f + 0.15f)
            val s = when (wave) {
                WAVE_SINE -> sin(phase)
                WAVE_SQUARE -> if (sin(phase) >= 0) 0.7 else -0.7
                WAVE_SAW -> {
                    val cyc = phase / (2 * PI)
                    2 * (cyc - floor(cyc)) - 1
                }
                else -> rnd.nextDouble() * 2 - 1
            }
            buf[i] = (s * env * vol * 32767).toInt().toShort()
        }
        return buf
    }

    private fun makeArp(freqs: FloatArray, noteDur: Float, wave: Int, vol: Float): ShortArray {
        val sr = 44100
        val per = (sr * noteDur).toInt()
        val buf = ShortArray(per * freqs.size)
        var phase = 0.0
        for (i in buf.indices) {
            val idx = i / per
            val t = (i % per).toFloat() / per
            phase += 2 * PI * freqs[idx] / sr
            val env = (1 - t * 0.6f) * min(1f, t * 30f + 0.2f)
            buf[i] = (sin(phase) * env * vol * 32767).toInt().toShort()
        }
        return buf
    }

    private fun makeBoom(): ShortArray {
        val sr = 44100
        val n = (sr * 0.45f).toInt()
        val buf = ShortArray(n)
        var phase = 0.0
        var lp = 0.0
        for (i in 0 until n) {
            val t = i.toFloat() / n
            phase += 2 * PI * (95f * (1 - t * 0.6f)) / sr
            val noise = rnd.nextFloat() * 2 - 1
            lp += 0.25 * (noise - lp)
            val env = (1 - t) * (1 - t)
            val s = lp * 1.6 + sin(phase) * 0.8
            buf[i] = (s * env * 0.5f * 32767).toInt().toShort()
        }
        return buf
    }

    companion object {
        const val WAVE_SINE = 0
        const val WAVE_SQUARE = 1
        const val WAVE_SAW = 2
        const val WAVE_NOISE = 3
    }
}
