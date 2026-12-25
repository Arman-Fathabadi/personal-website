"""Makes the ground pictures that aren't scans: `python grounds.py ../public/film/real salt`.

Red and green hold the slope of the surface, blue its height.
"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from scipy.spatial import cKDTree

rng = np.random.default_rng(7)


def noise(n, cells, octaves=5, gain=0.5):
    """Tileable cloud noise from 0 to 1."""
    f = np.fft.fftfreq(n) * n
    r = np.hypot(*np.meshgrid(f, f))
    out = np.zeros((n, n))
    a = 1.0
    for _ in range(octaves):
        band = np.exp(-(((r - cells) / (cells * 0.45)) ** 2))
        x = np.fft.ifft2(np.fft.fft2(rng.standard_normal((n, n))) * band).real
        out += a * x / x.std()
        a *= gain
        cells *= 2
    out -= out.mean()
    return np.clip(out / out.std() / 5 + 0.5, 0, 1)


def edges(n, count, warp):
    """Distance to the nearest border between cells, in cells."""
    g = (np.stack(np.meshgrid(np.arange(count), np.arange(count)), -1).reshape(-1, 2) + 0.5 + rng.uniform(-0.42, 0.42, (count * count, 2)))
    y, x = np.mgrid[0:n, 0:n] / n * count
    p = np.stack([x + warp[0], y + warp[1]], -1).reshape(-1, 2) % count
    d, i = cKDTree(g % count, boxsize=count).query(p, k=2)
    a, b = g[i[:, 0]], g[i[:, 1]]
    wrap = lambda v: (v + count / 2) % count - count / 2
    da, db = wrap(a - p), wrap(b - p)
    mid = (da + db) / 2
    way = db - da
    return np.abs((mid * way).sum(1) / np.maximum(np.linalg.norm(way, axis=1), 1e-6)).reshape(n, n)


def save(path, height, metres, quality, low=None, high=None):
    n = height.shape[0]
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * metres / n)
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * metres / n)
    k = 1 / np.sqrt(1 + dx * dx + dy * dy)
    low = height.min() if low is None else low
    high = height.max() if high is None else high
    out = np.stack([-dx * k * 0.5 + 0.5, -dy * k * 0.5 + 0.5, (height - low) / (high - low)], -1)
    Image.fromarray((np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)).save(path, quality=quality, method=6)
    print(path, 'slope', round(float(np.hypot(dx, dy).mean()), 3), 'height', round(float(high - low), 3))


def salt(out):
    """A dried salt lake: plates about 1.5 m across, with crusts that pushed up where they meet."""
    n, metres, count = 1024, 9, 6
    warp = [(noise(n, 5, 4) - 0.5) * 0.9 + (noise(n, 40, 3) - 0.5) * 0.12 for _ in range(2)]
    d = edges(n, count, warp) * metres / count
    fine = noise(n, 60, 3, 0.7)
    broken = np.clip(noise(n, 9, 3) * 1.8 - 0.35, 0.12, 1)
    crust = np.exp(-((d / (0.035 + 0.05 * fine)) ** 2))
    swell = np.exp(-((d / 0.22) ** 2))
    small = edges(n, 21, [(noise(n, 12, 3) - 0.5) * 1.2 for _ in range(2)]) * metres / 21
    h = 0.05 * crust * broken * (0.55 + 0.45 * fine) + 0.02 * swell * broken
    h += 0.004 * np.exp(-((small / 0.02) ** 2)) * noise(n, 8, 2)
    h += 0.006 * noise(n, 14, 5, 0.62) + 0.0035 * np.clip(noise(n, 130, 2) - 0.55, 0, 1)
    save(f'{out}/salt.webp', gaussian_filter(h, 0.6, mode='wrap'), metres, 82)


def sand(out):
    """Wind ripples about 15 cm apart that fork and fade, 4 m of them."""
    n, metres = 1024, 4
    y = np.mgrid[0:n, 0:n][0] / n
    bend = (noise(n, 2, 2) - 0.5) * 1.5 + (noise(n, 9, 3) - 0.5) * 0.2
    phase = (y * 27 + bend * 1.6) % 1
    # Gentle on the windy side, steep on the other.
    wave = np.where(phase < 0.68, phase / 0.68, (1 - phase) / 0.32)
    wave = gaussian_filter(wave, 2.2, mode='wrap')
    h = 0.012 * wave * np.clip(noise(n, 4, 3) * 1.9 - 0.25, 0.1, 1) + 0.0016 * noise(n, 170, 2) + 0.012 * noise(n, 5, 3)
    save(f'{out}/sand.webp', h, metres, 80)


def coin(out):
    """The struck face of a coin from prints/coin.png, 2 units across."""
    n = 1024
    face = np.asarray(Image.open('/tmp/art/prints/coin.png').convert('L').resize((n, n), Image.LANCZOS)) / 255
    worn = gaussian_filter(face, 1.6) * 0.6 + gaussian_filter(face, 5) * 0.4
    h = worn * 0.02 + 0.0006 * noise(n, 150, 2)
    save(f'{out}/coin.webp', h, 2, 84)


for name in sys.argv[2:]:
    globals()[name](sys.argv[1])
