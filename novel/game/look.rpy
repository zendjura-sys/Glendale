# Вигляд: герої, чудовиська, мови.

define LANGUAGES = [(None, "Українська"), ("russian", "Русский"), ("english", "English")]

init python:
    def shore_language(locale, region):
        return {"uk": None, "ru": "russian", "be": "russian"}.get(locale, "english")

    renpy.music.register_channel("ambience", "music", loop=True, tight=True)

define config.locale_to_language_function = shore_language
define config.enable_language_autodetect = True

image menu_shade = Transform("gui/shade.png", xysize=(1920, 1080))
image game_menu_shade = Solid("#0c0826e6")

# Герой трохи дихає, інакше сцена мертва.
transform breathe:
    subpixel True
    yoffset 0
    ease 2.6 yoffset 5
    ease 2.6 yoffset 0
    repeat

transform left:
    xanchor 0.5 xpos 0.24 yalign 1.0
transform center:
    xanchor 0.5 xpos 0.5 yalign 1.0
transform right:
    xanchor 0.5 xpos 0.76 yalign 1.0

# Емоції: тіло одне, а обличчя з images/face/<герой>/<емоція>.webp лягає зверху. Вирізає їх tools/faces.py,
# він же друкує місце. Жест чи поворот голови — цілий малюнок images/pose/<герой>/<емоція>.webp.
# У сценарії емоція стоїть перед реплікою: elia sad "…". CALM — як зветься обличчя самого тіла.
define FACES_AT = {"elia": (360, 157), "toru": (394, 78), "kaede": (381, 278), "lisa": (404, 215), "nei": (398, 85), "soara": (389, 93), "merchant": (347, 76), "archivist": (322, 17), "fate": (322, 30), "mirel": (330, 40), "sylvie": (380, 60), "rhea": (360, 50), "guard": (330, 90), "healer": (400, 240), "sein": (365, 30)}
define CALM = {"elia": "worried", "toru": "calm", "kaede": "worried", "lisa": "proud", "nei": "smile", "soara": "proud", "merchant": "worried", "archivist": "stern", "fate": "proud", "mirel": "smile", "sylvie": "stern", "rhea": "stern", "guard": "bored", "healer": "stern", "sein": "smile"}
# Голова головного героя на кожному малюнку: ліво й верх квадрата 400 на 400.
define HERO_AT = {
    "smile": (295, 0), "angry": (290, 30), "confused": (255, 0), "gloomy": (285, 0), "indifferent": (330, 0), "joy": (310, 0),
    "laugh": (200, 0), "love": (240, 0), "proud": (285, 0), "rage": (295, 60), "sad": (265, 0), "scared": (235, 10),
    "shock": (425, 0), "shy": (275, 0), "sorrow": (250, 10), "thoughtful": (275, 0)}
define config.say_attribute_transition = Dissolve(0.18)

init python:
    def moods(name, folder):
        start = "images/%s/%s/" % (folder, name)
        return {path[len(start):-5]: path for path in renpy.list_files() if path.startswith(start)}

    def faces(name):
        body = "images/%s.webp" % name
        found = {CALM[name]: Image(body)}
        for mood, path in moods(name, "face").items():
            found[mood] = Fixed(body, Transform(path, pos=FACES_AT[name]), fit_first=True)
        return found

    # Є жест — на сцені він, а не саме обличчя.
    for name in FACES_AT:
        for mood, body in {**faces(name), **moods(name, "pose")}.items():
            renpy.image("%s %s" % (name, mood), At(body, breathe))

    # Чудовиська: images/<хто>.webp — злий, решта поз у images/pose/<хто>/. У сценарії: show slime scared.
    for name in ("dog", "dragon", "mimic", "slime"):
        for mood, body in {"angry": "images/%s.webp" % name, **moods(name, "pose")}.items():
            renpy.image("%s %s" % (name, mood), At(body, breathe))

    def round_portrait(tag, mood, body, left, top):
        head = Transform(body, crop=(left, top, 400, 400), xysize=(236, 236))
        renpy.image("side %s %s" % (tag, mood), Fixed(AlphaMask(head, "gui/sys/medal_mask.png"), "gui/sys/medal.png", xysize=(236, 236)))

    # Портрет поруч із текстом, коли Елія говорить у думках.
    for mood, body in faces("elia").items():
        round_portrait("mind", mood, body, 290, 46)

    # Головний герой на сцені не стоїть: ми дивимося його очима. Його видно в портреті біля репліки.
    for mood, corner in HERO_AT.items():
        round_portrait("hero", mood, "images/hero.webp" if mood == "smile" else "images/pose/hero/%s.webp" % mood, *corner)

image goblin = At("images/goblin.webp", breathe)

# Низенькі стоять вище, інакше їх ховає поле тексту.
transform short:
    xalign 0.5 yalign 1.0 yoffset -400
image spirit = "images/spirit.webp"

# Дракон махає крилами й дихає вогнем: тридцять кадрів, десять на секунду.
image dragon:
    zoom 2.0
    block:
        "images/dragon/00.webp"
        pause 0.1
        "images/dragon/01.webp"
        pause 0.1
        "images/dragon/02.webp"
        pause 0.1
        "images/dragon/03.webp"
        pause 0.1
        "images/dragon/04.webp"
        pause 0.1
        "images/dragon/05.webp"
        pause 0.1
        "images/dragon/06.webp"
        pause 0.1
        "images/dragon/07.webp"
        pause 0.1
        "images/dragon/08.webp"
        pause 0.1
        "images/dragon/09.webp"
        pause 0.1
        "images/dragon/10.webp"
        pause 0.1
        "images/dragon/11.webp"
        pause 0.1
        "images/dragon/12.webp"
        pause 0.1
        "images/dragon/13.webp"
        pause 0.1
        "images/dragon/14.webp"
        pause 0.1
        "images/dragon/15.webp"
        pause 0.1
        "images/dragon/16.webp"
        pause 0.1
        "images/dragon/17.webp"
        pause 0.1
        "images/dragon/18.webp"
        pause 0.1
        "images/dragon/19.webp"
        pause 0.1
        "images/dragon/20.webp"
        pause 0.1
        "images/dragon/21.webp"
        pause 0.1
        "images/dragon/22.webp"
        pause 0.1
        "images/dragon/23.webp"
        pause 0.1
        "images/dragon/24.webp"
        pause 0.1
        "images/dragon/25.webp"
        pause 0.1
        "images/dragon/26.webp"
        pause 0.1
        "images/dragon/27.webp"
        pause 0.1
        "images/dragon/28.webp"
        pause 0.1
        "images/dragon/29.webp"
        pause 0.1
        repeat
