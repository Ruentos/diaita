"""Génère les icônes de Diaita : disque corail en dégradé, lettre delta (δ) blanche.
Usage : python scripts/make_icons.py
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / "public"
BG = (23, 27, 34)
C1, C2 = (255, 122, 89), (224, 71, 92)


def font(size):
    for name in ("seguisb.ttf", "segoeui.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


def icon(size, maskable_pad=0.0):
    s = size * 4
    img = Image.new("RGB", (s, s), BG)
    grad = Image.new("RGB", (s, s))
    gd = ImageDraw.Draw(grad)
    for y in range(s):
        t = y / s
        gd.line([(0, y), (s, y)], fill=tuple(int(C1[i] + (C2[i] - C1[i]) * t) for i in range(3)))
    mask = Image.new("L", (s, s), 0)
    m = int(s * (0.08 + maskable_pad))
    ImageDraw.Draw(mask).ellipse([m, m, s - m, s - m], fill=255)
    img.paste(grad, (0, 0), mask)
    d = ImageDraw.Draw(img)
    f = font(int(s * 0.52))
    box = d.textbbox((0, 0), "δ", font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text(((s - w) / 2 - box[0], (s - h) / 2 - box[1] - s * 0.01), "δ", font=f, fill="white")
    return img.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    icon(192).save(OUT / "icon-192.png")
    icon(512, 0.04).save(OUT / "icon-512.png")
    icon(180).save(OUT / "icon-180.png")
    print("icônes écrites dans", OUT)
