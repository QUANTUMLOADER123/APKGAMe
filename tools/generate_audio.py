#!/usr/bin/env python3
"""Generate the game's original mono PCM sound set using only the stdlib."""
from pathlib import Path
import math
import random
import struct
import wave

RATE = 22050
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "app" / "src" / "main" / "res" / "raw"
OUT.mkdir(parents=True, exist_ok=True)
TAU = math.tau


def save(name, samples):
    peak = max(1.0, max(abs(x) for x in samples))
    pcm = b"".join(struct.pack("<h", int(max(-1, min(1, x / peak)) * 32000)) for x in samples)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(RATE)
        wav.writeframes(pcm)


def timeline(seconds):
    return [i / RATE for i in range(int(seconds * RATE))]


def smooth_noise(rng, count, smoothing=18):
    raw = [rng.uniform(-1, 1) for _ in range(count + smoothing)]
    result = []
    for i in range(count):
        result.append(sum(raw[i:i + smoothing]) / smoothing)
    return result


def loop_edges(samples, fade=0.08):
    n = min(int(fade * RATE), len(samples) // 3)
    for i in range(n):
        a = i / n
        samples[i] *= a
        samples[-1 - i] *= a
    return samples


rng = random.Random(5078919)

# Low sea wind with a slow, periodic swell. Kept quiet under effects.
t = timeline(8)
noise = smooth_noise(rng, len(t), 42)
ambient = []
for i, x in enumerate(t):
    swell = 0.55 + 0.25 * math.sin(TAU * x / 8) + 0.12 * math.sin(TAU * x / 4)
    ambient.append(0.24 * noise[i] * swell + 0.07 * math.sin(TAU * 55 * x)
                   + 0.035 * math.sin(TAU * 82.5 * x))
save("ambient", loop_edges(ambient, 0.3))

# Electrical lens hum; all tonal components complete integer cycles in one second.
t = timeline(1)
noise = smooth_noise(rng, len(t), 7)
beam = [0.13 * math.sin(TAU * 110 * x + 0.8 * math.sin(TAU * 2 * x))
        + 0.055 * math.sin(TAU * 220 * x) + 0.12 * noise[i] for i, x in enumerate(t)]
save("beam", loop_edges(beam, 0.04))

for name, duration in [("shot", .20), ("orbital", .16), ("hit", .10), ("explosion", .52),
                       ("hull", .42), ("shield", .28), ("pulse", 1.15), ("wave", 1.55),
                       ("upgrade", .85), ("revive", 1.8), ("ui", .09), ("no_charge", .32)]:
    t = timeline(duration)
    noise = smooth_noise(rng, len(t), 5)
    data = []
    for i, x in enumerate(t):
        p = x / duration
        if name == "shot":
            v = (math.sin(TAU * (520 * x - 900 * x * x)) * .32 + noise[i] * .3) * (1 - p) ** 2
        elif name == "orbital":
            v = math.sin(TAU * (880 * x + 600 * x * x)) * .25 * (1 - p) ** 2
        elif name == "hit":
            v = (noise[i] * .65 + math.sin(TAU * 170 * x) * .25) * (1 - p) ** 3
        elif name == "explosion":
            v = (noise[i] * .85 + math.sin(TAU * (95 * x - 30 * x * x)) * .35) * (1 - p) ** 2
        elif name == "hull":
            v = (math.sin(TAU * 62 * x) * .65 + noise[i] * .35) * math.exp(-7 * p)
        elif name == "shield":
            v = (math.sin(TAU * 330 * x) + .5 * math.sin(TAU * 495 * x)) * .22 * math.sin(math.pi * p) * (1 - p)
        elif name == "pulse":
            v = (math.sin(TAU * (75 * x + 90 * x * x)) * .5 + noise[i] * .5 * max(0, p - .25)) * math.sin(math.pi * min(1, p * 1.3)) * (1 - p * .55)
        elif name == "wave":
            freq = [220, 277.18, 329.63, 440][min(3, int(p * 4))]
            local = (p * 4) % 1
            v = (math.sin(TAU * freq * x) + .35 * math.sin(TAU * freq * 2.01 * x)) * .18 * math.exp(-4 * local) * math.sin(math.pi * p)
        elif name == "upgrade":
            freq = [329.63, 415.30, 493.88, 659.25][min(3, int(p * 4))]
            local = (p * 4) % 1
            v = math.sin(TAU * freq * x) * .25 * math.exp(-3 * local) * math.sin(math.pi * p)
        elif name == "revive":
            v = sum(math.sin(TAU * f * x) for f in (110, 164.81, 220, 329.63)) * .10 * math.sin(math.pi * p) * (1 - p * .4)
        elif name == "no_charge":
            v = (1 if math.sin(TAU * 75 * x) > 0 else -1) * .12 * (1 - p) * (0.4 + 0.6 * math.sin(TAU * 18 * x) ** 2)
        else:
            v = math.sin(TAU * 720 * x) * .18 * (1 - p) ** 2
        data.append(v)
    save(name, data)

print(f"Generated 14 original sounds in {OUT}")
