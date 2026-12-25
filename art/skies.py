"""Packs photographed skies (Poly Haven, CC0) into pictures the site can load.

    python -I skies.py folder_with_hdr_files ../public/film/real

Each picture covers the whole circle and the first 62 degrees above the horizon. Its middle looks straight down the
road. Brightness is stored on a curve, code = sqrt(x / (x + 1.5)), so that the glow round the sun survives in 8 bits.
Also prints the light each sky gives from above, as nine numbers per colour, for `LIGHT` in src/film/real/day.ts.
"""
import sys
import numpy as np
from PIL import Image

#        file on Poly Haven                      where its sun goes, in degrees right of the road
SKIES = {
    'sunset': ('belfast_sunset_puresky', -10),
    'dawn': ('citrus_orchard_road_puresky', 50),
    'morning': ('kloofendal_48d_partly_cloudy_puresky', 118),
    'noon': ('rustig_koppie_puresky', 215),
    'last': ('qwantani_sunset_puresky', 0),
}
TOP = 62
LOW = -1


def read(path):
    """Radiance picture as floats."""
    b = open(path, 'rb').read()
    i = b.index(b'\n\n') + 2
    j = b.index(b'\n', i)
    dims = b[i:j].split()
    h, w = int(dims[1]), int(dims[3])
    p = j + 1
    d = np.frombuffer(b, np.uint8)
    keep = h // 2 + h // 90
    out = np.zeros((keep, w, 4), np.uint8)
    for y in range(keep):
        p += 4
        for c in range(4):
            x = 0
            row = out[y, :, c]
            while x < w:
                n = int(d[p])
                if n > 128:
                    n -= 128
                    row[x:x + n] = d[p + 1]
                    p += 2
                else:
                    row[x:x + n] = d[p + 1:p + 1 + n]
                    p += n + 1
                x += n
    scale = np.ldexp(np.float32(1), out[..., 3].astype(np.int32) - 136)
    return out[..., :3] * scale[..., None].astype(np.float32), h


def resize(a, w, h):
    return np.stack([np.asarray(Image.fromarray(a[..., c]).resize((w, h), Image.LANCZOS)) for c in range(3)], -1)


def harmonics(a, full):
    """Light arriving from every direction of the upper half, as nine smooth terms."""
    small = np.stack([np.asarray(Image.fromarray(a[..., c]).resize((256, 128 * a.shape[0] // full), Image.BOX)) for c in range(3)], -1)
    h, w, _ = small.shape
    el = np.pi / 2 - (np.arange(h) + 0.5) / 128 * np.pi
    az = ((np.arange(w) + 0.5) / w - 0.5) * 2 * np.pi
    el, az = np.meshgrid(el, az, indexing='ij')
    x, y, z = np.sin(az) * np.cos(el), np.sin(el), -np.cos(az) * np.cos(el)
    area = (np.pi / 128) * (2 * np.pi / w) * np.cos(el) * (el > 0)
    # The sun itself is a lamp of its own on the site.
    lit = np.minimum(small, np.percentile(small, 97, axis=(0, 1)))
    terms = [(np.ones_like(x), .282095), (y, .488603), (z, .488603), (x, .488603), (x * y, 1.092548), (y * z, 1.092548),
             (3 * z * z - 1, .315392), (x * z, 1.092548), (x * x - y * y, .546274)]
    bands = [1] + [2 / 3] * 3 + [1 / 4] * 5
    return [[round(float((lit[..., c] * t * area).sum() * k * n * n), 3) for c in range(3)] for (t, n), k in zip(terms, bands)]


def main(src, out, only):
    for name, (file, turn) in SKIES.items():
        if only and name not in only:
            continue
        a, full = read(f'{src}/{file}.hdr')
        w = a.shape[1]
        glow = a[: full // 2].sum(2)
        sy, sx = np.unravel_index(glow.argmax(), glow.shape)
        a = np.roll(a, int(round(w * (0.5 + turn / 360))) - sx, 1)
        mean = float(np.median(a[: full // 2].mean(2)))
        a /= mean * 2
        light = harmonics(a, full)
        # The sun is drawn by the site, sharp and as bright as it likes.
        a = np.minimum(a, 40)
        rows = lambda e: int(round((90 - e) / 180 * full))
        part = a[rows(TOP): rows(LOW)]
        for size, tag in ((8192, ''), (4096, '-small')):
            s = np.clip(resize(part, size, size // 8), 0, None)
            code = np.sqrt(s / (s + 1.5))
            rnd = np.random.default_rng(1).random(code.shape) - 0.5
            Image.fromarray(np.clip(code * 255 + rnd + 0.5, 0, 255).astype(np.uint8)).save(f'{out}/sky-{name}{tag}.webp', quality=92 if tag else 90, method=6)
        print(name, 'sun', round(90 - sy / full * 180, 1), 'light', light, flush=True)


main(sys.argv[1], sys.argv[2], sys.argv[3:])
