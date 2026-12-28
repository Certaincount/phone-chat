"""Generate the PWA icons (run with the bundled Python that has Pillow + numpy)."""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = Path(__file__).resolve().parent.parent
OUT = HERE / "icons"
OUT.mkdir(exist_ok=True)

SIZE = 1024


def gradient(size: int, top: tuple, bottom: tuple) -> Image.Image:
    y = np.linspace(0.0, 1.0, size)[:, None]
    x = np.linspace(0.0, 1.0, size)[None, :]
    t = (x * 0.35 + y * 0.65)[..., None]
    c1 = np.array(top, dtype=float)
    c2 = np.array(bottom, dtype=float)
    arr = (c1 * (1 - t) + c2 * t).astype(np.uint8)
    return Image.fromarray(arr, "RGB")


def draw_bubble(size: int, scale: float) -> Image.Image:
    img = gradient(size, (0x56, 0x6E, 0xFF), (0x2B, 0x3A, 0xD8))
    draw = ImageDraw.Draw(img)

    s = size * scale
    c = size / 2
    w, h = s * 0.60, s * 0.445
    left, top = c - w / 2, c - h / 2 - s * 0.045
    right, bottom = left + w, top + h
    radius = s * 0.145
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow)
    sdraw.rounded_rectangle(
        [left + s * 0.01, top + s * 0.035, right + s * 0.01, bottom + s * 0.035],
        radius=radius,
        fill=(10, 16, 60, 90),
    )
    sdraw.polygon(
        [
            (left + w * 0.20, bottom - s * 0.01),
            (left + w * 0.16, bottom + s * 0.13),
            (left + w * 0.42, bottom - s * 0.01),
        ],
        fill=(10, 16, 60, 90),
    )
    shadow = shadow.filter(ImageFilter.GaussianBlur(s * 0.035))
    img = Image.alpha_composite(img.convert("RGBA"), shadow)

    draw = ImageDraw.Draw(img)
    draw.polygon(
        [
            (left + w * 0.20, bottom - s * 0.02),
            (left + w * 0.16, bottom + s * 0.11),
            (left + w * 0.42, bottom - s * 0.02),
        ],
        fill=(255, 255, 255),
    )
    draw.rounded_rectangle([left, top, right, bottom], radius=radius, fill=(255, 255, 255))

    dot_r = s * 0.030
    dot_y = (top + bottom) / 2
    for dx in (-0.135, 0.0, 0.135):
        cx = c + dx * s
        draw.ellipse([cx - dot_r, dot_y - dot_r, cx + dot_r, dot_y + dot_r], fill=(0x3E, 0x57, 0xF2))
    return img.convert("RGB")


def save(img: Image.Image, name: str, size: int) -> None:
    img.resize((size, size), Image.LANCZOS).save(OUT / name, "PNG", optimize=True)


icon = draw_bubble(SIZE, 1.0)
save(icon, "icon-192.png", 192)
save(icon, "icon-512.png", 512)
save(icon, "apple-touch-icon.png", 180)

maskable = draw_bubble(SIZE, 0.78)
save(maskable, "icon-maskable-512.png", 512)

print("icons written to", OUT)
