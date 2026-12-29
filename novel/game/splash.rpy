# Заставка студії. Її перший кадр — `android-presplash.png`, картинка, яку телефон показує, поки гра
# вантажиться: далі назва студії оживає й без стрибка тане в головне меню. Дотик пропускає.
# Змінили щось на заставці — зробіть кадр наново: див. «Заставка» у README.
define config.end_splash_transition = Dissolve(0.9)

transform studio_glow:
    subpixel True
    anchor (0.5, 0.5) rotate_pad False transform_anchor True
    zoom 0.74 rotate 0 alpha 0.4
    parallel:
        linear 40 rotate 360
        repeat
    parallel:
        ease 1.4 alpha 0.8
        ease 1.4 alpha 0.4
        repeat

transform studio_word:
    subpixel True
    alpha 0.0 blur 12 yoffset 14
    pause 0.5
    easeout_cubic 0.9 alpha 1.0 blur 0 yoffset 0

screen studio(still=False):
    add gui.main_menu_background
    add "menu_shade"
    if still:
        add "images/magic_circle.png" pos (365, 500) anchor (0.5, 0.5) alpha 0.4 zoom 0.74
    else:
        add "images/magic_circle.png" at studio_glow:
            pos (365, 500)
        add "sparks"
    vbox:
        pos (365, 500)
        anchor (0.5, 0.5)
        spacing 6
        text "GCDEV" style "main_menu_title" size 128 xalign 0.5
        add "gui/turn/line.png" xalign 0.5 zoom 0.5
        text "STUDIO" style "studio_small" size 46 kerning 18 xalign 0.5
    if not still:
        text _("представляє") style "studio_small" pos (365, 690) anchor (0.5, 0.0) at studio_word

label splashscreen:
    show screen studio
    $ renpy.pause(3.0)
    # Без цього заставка лишиться поверх гри: меню живе в окремому контексті.
    hide screen studio
    return

style studio_small is main_menu_text:
    size gui.interface_text_size
    color gui.idle_color
