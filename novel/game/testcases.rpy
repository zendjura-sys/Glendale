# Проходить пролог усіма шляхами трьома мовами: ./renpy.sh <тека novel> test
testsuite routes:
    testcase route:
        parameter lang = [None, "russian", "english"]
        parameter way = [0, 1, 2]
        $ _preferences.text_cps = 0
        $ _preferences.transitions = 0
        $ _preferences.skip_unseen = True
        run Language(lang)
        run Start()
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
        run SetVariable("skills", {0: [k for k in SKILLS if SKILLS[k][0] == "ex"], 1: [k for k in SKILLS if SKILLS[k][0] == "sss"][:6], 2: ["truck", "dash", "language", "detector", "charm", "spirit"]}[way])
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
                click id ("choice_%d" % min(way, 1))
        pause 0.5
        click id "go"
        skip until screen "chapter_card" timeout 20
        assert eval hero == "Olena"
        assert eval level() >= 4
        assert eval "ring" not in bag and "pass" in bag
        assert eval _preferences.language == lang
        pause 0.5
        click id "go"
        # Перехід до першого розділу, далі пролог повертає в головне меню.
        pause until screen "chapter_title" timeout 20
        assert eval all(renpy.loadable("gui/turn/%s.png" % kind) for kind in TURNS)
        skip until screen "main_menu" timeout 30

    testcase names:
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
        $ skills = ["double", "charm"]; xp = 0; coins = 0; bag = {}
        assert eval finish_quest(3) == (110, 104) and "pass" in bag
