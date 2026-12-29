"""Збирає приклад мода mods/lantern.zip: свій герой, своє місце, вибір, змінні, музика гри. Три мови.

python3 tools/mod_sample.py
Той самий архів лежить на сайті у «Розробникам → Моди»; тест routes.mods проходить його до кінця.
"""
import io
import json
import pathlib
import random
import zipfile

from PIL import Image, ImageDraw, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
BIG = 2  # малюємо вдвічі більшим, щоб краї були гладкі

CARD = {
    "game": "wrong-system", "format": 1, "id": "lantern", "version": "1.0", "author": "GameCon",
    "name": "Ліхтар на причалі¦Фонарь на причале¦The Lantern on the Pier",
    "about": "Приклад мода: коротка історія на дві розв’язки. Розпакуй, подивися, зроби свою."
             "¦Пример мода: короткая история с двумя развязками. Распакуй, посмотри, сделай свою."
             "¦A sample mod: a short story with two endings. Unpack it, look inside, make your own.",
    "cover": "cover", "start": "start",
}

STORY = """\
# Рядок із # — нотатка для себе, у грі її не видно.
# Три мови в одному рядку розділяє знак ¦. Можна писати й однією мовою.

hero lumi "Люмі¦Люми¦Lumi" #ffd98a

label start
title Мод-приклад¦Мод-пример¦Sample mod | Ліхтар на причалі¦Фонарь на причале¦The Lantern on the Pier | pier | page
set oil 1
scene pier dissolve
music shore_theme
ambience surf
> Ніч. Старий причал. Єдиний ліхтар блимає, наче хоче щось сказати.¦Ночь. Старый причал. Единственный фонарь мигает, будто хочет что-то сказать.¦Night. An old pier. The only lantern flickers as if it wants to say something.
show lumi center
sound chime
lumi: Нарешті хтось прийшов! Я Люмі, вогник із цього ліхтаря. А тебе як звати?¦Наконец-то кто-то пришёл! Я Люми, огонёк из этого фонаря. А тебя как зовут?¦Someone came at last! I'm Lumi, the light of this lantern. And what is your name?
ask hero Твоє ім’я¦Твоё имя¦Your name
me smile: {hero}. Приємно познайомитися.¦{hero}. Приятно познакомиться.¦{hero}. Nice to meet you.
lumi sad: {hero}, корабель заблукав у тумані, а олії в мене лишилося {b}{oil}{/b} крапля.¦{hero}, корабль заблудился в тумане, а масла у меня осталась {b}{oil}{/b} капля.¦{hero}, a ship is lost in the fog, and I have only {b}{oil}{/b} drop of oil left.

label ask_around
choice Що робити?¦Что делать?¦What do you do?
* Пошукати олію в шафці біля ліхтаря¦Поискать масло в шкафчике у фонаря¦Look for oil in the box by the lantern -> box if oil < 3
* Засвітити ліхтар¦Зажечь фонарь¦Light the lantern -> light

label box
add oil 2
sound wood
> У шафці стоїть пляшечка. Тепер крапель {oil}.¦В шкафчике стоит бутылочка. Теперь капель {oil}.¦There is a small bottle in the box. Now there are {oil} drops.
jump ask_around

label light
shake
if oil >= 3 -> bright
lumi sad: Я світив, скільки міг… Корабель зачекає до ранку.¦Я светил, сколько мог… Корабль подождёт до утра.¦I shone as long as I could… The ship will wait until morning.
hide lumi
> Ти лишаєшся поруч, доки не сходить сонце.¦Ты остаёшься рядом, пока не взойдёт солнце.¦You stay close until the sun comes up.
end

label bright
scene pier_bright dissolve
show lumi joy center
lumi joy: Видно аж до самого обрію! Корабель повертає до берега!¦Видно до самого горизонта! Корабль поворачивает к берегу!¦You can see all the way to the horizon! The ship is turning to shore!
me joy: Гарна робота, Люмі.¦Хорошая работа, Люми.¦Good job, Lumi.
> Кінець. А тепер напиши свою історію.¦Конец. А теперь напиши свою историю.¦The end. Now write a story of your own.
end
"""


def blend(top, bottom, size):
    strip = Image.new("RGB", (1, size[1]))
    for y in range(size[1]):
        k = y / size[1]
        strip.putpixel((0, y), tuple(round(a + (b - a) * k) for a, b in zip(top, bottom)))
    return strip.resize(size)


def glow(picture, at, radius, color, power):
    layer = Image.new("RGB", picture.size)
    ImageDraw.Draw(layer).ellipse([at[0] - radius, at[1] - radius, at[0] + radius, at[1] + radius], fill=color)
    layer = layer.filter(ImageFilter.GaussianBlur(radius * 0.6))
    return Image.blend(picture, Image.composite(Image.new("RGB", picture.size, color), picture, layer.convert("L")), power)


def pier(bright):
    size = (1280 * BIG, 720 * BIG)
    sky = blend((34, 30, 92) if bright else (12, 14, 44), (236, 150, 120) if bright else (52, 62, 118), (size[0], 440 * BIG))
    picture = Image.new("RGB", size)
    picture.paste(sky, (0, 0))
    picture.paste(blend((66, 84, 142) if bright else (24, 34, 78), (16, 20, 52), (size[0], 280 * BIG)), (0, 440 * BIG))
    draw, dice = ImageDraw.Draw(picture), random.Random(7)
    for _ in range(140):
        x, y, r = dice.randrange(size[0]), dice.randrange(330 * BIG), dice.choice((1, 2, 2, 3))
        draw.ellipse([x, y, x + r, y + r], fill=(236, 234, 255))
    for _ in range(120):
        y = dice.randrange(452, 716) * BIG
        x, wide = dice.randrange(size[0]), dice.randrange(30, 150) * BIG * (y / size[1])
        draw.line([x, y, x + wide, y], fill=(120, 140, 200) if bright else (56, 72, 130), width=2 * BIG)
    # Причал і ліхтар.
    for n in range(9):
        y = (520 + n * 24) * BIG
        side = (90 + n * 34) * BIG
        draw.rectangle([size[0] // 2 - side, y, size[0] // 2 + side, y + 20 * BIG], fill=(92 - n * 3, 66 - n * 2, 62))
    post = 860 * BIG
    draw.rectangle([post, 190 * BIG, post + 16 * BIG, 600 * BIG], fill=(38, 34, 54))
    draw.polygon([(post - 40 * BIG, 190 * BIG), (post + 56 * BIG, 190 * BIG), (post + 8 * BIG, 140 * BIG)], fill=(38, 34, 54))
    draw.rounded_rectangle([post - 26 * BIG, 190 * BIG, post + 42 * BIG, 270 * BIG], 8 * BIG, fill=(255, 224, 150), outline=(38, 34, 54), width=6 * BIG)
    picture = glow(picture, (post + 8 * BIG, 230 * BIG), (300 if bright else 120) * BIG, (255, 214, 130), 0.85 if bright else 0.5)
    if bright:
        draw, x, y = ImageDraw.Draw(picture), 270 * BIG, 438 * BIG
        draw.polygon([(x - 70 * BIG, y - 8 * BIG), (x + 70 * BIG, y - 8 * BIG), (x + 46 * BIG, y + 22 * BIG), (x - 46 * BIG, y + 22 * BIG)], fill=(44, 34, 60))
        draw.polygon([(x - 4 * BIG, y - 110 * BIG), (x - 4 * BIG, y - 16 * BIG), (x + 58 * BIG, y - 16 * BIG)], fill=(250, 238, 222))
        draw.polygon([(x - 12 * BIG, y - 92 * BIG), (x - 12 * BIG, y - 16 * BIG), (x - 52 * BIG, y - 16 * BIG)], fill=(236, 214, 204))
    return picture.resize((1280, 720), Image.LANCZOS)


def lumi(mood):
    side = 720 * BIG
    halo = Image.new("L", (side, side))
    ImageDraw.Draw(halo).ellipse([90 * BIG, 110 * BIG, 630 * BIG, 650 * BIG], fill=150)
    halo = halo.filter(ImageFilter.GaussianBlur(50 * BIG))
    picture = Image.new("RGBA", (side, side), (255, 206, 110, 0))
    picture.putalpha(halo)
    draw = ImageDraw.Draw(picture)

    def oval(x, y, w, h, fill):
        draw.ellipse([(x - w) * BIG, (y - h) * BIG, (x + w) * BIG, (y + h) * BIG], fill=fill)

    # Крапля вогню: кругле тіло й загнутий язичок.
    draw.polygon([(p[0] * BIG, p[1] * BIG) for p in ((228, 330), (270, 220), (330, 150), (400, 96), (388, 176), (430, 230), (480, 290), (494, 340))], fill="#ffb84d")
    oval(360, 400, 160, 160, "#ffb84d")
    oval(360, 420, 126, 126, "#ffe08c")
    for x in (308, 412):
        if mood == "joy":
            draw.arc([(x - 24) * BIG, 376 * BIG, (x + 24) * BIG, 424 * BIG], 200, 340, fill="#5a3216", width=9 * BIG)
        else:
            oval(x, 404, 17, 24, "#5a3216")
            oval(x + 5, 395, 6, 8, "#fffbe8")
        oval(x + (28 if x > 360 else -28), 444, 20, 11, "#ff9f6b")
    if mood == "joy":
        draw.pieslice([328 * BIG, 418 * BIG, 392 * BIG, 482 * BIG], 0, 180, fill="#a8442c")
    elif mood == "sad":
        draw.arc([336 * BIG, 456 * BIG, 384 * BIG, 494 * BIG], 200, 340, fill="#5a3216", width=7 * BIG)
        oval(306, 446, 8, 13, "#8fd0ff")
    else:
        draw.arc([332 * BIG, 420 * BIG, 388 * BIG, 468 * BIG], 25, 155, fill="#5a3216", width=7 * BIG)
    return picture.resize((720, 720), Image.LANCZOS)


def packed(picture, kind):
    out = io.BytesIO()
    picture.save(out, kind, quality=86)
    return out.getvalue()


night, dawn = pier(False), pier(True)
cover = night.copy()
friend = lumi("calm").resize((520, 520), Image.LANCZOS)
cover.paste(friend, (190, 110), friend)
files = {
    "mod.json": json.dumps(CARD, ensure_ascii=False, indent=2).encode(),
    "story/01-lantern.txt": STORY.encode(),
    "images/cover.jpg": packed(cover.resize((736, 414), Image.LANCZOS), "JPEG"),
    "images/pier.jpg": packed(night, "JPEG"),
    "images/pier_bright.jpg": packed(dawn, "JPEG"),
    "images/lumi.webp": packed(lumi("calm"), "WEBP"),
    "images/lumi_joy.webp": packed(lumi("joy"), "WEBP"),
    "images/lumi_sad.webp": packed(lumi("sad"), "WEBP"),
}
target = ROOT / "mods/lantern.zip"
target.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as pack:
    for name, data in files.items():
        # Стала дата: той самий код дає той самий файл.
        pack.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), data, zipfile.ZIP_DEFLATED)
print(target.relative_to(ROOT), target.stat().st_size // 1024, "КБ")
