"""Shrinks the pictures of the film for phones.

    python -I light.py ../public/film
"""
import sys
from pathlib import Path

from PIL import Image

# Width in pixels and quality. The calendar and the coin carry lettering, so they lose less.
SMALL = {
    "asphalt": (512, 62), "asphalt-tone": (256, 70), "street": (512, 62), "salt": (512, 62), "sand": (512, 62),
    "rooms": (1024, 62), "beads": (320, 66), "paint": (1024, 62), "coin": (640, 66), "week": (1536, 60),
}

folder = Path(sys.argv[1])
for name, (width, quality) in SMALL.items():
    picture = Image.open(folder / f"{name}.webp").convert("RGB")
    small = picture.resize((width, round(picture.height * width / picture.width)), Image.LANCZOS)
    small.save(folder / f"{name}-small.webp", quality=quality, method=6, exact=True)
