"""Packs scanned surfaces from Poly Haven (CC0) into single pictures for the daytime scenes.

    python -I scans.py folder_with_1k_files ../public/film/real

Each result holds the colour on the left and, on the right, the slope in red and green and the roughness in blue.
"""
import sys
import numpy as np
from PIL import Image

#        name on the site   names on Poly Haven, one below the other   pixels  quality
SCANS = {
    'paint': (['rusty_painted_metal'], 1024, 80),
    'land': (['leafy_grass', 'brown_mud_leaves_01', 'concrete_wall_008'], 512, 76),
}


def main(src, out, only):
    for name, (scans, size, quality) in SCANS.items():
        if only and name not in only:
            continue
        both = Image.new('RGB', (size * 2, size * len(scans)))
        for row, scan in enumerate(scans):
            load = lambda kind, mode: Image.open(f'{src}/{scan}_{kind}.jpg').convert(mode).resize((size, size), Image.LANCZOS)
            nor = np.asarray(load('nor', 'RGB'))
            right = np.stack([nor[..., 0], nor[..., 1], np.asarray(load('rough', 'L'))], -1)
            both.paste(load('diff', 'RGB'), (0, row * size))
            both.paste(Image.fromarray(right), (size, row * size))
        both.save(f'{out}/{name}.webp', quality=quality, method=6)
        print(name, both.size)


main(sys.argv[1], sys.argv[2], sys.argv[3:])
