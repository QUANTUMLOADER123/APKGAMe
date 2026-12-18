#!/usr/bin/env python3
"""Generate launcher icons for VOIDFALL (no PIL needed, pure stdlib PNG writer)."""
import zlib, struct, math, os

def write_png(path, w, h, pixels):
    raw = b''.join(b'\x00' + b''.join(struct.pack('BBBB', *p) for p in row) for row in pixels)
    def chunk(t, data):
        c = struct.pack('>I', len(data)) + t + data
        return c + struct.pack('>I', zlib.crc32(t + data) & 0xffffffff)
    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9))
    png += chunk(b'IEND', b'')
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f:
        f.write(png)

def in_triangle(px, py, pts):
    # barycentric sign method
    def sign(x1, y1, x2, y2, x3, y3):
        return (x1 - x3) * (y2 - y3) - (x2 - x3) * (y1 - y3)
    d1 = sign(px, py, pts[0][0], pts[0][1], pts[1][0], pts[1][1])
    d2 = sign(px, py, pts[1][0], pts[1][1], pts[2][0], pts[2][1])
    d3 = sign(px, py, pts[2][0], pts[2][1], pts[0][0], pts[0][1])
    has_neg = (d1 < 0) or (d2 < 0) or (d3 < 0)
    has_pos = (d1 > 0) or (d2 > 0) or (d3 > 0)
    return not (has_neg and has_pos)

def render(size):
    # ship triangle pointing up, in unit coords
    ship = [(0.50, 0.16), (0.26, 0.80), (0.74, 0.80)]
    glow = [(0.50, 0.10), (0.20, 0.86), (0.80, 0.86)]
    pixels = []
    for y in range(size):
        row = []
        v = y / size
        for x in range(size):
            u = x / size
            # background: dark navy with radial glow toward center
            d = math.hypot(u - 0.5, v - 0.5) * 1.4
            bg = max(0.0, 1.0 - d)
            r = int(4 + 10 * bg)
            g = int(6 + 14 * bg)
            b = int(16 + 34 * bg)
            a = 255
            # glow pass
            if in_triangle(u, v, glow):
                r = min(255, r + 30)
                g = min(255, g + 90)
                b = min(255, b + 110)
            # ship body
            if in_triangle(u, v, ship):
                r, g, b = 140, 240, 255
            # cockpit dot
            if math.hypot(u - 0.5, v - 0.52) < 0.055:
                r, g, b = 255, 255, 255
            # engine flame
            if 0.44 < u < 0.56 and 0.80 < v < 0.90:
                r, g, b = 255, 150, 60
            row.append((r, g, b, a))
        pixels.append(row)
    return pixels

base = os.path.join(os.path.dirname(__file__), '..', 'app', 'src', 'main', 'res')
for name, size in [('mipmap-mdpi', 48), ('mipmap-hdpi', 72), ('mipmap-xhdpi', 96),
                   ('mipmap-xxhdpi', 144), ('mipmap-xxxhdpi', 192)]:
    p = os.path.join(base, name, 'ic_launcher.png')
    write_png(p, size, size, render(size))
    print('wrote', p, size)
print('done')
