"""Вирізає героя чи чудовисько із зеленого або рожевого тла.

python3 tools/cutout.py elia.jpg game/images/elia.webp         — дорослий, спрайт 975×1066
python3 tools/cutout.py kaede.jpg game/images/kaede.webp teen  — нижчі за дорослих: фігура дрібніша
python3 tools/cutout.py healer.png game/images/healer.webp herbs — дорослий із зеленими речами: трави лишаються зеленими
python3 tools/cutout.py marianna.png game/images/marianna.webp eyes — дорослий із зеленими очима: зелене бережемо лише далеко від краю
python3 tools/cutout.py dog.jpg game/images/dog.webp whole 800 — увесь малюнок, ширина 800
python3 tools/cutout.py dragon.gif game/images/dragon whole 640 — кадри руху в теку: 00.webp, 01.webp…
python3 tools/cutout.py dash.jpg game/images/skill/dash.png icon — круглий значок 256×256 без порожніх країв
"""
import pathlib
import sys

import numpy as np
from PIL import Image, ImageFilter

# Частка кадру. Однакова для всіх емоцій, щоб герой не стрибав. Дорослий від самого верху: там німб і чуб.
ADULT = (0, 0, 1, 0.82)
TEEN = (-0.04, -0.12, 1.04, 0.744)
WHOLE = (0, 0, 1, 1)
SIZE = {ADULT: (975, 1066), TEEN: (975, 1040)}


def cutout(source, frame=ADULT, size=None, herbs=False, eyes=False):
    size = size or SIZE[frame]
    image = np.asarray(source.convert("RGB")).astype(np.float32)
    key = np.median(image[:, :6].reshape(-1, 3), axis=0)
    red, green, blue = image[..., 0], image[..., 1], image[..., 2]
    pink = key[0] > key[1]
    # Наскільки колір тла переважає: 0 — герой, 1 — чисте тло. Краї прибираємо з запасом, щоб не лишалося шуму.
    if pink:
        spill = (np.minimum(red, blue) - green) / (min(key[0], key[2]) - key[1])
    else:
        spill = (green - np.maximum(red, blue)) / (key[1] - max(key[0], key[2]))
    # Бузковий одяг теж трохи «рожевий», тож для рожевого тла поріг вищий.
    alpha = 1 - np.clip((spill - (0.16 if pink else 0.06)) / (0.78 if pink else 0.86), 0, 1)
    if pink:
        # Фіолетовий пояс усередині фігури — не тло: прозорим буває лише тонкий край біля справжнього тла.
        back = (spill > 0.42) & (red > 195) & (blue > 195)
        beside = np.asarray(Image.fromarray((back * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
        alpha = np.where(beside, alpha, 1)
    else:
        # Бірюзове каміння й волосся теж трохи зелені. Далі від справжнього тла колір не чіпаємо.
        back = (spill > 0.42) & (green > 170)
        beside = np.asarray(Image.fromarray((back * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7))) > 0
        if eyes:
            # Крок назад у чверть розміру: інакше такий широкий фільтр рахує хвилину.
            small = Image.fromarray((back * 255).astype(np.uint8)).resize((back.shape[1] // 4, back.shape[0] // 4))
            wide = np.array(small.filter(ImageFilter.MaxFilter(13)).resize(back.shape[::-1])) > 0
            # Очі — лише в цій смузі; нижче між пасмами лишилося б зелене тло.
            wide[: int(back.shape[0] * 0.08)] = wide[int(back.shape[0] * 0.26) :] = True
        else:
            wide = beside
        gem = ~beside & (((herbs | eyes) & ~wide & (red > green * 0.5)) | ((blue > red * 1.4) & (blue > 60)))
        alpha = np.where(gem, 1, alpha)
    colour = (image - (1 - alpha[..., None]) * key) / np.maximum(alpha[..., None], 0.02)
    colour = np.clip(colour, 0, 255)
    if pink:
        # Рожевий відблиск на контурі гасимо, лишаючи бузковий відтінок волосся й сукні.
        near = Image.fromarray(((alpha < 0.9) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))
        excess = (np.asarray(near) > 0) * np.maximum(np.minimum(colour[..., 0], colour[..., 2]) - colour[..., 1] - 30, 0)
        colour[..., 0] -= excess
        colour[..., 2] -= excess
    else:
        # Напівпрозоре: лінія контуру без зеленого, сяйво ліхтаря — бурштинове, а не лимонне.
        edge = alpha < 0.995
        limit = np.maximum(colour[..., 0] * 0.78, (colour[..., 0] + colour[..., 2]) / 2)
        colour[..., 1] = np.where(edge, np.minimum(colour[..., 1], limit), np.minimum(colour[..., 1], np.maximum(red, blue) + 12))
        halo = (alpha < 0.6) & (colour[..., 0] > colour[..., 2]) & (colour[..., 0] > 150) & (colour[..., 1] > colour[..., 0] * 0.72)
        colour[halo] = (255, 190, 104)
        # Світле волосся біля краю й дірки в одязі без зеленого відтінку.
        near = np.asarray(Image.fromarray(((alpha < 0.9) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9))) > 0
        warm = near & (colour[..., 0] >= colour[..., 2])
        colour[..., 1] = np.where(warm, np.minimum(colour[..., 1], colour[..., 0] * 0.9), colour[..., 1])
        colour[..., 1] = np.where(spill > 0.02, np.minimum(colour[..., 1], (colour[..., 0] + colour[..., 2]) / 2), colour[..., 1])
        colour = np.where(gem[..., None], image, colour)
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
    source, target = Image.open(sys.argv[1]), pathlib.Path(sys.argv[2])
    kind = sys.argv[3] if len(sys.argv) > 3 else "adult"
    if kind == "icon":
        frame, size = WHOLE, source.size
    elif kind == "whole":
        width = int(sys.argv[4])
        frame, size = WHOLE, (width, round(width * source.height / source.width))
    else:
        frame, size = {"adult": ADULT, "teen": TEEN, "herbs": ADULT, "eyes": ADULT}[kind], None
    if kind == "icon":
        icon = cutout(source, frame, size)
        # Відблиски за межами медальйона майже прозорі, тож край шукаємо за щільною частиною.
        icon = icon.crop(icon.getchannel("A").point(lambda a: 255 * (a > 200)).getbbox())
        icon.resize((256, 256), Image.LANCZOS).save(target, optimize=True)
    elif getattr(source, "n_frames", 1) > 1:
        target.mkdir(parents=True, exist_ok=True)
        for n in range(source.n_frames):
            source.seek(n)
            cutout(source, frame, size).save(target / f"{n:02}.webp", quality=88, method=6)
    else:
        cutout(source, frame, size, herbs=kind == "herbs", eyes=kind == "eyes").save(target, quality=92, method=6)
