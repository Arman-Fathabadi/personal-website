"""Prepares the cut-out photo for the film.

    python -I portrait.py ../public/images/Arman.png ../public/film

`arman.webp` is the photo with a clean edge. `arman-form.webp` says how light falls on it: red and green are the slope of a
softly rounded shape with the same outline, blue is how close the edge is, so that light from behind can creep round it.
"""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

# A colour that is nowhere in the photo.
MARK = (255, 0, 255)


def blur(a, r):
    return np.asarray(Image.fromarray(np.uint8(np.clip(a, 0, 1) * 255)).filter(ImageFilter.GaussianBlur(r)), float) / 255


def smooth(a, r):
    k = np.exp(-0.5 * (np.arange(-3 * r, 3 * r + 1) / r) ** 2)
    for axis in (0, 1):
        a = np.apply_along_axis(lambda line: np.convolve(np.pad(line, 3 * r, 'edge'), k / k.sum(), 'valid'), axis, a)
    return a


def rounded(mask):
    """Height of a soft cushion over the outline: solved coarse to fine. The bottom edge is a cut, not an outline."""
    h = np.zeros((8, 8))
    size = 8
    while size <= mask.shape[0]:
        m = np.asarray(Image.fromarray(np.uint8(mask * 255)).resize((size, size), Image.BOX), float) > 127
        h = np.asarray(Image.fromarray(np.float32(h)).resize((size, size), Image.BILINEAR), float) * (4 if size > 8 else 1)
        for _ in range(500):
            p = np.pad(h, 1)
            p[-1] = p[-2]
            h = ((p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 4 + 0.25) * m
        size *= 2
    return np.sqrt(np.maximum(h, 0)) / size * 2


def spread(rgb, known):
    """Lets the colours of the known pixels run on into the rest."""
    fill, seen = rgb * known[..., None], known.astype(float)
    for r in (2, 4, 8, 16, 32, 64):
        w = blur(seen, r)[..., None]
        c = np.stack([blur(fill[..., k], r) for k in range(3)], -1) / np.maximum(w, 1e-3)
        new = (seen < 0.5) & (w[..., 0] > 0.02)
        fill[new], seen[new] = np.clip(c[new], 0, 1), 1
    return fill


def main(photo, out):
    im = Image.open(photo).convert('RGB')
    rgb = np.asarray(im, float) / 255
    # The photo stands on one flat colour. Whatever of it can be reached from the top corners is background.
    back = rgb[4, 4]
    mark = im.copy()
    for corner in ((0, 0), (im.width - 1, 0)):
        ImageDraw.floodfill(mark, corner, MARK, thresh=26)
    outside = np.all(np.asarray(mark) == MARK, -1)
    band = np.asarray(Image.fromarray(np.uint8(outside * 255)).filter(ImageFilter.MaxFilter(9))) > 0
    inside = spread(rgb, ~band)
    # Along the edge the two are mixed; how much of each follows from the colours on both sides.
    way = inside - back
    share = ((rgb - back) * way).sum(-1) / np.maximum((way ** 2).sum(-1), 1e-3)
    alpha = np.where(outside, 0, np.where(band, np.clip(share, 0, 1), 1))
    alpha = np.clip((blur(alpha, 0.7) - 0.12) / 0.8, 0, 1)
    fill = np.where(band[..., None], inside, rgb)
    done = np.dstack([fill, alpha])
    Image.fromarray(np.uint8(done * 255 + 0.5), 'RGBA').resize((1024, 1024), Image.LANCZOS).save(f'{out}/arman.webp', quality=86, exact=True, method=6)

    small = np.asarray(Image.fromarray(np.uint8(alpha * 255)).resize((512, 512), Image.LANCZOS), float) / 255
    form = rounded(small)
    form = smooth(form, 3)
    gy, gx = np.gradient(form * 512)
    n = np.stack([-gx, gy, np.ones_like(gx)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    padded = np.pad(small, ((0, 40), (0, 0)), 'edge')
    near = np.clip((1 - blur(padded, 9)[:512]) * 2, 0, 1)
    Image.fromarray(np.uint8(np.dstack([n[..., :2] * 0.5 + 0.5, near]) * 255 + 0.5), 'RGB').save(f'{out}/arman-form.webp', quality=88, method=6)


main(*sys.argv[1:])
