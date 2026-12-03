#!/usr/bin/env python3
"""Turns any picture into the bank logo BirrPulse ships with, and registers it.

    python3 scripts/add-bank-logo.py CBE ~/Downloads/cbe-logo.png
    npm run logo -- AWASH ~/Pictures/awash.jpg

It crops the picture to a square from the middle, scales it to 256 x 256, saves it as assets/banks/<ID>.png and runs
`npm run logos`. <ID> is the bank's id: CBE, TELEBIRR, CBO, AWASH or DASHEN (or CUSTOM_<NAME> for a bank you added).
Only use a logo you have permission to use (see assets/banks/README.md). Needs Pillow.
"""
import re
import subprocess
import sys
from pathlib import Path

from PIL import Image

KNOWN = {'CBE', 'TELEBIRR', 'CBO', 'AWASH', 'DASHEN'}


def main(argv):
    if len(argv) != 3:
        print(__doc__)
        return 2
    bank_id, source = argv[1].upper(), Path(argv[2]).expanduser()
    if not re.fullmatch(r'[A-Z0-9_]+', bank_id):
        print(f'"{bank_id}" is not a valid bank id (capitals, digits and underscores only).')
        return 2
    if bank_id not in KNOWN and not bank_id.startswith('CUSTOM_'):
        print(f'Note: "{bank_id}" is not one of {", ".join(sorted(KNOWN))}; it only shows for a bank with exactly that id.')
    if not source.is_file():
        print(f'Cannot find {source}')
        return 1
    image = Image.open(source).convert('RGBA')
    side = min(image.size)
    image = image.crop(((image.width - side) // 2, (image.height - side) // 2, (image.width + side) // 2, (image.height + side) // 2))
    image = image.resize((256, 256), Image.LANCZOS)
    target = Path(__file__).resolve().parent.parent / 'assets' / 'banks' / f'{bank_id}.png'
    target.parent.mkdir(parents=True, exist_ok=True)
    image.save(target, optimize=True)
    print(f'Saved {target} ({target.stat().st_size // 1024} KB)')
    subprocess.run(['node', str(target.parent.parent.parent / 'scripts' / 'make-bank-logos.js')], check=True)
    print('Rebuild the app to see it (npm run build:apk).')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
