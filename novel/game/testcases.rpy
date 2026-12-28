# Проходить пробу всіма шляхами трьома мовами: ./renpy.sh <тека novel> test
testsuite routes:
    testcase route:
        parameter lang = [None, "russian", "english"]
        parameter (choice, ending) = [(0, "kai"), (1, "rina"), (2, "mira"), (0, "tik")]
        $ _preferences.text_cps = 0
        $ _preferences.transitions = 0
        $ _preferences.skip_unseen = True
        run Language(lang)
        run Start()
        for step in range(5):
            skip until screen "choice" timeout 60
            click id ("choice_%d" % min(choice, len(renpy.get_screen("choice").scope["items"]) - 1))
        skip until screen "input" timeout 60
        type "Olena"
        keysym "K_RETURN"
        skip until screen "choice" timeout 60
        click id ("choice_%d" % min(choice, 1))
        skip until screen "choice" timeout 60
        click id ("choice_%d" % ["kai", "rina", "mira", "tik"].index(ending))
        skip until screen "probe_card" timeout 60
        assert eval hero == "Olena"
        assert eval evening == ending
        assert eval _preferences.language == lang
        run MainMenu(confirm=False, save=False)

    testcase names:
        assert eval clean_name("  Мар’яна-Ко 7 ") == "Мар’яна-Ко"
        assert eval clean_name("123 !?") == ""
        assert eval len(clean_name("ї" * 40)) == 16
