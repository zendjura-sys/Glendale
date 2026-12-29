# Моди: екран зі списком, додавання ZIP і програвач сценарію. Читання й перевірка архіву — modkit.py.
# Мод нічого не виконує: кожен рядок сценарію тут перетворюється на звичайну дію гри.

default mod_id = ""
default mod_label = ""
default mod_spot = 0
default mod_vars = {}
default mod_card = ()

# Повідомлення з modkit.py: перекладач Ren'Py шукає рядки лише у .rpy.
define MOD_WORDS = [
    _("Архів завеликий: дозволено до %d МБ."),
    _("Це не ZIP-архів або він пошкоджений."),
    _("Забагато файлів: дозволено до %d."),
    _("В архіві немає файлу mod.json."),
    _("Архів під паролем. Зніми пароль."),
    _("Файл %s завеликий: дозволено до %d МБ."),
    _("Мод завеликий: дозволено до %d МБ."),
    _("Файл %s пошкоджений."),
    _("Файл %s має бути в кодуванні UTF-8."),
    _("Файл mod.json записано з помилкою."),
    _("У mod.json потрібен id: латинські літери, цифри й дефіс."),
    _("Цей мод зроблено для іншої гри."),
    _("Цей мод потребує новішої версії гри."),
    _("У mod.json немає назви мода."),
    _("Малюнок %s пошкоджений."),
    _("Малюнок %s завеликий: сторона до %d точок."),
    _("У теці story немає жодного файлу .txt."),
    _("Сценарій задовгий: дозволено до %d рядків."),
    _("Не вдалося зберегти мод. Перевір вільне місце."),
    _("Не вдалося відкрити цей файл."),
    _("Мод «%s» не знайдено. Додай його знову."),
    _("Мод «%s» змінився: цього місця в ньому вже немає."),
    _("немає мітки %s"),
    _("герой пишеться так: hero anna \"Анна\" #ffcc88"),
    _("%s — лише малі латинські літери, цифри та _"),
    _("порожня репліка"),
    _("невідома позначка %s"),
    _("позначку %s не відкрито"),
    _("позначку %s не закрито"),
    _("умова пишеться так: coins >= 5"),
    _("мітка %s уже є"),
    _("спершу потрібна мітка: label start"),
    _("варіант має стояти одразу після choice"),
    _("варіант пишеться так: * Текст -> мітка"),
    _("місце пишеться так: scene sea dissolve"),
    _("немає звуку %s"),
    _("розділ пишеться так: title Розділ 1 | Назва | місце | portal"),
    _("add додає лише число"),
    _("умова пишеться так: if coins >= 5 -> rich"),
    _("не розумію команду «%s»"),
    _("немає героя %s"),
    _("немає малюнка %s"),
    _("герой з’являється так: show anna joy left"),
    _("сценарій ходить по колу."),
    _("рядок %d"),
]

init python:
    import os
    import modkit

    MODS_CODE = 7301  # номер нашого запиту до вибору файлів на Android

    def mods_folder():
        return os.path.join(config.savedir, "mods")

    def mod_has(name):
        """Що вже є в грі: звук, місце або вигляд героя."""
        if not name.startswith("face:"):
            return renpy.loadable(name)
        face = name[5:].split()
        if face[0] == "me":
            return len(face) == 2 and face[1] in HERO_AT
        return face[0] in CALM and len(face) == 1 or renpy.has_image(tuple(face), exact=True)

    def mod_lang(text):
        return modkit.own_language(text, _preferences.language)

    def mod_say_error(error):
        renpy.show_screen("mod_note", message=error.words(renpy.translate_string))
        renpy.restart_interaction()

    def mod_add(source):
        try:
            modkit.install(source, mods_folder(), mod_has)
        except modkit.ModError as error:
            mod_say_error(error)
            return
        except OSError:
            mod_say_error(modkit.ModError("Не вдалося зберегти мод. Перевір вільне місце."))
            return
        # Старий мод з тими самими назвами міг лишитися в пам'яті.
        renpy.free_memory()
        renpy.notify(_("Мод додано"))
        renpy.restart_interaction()

    def mod_activity():
        from jnius import autoclass
        return autoclass("org.renpy.android.PythonSDLActivity").mActivity

    def mod_pick():
        """Системний вибір файлу: дозволів не просимо, гра бачить лише обраний архів."""
        if renpy.android:
            from jnius import autoclass
            Intent = autoclass("android.content.Intent")
            ask = Intent(Intent.ACTION_OPEN_DOCUMENT)
            ask.addCategory(Intent.CATEGORY_OPENABLE)
            ask.setType("*/*")
            activity = mod_activity()
            activity.mActivityResultRequestCode = -1
            activity.startActivityForResult(ask, MODS_CODE)
            return
        import _renpytfd
        path = _renpytfd.openFileDialog(__("Додати ZIP"), "", ["*.zip"], "ZIP")
        if path:
            with open(path, "rb") as source:
                mod_add(source)

    def mod_poll():
        """Android: чи вже повернувся вибір файлу."""
        activity = mod_activity()
        if activity.mActivityResultRequestCode != MODS_CODE:
            return
        activity.mActivityResultRequestCode = -1
        answer = activity.mActivityResultResultData
        if activity.mActivityResultResultCode != -1 or answer is None:
            return
        try:
            handle = activity.getContentResolver().openFileDescriptor(answer.getData(), "r").detachFd()
        except Exception:
            mod_say_error(modkit.ModError("Не вдалося відкрити цей файл."))
            return
        with os.fdopen(handle, "rb") as source:
            mod_add(source)

    def mod_delete(key):
        modkit.remove(key, mods_folder())
        renpy.restart_interaction()

    def mod_script(key):
        """Розібраний сценарій мода. Немає мода або він зіпсований — ModError."""
        if key not in modkit.scripts:
            modkit.scan(mods_folder())
            if key not in modkit.opened:
                raise modkit.ModError("Мод «%s» не знайдено. Додай його знову.", key)
            modkit.scripts[key] = modkit.opened[key].check(mod_has)
        return modkit.scripts[key]

    def mod_play(key):
        try:
            mod_script(key)
        except modkit.ModError as error:
            mod_say_error(error)
            return
        modkit.chosen = key
        renpy.run(Start("mod_start"))

    def mod_picture(found, place=False):
        """Малюнок мода або гри. Місце закриває екран цілком, героя завеликим не показуємо."""
        if found is None:
            return Solid("#000")
        if found.startswith("game:"):
            name = found[5:]
            if place:
                return Transform(name, xysize=(1920, 1080), fit="cover")
            return ImageReference((name, CALM[name]) if name in CALM else tuple(name.split()))
        path = "mods/%s/%s" % (mod_id, found)
        if place:
            return Transform(path, xysize=(1920, 1080), fit="cover")
        wide, tall = modkit.picture_size(modkit.opened[mod_id].read(found, modkit.MB))
        return At(Transform(path, zoom=min(1.0, 1066.0 / tall, 1400.0 / wide)), breathe)

    def mod_sound(found):
        return found[5:] if found.startswith("game:") else "mods/%s/%s" % (mod_id, found)

    def mod_text(text):
        return modkit.fill(text, mod_vars, _preferences.language)

    def mod_face(hero, face, spot=None):
        renpy.show("mod_" + hero, what=mod_picture(face), at_list=[{"left": left, "right": right}.get(spot, center)] if spot or not renpy.showing("mod_" + hero) else [])

    def mod_speaker(script, hero, mood):
        if hero is None:
            return None
        if hero in script.heroes:
            name, color = script.heroes[hero]
            return Character(modkit.clean(mod_lang(name), 60), color=color)
        if hero == "me":
            renpy.game.context().say_attributes = (mood or "smile",)
        return getattr(store, hero) if hero in modkit.HEROES else Character(hero.capitalize())

    def mod_jump(label):
        store.mod_label, store.mod_spot = label, 0

    def mod_step():
        """Один крок сценарію. Повертає «title» або «end», якщо далі має діяти мітка гри."""
        script = mod_script(mod_id)
        for quiet in range(5000):
            steps = script.labels.get(mod_label)
            if steps is None:
                raise modkit.ModError("Мод «%s» змінився: цього місця в ньому вже немає.", mod_id)
            if mod_spot >= len(steps):
                after = script.order.index(mod_label) + 1
                if after == len(script.order):
                    return "end"
                mod_jump(script.order[after])
                continue
            name, number, command, *rest = steps[mod_spot]
            store.mod_spot += 1
            if command == "jump":
                mod_jump(rest[0])
            elif command == "if":
                if modkit.holds(rest[0], mod_vars):
                    mod_jump(rest[1])
            elif command == "set":
                mod_vars[rest[0]] = rest[1]
            elif command == "add":
                old = mod_vars.get(rest[0], 0)
                mod_vars[rest[0]] = max(-10**9, min(10**9, (old if isinstance(old, int) else 0) + rest[1]))
            else:
                return mod_show(script, command, rest)
        error = modkit.ModError("сценарій ходить по колу.")
        error.where = (name, number)
        raise error

    def mod_show(script, command, rest):
        if command == "end":
            return "end"
        if command == "title":
            head, title, place, kind = rest
            store.mod_card = (modkit.clean(mod_lang(head), 60), modkit.clean(mod_lang(title), 90), mod_picture(place, True), kind)
            return "title"
        if command == "say":
            hero, mood, text = rest
            if mood and hero != "me" and renpy.showing("mod_" + hero):
                mod_face(hero, script.faces[hero, mood])
                renpy.with_statement(config.say_attribute_transition)
            renpy.say(mod_speaker(script, hero, mood), mod_text(text))
        elif command == "choice":
            if rest[0]:
                renpy.say(None, mod_text(rest[0]), interact=False)
            items = [(mod_text(text), label) for text, label, test in rest[1] if test is None or modkit.holds(test, mod_vars)]
            if items:
                mod_jump(renpy.display_menu(items))
        elif command == "ask":
            given = clean_name(renpy.input(mod_text(rest[1]), length=16)) or __("Герой")
            mod_vars[rest[0]] = given
            if rest[0] == "hero":
                store.hero = given
        elif command == "scene":
            renpy.scene()
            renpy.show("mod_place", what=mod_picture(rest[0], True))
            if rest[1] != "none":
                renpy.with_statement(Dissolve(0.5) if rest[1] == "dissolve" else turn(rest[1]))
        elif command == "show":
            mod_face(*rest)
            renpy.with_statement(Dissolve(0.25))
        elif command == "hide":
            renpy.hide("mod_" + rest[0])
            renpy.with_statement(Dissolve(0.25))
        elif command == "pause":
            renpy.pause(rest[0])
        elif command == "shake":
            renpy.with_statement(hpunch)
        elif rest[0] is None:
            renpy.music.stop(channel=command, fadeout=1.0)
        elif command == "sound":
            renpy.sound.play(mod_sound(rest[0]))
        else:
            renpy.music.play(mod_sound(rest[0]), channel=command, fadeout=1.0, fadein=1.0, if_changed=True)

    config.file_open_callback = modkit.load
    config.loadable_callback = modkit.loadable


label mod_start:
    python:
        mod_id = modkit.chosen
        mod_vars = {}
        hero = __("Герой")
        save_name = modkit.clean(mod_lang(modkit.opened[mod_id].name), 60)
        mod_jump(modkit.opened[mod_id].start)
    scene black
label mod_loop:
    python:
        try:
            mod_call = mod_step()
        except modkit.ModError as error:
            mod_call = "end"
            mod_card = (error.words(renpy.translate_string),)
    if mod_call == "title":
        call chapter(mod_card[0], mod_card[1], mod_card[2], mod_card[3])
    elif mod_call == "end":
        jump mod_over
    jump mod_loop

label mod_over:
    if len(mod_card) == 1:
        call screen mod_note(mod_card[0], called=True)
    stop music fadeout 1.0
    stop ambience fadeout 1.0
    scene black with dissolve
    $ mod_id = ""
    return

# Збереження з мода, якого вже немає: кажемо про це й вертаємося в головне меню.
label after_load:
    if mod_id:
        python:
            try:
                mod_script(mod_id)
                mod_call = ""
            except modkit.ModError as error:
                mod_call = error.words(renpy.translate_string)
        if mod_call:
            scene black
            call screen mod_note(mod_call, called=True)
            $ MainMenu(confirm=False, save=False)()
    return


screen mods():
    tag menu
    if renpy.android:
        timer 0.4 repeat True action Function(mod_poll)
    use game_menu(_("Моди"), scroll="viewport"):
        vbox:
            spacing 28
            text _("Нові історії від гравців. Їх можна скачати в нашій спільноті на gamecon.online. Файл ZIP розпаковувати не треба.") style "sys_small"
            textbutton _("Додати ZIP") style "sys_button" text_style "sys_button_text" action Function(mod_pick) id "mod_add"
            for mod in modkit.scan(mods_folder()):
                frame:
                    background Frame("gui/sys/panel.png", 100, 100)
                    padding (72, 56, 64, 56)
                    xfill True
                    hbox:
                        spacing 36
                        if mod.cover:
                            add Transform("mods/%s/%s" % (mod.id, mod.cover), xysize=(368, 207), fit="cover") yalign 0.5
                        vbox:
                            spacing 12
                            text mod_lang(mod.name) style "sys_head" substitute False
                            text " · ".join(x for x in (mod.author, mod.version) if x) style "sys_small" substitute False
                            if mod.about:
                                text modkit.clean(mod_lang(mod.about), 300) style "sys_small" substitute False
                            hbox:
                                spacing 20
                                textbutton _("Грати") style "sys_button" text_style "sys_button_text" action Function(mod_play, mod.id) id ("play_" + mod.id)
                                textbutton _("Видалити") style "sys_button" text_style "sys_button_text" action Confirm(_("Видалити цей мод? Збереження з нього більше не відкриються."), Function(mod_delete, mod.id)) id ("delete_" + mod.id)
            null height 60

screen mod_note(message, called=False):
    modal True
    zorder 210
    add "#0a0720d9"
    frame:
        style "sys_panel"
        align (0.5, 0.45)
        xsize 1200
        vbox:
            spacing 36
            xfill True
            text message style "sys_text" substitute False
            textbutton _("Зрозуміло") style "sys_button" text_style "sys_button_text" xalign 0.5 action (Return() if called else Hide("mod_note")) id "note_ok"
