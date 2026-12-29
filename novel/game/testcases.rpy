# Проходить пролог і розділ 1 усіма шляхами трьома мовами: ./renpy.sh <тека novel> test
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
        # У горах шанс вирішує мова: англійською друга спроба вдається, російською ні.
        $ before_oath = owns("oath")
        pause 0.5
        click id "go"
        pause until screen "chapter_title" timeout 20
        assert eval all(renpy.loadable("gui/turn/%s.png" % kind) for kind in TURNS)
        skip until screen "choice" timeout 30
        click id ("choice_%d" % min(way, 1))
        if eval way == 0:
            skip until screen "awaken_window" or screen "battle" timeout 20
            if eval renpy.get_screen("awaken_window"):
                pause 0.5
                click id "go"
        skip until screen "battle" timeout 20
        assert eval len(fight.pack) == 1 and fight.team == ["toru angry"]
        while eval renpy.get_screen("battle"):
            if eval not fight.busy:
                click id ("act_dodge" if fight.intent == "leap" and not fight.pack[0].open else "act_strike")
            pause 0.1
        # Далі однаково: вибір, вікна пробудження, стейк, нагороди — аж до підсумку розділу.
        while eval not renpy.get_screen("chapter_card"):
            skip until screen "choice" or screen "awaken_window" or screen "quest_done" or screen "alien_note" or screen "grab" or screen "chapter_card" timeout 40
            if eval renpy.get_screen("choice"):
                $ chance = 100 if lang == "english" else 0
                click id ("choice_%d" % min(1 if way == 2 else way, len(renpy.get_screen("choice").scope["items"]) - 1))
                pause 0.2
            elif eval not renpy.get_screen("chapter_card"):
                pause 0.5
                click id "go"
                pause 0.2
        assert eval quest == 8 and "card" in bag and "scale" in bag and "fan" in bag and "meat" not in bag
        assert eval coins > 25000000 and trust and bonds()
        assert eval owns("oath") == (before_oath or (way > 0 and lang == "english"))
        assert eval ("amulet" in worn) == (way == 0) and (way > 0 or all(owns(k) for k in ("dragon", "storage", "chef", "charm", "detector", "double")))
        assert eval way == 0 or all(owns(k) for k in ("sync", "luck"))
        pause 0.5
        click id "go"
        pause until screen "chapter_title" timeout 20
        skip until screen "battle" timeout 40
        assert eval quest == 9
        run MainMenu(confirm=False, save=False)
        pause 0.3

    # Розділи 2–5, кожен окремо: бій за підказкою, вибір, вікна. Вечори з довгим списком щоразу інші.
    testcase later:
        parameter number = [2, 3, 4, 5]
        parameter lang = [None, "russian", "english"]
        parameter way = [0, 1, 2]
        pause until screen "main_menu" timeout 20
        run Language(lang)
        $ _preferences.text_cps = 0
        $ _preferences.transitions = 0
        $ _preferences.skip_unseen = True
        run Start()
        pause 0.5
        run [SetVariable("hero", "Олена"), SetVariable("skills", list(SKILLS)[way * 6:way * 6 + 6]), SetVariable("quest", number * 4), SetVariable("xp", 5000), SetVariable("coins", 30000000), SetVariable("travel", number > 2), SetVariable("bag", {"potion": 3, "sword": 1, **({"egg": 1} if number == 5 else {})}), SetVariable("worn", ["sword"]), SetVariable("awakened", ["oath"] if way == 0 else [])]
        run Jump({2: "chapter_two", 3: "chapter_three", 4: "chapter_four", 5: "chapter_five"}[number])
        $ ends = False; evenings = way
        while eval not ends:
            skip until screen "choice" or screen "awaken_window" or screen "quest_done" or screen "alien_note" or screen "grab" or screen "input" or screen "battle" or screen "chapter_card" timeout 90
            if eval renpy.get_screen("battle"):
                while eval renpy.get_screen("battle"):
                    if eval not fight.busy:
                        click id ("act_dodge" if fight.intent == "leap" and not fight.pack[fight.target].open else "act_strike")
                    pause 0.1
            elif eval renpy.get_screen("input"):
                type "Bulka"
                keysym "K_RETURN"
                pause 0.2
            elif eval renpy.get_screen("choice"):
                $ many = len(renpy.get_screen("choice").scope["items"])
                click id ("choice_%d" % (evenings % many if many > 3 else min(way, many - 1)))
                $ evenings += 2 * (many > 3)
                pause 0.2
            elif eval renpy.get_screen("chapter_card"):
                assert eval quest == number * 4 + 4 and trust
                $ ends = True
                pause 0.5
                click id "go"
            else:
                pause 0.5
                click id "go"
                pause 0.2
        assert eval all(k in bag for k in {2: ("mask_ring",), 3: ("candy",), 4: ("letter", "egg"), 5: ("seal", "contract", "medal")}[number])
        assert eval number < 5 or rozuke and owns("truck") and "egg" not in bag
        pause until screen "chapter_title" timeout 20
        if eval number == 5:
            skip until screen "main_menu" timeout 30
        else:
            skip until screen "choice" or screen "battle" or screen "grab" timeout 40
            run MainMenu(confirm=False, save=False)
            pause 0.3

    # Вечори: кожен вибір, особисті сцени (46) й освідчення (71), згода і дружба.
    testcase hearts:
        parameter place = ["night_talk", "evening_guests", "quiet_night", "capital_evening"]
        parameter pick = [0, 1, 2, 3, 4, 5, 6]
        pause until screen "main_menu" timeout 20
        $ _preferences.text_cps = 0
        $ _preferences.transitions = 0
        $ _preferences.skip_unseen = True
        run Start()
        pause 0.5
        run [SetVariable("hero", "Olena"), SetVariable("skills", []), SetVariable("awakened", ["oath"]), SetVariable("promise", True), SetVariable("trust", {k: 72 for k in FRIENDS})]
        run Jump(place)
        skip until screen "choice" timeout 20
        # Варіантів буває менше семи: зайві номери йдуть по колу, а в розмові беруть іншу відповідь.
        $ many = len(renpy.get_screen("choice").scope["items"])
        click id ("choice_%d" % (pick % many))
        pause 0.2
        skip until screen "choice" or screen "quest_done" or screen "main_menu" or screen "alien_note" or screen "chapter_card" or screen "awaken_window" timeout 30
        if eval renpy.get_screen("choice"):
            click id ("choice_%d" % (pick // many % 2))
            pause 0.2
            skip until screen "choice" or screen "quest_done" or screen "main_menu" or screen "alien_note" or screen "chapter_card" or screen "awaken_window" timeout 30
        # Деякі вечори — підпрограми: без розділу довкола вони самі повертаються в меню.
        if eval not renpy.get_screen("main_menu"):
            run MainMenu(confirm=False, save=False)
        pause 0.3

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
        # Дуель: вдих збиває навичка, оглушеного б'ють удвох, далі пазурі. Амулет вкорочує перезарядку.
        $ skills = ["blade"]; awakened = []; health = 100; worn = []; fight = Duel(["toru calm"])
        $ fight.act("blade")
        assert eval not fight.answer(False) and fight.pack[0].open and fight.pack[0].life == 136 and fight.wait["blade"] == 3 and health == 100
        $ fight.prepare(); fight.act("strike")
        assert eval fight.word == DUEL["both"] and len(fight.hits) == 1 and fight.pack[0].life <= 78
        $ fight.answer(False); fight.prepare()
        assert eval fight.intent == "bite" and health == 100
        $ fight.act("strike"); fight.answer(False)
        assert eval health == 86
        $ fight.prepare(); fight.act("strike"); fight.answer(False)
        assert eval health == 56 and fight.word == DUEL["hurt"]
        $ worn = ["amulet"]
        $ fight = Duel(); fight.act("blade")
        assert eval fight.wait["blade"] == 2
        $ worn = []
        # Кожна мелодія й звук зі сценарію є у грі.
        assert eval len(played()) > 25 and not [n for n in played() if not renpy.loadable("audio/%s.ogg" % n)]
        assert eval renpy.loadable(config.main_menu_music)
        # Підсумок розділу: хоч би скільки навичок, ряд уміщується в рамку, жодна не губиться.
        assert eval all(sum(in_rows(list(range(n)), 10), []) == list(range(n)) and max([len(r) for r in in_rows(list(range(n)), 10)] or [0]) <= 10 for n in range(40)) and [len(r) for r in in_rows(list(range(12)), 10)] == [6, 6]
        # Каеде 16: магніт на неї не діє.
        $ skills = ["magnet"]; trust = {}
        $ bond("kaede"); bond("mia")
        assert eval trust == {"kaede": 5, "mia": 15}
        # Щаблі: у дорослих романтика, у Каеде й Тору лише дружба; понад 100 не росте.
        $ skills = []; trust = {"marianna": 88, "kaede": 100}
        $ bond("marianna", 20)
        assert eval trust["marianna"] == 100 and rank("marianna") == LOVE_RANKS[4] and rank("kaede") == FRIEND_RANKS[4] and beloved() == ["marianna"] and rank("urara") == ""
        assert eval "kaede" not in LOVES and "toru" not in LOVES
        # Нові вороги: кожен має малюнок, не ширший за свою половину екрана; парний прийом — кожен третій хід.
        assert eval all(renpy.loadable(figure(k, m)[0]) for f in FOES.values() for k, _life in f["pack"] for m in ("angry", "indifferent", "rage", "scared"))
        assert eval all(x + f.size_of(i)[0] * z / 2 <= 1930 and x - f.size_of(i)[0] * z / 2 >= 880 for key in FOES for f in [new_fight(key, ["toru angry"])] for i, (x, y, z) in enumerate(f.places()))
        $ trust = {"toru": 50}; health = 100; fight = new_fight("queen", ["toru angry"])
        $ fight.turn = 2; fight.act("strike")
        assert eval fight.mate() == "toru" and fight.pack[0].life <= 330 - 14 - 15 and fight.aside
        $ trust = {}; rozuke = True; health = 5; fight = new_fight("rats")
        assert eval not fight.answer(False) and health == 5 and fight.word == BRAWL["rozuke"]
        $ rozuke = False
        $ trust = {}
        assert eval all(item_icon(k) == "images/item/%s.png" % k and renpy.loadable(item_icon(k)) for k in ITEMS)
        assert eval all(renpy.loadable("images/%s.webp" % who) for who in ("kaede_travel", "marianna_travel"))
        assert eval {"cook", "proud", "shy", "sad"} <= set(moods("kaede_travel", "pose"))
        assert eval {"angry", "shy", "sad", "love"} <= set(moods("marianna_travel", "pose"))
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

init python:
    def played():
        """Назви всього, що сценарій просить зіграти."""
        import re
        code = [renpy.loader.load(f, tl=False).read().decode("utf-8") for f in renpy.list_files() if f.endswith(".rpy") and not f.startswith("tl/")]
        return {name for text in code for name in re.findall(r"^ +play (?:music|sound|ambience) (\w+)", text, re.M)}
