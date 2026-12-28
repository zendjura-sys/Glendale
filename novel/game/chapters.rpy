# Перехід між розділами. Один рядок у сценарії:
#     call chapter(_("Розділ 1¦Глава 1¦Chapter 1"), _("Назва¦Название¦Title"), "bg mountains", "flame")
# Стара сцена зникає візерунком, з'являється назва, далі відкривається місце, де почнеться розділ.
# Візерунки — gui/turn: clock (стрілка годинника, боги), flame (вогонь, біда), portal (магія, нове місце),
# page (сторінка книги, спокійний час). Дотик пропускає очікування.

# Колір магічного кола й тіні під назвою.
define TURNS = {"clock": ("#ffe9b8", "#1c1240"), "flame": ("#ff8a5c", "#330d12"), "portal": ("#8fd0ff", "#0d1c44"), "page": ("#f4d7a0", "#2c1c14")}

init python:
    def turn(kind):
        return ImageDissolve(Transform("gui/turn/%s.png" % kind, xysize=(1920, 1080)), 1.5, ramplen=64)

transform chapter_place:
    subpixel True
    anchor (0.5, 0.5) pos (0.5, 0.5) zoom 1.12
    easeout_quad 9.0 zoom 1.0

transform chapter_haze(wait=0.0):
    subpixel True
    xalign 0.5 alpha 0.0 blur 16 zoom 1.1
    pause wait
    easeout_cubic 1.1 alpha 1.0 blur 0 zoom 1.0

transform chapter_line(wait=0.0):
    xalign 0.5 xzoom 0.0 alpha 0.0
    pause wait
    easeout_cubic 1.0 xzoom 1.0 alpha 1.0

screen chapter_title(head, title, kind, note=None):
    zorder 60
    add Solid(TURNS[kind][1]) alpha 0.72
    add "images/magic_circle.png" at turning(60):
        pos (960, 520)
        alpha 0.4
        matrixcolor TintMatrix(TURNS[kind][0])
    add "sparks"
    vbox:
        align (0.5, 0.46)
        spacing 26
        text head style "sys_title" size 46 color TURNS[kind][0] at chapter_haze(0.9)
        add "gui/turn/line.png" at chapter_line(1.2)
        text title style "sys_title" size 104 textalign 0.5 xmaximum 1500 at chapter_haze(1.5)
        add "gui/turn/line.png" at chapter_line(1.2)
        if note:
            text note style "sys_small" size 36 textalign 0.5 at chapter_haze(2.4)

label chapter(head, title, place, kind="page", note=None):
    window hide
    show screen chapter_title(head, title, kind, note)
    play sound bell
    scene expression place at chapter_place
    with turn(kind)
    $ renpy.pause(4.6 if note else 3.8)
    hide screen chapter_title
    scene expression place
    with turn("portal" if kind == "page" else kind)
    return
