"""Вирізає героя із зеленого тла (чудовисько — з рожевого) й готує спрайт 760×1000: python3 tools/cutout.py звідки.jpg game/images/kai/calm.webp

Тік молодший і нижчий за дорослих, тому в нього ширший кадр — третє слово tik.
Чудовиська вищі за людей: третє слово monster, спрайт 820×1079.
"""
import sys

import numpy as np
from PIL import Image

# Частка кадру: від маківки до середини стегна, фігура по центру. Однакова для всіх емоцій, щоб герой не стрибав.
ADULT = (0.13, 0.05, 0.89, 0.80)
TIK = (0.07, -0.10, 0.93, 0.7487)
MONSTER = (0.07, 0.03, 0.93, 0.8787)
SIZE = (760, 1000)
FRAMES = {"tik": (TIK, SIZE), "monster": (MONSTER, (820, 1079))}


def cutout(source, frame=ADULT, size=SIZE):
    image = np.asarray(Image.open(source).convert("RGB")).astype(np.float32)
    key = np.median(image[:40].reshape(-1, 3), axis=0)
    red, green, blue = image[..., 0], image[..., 1], image[..., 2]
    pink = key[0] > key[1]
    # Наскільки колір тла переважає: 0 — герой, 1 — чисте тло. Краї прибираємо з запасом, щоб не лишалося шуму.
    if pink:
        spill = (np.minimum(red, blue) - green) / (min(key[0], key[2]) - key[1])
    else:
        spill = (green - np.maximum(red, blue)) / (key[1] - max(key[0], key[2]))
    alpha = 1 - np.clip((spill - 0.06) / 0.86, 0, 1)
    colour = (image - (1 - alpha[..., None]) * key) / np.maximum(alpha[..., None], 0.02)
    colour = np.clip(colour, 0, 255)
    if pink:
        # Рожевий відблиск на контурі, сітці й краплях гасимо до сірого.
        excess = np.maximum(np.minimum(colour[..., 0], colour[..., 2]) - colour[..., 1], 0)
        colour[..., 0] -= excess
        colour[..., 2] -= excess
    else:
        # Напівпрозоре: лінія контуру без зеленого, сяйво ліхтаря — бурштинове, а не лимонне.
        edge = alpha < 0.995
        limit = np.maximum(colour[..., 0] * 0.78, colour[..., 2])
        colour[..., 1] = np.where(edge, np.minimum(colour[..., 1], limit), np.minimum(colour[..., 1], np.maximum(red, blue) + 12))
        halo = (alpha < 0.6) & (colour[..., 0] > 150) & (colour[..., 1] > colour[..., 0] * 0.72)
        colour[halo] = (255, 190, 104)
    # Множимо на прозорість перед зменшенням, інакше колір тла повертається каймою.
    flat = np.dstack([colour * alpha[..., None], alpha * 255])
    height, width = alpha.shape
    left, top, right, bottom = frame
    box = tuple(round(v) for v in (left * width, top * height, right * width, bottom * height))
    small = np.dstack([
        np.asarray(Image.fromarray(flat[..., i]).crop(box).resize(size, Image.LANCZOS)) for i in range(4)
    ])
    a = np.clip(small[..., 3:], 0, 255)
    rgb = np.clip(small[..., :3] * 255 / np.maximum(a, 1), 0, 255)
    return Image.fromarray(np.dstack([rgb, a]).round().astype(np.uint8), "RGBA")


if __name__ == "__main__":
    cutout(sys.argv[1], *FRAMES.get("".join(sys.argv[3:]), (ADULT, SIZE))).save(sys.argv[2], quality=92, method=6)
