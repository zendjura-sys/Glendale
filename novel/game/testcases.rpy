# Проходить пролог усіма шляхами трьома мовами: ./renpy.sh <тека novel> test
testsuite routes:
    testcase route:
        parameter lang = [None, "russian", "english"]
        parameter way = [0, 1, 2]
        $ _preferences.text_cps = 0
        $ _preferences.transitions = 0
        $ _preferences.skip_unseen = True
        run Language(lang)
        # Спершу грає заставка студії й сама переходить у меню.
        pause until screen "main_menu" timeout 20
        run Start()
        skip until screen "choice" timeout 20
        assert eval renpy.has_label("splashscreen") and not renpy.get_screen("studio")
        for step in range(2):
            skip until screen "choice" timeout 20
            click id ("choice_%d" % min(way, len(renpy.get_screen("choice").scope["items"]) - 1))
        skip until screen "input" timeout 20
        type "Olena"
        keysym "K_RETURN"
        skip until screen "skill_select" timeout 20
        # Дотик бере навичку, другий дотик повертає, сьома не влазить.
        pause 0.8
        for n in range(7):
            click id ("skill_%d" % n)
        assert eval skills == offer[:6]
        click id "skill_0"
        assert eval skills == offer[1:6]
        # Три збірки: лише EX, лише SSS, обидва ранги.
        run SetVariable("skills", {0: [k for k in SKILLS if SKILLS[k][0] == "ex" and k not in EARNED], 1: [k for k in SKILLS if SKILLS[k][0] == "sss"][:6], 2: ["truck", "dash", "language", "detector", "charm", "spirit"]}[way])
        assert eval len(offer) == 12 and len({SKILLS[k][0] for k in offer}) == 2
        assert eval loadout() == ["ex", "sss", "both"][way]
        pause 0.5
        click id "go"
        skip until screen "quest_done" timeout 20
        pause 0.5
        click id "go"
        skip until screen "search" timeout 20
        click id "find_bag"
        click id "find_sword"
        click id "find_ring"
        skip until screen "sys_menu" timeout 20
        pause 0.5
        click id "item_sword"
        pause 0.4
        click id "use"
        pause 0.4
        click id "go"
        assert eval worn == ["sword"]
        skip until screen "quest_done" timeout 20
        pause 0.5
        click id "go"
        skip until screen "inspect" timeout 20
        pause 0.5
        click id "go"
        skip until screen "choice" timeout 20
        click id ("choice_%d" % way)
        skip until screen "battle" timeout 20
        # Гра за підказкою: стрибок пропускаємо, на укус б'ємо.
        while eval renpy.get_screen("battle"):
            if eval not fight.busy:
                click id ("act_dodge" if fight.intent == "leap" and not fight.pack[fight.target].open else "act_strike")
            pause 0.1
        skip until screen "quest_done" timeout 20
        pause 0.5
        click id "go"
        if eval way != 1:
            skip until screen "awaken_window" timeout 20
            pause 0.5
            click id "go"
        skip until screen "chase" timeout 20
        for step in range(3):
            pause 0.5
            click id ("way_%d" % TRACKS[step][1])
        if eval way == 0:
            while eval renpy.get_screen("grab"):
                click id "go"
                pause 0.6
        skip until screen "choice" timeout 20
        click id ("choice_%d" % way)
        while eval not renpy.get_screen("quest_done"):
            skip until screen "quest_done" or screen "awaken_window" or screen "choice" timeout 20
            if eval renpy.get_screen("awaken_window"):
                pause 0.5
                click id "go"
        pause 0.5
        click id "go"
        while eval not renpy.get_screen("conflict"):
            skip until screen "conflict" or screen "awaken_window" or screen "choice" timeout 20
            if eval renpy.get_screen("awaken_window"):
                pause 0.5
                click id "go"
            elif eval renpy.get_screen("choice"):
                click id ("choice_%d" % min(way, 1))
        pause 0.5
        click id "go"
        while eval not renpy.get_screen("quest_done"):
            skip until screen "quest_done" or screen "awaken_window" or screen "choice" timeout 20
            if eval renpy.get_screen("awaken_window"):
                pause 0.5
                click id "go"
            elif eval renpy.get_screen("choice"):
                # Третій шлях приручає дракона; англійською — невдала спроба.
                $ chance = 0 if lang == "english" else 100
                click id ("choice_%d" % way)
        pause 0.5
        click id "go"
        skip until screen "chapter_card" timeout 20
        assert eval hero == "Olena"
        assert eval level() >= 4
        assert eval "ring" not in bag and "pass" in bag
        assert eval ("oath" in awakened) == (way == 2 and lang != "english") and dragon_spark == (way == 2 and lang == "english")
        assert eval _preferences.language == lang
        pause 0.5
        click id "go"
        # Перехід до першого розділу, далі пролог повертає в головне меню.
        pause until screen "chapter_title" timeout 20
        assert eval all(renpy.loadable("gui/turn/%s.png" % kind) for kind in TURNS)
        skip until screen "main_menu" timeout 30

    testcase names:
        pause until screen "main_menu" timeout 20
        assert eval clean_name("  Мар’яна-Ко 7 ") == "Мар’яна-Ко"
        assert eval clean_name("123 !?") == ""
        assert eval len(clean_name("ї" * 40)) == 16

    # Поразка перемотує бій і повертає витрачене зілля.
    testcase defeat:
        $ _preferences.text_cps = 0
        $ _preferences.transitions = 0
        $ _preferences.skip_unseen = True
        run Start()
        pause 0.5
        run [SetVariable("skills", ["chef"]), SetVariable("bag", {"potion": 2})]
        run Jump("battle_hounds")
        pause 0.5
        $ fight.word = "перший"
        run [SetVariable("health", 20), SetVariable("bag", {"potion": 1})]
        click id "act_strike"
        skip until eval health == 100 timeout 20
        skip until screen "battle" timeout 20
        assert eval bag == {"potion": 2} and fight.turn == 0 and len(fight.alive()) == 3
        run MainMenu(confirm=False, save=False)

    # Навички, що спрацьовують самі.
    testcase passive:
        # Наша функція з іменем build уже ламала збірку для Android.
        assert eval hasattr(build, "dump")
        $ skills = ["truck", "luck", "magnet"]; health = 10; fight = Fight()
        assert eval not fight.answer(False) and fight.word == BATTLE["magnet"] and health == 10
        assert eval not fight.answer(False) and fight.word == BATTLE["luck"] and fight.pack[1].life == 25
        assert eval not fight.answer(False) and fight.word == BATTLE["truck"] and fight.pack[1].life == 0
        $ skills = ["dragon"]; health = 100; fight = Fight()
        $ fight.answer(False)
        assert eval health == 82
        $ skills = []; health = 100; fight = Fight()
        $ fight.answer(True); fight.act("strike")
        assert eval health == 100 and fight.word == BATTLE["crit"] and fight.pack[1].life <= 12
        # Двоє груп у бою не налазять одна на одну, скільки б соратників не було.
        assert eval all(max(x + 320 * z for x, y, z in ranks(n, 30, 930, 830, 0.58)) < min(x - 400 * z for x, y, z in Fight(["toru calm"] * n).places()) for n in (1, 2, 3, 4))
        # Дракон: шанс росте від навичок, клятва слабить удари й палить усіх через хід, у богині не випадає.
        $ skills = []; awakened = []; dragon_spark = False
        assert eval taming() == 10
        $ skills = ["dragon", "language"]; dragon_spark = True
        assert eval taming() == 35
        $ health = 100; fight = Fight()
        assert eval fight.spirit() == "calm"
        $ fight.act("strike")
        assert eval fight.spirit() == "smug"
        $ health = 20
        assert eval fight.spirit() == "scared"
        $ [h.__setattr__("life", 0) for h in fight.pack]
        assert eval fight.spirit() == "joy" and all(renpy.has_image("spirit " + m, exact=True) for m in ("calm", "smug", "laugh", "scared", "joy"))
        $ skills = []; awakened = ["oath"]; health = 100; fight = Fight()
        $ fight.act("dodge"); fight.answer(False)
        assert eval health == 85 and [h.life for h in fight.pack] == [30, 30, 30] and fight.pack[1].open == False
        assert eval not any("oath" in deal() for n in range(40))
        $ awakened = []; dragon_spark = False
        $ skills = ["double", "charm"]; xp = 0; coins = 0; bag = {}
        assert eval finish_quest(3) == (110, 104) and "pass" in bag

    # Мод із ZIP: додати, пройти обома шляхами, зберегти, видалити. Зіпсовані архіви — tools/test_modkit.py.
    testcase mods:
        parameter lang = [None, "russian", "english"]
        parameter way = [0, 1]
        $ _preferences.text_cps = 0
        $ _preferences.transitions = 0
        $ _preferences.skip_unseen = True
        run Language(lang)
        run ShowMenu("mods")
        pause 0.5
        $ mod_add(open(os.path.join(config.basedir, "README.md"), "rb"))
        pause 0.3
        assert screen "mod_note"
        click id "note_ok"
        $ mod_add(open(os.path.join(config.basedir, "mods/lantern.zip"), "rb"))
        pause 0.5
        assert eval [m.id for m in modkit.scan(mods_folder())] == ["lantern"]
        click id "play_lantern"
        skip until screen "input" timeout 20
        type "Olena"
        keysym "K_RETURN"
        skip until screen "choice" timeout 20
        assert eval hero == "Olena" and mod_vars["hero"] == "Olena" and mod_vars["oil"] == 1
        assert eval len(renpy.get_screen("choice").scope["items"]) == 2
        if eval way == 0:
            click id "choice_0"
            skip until screen "choice" timeout 20
            # Олія є — у шафку вдруге не посилаємо.
            assert eval mod_vars["oil"] == 3 and len(renpy.get_screen("choice").scope["items"]) == 1
            run Rollback()
            pause 0.4
            run Rollback()
            pause 0.4
            assert eval mod_vars["oil"] == 1 and renpy.get_screen("choice")
            click id "choice_0"
            skip until screen "choice" timeout 20
        $ renpy.save("mods-probe")
        run Function(renpy.load, "mods-probe")
        pause 1.0
        assert screen "choice"
        assert eval mod_id == "lantern" and mod_vars["oil"] == (3 if way == 0 else 1)
        click id ("choice_1" if way else "choice_0")
        pause 0.5
        assert eval mod_label == ("bright" if way == 0 else "light")
        skip until screen "main_menu" timeout 30
        $ mod_delete("lantern")
        assert eval not modkit.scan(mods_folder()) and not renpy.loadable("mods/lantern/images/pier.jpg")
        # Збереження з видаленого мода не ламає гру.
        run Function(renpy.load, "mods-probe")
        pause until screen "mod_note" timeout 20
        click id "note_ok"
        pause until screen "main_menu" timeout 20
        $ renpy.unlink_save("mods-probe")
