#!/usr/bin/env python3
"""Turns whatever bank logo files are in assets/banks into the ones BirrPulse ships with.

    python3 scripts/import-bank-logos.py        (or: npm run logos:import)

For each picture it recognises by file name (cbe.png, zemen-bank.png, Awash-bank-logo.png ...) it:
  - reads it whatever it really is (PNG, JPEG, WebP, even an SVG saved as .png),
  - trims plain margins, fits it inside a 256 x 256 white square with even padding (so wide and tall logos are not cut off),
  - saves it as assets/banks/<KEY>.png and moves the original into assets/banks/source/.
Then it runs `npm run logos`. Pictures it cannot place are listed and left alone. SVG files need `pip install cairosvg`.
Only use logos you have permission to use (see assets/banks/README.md). Needs Pillow.
"""
import io
import re
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
FOLDER = ROOT / 'assets' / 'banks'
SOURCE = FOLDER / 'source'
SIZE, PADDING = 256, 0.12

# file-name fragment -> bank key. The key is what the app looks logos up by (see src/domain/known-banks.ts).
NAMES = [
    ('telebirr', 'TELEBIRR'), ('ebirr', 'EBIRR'), ('apollo', 'APOLLO'), ('abay', 'ABAY'), ('abyssinia', 'ABYSSINIA'), ('amhara', 'AMHARA'), ('anbesa', 'ANBESA'),
    ('awash', 'AWASH'), ('berhan', 'BERHAN'), ('bunna', 'BUNNA'), ('cbe', 'CBE'), ('commercial', 'CBE'), ('coop', 'CBO'),
    ('dashen', 'DASHEN'), ('enat', 'ENAT'), ('global', 'GLOBAL'), ('hibr', 'HIBRET'), ('nib', 'NIB'),
    ('oromia', 'OROMIA_INTERNATIONAL'), ('sheb', 'SHEBELE'), ('siket', 'SIKET'), ('sinq', 'SINQEE'), ('tsedey', 'TSEDEY'),
    ('wegagen', 'WEGAGEN'), ('zamzam', 'ZAMZAM'), ('zemen', 'ZEMEN'), ('mpesa', 'MPESA'),
]


def key_for(stem):
    flat = re.sub(r'[^a-z0-9]', '', stem.lower())
    return next((key for fragment, key in NAMES if fragment in flat), None)


def read(path):
    """The picture as RGBA, whatever the file really contains."""
    head = path.read_bytes()[:400].lstrip()
    if head.startswith(b'<svg') or head.startswith(b'<?xml'):
        try:
            import cairosvg
        except ImportError:
            raise RuntimeError('is an SVG; install cairosvg to read it (pip install cairosvg)')
        return Image.open(io.BytesIO(cairosvg.svg2png(url=str(path), output_width=768))).convert('RGBA')
    return Image.open(path).convert('RGBA')


def content_box(img):
    """The area that is not plain margin: transparent, or the same colour as the corners."""
    px = img.load()
    corners = [px[0, 0], px[img.width - 1, 0], px[0, img.height - 1], px[img.width - 1, img.height - 1]]
    bg = corners[0]
    plain = all(max(abs(a - b) for a, b in zip(c, bg)) < 24 for c in corners)

    def is_bg(p):
        if p[3] < 16:
            return True
        return plain and bg[3] >= 16 and max(abs(p[i] - bg[i]) for i in range(3)) < 24

    mask = Image.new('L', img.size, 0)
    mp = mask.load()
    for y in range(img.height):
        for x in range(img.width):
            if not is_bg(px[x, y]):
                mp[x, y] = 255
    return mask.getbbox() or (0, 0, img.width, img.height)


def normalise(img):
    img = img.crop(content_box(img))
    inner = int(SIZE * (1 - 2 * PADDING))
    scale = min(inner / img.width, inner / img.height)
    img = img.resize((max(1, round(img.width * scale)), max(1, round(img.height * scale))), Image.LANCZOS)
    canvas = Image.new('RGBA', (SIZE, SIZE), (255, 255, 255, 255))
    canvas.alpha_composite(img, ((SIZE - img.width) // 2, (SIZE - img.height) // 2))
    return canvas.convert('RGB')


def main():
    SOURCE.mkdir(exist_ok=True)
    done, left = [], []
    for path in sorted(FOLDER.iterdir()):
        if not path.is_file() or path.name == 'README.md' or re.fullmatch(r'[A-Z0-9_]+\.png', path.name):
            continue
        key = key_for(path.stem)
        if not key:
            left.append((path.name, 'name not recognised'))
            continue
        try:
            out = normalise(read(path))
        except Exception as e:  # a picture that cannot be read is reported, not fatal
            left.append((path.name, str(e)))
            continue
        out.save(FOLDER / f'{key}.png', optimize=True)
        shutil.move(str(path), str(SOURCE / path.name))
        done.append((path.name, key))
    for name, key in done:
        print(f'  {name:36} -> {key}.png')
    for name, why in left:
        print(f'  {name:36} left alone: {why}')
    subprocess.run(['node', str(ROOT / 'scripts' / 'make-bank-logos.js')], check=True)
    return 1 if left else 0


if __name__ == '__main__':
    sys.exit(main())
