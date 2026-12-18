#!/usr/bin/env python3
"""Generate launcher icons (pure Python PNG writer) for VoidRift."""
import struct, zlib, math, os

SIZES = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
SS = 4  # supersample

def write_png(path, w, h, pixels):  # pixels: bytes RGB
    raw = b"".join(b"\x00" + pixels[y * w * 3:(y + 1) * w * 3] for y in range(h))
    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    open(path, "wb").write(png)

def rounded_rect_sdf(x, y, hw, hh, r):
    qx = abs(x) - (hw - r)
    qy = abs(y) - (hh - r)
    return math.hypot(max(qx, 0), max(qy, 0)) + min(max(qx, qy), 0) - r

def render(size):
    W = size * SS
    img = bytearray(W * W * 3)
    cx = cy = W / 2
    hw = hh = W / 2 - W * 0.02
    r = W * 0.22
    for py in range(W):
        for px in range(W):
            x = px + 0.5 - cx
            y = py + 0.5 - cy
            # background rounded rect
            d = rounded_rect_sdf(x, y, hw, hh, r)
            cov = min(1.0, max(0.0, 0.5 - d))  # AA coverage
            if cov <= 0:
                continue
            # base vertical gradient
            t = (py / W)
            br = int(10 + 12 * (1 - t)); bg = int(16 + 14 * (1 - t)); bb = int(38 + 22 * (1 - t))
            # subtle vignette
            vn = 1.0 - 0.35 * min(1.0, math.hypot(x, y) / (W * 0.62))
            br = int(br * vn); bg = int(bg * vn); bb = int(bb * vn)

            # --- shard (diamond crystal) ---
            # diamond sdf: |x|/a + |y|/b <= 1
            a = W * 0.20; b = W * 0.30
            dd = abs(x) / a + abs(y) / b - 1.0
            shard_cov = min(1.0, max(0.0, 0.5 - dd * W * 0.5))
            if shard_cov > 0:
                # vertical gradient cyan->magenta inside shard
                st = (y / b + 1) / 2
                sr = int(34 + (232 - 34) * st * 0.55)
                sg = int(211 + (121 - 211) * st * 0.55)
                sb = int(238 + (249 - 238) * st * 0.55)
                # core white rift line
                core = abs(x) < W * 0.012
                if core:
                    sr = sg = sb = 235
                # inner highlight
                if abs(x) < a * 0.35 and abs(y) < b * 0.75:
                    sr = min(255, sr + 26); sg = min(255, sg + 26); sb = min(255, sb + 26)
                br = int(br * (1 - shard_cov) + sr * shard_cov)
                bg = int(bg * (1 - shard_cov) + sg * shard_cov)
                bb = int(bb * (1 - shard_cov) + sb * shard_cov)

            # --- glow around shard ---
            gl = math.exp(-(abs(x) / a + abs(y) / b) * 1.6)
            if gl > 0.02:
                br = min(255, int(br + 34 * gl))
                bg = min(255, int(bg + 211 * gl * 0.8))
                bb = min(255, int(bb + 238 * gl * 0.8))

            # small orbit dot
            dx = x - W * 0.24; dy = y + W * 0.22
            dd2 = math.hypot(dx, dy)
            if dd2 < W * 0.045:
                k = max(0.0, min(1.0, (W * 0.045 - dd2) / (W * 0.01)))
                br = int(br * (1 - k) + 163 * k)
                bg = int(bg * (1 - k) + 230 * k)
                bb = int(bb * (1 - k) + 53 * k)

            i = (py * W + px) * 3
            img[i] = min(255, int(br * cov)); img[i + 1] = min(255, int(bg * cov)); img[i + 2] = min(255, int(bb * cov))

    # box downscale
    out = bytearray(size * size * 3)
    for y in range(size):
        for x in range(size):
            rs = gs = bs = 0
            for oy in range(SS):
                for ox in range(SS):
                    j = ((y * SS + oy) * W + x * SS + ox) * 3
                    rs += img[j]; gs += img[j + 1]; bs += img[j + 2]
            n = SS * SS
            k = (y * size + x) * 3
            out[k] = rs // n; out[k + 1] = gs // n; out[k + 2] = bs // n
    return bytes(out)

base = os.path.join(os.path.dirname(__file__), "project", "res")
for dpi, size in SIZES.items():
    d = os.path.join(base, "mipmap-" + dpi)
    os.makedirs(d, exist_ok=True)
    pix = render(size)
    write_png(os.path.join(d, "ic_launcher.png"), size, size, pix)
    print("icon", dpi, size)
print("done")
