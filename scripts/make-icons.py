#!/usr/bin/env python3
"""Draws the BirrPulse app icon, adaptive icon layers, splash artwork and Play Store graphics into assets/.
Run from the project root: python3 scripts/make-icons.py   (needs Pillow and numpy)"""
import os
import re
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

GREEN = (74, 222, 128)
GREEN_DEEP = (34, 197, 94)
WHITE = (242, 245, 255)
MUTED = (154, 164, 194)
NAVY_TOP = (22, 30, 66)
NAVY_BOTTOM = (8, 12, 26)
S = 4  # supersampling


def gradient(size, top, bottom, glow=None):
    """A vertical navy gradient with an optional soft glow behind the middle."""
    w, h = size
    y = np.linspace(0, 1, h)[:, None]
    base = np.array(top)[None, None, :] * (1 - y[..., None]) + np.array(bottom)[None, None, :] * y[..., None]
    base = np.repeat(base, w, axis=1)
    if glow:
        yy, xx = np.mgrid[0:h, 0:w]
        d = np.sqrt(((xx - w / 2) / (w * 0.5)) ** 2 + ((yy - h * 0.46) / (h * 0.5)) ** 2)
        a = np.clip(1 - d, 0, 1) ** 2 * 0.28
        base = base * (1 - a[..., None]) + np.array(glow)[None, None, :] * a[..., None]
    return Image.fromarray(base.astype('uint8'), 'RGB').convert('RGBA')


def mark(diameter, ring=GREEN, line=WHITE, glow=True):
    """The logo: a coin ring with a pulse line running through it, on a transparent square of side `diameter`."""
    n = diameter * S
    im = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    pad = n * 0.06
    t = n * 0.085  # ring thickness
    d.ellipse((pad, pad, n - pad, n - pad), outline=ring, width=int(t))
    # pulse line across the middle, inside the ring
    x0, x1 = n * 0.2, n * 0.8
    cy = n * 0.5
    pts = [(0, 0.0), (0.26, 0.0), (0.38, -0.2), (0.5, 0.2), (0.62, -0.34), (0.74, 0.12), (0.82, 0.0), (1.0, 0.0)]
    P = [(x0 + px * (x1 - x0), cy + py * n * 0.5) for px, py in pts]
    w = int(n * 0.062)
    d.line(P, fill=line, width=w, joint='curve')
    r = w // 2
    for x, y in (P[0], P[-1]):
        d.ellipse((x - r, y - r, x + r, y + r), fill=line)
    out = im.resize((diameter, diameter), Image.LANCZOS)
    if glow:
        halo = out.filter(ImageFilter.GaussianBlur(diameter * 0.03))
        halo = Image.blend(Image.new('RGBA', halo.size, (0, 0, 0, 0)), halo, 0.55)
        out = Image.alpha_composite(halo, out)
    return out


def on_canvas(layer, size, scale):
    """Centre `mark(...)` on a transparent canvas, taking `scale` of its width."""
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    m = mark(int(size * scale))
    canvas.paste(m, ((size - m.width) // 2, (size - m.height) // 2), m)
    return canvas


def bank_logos():
    """The logos in assets/banks (or BANK_LOGO_DIR), as round 112px images, in file-name order. Empty when there are none."""
    folder = os.environ.get('BANK_LOGO_DIR', 'assets/banks')
    if not os.path.isdir(folder):
        return []
    out = []
    for name in sorted(os.listdir(folder)):
        if not re.fullmatch(r'[A-Z0-9_]+\.png', name):
            continue
        img = Image.open(os.path.join(folder, name)).convert('RGBA')
        side = min(img.size)
        img = img.crop(((img.width - side) // 2, (img.height - side) // 2, (img.width + side) // 2, (img.height + side) // 2)).resize((112, 112), Image.LANCZOS)
        mask = Image.new('L', (112, 112), 0)
        ImageDraw.Draw(mask).ellipse((0, 0, 111, 111), fill=255)
        img.putalpha(mask)
        out.append(img)
    return out[:6]


def main():
    bg = gradient((1024, 1024), NAVY_TOP, NAVY_BOTTOM, glow=(40, 110, 80))
    bg.save('assets/adaptive-background.png')

    # Full icon (older Android, Play Store): gradient plus the mark.
    icon = bg.copy()
    m = mark(int(1024 * 0.64))
    icon.paste(m, ((1024 - m.width) // 2, (1024 - m.height) // 2), m)
    icon.convert('RGB').save('assets/icon.png')
    icon.convert('RGB').resize((512, 512), Image.LANCZOS).save('assets/play-store-icon-512.png')

    # Adaptive foreground: the mark inside the 66% safe zone, transparent around it.
    on_canvas(None, 1024, 0.52).save('assets/adaptive-icon.png')

    # Themed (monochrome) icon: the same shape in white.
    fg = on_canvas(None, 1024, 0.52)
    a = fg.split()[3]
    Image.merge('RGBA', (Image.new('L', fg.size, 255),) * 3 + (a,)).save('assets/adaptive-icon-monochrome.png')

    # Splash: the mark alone (Android 12 icon) and the mark with the name (older Android).
    on_canvas(None, 1024, 0.6).save('assets/splash-icon.png')
    W = 800
    word = Image.new('RGBA', (W * S, W * S), (0, 0, 0, 0))
    d = ImageDraw.Draw(word)
    m = mark(380)
    mm = m.resize((380 * S, 380 * S), Image.LANCZOS)
    word.paste(mm, ((W * S - mm.width) // 2, 90 * S), mm)
    f = ImageFont.truetype('/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf', 92 * S)
    t = ImageFont.truetype('/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf', 34 * S)
    for text, font, y, color in (('BirrPulse', f, 520, WHITE), ('Know where every birr goes', t, 640, MUTED)):
        b = d.textbbox((0, 0), text, font=font)
        d.text(((W * S - (b[2] - b[0])) / 2 - b[0], y * S - b[1]), text, font=font, fill=color)
    # A row of the bank logos under the tagline, when there are logo files (assets/banks); nothing is added without them.
    logos = bank_logos()
    if logos:
        size, gap = 56 * S, 14 * S
        total = len(logos) * size + (len(logos) - 1) * gap
        x = (W * S - total) // 2
        for logo in logos:
            word.paste(logo.resize((size, size), Image.LANCZOS), (x, 700 * S), logo.resize((size, size), Image.LANCZOS))
            x += size + gap
    word.resize((W, W), Image.LANCZOS).save('assets/splash-wordmark.png')

    # Play Store feature graphic.
    fg_img = gradient((1024, 500), NAVY_TOP, NAVY_BOTTOM, glow=(40, 110, 80))
    mk = mark(300)
    fg_img.paste(mk, (90, 100), mk)
    d = ImageDraw.Draw(fg_img)
    big = ImageFont.truetype('/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf', 84)
    small = ImageFont.truetype('/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf', 32)
    d.text((430, 170), 'BirrPulse', font=big, fill=WHITE)
    d.text((434, 280), 'Know where every birr goes', font=small, fill=MUTED)
    fg_img.convert('RGB').save('assets/play-feature-graphic.png')


if __name__ == '__main__':
    main()
