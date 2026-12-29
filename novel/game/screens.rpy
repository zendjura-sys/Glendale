################################################################################
## Ініціалізація
################################################################################

init offset = -1


################################################################################
## Стилі
################################################################################

style default:
    properties gui.text_properties()
    language gui.language

style input:
    properties gui.text_properties("input", accent=True)
    adjust_spacing False

style hyperlink_text:
    properties gui.text_properties("hyperlink", accent=True)
    hover_underline True

style gui_text:
    properties gui.text_properties("interface")


style button:
    properties gui.button_properties("button")

style button_text is gui_text:
    properties gui.text_properties("button")
    yalign 0.5


style label_text is gui_text:
    properties gui.text_properties("label", accent=True)

style prompt_text is gui_text:
    properties gui.text_properties("prompt")


style bar:
    ysize gui.bar_size
    left_bar Frame("gui/bar/left.png", gui.bar_borders, tile=gui.bar_tile)
    right_bar Frame("gui/bar/right.png", gui.bar_borders, tile=gui.bar_tile)

style vbar:
    xsize gui.bar_size
    top_bar Frame("gui/bar/top.png", gui.vbar_borders, tile=gui.bar_tile)
    bottom_bar Frame("gui/bar/bottom.png", gui.vbar_borders, tile=gui.bar_tile)

style scrollbar:
    ysize gui.scrollbar_size
    base_bar Frame("gui/scrollbar/horizontal_[prefix_]bar.png", gui.scrollbar_borders, tile=gui.scrollbar_tile)
    thumb Frame("gui/scrollbar/horizontal_[prefix_]thumb.png", gui.scrollbar_borders, tile=gui.scrollbar_tile)

style vscrollbar:
    xsize gui.scrollbar_size
    base_bar Frame("gui/scrollbar/vertical_[prefix_]bar.png", gui.vscrollbar_borders, tile=gui.scrollbar_tile)
    thumb Frame("gui/scrollbar/vertical_[prefix_]thumb.png", gui.vscrollbar_borders, tile=gui.scrollbar_tile)

style slider:
    ysize gui.slider_size
    base_bar Frame("gui/slider/horizontal_[prefix_]bar.png", gui.slider_borders, tile=gui.slider_tile)
    thumb "gui/slider/horizontal_[prefix_]thumb.png"

style vslider:
    xsize gui.slider_size
    base_bar Frame("gui/slider/vertical_[prefix_]bar.png", gui.vslider_borders, tile=gui.slider_tile)
    thumb "gui/slider/vertical_[prefix_]thumb.png"


style frame:
    padding gui.frame_borders.padding
    background Frame("gui/frame.png", gui.frame_borders, tile=gui.frame_tile)



################################################################################
## Екрани в грі
################################################################################


## Екран промови ###############################################################
##
## Екран промови використовується для показу діалогу гравцеві. Він приймає
## два параметри, «who» та «what», ім’я персонажа й текст, який буде показано
## відповідно. (Параметр «who» може мати значення «None», якщо ім’я не вказано.)
##
## Цей екран має створювати текст з ідентифікатором «what», оскільки Ren'Py
## використовує його для керування показу тексту. Він також може створювати
## елементи з ідентифікаторами «who» та «window» для застосування властивостей
## стилю.
##
## https://www.renpy.org/doc/html/screen_special.html#say

screen say(who, what):

    window:
        id "window"

        if who is not None:

            window:
                id "namebox"
                style "namebox"
                text who id "who"

        text what id "what"


    ## Якщо є бічне зображення, показуйте його над текстом. Місце для
    ## нього лишають gui.mind_xpos і gui.mind_width.
    add SideImage() xpos gui.mind_xpos - 270 yalign 1.0 yoffset -64


## Робить поле імені доступним для стилізації за допомогою об’єкта Character.
init python:
    config.character_id_prefixes.append('namebox')

style window is default
style say_label is default
style say_dialogue is default
style say_thought is say_dialogue

style namebox is default
style namebox_label is say_label


style window:
    xalign 0.5
    xfill True
    yalign gui.textbox_yalign
    ysize gui.textbox_height

    background Image("gui/textbox.png", xalign=0.5, yalign=1.0)

style namebox:
    xpos gui.name_xpos
    xanchor gui.name_xalign
    xsize gui.namebox_width
    ypos gui.name_ypos
    ysize gui.namebox_height

    background Frame("gui/namebox.png", gui.namebox_borders, tile=gui.namebox_tile, xalign=gui.name_xalign)
    padding gui.namebox_borders.padding

style say_label:
    properties gui.text_properties("name", accent=True)
    xalign gui.name_xalign
    yalign 0.5

style say_dialogue:
    properties gui.text_properties("dialogue")

    xpos gui.dialogue_xpos
    xsize gui.dialogue_width
    ypos gui.dialogue_ypos

    adjust_spacing False

## Екран введення ##############################################################
##
## Цей екран використовується для показу «renpy.input». Параметр «prompt»
## використовується для передачі текстової підказки.
##
## Цей екран має створити введення з ідентифікатором «input» для прийняття
## різних параметрів введення.
##
## https://www.renpy.org/doc/html/screen_special.html#input

screen input(prompt):
    style_prefix "input"

    ## Вгорі: на телефоні нижню половину екрана закриває клавіатура.
    frame at opening:
        style "sys_panel"
        align (0.5, 0.06)
        xsize 1200

        vbox:
            xfill True
            spacing 16

            text prompt style "sys_title" xalign 0.5
            input id "input" style "sys_title" xalign 0.5 color "#ffffff" size 64
            add Solid("#d8b063") xysize (640, 3) xalign 0.5

style input_prompt is default

style input_prompt:
    xalign gui.dialogue_text_xalign
    properties gui.text_properties("input_prompt")

style input:
    xalign gui.dialogue_text_xalign
    xmaximum gui.dialogue_width


## Екран вибору ################################################################
##
## Цей екран використовується для показу ігрових варіантів вибору, представлених
## оператором «menu». Один параметр, «items», являє собою список об’єктів, кожен
## з яких має підпис і поле дії.
##
## https://www.renpy.org/doc/html/screen_special.html#choice

screen choice(items):
    style_prefix "choice"

    vbox:
        for n, i in enumerate(items):
            textbutton i.caption action i.action id "choice_%d" % n


style choice_vbox is vbox
style choice_button is button
style choice_button_text is button_text

style choice_vbox:
    xalign 0.5
    ## Над полем тексту: обличчя героя лишається видно.
    ypos config.screen_height - gui.textbox_height - 20
    yanchor 1.0

    spacing gui.choice_spacing

style choice_button is default:
    properties gui.button_properties("choice_button")

style choice_button_text is default:
    properties gui.text_properties("choice_button")


## Екран швидкого меню #########################################################
##
## Швидке меню показується у грі, щоб забезпечити легкий доступ до меню поза
## грою.

screen quick_menu():

    ## Переконайтеся, що воно показується поверх інших екранів.
    zorder 100

    if quick_menu and not renpy.get_screen(WINDOWS):

        hbox:
            style_prefix "quick"
            style "quick_menu"

            textbutton _("Назад") action Rollback()
            textbutton _("Історія") action ShowMenu('history')
            textbutton _("Пропускати") action Skip() alternate Skip(fast=True, confirm=True)
            textbutton _("Авто") action Preference("auto-forward", "toggle")
            textbutton _("Зберегти") action ShowMenu('save')
            textbutton _("Швидко зберегти") action QuickSave()
            textbutton _("Швидко завантажити") action QuickLoad()
            textbutton _("Налаштування") action ShowMenu('preferences')


## Цей код гарантує, що екран "quick_menu" показується у грі, якщо гравець не
## приховав інтерфейс явно.
define config.overlay_screens += [ "quick_menu" ]

default quick_menu = True

style quick_menu is hbox
style quick_button is default
style quick_button_text is button_text

style quick_menu:
    xalign 0.5
    yalign 1.0

style quick_button:
    properties gui.button_properties("quick_button")

style quick_button_text:
    properties gui.text_properties("quick_button")


################################################################################
## Екрани головного меню і меню гри
################################################################################

## Екран навігації #############################################################
##
## Цей екран включено в головне та ігрове меню і забезпечує навігацію до інших
## меню та початку гри.

screen navigation():

    vbox:
        style_prefix "navigation"

        xpos (120 if renpy.get_screen("main_menu") else gui.navigation_xpos)
        yalign (0.7 if renpy.get_screen("main_menu") else 0.5)

        spacing gui.navigation_spacing

        if main_menu:

            $ resume = Continue(confirm=False)
            if resume.get_sensitive():
                textbutton _("Продовжити") action resume

            textbutton _("Почати") action Start()

            textbutton _("Моди") action ShowMenu("mods") id "mods"

        else:

            textbutton _("Історія") action ShowMenu("history")

            textbutton _("Зберегти") action ShowMenu("save")

        textbutton _("Завантажити") action ShowMenu("load")

        textbutton _("Налаштування") action ShowMenu("preferences")

        if _in_replay:

            textbutton _("Закінчити повтор") action EndReplay(confirm=True)

        elif not main_menu:

            textbutton _("Головне меню") action MainMenu()

        textbutton _("Про гру") action ShowMenu("about")

        if renpy.variant("pc") or (renpy.variant("web") and not renpy.variant("mobile")):

            ## Довідка не є необхідною або доречною для мобільних пристроїв.
            textbutton _("Довідка") action ShowMenu("help")

        if renpy.variant("pc"):

            ## Кнопка виходу заборонена на iOS й непотрібна на Android та Web.
            textbutton _("Вийти") action Quit(confirm=not main_menu)


style navigation_button is gui_button
style navigation_button_text is gui_button_text

style navigation_button:
    size_group "navigation"
    properties gui.button_properties("navigation_button")

style navigation_button_text:
    properties gui.text_properties("navigation_button")


## Екран головного меню ########################################################
##
## Використовується для показу головного меню під час запуску Ren'Py.
##
## https://www.renpy.org/doc/html/screen_special.html#main-menu

screen main_menu():

    ## Гарантує, що будь-який інший екран меню буде замінено.
    tag menu

    add gui.main_menu_background

    add "menu_shade"
    add "images/magic_circle.png" at turning(90):
        pos (1430, 540)
        alpha 0.55
    add "elia joy":
        xanchor 0.5
        xpos 1430
        yalign 1.0
    add "sparks"

    ## Оператор "use" включає інший екран усередині цього. Фактичний уміст
    ## головного меню знаходиться на екрані навігації.
    use navigation

    vbox:
        xpos 120
        ypos 96
        text "[config.name!t]" style "main_menu_title" xmaximum 1000 line_spacing -10 textalign 0.0
        text _("Пролог") style "main_menu_version"

    use language_row


## Мови — одразу на першому екрані: гравець не мусить шукати їх у налаштуваннях.
screen language_row():

    frame:
        align (1.0, 1.0)
        offset (-36, -32)
        padding (12, 0)
        background "#120d2ed9"
        hbox:
            style_prefix "language"
            for code, name in LANGUAGES:
                textbutton name action Language(code)


style language_button:
    padding (24, 18)

style language_button_text:
    font gui.interface_text_font
    size gui.interface_text_size
    color gui.idle_color
    hover_color gui.hover_color
    selected_color gui.accent_color


style main_menu_text is gui_text
style main_menu_title is main_menu_text
style main_menu_version is main_menu_text

style main_menu_text:
    properties gui.text_properties("main_menu", accent=True)

style main_menu_title:
    font gui.name_text_font
    size 104
    color gui.accent_color
    xalign 0.0

style main_menu_version:
    size gui.interface_text_size
    color gui.idle_color
    xalign 0.0


## Екран ігрового меню #########################################################
##
## Тут викладено основну загальну структуру екрана меню гри. Він викликається
## заголовком екрана і показує тло, заголовок і навігацію.
##
## Параметр "scroll" може мати значення "None" або один з "viewport" чи
## "vpgrid". Цей екран призначений для використання з одним або декількома
## об’єктами, які включені (розміщені) всередині нього.

screen game_menu(title, scroll=None, yinitial=0.0, spacing=0):

    style_prefix "game_menu"

    if main_menu:
        add gui.main_menu_background
    else:
        add gui.game_menu_background

    add "game_menu_shade"

    frame:
        style "game_menu_outer_frame"

        hbox:

            ## Місце для розділу навігації.
            frame:
                style "game_menu_navigation_frame"

            frame:
                style "game_menu_content_frame"

                if scroll == "viewport":

                    viewport:
                        yinitial yinitial
                        scrollbars "vertical"
                        mousewheel True
                        draggable True
                        pagekeys True

                        side_yfill True

                        vbox:
                            spacing spacing

                            transclude

                elif scroll == "vpgrid":

                    vpgrid:
                        cols 1
                        yinitial yinitial

                        scrollbars "vertical"
                        mousewheel True
                        draggable True
                        pagekeys True

                        side_yfill True

                        spacing spacing

                        transclude

                else:

                    transclude

    use navigation

    textbutton _("Повернутися"):
        style "return_button"

        action Return()

    label title

    if main_menu:
        key "game_menu" action ShowMenu("main_menu")


style game_menu_outer_frame is empty
style game_menu_navigation_frame is empty
style game_menu_content_frame is empty
style game_menu_viewport is gui_viewport
style game_menu_side is gui_side
style game_menu_scrollbar is gui_vscrollbar

style game_menu_label is gui_label
style game_menu_label_text is gui_label_text

style return_button is navigation_button
style return_button_text is navigation_button_text

style game_menu_outer_frame:
    bottom_padding 45
    top_padding 180

    background "gui/overlay/game_menu.png"

style game_menu_navigation_frame:
    xsize 420
    yfill True

style game_menu_content_frame:
    left_margin 60
    right_margin 30
    top_margin 15

style game_menu_viewport:
    xsize 1380

style game_menu_vscrollbar:
    unscrollable gui.unscrollable

style game_menu_side:
    spacing 15

style game_menu_label:
    xpos 75
    ysize 180

style game_menu_label_text:
    size 75
    color gui.accent_color
    yalign 0.5

style return_button:
    xpos gui.navigation_xpos
    yalign 1.0
    yoffset -45


## Екран «Про гру» #############################################################
##
## Цей екран містить інформацію про авторів та авторські права щодо гри та
## Ren'Py.
##
## У цьому екрані немає нічого особливого, тому він також служить прикладом
## того, як створити власний екран.

screen about():

    tag menu

    ## Цей оператор "use" включає екран "game_menu" всередину цього екрану.
    ## Потім дочірній елемент "vbox" включається всередину "viewport" всередині
    ## екрана "game_menu".
    use game_menu(_("Про гру"), scroll="viewport"):

        style_prefix "about"

        vbox:

            label "[config.name!t]"
            text _("Версія [config.version!t]\n")

            ## Значення "gui.about" зазвичай задається у файлі options.rpy.
            if gui.about:
                text "[gui.about!t]\n"

            text _("Зроблено з {a=https://www.renpy.org/}Ren'Py{/a} [renpy.version_only].\n\n[renpy.license!t]")


style about_label is gui_label
style about_label_text is gui_label_text
style about_text is gui_text

style about_label_text:
    size gui.label_text_size


## Екрани завантаження і збереження ############################################
##
## Ці екрани дозволяють гравцеві зберегти гру та завантажити її знову. Оскільки
## вони мають майже все спільне, обидва реалізовані у термінах третього екрана,
## "file_slots".
##
## https://www.renpy.org/doc/html/screen_special.html#save https://
## www.renpy.org/doc/html/screen_special.html#load

screen save():

    tag menu

    use file_slots(_("Зберегти"))


screen load():

    tag menu

    use file_slots(_("Завантажити"))


screen file_slots(title):

    default page_name_value = FilePageNameInputValue(pattern=_("Сторінка {}"), auto=_("Автоматичні збереження"), quick=_("Швидкі збереження"))

    use game_menu(title):

        fixed:

            ## Гарантує, що введення отримає подію входу раніше, ніж будь-яка
            ## кнопка.
            order_reverse True

            ## Назва сторінки, яку можна редагувати, натиснувши кнопку.
            button:
                style "page_label"

                key_events True
                xalign 0.5
                action page_name_value.Toggle()

                input:
                    style "page_label_text"
                    value page_name_value

            ## Сітка комірок збережень.
            grid gui.file_slot_cols gui.file_slot_rows:
                style_prefix "slot"

                xalign 0.5
                yalign 0.5

                spacing gui.slot_spacing

                for i in range(gui.file_slot_cols * gui.file_slot_rows):

                    $ slot = i + 1

                    button:
                        action FileAction(slot)

                        has vbox

                        add FileScreenshot(slot) xalign 0.5

                        text FileTime(slot, format=_("{#file_time}%A, %d %B %Y, %H:%M"), empty=_("порожня комірка")):
                            style "slot_time_text"

                        text FileSaveName(slot):
                            style "slot_name_text"

                        key "save_delete" action FileDelete(slot)

            ## Кнопки для відкриття інших сторінок.
            vbox:
                style_prefix "page"

                xalign 0.5
                yalign 1.0

                hbox:
                    xalign 0.5

                    spacing gui.page_spacing

                    textbutton _("<") action FilePagePrevious()
                    key "save_page_prev" action FilePagePrevious()

                    if config.has_autosave:
                        textbutton _("{#auto_page}А") action FilePage("auto")

                    if config.has_quicksave:
                        textbutton _("{#quick_page}Ш") action FilePage("quick")

                    ## range(1, 10) повертає числа від 1 до 9.
                    for page in range(1, 10):
                        textbutton "[page]" action FilePage(page)

                    textbutton _(">") action FilePageNext()
                    key "save_page_next" action FilePageNext()

                if config.has_sync:
                    if CurrentScreenName() == "save":
                        textbutton _("Вивантажити синхронізацію"):
                            action UploadSync()
                            xalign 0.5
                    else:
                        textbutton _("Завантажити синхронізацію"):
                            action DownloadSync()
                            xalign 0.5


style page_label is gui_label
style page_label_text is gui_label_text
style page_button is gui_button
style page_button_text is gui_button_text

style slot_button is gui_button
style slot_button_text is gui_button_text
style slot_time_text is slot_button_text
style slot_name_text is slot_button_text

style page_label:
    xpadding 75
    ypadding 5
    xalign 0.5

style page_label_text:
    textalign 0.5
    layout "subtitle"
    hover_color gui.hover_color

style page_button:
    properties gui.button_properties("page_button")

style page_button_text:
    properties gui.text_properties("page_button")

style slot_button:
    properties gui.button_properties("slot_button")

style slot_button_text:
    properties gui.text_properties("slot_button")


## Екран налаштувань ###########################################################
##
## Екран налаштувань дозволяє гравцеві налаштувати гру на свій смак.
##
## https://www.renpy.org/doc/html/screen_special.html#preferences

screen preferences():

    tag menu

    use game_menu(_("Налаштування"), scroll="viewport"):

        vbox:

            hbox:
                box_wrap True

                if renpy.variant("pc") or renpy.variant("web"):

                    vbox:
                        style_prefix "radio"
                        label _("Режим показу")
                        textbutton _("У вікні") action Preference("display", "window")
                        textbutton _("На весь екран") action Preference("display", "fullscreen")

                vbox:
                    style_prefix "check"
                    label _("Пропускати")
                    textbutton _("Непрочитаний текст") action Preference("skip", "toggle")
                    textbutton _("Після виборів") action Preference("after choices", "toggle")
                    textbutton _("Переходи") action InvertSelected(Preference("transitions", "toggle"))

                vbox:
                    style_prefix "radio"
                    label _("Мова")
                    for code, name in LANGUAGES:
                        textbutton name action Language(code)

            null height (4 * gui.pref_spacing)

            hbox:
                style_prefix "slider"
                box_wrap True

                vbox:

                    label _("Швидкість друку тексту")

                    bar value Preference("text speed")

                    label _("Швидкість авто. переходу")

                    bar value Preference("auto-forward time")

                vbox:

                    if config.has_music:
                        label _("Гучність музики")

                        hbox:
                            bar value Preference("music volume")

                    if config.has_sound:

                        label _("Гучність звукових ефектів")

                        hbox:
                            bar value Preference("sound volume")

                            if config.sample_sound:
                                textbutton _("Тест") action Play("sound", config.sample_sound)


                    if config.has_voice:
                        label _("Гучність озвучення")

                        hbox:
                            bar value Preference("voice volume")

                            if config.sample_voice:
                                textbutton _("Тест") action Play("voice", config.sample_voice)

                    if config.has_music or config.has_sound or config.has_voice:
                        null height gui.pref_spacing

                        textbutton _("Без звуку"):
                            action Preference("all mute", "toggle")
                            style "mute_all_button"


style pref_label is gui_label
style pref_label_text is gui_label_text
style pref_vbox is vbox

style radio_label is pref_label
style radio_label_text is pref_label_text
style radio_button is gui_button
style radio_button_text is gui_button_text
style radio_vbox is pref_vbox

style check_label is pref_label
style check_label_text is pref_label_text
style check_button is gui_button
style check_button_text is gui_button_text
style check_vbox is pref_vbox

style slider_label is pref_label
style slider_label_text is pref_label_text
style slider_slider is gui_slider
style slider_button is gui_button
style slider_button_text is gui_button_text
style slider_pref_vbox is pref_vbox

style mute_all_button is check_button
style mute_all_button_text is check_button_text

style pref_label:
    top_margin gui.pref_spacing
    bottom_margin 3

style pref_label_text:
    yalign 1.0

style pref_vbox:
    xsize 338

style radio_vbox:
    spacing gui.pref_button_spacing

style radio_button:
    properties gui.button_properties("radio_button")
    foreground "gui/button/radio_[prefix_]foreground.png"

style radio_button_text:
    properties gui.text_properties("radio_button")

style check_vbox:
    spacing gui.pref_button_spacing

style check_button:
    properties gui.button_properties("check_button")
    foreground "gui/button/check_[prefix_]foreground.png"

style check_button_text:
    properties gui.text_properties("check_button")

style slider_slider:
    xsize 525

style slider_button:
    properties gui.button_properties("slider_button")
    yalign 0.5
    left_margin 15

style slider_button_text:
    properties gui.text_properties("slider_button")

style slider_vbox:
    xsize 675


## Екран історії ###############################################################
##
## Цей екран показує історію діалогів для гравця. Хоч у цьому екрані немає
## нічого особливого, він повинен мати доступ до історії діалогів, що
## зберігається в "_history_list".
##
## https://www.renpy.org/doc/html/history.html

screen history():

    tag menu

    ## Уникання прогнозування цього екрану, оскільки він може бути дуже великим.
    predict False

    use game_menu(_("Історія"), scroll=("vpgrid" if gui.history_height else "viewport"), yinitial=1.0, spacing=gui.history_spacing):

        style_prefix "history"

        for h in _history_list:

            window:

                ## Тут усе буде показано правильно, якщо "history_height"
                ## дорівнює "None".
                has fixed:
                    yfit True

                if h.who:

                    label h.who:
                        style "history_name"
                        substitute False

                        ## Бере колір тексту "who" з "Character", якщо він
                        ## заданий.
                        if "color" in h.who_args:
                            text_color h.who_args["color"]

                $ what = renpy.filter_text_tags(h.what, allow=gui.history_allow_tags)
                text what:
                    substitute False

        if not _history_list:
            label _("Історія діалогу порожня.")


## Визначає, які позначки дозволено показувати на екрані історії.

define gui.history_allow_tags = { "alt", "noalt", "rt", "rb", "art" }


style history_window is empty

style history_name is gui_label
style history_name_text is gui_label_text
style history_text is gui_text

style history_label is gui_label
style history_label_text is gui_label_text

style history_window:
    xfill True
    ysize gui.history_height

style history_name:
    xpos gui.history_name_xpos
    xanchor gui.history_name_xalign
    ypos gui.history_name_ypos
    xsize gui.history_name_width

style history_name_text:
    min_width gui.history_name_width
    textalign gui.history_name_xalign

style history_text:
    xpos gui.history_text_xpos
    ypos gui.history_text_ypos
    xanchor gui.history_text_xalign
    xsize gui.history_text_width
    min_width gui.history_text_width
    textalign gui.history_text_xalign
    layout ("subtitle" if gui.history_text_xalign else "tex")

style history_label:
    xfill True

style history_label_text:
    xalign 0.5


## Екран довідки ###############################################################
##
## Цей екран надає інформацію про призначення клавіш і миші. Він використовує
## інші екрани ("keyboard_help", "mouse_help" та "gamepad_help"), щоб показати
## саму довідку.

screen help():

    tag menu

    default device = "keyboard"

    use game_menu(_("Довідка"), scroll="viewport"):

        style_prefix "help"

        vbox:
            spacing 23

            hbox:

                textbutton _("Клавіатура") action SetScreenVariable("device", "keyboard")
                textbutton _("Миша") action SetScreenVariable("device", "mouse")

                if GamepadExists():
                    textbutton _("Ґеймпад") action SetScreenVariable("device", "gamepad")

            if device == "keyboard":
                use keyboard_help
            elif device == "mouse":
                use mouse_help
            elif device == "gamepad":
                use gamepad_help


screen keyboard_help():

    hbox:
        label _("Enter")
        text _("Просуває діалог і вмикає інтерфейс.")

    hbox:
        label _("Пробіл")
        text _("Просуває діалог без вибору варіантів.")

    hbox:
        label _("Клавіші стрілок")
        text _("Навігація по інтерфейсу.")

    hbox:
        label _("ESC")
        text _("Відкриває меню гри.")

    hbox:
        label _("Ctrl")
        text _("Пропускає діалог при утриманні.")

    hbox:
        label _("Tab")
        text _("Перемикає пропуск діалогу.")

    hbox:
        label _("Page Up")
        text _("Відкотує до попереднього діалогу.")

    hbox:
        label _("Page Down")
        text _("Переносить до наступного діалогу.")

    hbox:
        label "H"
        text _("Приховує інтерфейс.")

    hbox:
        label "S"
        text _("Робить знімок екрана.")

    hbox:
        label "V"
        text _("Вмикає допоміжне {a=https://www.renpy.org/l/voicing}самоозвучення{/a}.")

    hbox:
        label "Shift+A"
        text _("Відкриває меню доступності.")


screen mouse_help():

    hbox:
        label _("Ліва кнопка миші")
        text _("Просуває діалог і вмикає інтерфейс.")

    hbox:
        label _("Середня кнопка миші")
        text _("Приховує інтерфейс.")

    hbox:
        label _("Права кнопка миші")
        text _("Відкриває меню гри.")

    hbox:
        label _("Коліщатко миші вгору")
        text _("Відкотує до попереднього діалогу.")

    hbox:
        label _("Коліщатко миші вниз")
        text _("Переносить до наступного діалогу.")


screen gamepad_help():

    hbox:
        label _("Правий тригер\nКнопка A/Униз")
        text _("Просуває діалог і вмикає інтерфейс.")

    hbox:
        label _("Лівий тригер\nЛівий бампер")
        text _("Відкотує до попереднього діалогу.")

    hbox:
        label _("Правий бампер")
        text _("Переносить до наступного діалогу.")

    hbox:
        label _("Хрестовина, стики")
        text _("Навігація по інтерфейсу.")

    hbox:
        label _("Start, Guide, Кнопка B/Управо")
        text _("Відкриває меню гри.")

    hbox:
        label _("Кнопка Y/Угору")
        text _("Приховує інтерфейс.")

    textbutton _("Відкалібрувати") action GamepadCalibrate()


style help_button is gui_button
style help_button_text is gui_button_text
style help_label is gui_label
style help_label_text is gui_label_text
style help_text is gui_text

style help_button:
    properties gui.button_properties("help_button")
    xmargin 12

style help_button_text:
    properties gui.text_properties("help_button")

style help_label:
    xsize 375
    right_padding 30

style help_label_text:
    size gui.text_size
    xalign 1.0
    textalign 1.0



################################################################################
## Додаткові екрани
################################################################################


## Екран підтвердження #########################################################
##
## Екран підтвердження викликається, коли Ren'Py хоче поставити гравцеві
## запитання з відповіддю «Так» або «Ні».
##
## https://www.renpy.org/doc/html/screen_special.html#confirm

screen confirm(message, yes_action, no_action):

    ## Не допускати введення даних на інших екранах під час показу цього екрана.
    modal True

    zorder 200

    style_prefix "confirm"

    add "gui/overlay/confirm.png"

    frame:

        vbox:
            xalign .5
            yalign .5
            spacing 45

            label _(message):
                style "confirm_prompt"
                xalign 0.5

            hbox:
                xalign 0.5
                spacing 150

                textbutton _("Так") action yes_action
                textbutton _("Ні") action no_action

    ## Клацніть ПКМ і виберіть «Ні».
    key "game_menu" action no_action


style confirm_frame is gui_frame
style confirm_prompt is gui_prompt
style confirm_prompt_text is gui_prompt_text
style confirm_button is gui_medium_button
style confirm_button_text is gui_medium_button_text

style confirm_frame:
    background Frame([ "gui/confirm_frame.png", "gui/frame.png"], gui.confirm_frame_borders, tile=gui.frame_tile)
    padding gui.confirm_frame_borders.padding
    xalign .5
    yalign .5

style confirm_prompt_text:
    textalign 0.5
    layout "subtitle"

style confirm_button:
    properties gui.button_properties("confirm_button")

style confirm_button_text:
    properties gui.text_properties("confirm_button")


## Екран індикатора пропуску ###################################################
##
## Екран "skip_indicator" показується, щоб вказати, що відбувається пропуск.
##
## https://www.renpy.org/doc/html/screen_special.html#skip-indicator

screen skip_indicator():

    zorder 100
    style_prefix "skip"

    frame:

        hbox:
            spacing 9

            text _("Пропуск")

            text "▸" at delayed_blink(0.0, 1.0) style "skip_triangle"
            text "▸" at delayed_blink(0.2, 1.0) style "skip_triangle"
            text "▸" at delayed_blink(0.4, 1.0) style "skip_triangle"


## Ця трансформація використовується для блимання стрілок одна за одною.
transform delayed_blink(delay, cycle):
    alpha .5

    pause delay

    block:
        linear .2 alpha 1.0
        pause .2
        linear .2 alpha 0.5
        pause (cycle - .4)
        repeat


style skip_frame is empty
style skip_text is gui_text
style skip_triangle is skip_text

style skip_frame:
    ypos gui.skip_ypos
    background Frame("gui/skip.png", gui.skip_frame_borders, tile=gui.frame_tile)
    padding gui.skip_frame_borders.padding

style skip_text:
    size gui.notify_text_size

style skip_triangle:
    ## Ми маємо використовувати шрифт, в якому є гліф ЧОРНИЙ СПРЯМОВАНИЙ ВПРАВО
    ## ТРИКУТНИК.
    font "DejaVuSans.ttf"


## Екран сповіщення ############################################################
##
## Екран сповіщення використовується для показу гравцеві повідомлення.
## (Наприклад, коли гру швидко збережено або зроблено знімок екрана.)
##
## https://www.renpy.org/doc/html/screen_special.html#notify-screen

screen notify(message):

    zorder 100
    style_prefix "notify"

    frame at notify_appear:
        text "[message!tq]"

    timer 3.25 action Hide('notify')


transform notify_appear:
    on show:
        alpha 0
        linear .25 alpha 1.0
    on hide:
        linear .5 alpha 0.0


style notify_frame is empty
style notify_text is gui_text

style notify_frame:
    ypos gui.notify_ypos

    background Frame("gui/sys/card_sss.png", 40, 40)
    padding (44, 20, 44, 22)
    xpos 22

style notify_text:
    properties gui.text_properties("notify")


## Екран NVL ###################################################################
##
## Цей екран використовується для меню і діалогу режиму NVL.
##
## https://www.renpy.org/doc/html/screen_special.html#nvl


screen nvl(dialogue, items=None):

    window:
        style "nvl_window"

        has vbox:
            spacing gui.nvl_spacing

        ## Показує діалог як "vpgrid" або "vbox".
        if gui.nvl_height:

            vpgrid:
                cols 1
                yinitial 1.0

                use nvl_dialogue(dialogue)

        else:

            use nvl_dialogue(dialogue)

        ## Показує меню, якщо вказано. Меню може показуватися неправильно, якщо
        ## значення "config.narrator_menu" задано на "True".
        for i in items:

            textbutton i.caption:
                action i.action
                style "nvl_button"

    add SideImage() xalign 0.0 yalign 1.0


screen nvl_dialogue(dialogue):

    for d in dialogue:

        window:
            id d.window_id

            fixed:
                yfit gui.nvl_height is None

                if d.who is not None:

                    text d.who:
                        id d.who_id

                text d.what:
                    id d.what_id


## Цей параметр визначає максимальну кількість рядків у режимі NVL, які можуть
## бути показані одночасно.
define config.nvl_list_length = gui.nvl_list_length

style nvl_window is default
style nvl_entry is default

style nvl_label is say_label
style nvl_dialogue is say_dialogue

style nvl_button is button
style nvl_button_text is button_text

style nvl_window:
    xfill True
    yfill True

    background "gui/nvl.png"
    padding gui.nvl_borders.padding

style nvl_entry:
    xfill True
    ysize gui.nvl_height

style nvl_label:
    xpos gui.nvl_name_xpos
    xanchor gui.nvl_name_xalign
    ypos gui.nvl_name_ypos
    yanchor 0.0
    xsize gui.nvl_name_width
    min_width gui.nvl_name_width
    textalign gui.nvl_name_xalign

style nvl_dialogue:
    xpos gui.nvl_text_xpos
    xanchor gui.nvl_text_xalign
    ypos gui.nvl_text_ypos
    xsize gui.nvl_text_width
    min_width gui.nvl_text_width
    textalign gui.nvl_text_xalign
    layout ("subtitle" if gui.nvl_text_xalign else "tex")

style nvl_thought:
    xpos gui.nvl_thought_xpos
    xanchor gui.nvl_thought_xalign
    ypos gui.nvl_thought_ypos
    xsize gui.nvl_thought_width
    min_width gui.nvl_thought_width
    textalign gui.nvl_thought_xalign
    layout ("subtitle" if gui.nvl_text_xalign else "tex")

style nvl_button:
    properties gui.button_properties("nvl_button")
    xpos gui.nvl_button_xpos
    xanchor gui.nvl_button_xalign

style nvl_button_text:
    properties gui.text_properties("nvl_button")


## Екран бульбашок #############################################################
##
## Екран бульбашок використовується для показу діалогу гравцеві під час
## використання мовних бульбашок. Екран бульбашок має ті самі параметри, що й
## екран промови, має створювати об’єкт з ідентифікатором "what", а також може
## створювати об’єкти з ідентифікаторами "namebox", "who" та "window".
##
## https://www.renpy.org/doc/html/bubble.html#bubble-screen

screen bubble(who, what):
    style_prefix "bubble"

    window:
        id "window"

        if who is not None:

            window:
                id "namebox"
                style "bubble_namebox"

                text who:
                    id "who"

        text what:
            id "what"

        default ctc = None
        showif ctc:
            add ctc

style bubble_window is empty
style bubble_namebox is empty
style bubble_who is default
style bubble_what is default

style bubble_window:
    xpadding 30
    top_padding 5
    bottom_padding 5

style bubble_namebox:
    xalign 0.5

style bubble_who:
    xalign 0.5
    textalign 0.5
    color "#000"

style bubble_what:
    align (0.5, 0.5)
    text_align 0.5
    layout "subtitle"
    color "#000"

define bubble.frame = Frame("gui/bubble.png", 55, 55, 55, 95)
define bubble.thoughtframe = Frame("gui/thoughtbubble.png", 55, 55, 55, 55)

define bubble.properties = {
    "bottom_left" : {
        "window_background" : Transform(bubble.frame, xzoom=1, yzoom=1),
        "window_bottom_padding" : 27,
    },

    "bottom_right" : {
        "window_background" : Transform(bubble.frame, xzoom=-1, yzoom=1),
        "window_bottom_padding" : 27,
    },

    "top_left" : {
        "window_background" : Transform(bubble.frame, xzoom=1, yzoom=-1),
        "window_top_padding" : 27,
    },

    "top_right" : {
        "window_background" : Transform(bubble.frame, xzoom=-1, yzoom=-1),
        "window_top_padding" : 27,
    },

    "thought" : {
        "window_background" : bubble.thoughtframe,
    }
}

define bubble.expand_area = {
    "bottom_left" : (0, 0, 0, 22),
    "bottom_right" : (0, 0, 0, 22),
    "top_left" : (0, 22, 0, 0),
    "top_right" : (0, 22, 0, 0),
    "thought" : (0, 0, 0, 0),
}



################################################################################
## Мобільні варіанти
################################################################################

style pref_vbox:
    variant "medium"
    xsize 675

## Оскільки миша може бути відсутня, ми замінюємо швидке меню версією, яка
## використовує менше та більші кнопки, які легше торкатися.
screen quick_menu():
    variant "touch"

    zorder 100

    if quick_menu and not renpy.get_screen(WINDOWS):

        hbox:
            style "quick_menu"
            style_prefix "quick"

            textbutton _("Назад") action Rollback()
            textbutton _("Пропускати") action Skip() alternate Skip(fast=True, confirm=True)
            textbutton _("Авто") action Preference("auto-forward", "toggle")
            textbutton _("Меню") action ShowMenu()


style window:
    variant "small"
    background "gui/phone/textbox.png"

style radio_button:
    variant "small"
    foreground "gui/phone/button/radio_[prefix_]foreground.png"

style check_button:
    variant "small"
    foreground "gui/phone/button/check_[prefix_]foreground.png"

style nvl_window:
    variant "small"
    background "gui/phone/nvl.png"

style game_menu_outer_frame:
    variant "small"
    background "gui/phone/overlay/game_menu.png"

style game_menu_navigation_frame:
    variant "small"
    xsize 510

style game_menu_content_frame:
    variant "small"
    top_margin 0

style game_menu_viewport:
    variant "small"
    xsize 1305

style pref_vbox:
    variant "small"
    xsize 600

style bar:
    variant "small"
    ysize gui.bar_size
    left_bar Frame("gui/phone/bar/left.png", gui.bar_borders, tile=gui.bar_tile)
    right_bar Frame("gui/phone/bar/right.png", gui.bar_borders, tile=gui.bar_tile)

style vbar:
    variant "small"
    xsize gui.bar_size
    top_bar Frame("gui/phone/bar/top.png", gui.vbar_borders, tile=gui.bar_tile)
    bottom_bar Frame("gui/phone/bar/bottom.png", gui.vbar_borders, tile=gui.bar_tile)

style scrollbar:
    variant "small"
    ysize gui.scrollbar_size
    base_bar Frame("gui/phone/scrollbar/horizontal_[prefix_]bar.png", gui.scrollbar_borders, tile=gui.scrollbar_tile)
    thumb Frame("gui/phone/scrollbar/horizontal_[prefix_]thumb.png", gui.scrollbar_borders, tile=gui.scrollbar_tile)

style vscrollbar:
    variant "small"
    xsize gui.scrollbar_size
    base_bar Frame("gui/phone/scrollbar/vertical_[prefix_]bar.png", gui.vscrollbar_borders, tile=gui.scrollbar_tile)
    thumb Frame("gui/phone/scrollbar/vertical_[prefix_]thumb.png", gui.vscrollbar_borders, tile=gui.scrollbar_tile)

style slider:
    variant "small"
    ysize gui.slider_size
    base_bar Frame("gui/phone/slider/horizontal_[prefix_]bar.png", gui.slider_borders, tile=gui.slider_tile)
    thumb "gui/phone/slider/horizontal_[prefix_]thumb.png"

style vslider:
    variant "small"
    xsize gui.slider_size
    base_bar Frame("gui/phone/slider/vertical_[prefix_]bar.png", gui.vslider_borders, tile=gui.slider_tile)
    thumb "gui/phone/slider/vertical_[prefix_]thumb.png"

style slider_vbox:
    variant "small"
    xsize None

style slider_slider:
    variant "small"
    xsize 900
