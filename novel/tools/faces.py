"""Емоції героя: з малюнків у тій самій позі лишає самі обличчя, тіло в грі одне.

python3 tools/faces.py <тека з elia.png, elia_sad.png…> elia adult 425 185 735 490
Де голова повернута чи руки інші, обличчя мало: тоді скрипт кладе цілий малюнок у images/pose/<герой>/.
Якщо є і обличчя, і жест, на сцені жест, а в портреті думок обличчя.
Числа — прямокутник голови на вихідному малюнку: чоло, щоки, підборіддя. Далі той самий рядок скрипт друкує для FACES_AT у look.rpy.
"""
import pathlib
import sys
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from cutout import ADULT, SIZE, TEEN, cutout

SOFT = 14


def shift(base, other, box):
    """На скільки точок ШІ зсунув голову: шукаємо найкращий збіг навколо обличчя."""
    left, top, right, bottom = box
    pick = lambda image: np.asarray(image.convert("L")).astype(np.float32)
    a, b = pick(base), pick(other)
    ring = np.ones((bottom - top, right - left), bool)
    ring[30:-30, 45:-45] = False
    best = None
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            gap = np.abs(a[top:bottom, left:right] - b[top + dy:bottom + dy, left + dx:right + dx])[ring].mean()
            best = min(best or (gap, dx, dy), (gap, dx, dy))
    return best


if __name__ == "__main__":
    folder, name, kind = pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3]
    box = tuple(map(int, sys.argv[4:8]))
    frame = {"adult": ADULT, "teen": TEEN}[kind]
    out = pathlib.Path(__file__).parent.parent / "game/images/face" / name
    out.mkdir(parents=True, exist_ok=True)
    base = Image.open(folder / f"{name}.png").convert("RGB")
    size = SIZE[frame]
    scale = size[0] / ((frame[2] - frame[0]) * base.width)
    small = [round((box[i] - frame[i % 2] * base.size[i % 2]) * scale) for i in range(4)]
    solid = lambda image: np.asarray(cutout(image, frame).getchannel("A")).astype(int) > 128
    shape = solid(base)
    poses = out.parent.parent / "pose" / name
    mask = Image.new("L", size)
    ImageDraw.Draw(mask).rounded_rectangle((small[0] + SOFT, small[1] + SOFT, small[2] - SOFT, small[3] - SOFT), 70, 255)
    mask = np.asarray(mask.filter(ImageFilter.GaussianBlur(SOFT / 2))).astype(np.float32) / 255
    def take(path):
        source = Image.open(path).convert("RGB")
        mood = path.stem[len(name) + 1:]
        gap, dx, dy = shift(base, source, box)
        # Скільки точок силуету змінилося: однакова поза дає лише тонку межу.
        moved_shape = Image.fromarray((shape ^ solid(source)).astype(np.uint8) * 255).filter(ImageFilter.MinFilter(5))
        changed = int((np.asarray(moved_shape) > 0).sum())
        if changed > 30:
            poses.mkdir(parents=True, exist_ok=True)
            cutout(source, frame).save(poses / f"{mood}.webp", quality=90, method=6)
            return f"{mood}: інша поза, малюнок цілий; змінилося точок {changed}"
        moved = Image.new("RGB", source.size, source.getpixel((2, 2)))
        moved.paste(source, (-dx, -dy))
        face = np.asarray(cutout(moved, frame)).copy()
        face[..., 3] = (face[..., 3] * mask).round()
        Image.fromarray(face).crop(small).save(out / f"{mood}.webp", quality=92, method=6)
        return f"{mood}: зсув {dx} {dy}, різниця {gap:.1f}, силует {changed}"

    with ThreadPoolExecutor(4) as pool:
        print(*pool.map(take, sorted(folder.glob(f"{name}_*.png"))), sep="\n")
    print(f'"{name}": ({small[0]}, {small[1]}),')
