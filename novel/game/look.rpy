# Вигляд проби: туман, силуети, мови. Справжні малюнки просто замінять файли в images/ з тими самими назвами.

define LANGUAGES = [(None, "Українська"), ("russian", "Русский"), ("english", "English")]

init python:
    def shore_language(locale, region):
        return {"uk": None, "ru": "russian", "be": "russian"}.get(locale, "english")

    renpy.music.register_channel("ambience", "music", loop=True, tight=True)

define config.locale_to_language_function = shore_language
define config.enable_language_autodetect = True

transform drift(seconds, height=500):
    subpixel True
    xoffset 0
    linear seconds xoffset -1920
    repeat

image fog_strip = Composite((3840, 500), (0, 0), "fog", (1920, 0), "fog")

image fogbank:
    Fixed(
        Transform(At("fog_strip", drift(90)), ypos=470, alpha=0.55),
        Transform(At("fog_strip", drift(55)), ypos=680, alpha=0.8),
        xysize=(1920, 1080))

image glow_burst:
    "glow"
    subpixel True
    anchor (0.5, 0.5)
    pos (1594, 566)
    alpha 0.0 zoom 0.6
    easeout 1.2 alpha 1.0 zoom 1.7
    block:
        ease 1.8 alpha 0.75
        ease 1.8 alpha 1.0
        repeat

image menu_shade = Transform("gui/shade.png", xysize=(1920, 1080))
image game_menu_shade = Solid("#0a141ee6")

# Силует трохи дихає, інакше сцена мертва.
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

# Намальовані герої: обличчя міняється реплікою — kai sad "…". Ті самі назви в усіх; лють (rage) є в усіх, крім Кая, а в Тіка замість love — proud.
layeredimage kai:
    at breathe
    image_format "images/kai/{image}.webp"
    group face:
        attribute calm default "calm"
        attribute thoughtful "thoughtful"
        attribute sad "sad"
        attribute cry "cry"
        attribute joy "joy"
        attribute laugh "laugh"
        attribute love "love"
        attribute angry "angry"

layeredimage rina:
    at breathe
    image_format "images/rina/{image}.webp"
    group face:
        attribute calm default "calm"
        attribute thoughtful "thoughtful"
        attribute sad "sad"
        attribute cry "cry"
        attribute joy "joy"
        attribute laugh "laugh"
        attribute love "love"
        attribute angry "angry"
        attribute rage "rage"

layeredimage mira:
    at breathe
    image_format "images/mira/{image}.webp"
    group face:
        attribute calm default "calm"
        attribute thoughtful "thoughtful"
        attribute sad "sad"
        attribute cry "cry"
        attribute joy "joy"
        attribute laugh "laugh"
        attribute love "love"
        attribute angry "angry"
        attribute rage "rage"

layeredimage tik:
    at breathe
    image_format "images/tik/{image}.webp"
    group face:
        attribute calm default "calm"
        attribute thoughtful "thoughtful"
        attribute sad "sad"
        attribute cry "cry"
        attribute joy "joy"
        attribute laugh "laugh"
        attribute proud "proud"
        attribute angry "angry"
        attribute rage "rage"

define config.say_attribute_transition = Dissolve(0.25)
define config.say_attribute_transition_layer = "master"

image tyhoples = At("images/tyhoples.png", breathe)
