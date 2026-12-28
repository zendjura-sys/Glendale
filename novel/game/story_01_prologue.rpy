# Файл зроблено з story/01-prologue.txt. Правки — лише там.

# Пролог «Берег без імені» — проба новели на 10 хвилин.
# Рядок = українська¦російська¦англійська. Правимо лише тут, далі: python tools/story.py <тека Ren’Py SDK>.
# Правила тексту: репліка до двох рядків; стать героя ніде не видно; з Тіком — лише дружба.

define kai = Character(_("Кай"), image="kai", color="#8fc3d8")
define rina = Character(_("Ріна"), image="rina", color="#f0936a")
define tik = Character(_("Тік"), image="tik", color="#e3c98c")
define mira = Character(_("Міра"), image="mira", color="#c3d3d9")
define unknown = Character(_("Незнайомець"), color="#8fc3d8")

default hero = ""
default weapon = "blade"
default trust = {"kai": 0, "rina": 0, "tik": 0, "mira": 0}
default evening = None
default told = False

init python:
    def closer(who, points=1):
        """Довіра росте від учинків. Показуємо це словами, а не числом."""
        trust[who] += points
        renpy.notify({
            "kai": _("Кай це запам’ятає"),
            "rina": _("Ріна це запам’ятає"),
            "tik": _("Тік це запам’ятає"),
            "mira": _("Міра це запам’ятає"),
        }[who])

    def clean_name(text):
        """Лише літери, дефіс, апостроф і пробіл, до 16 знаків."""
        text = "".join(c for c in text if c.isalpha() or c in " -'’")
        return " ".join(text.split())[:16].strip()


label start:
    scene black
    play ambience surf fadein 3.0
    pause 1.0
    "Спершу є тільки вода."
    "Вона приходить, забирає щось твоє й відступає. І щоразу ти вже не знаєш, що саме."

    scene bg shore with Dissolve(2.0)
    show fogbank
    play music shore_theme fadein 4.0

    "Галька під щокою. Холод. Сірий ранок без жодного берега навпроти."
    unknown "Тихо, не сіпайся. Дихаєш — уже добре."

    show kai at center with dissolve
    "Над тобою хтось у довгому плащі. У руці ліхтар, і туман обходить його світло, наче боїться."
    kai calm "Мене звуть Кай. Я тримаю ліхтарі на цьому березі."
    kai "А тебе як?"
    "Ти відкриваєш рота. Слово має бути там, де завжди. Його немає."

    menu:
        "Що ти відповіси?"
        "Пам’ятаю тільки воду. І чийсь голос.":
            $ closer("kai")
            kai thoughtful "Голос — це багато. Дехто не приносить із собою й цього."
            kai calm "Тримайся за нього. Не за слова, за звук. Слова Імла бере першими."
        "Чому ти не здивувався?":
            kai sad "Бо ти не перша людина, кого я тут знаходжу."
            kai "Просто решта… не всі встигли прокинутися."
        "Це ти мені скажи, хто я.":
            kai thoughtful "Не скажу. Чуже ім’я вигадувати не можна, від цього тільки гірше."
            kai joy "Але знаю, де його повертають."

    kai calm "Бачиш сіре над водою? Це Імла. Вона не вбиває. Вона забуває."
    kai sad "Спершу ім’я. Потім обличчя. Потім виявляється, що тебе ніколи й не було."

    play sound wood
    "Хвиля б’є об гальку й викочує до ніг стару скриню. Мокре дерево, збитий замок."
    kai thoughtful "Море іноді вертає борги. Диви, тут два тримачі: клинок і посох. Бери, що до руки."

    menu:
        "Клинок. Важкий, зазубрений, надійний.":
            $ weapon = "blade"
            "Руків’я лягає в долоню так, ніби чекало саме на неї."
        "Посох. Теплий, хоч лежав у воді.":
            $ weapon = "staff"
            "Під пальцями щось тихо гуде, і найближче пасмо туману відсахується."

    kai calm "Гаразд. У місті є Камінь. Покладеш долоню, назвешся, і він тебе триматиме."
    kai "Я проведу. Однаково олія в ліхтарях закінчується."
    "Він каже це так спокійно, що ти майже віриш в олію."

    jump bridge


label bridge:
    stop music fadeout 2.0
    scene bg bridge with Dissolve(1.5)
    show fogbank
    play ambience wind fadein 2.0
    "Міст виринає з туману раптово. А потім хтось кричить."

    play music danger fadein 1.0
    show tik at left with moveinleft
    tik rage "Ой-ой, не підходь! Воно зараз міст веслом рознесе!"
    show tyhoples at right with dissolve
    "Високе, згорблене, у плащі з водоростей. Там, де мало б бути обличчя, крутиться туман."
    hide tik
    show rina at left with moveinleft
    rina rage "Гей! Зброя є? То чого стоїмо!"
    kai "Це Тихоплес. Диви під ноги: синє світло — отже, зараз ударить."

    play sound chime
    "Дошки під тобою спалахують синім."

    menu:
        "Весло вже летить."
        "Затулити хлопця собою":
            $ closer("tik")
            play sound hit
            with hpunch
            "Ти встигаєш відштовхнути його. Удар краєм чіпляє плече, але на ногах лишаєтеся обоє."
            tik "Т-ти що! Воно ж могло тебе… Чесне слово, дякую!"
        "Крикнути Ріні: «Ліворуч!»":
            $ closer("rina")
            play sound hit
            "Вона не перепитує. Два кроки, ривок — і весло б’є в порожнє."
            rina joy "О, хтось уміє дивитися! Ще раз так — і він наш!"
        "Глянути на тріснутий ліхтар на веслі":
            $ closer("kai")
            "Ліхтар ледь жевріє. Навіщо чудовиську світло?"
            kai "Ти теж це бачиш. Він був човняр. Світив тим, хто плив уночі."

    if weapon == "blade":
        "Клинок входить у туман, як у воду. Опору він знаходить лише там, де колись було серце."
    else:
        "Посох спалахує теплим, і туман під каптуром на мить складається в обличчя. Старе, втомлене."

    play sound splash
    hide tyhoples with Dissolve(1.5)
    stop music fadeout 2.5
    "Він осідає водою крізь дошки. На мосту лишається тільки ліхтар."
    show rina at left
    show tik at right with dissolve
    rina joy "Ну ти даєш! Як на перший бій — чисто. Я Ріна, «Мідний Ліхтар»."
    rina laugh "А це Тік, наш кур’єр. Йому казали чекати біля воріт."
    tik thoughtful "Я й чекав! Просто… трохи далі від воріт!"
    rina joy "А тебе як звати?"
    show kai at center with dissolve
    kai calm "Поки ніяк. Ми саме до Каменя."
    show rina sad with Dissolve(0.25)
    "Ріна перестає усміхатися. Лише на мить, але ти помічаєш."
    rina calm "Тоді йдемо разом. Далі тракт дикий."

    jump road


label road:
    scene bg road with Dissolve(1.5)
    show fogbank
    play music road_theme fadein 3.0
    "Ліхтарний тракт. Одні вогні горять, інші ні, і між ними темрява густіша, ніж мала б бути."
    "Стежка вузька, йти можна лише по двоє."

    menu:
        "Поруч із ким ти підеш?"
        "З Каєм":
            $ closer("kai")
            show kai at center with dissolve
            "Ви йдете мовчки. Біля кожного ліхтаря він торкається стовпа двома пальцями, ніби вітається."
            kai thoughtful "У мене сестра. Мала ще. Без місця на камені гільдії їй у місті довго не можна."
            kai sad "Тож я запалюю ліхтарі, а вони записують, скільки. Колись вистачить."
            "Він каже «колись» так, як інші кажуть «ніколи»."
        "З Ріною":
            $ closer("rina")
            show rina at center with dissolve
            rina thoughtful "Питай уже. Усі питають, чого я по туману вештаюся."
            "Вона крутить на шнурку мідний жетон. Він порожній: жодної літери."
            rina sad "Це братів. Ім’я зникло навесні. А тепер я й голос його згадую… не щодня."
            rina joy "Гей, тільки не роби таке обличчя! Знайду — сам мені нагадає."
        "З Тіком":
            $ closer("tik")
            show tik at center with dissolve
            tik joy "Диви, це моя карта! Тут усі ліхтарі. Ну, майже. Ну, ті, де я не злякався."
            tik sad "А ось тут стежка щоразу інша. Я малюю, а вона… посувається. Мені не вірять."
            "На полях дрібно виведено: «Тік». Багато разів, усе рівніше й рівніше."

    play sound bell
    stop music fadeout 1.5
    "Дзвін. Тихий, надбитий, десь зовсім поруч."
    scene bg road
    show lystobrid at center
    show fogbank
    show rina at left
    show tik at right
    with dissolve
    rina thoughtful "Листоброд. Нікому не рухатись."
    tik thoughtful "Він увесь у клаптях… Стоп-стоп. Це ж карти. Він теж малював карти!"

    menu:
        "Дзвіночок гойдається в тумані."
        "Чекати на відблиск і вдарити":
            $ closer("rina")
            play sound hit
            with hpunch
            hide lystobrid with Dissolve(1.2)
            "Золотий відблиск. Удар. Клапті карт розлітаються й гаснуть у калюжах."
            rina calm "На льоту хапаєш."
            "Вона каже це без усмішки. На дзвіночок ніхто не дивиться."
        "Показати йому карту Тіка":
            $ closer("tik")
            $ closer("kai")
            play sound chime
            "Ти розгортаєш карту. Туман завмирає. Довгий палець торкається одного роздоріжжя й веде правіше."
            tik proud "Там… там помилка? Він мене виправив?"
            hide lystobrid with Dissolve(1.2)
            "Дзвін віддаляється. Уперше за ранок ніхто не кличе це чудовиськом."

    show kai at center with dissolve
    kai joy "Вогні. Дійшли."
    jump gate


label gate:
    scene bg gate with Dissolve(1.5)
    play ambience wind
    play music stone_theme fadein 3.0
    "Тихогрань. Перед воротами стоїть світлий камінь, вищий за трьох людей. На ньому сотні імен."
    show mira at center with dissolve
    mira calm "Прошу по одному. Хто без запису?"
    show rina at left with dissolve
    rina joy "Міро, не бурчи. Ми щойно з Імли."
    mira calm "За статутом порядок один для всіх. Навіть для «Мідного Ліхтаря»."
    "Вона дивиться на твоє мокре плече. Мовчки знімає з гачка сухий плащ і подає тобі."
    mira thoughtful "Цього в статуті немає. Долоню на Камінь, прошу. І назвіться."

    "Камінь холодний, а тоді вже ні. Звідкись здалеку, крізь воду, хтось кличе."
    "І цього разу ти чуєш слово."

    call ask_name from _call_ask_name

    play sound name_glow
    show glow_burst
    pause 1.2
    "[hero]."
    "Літери проступають золотом. Вони тут, і ти тут."
    mira calm "Запис внесено. Вітаю в Тихограні, [hero]."

    stop music fadeout 1.0
    play sound chisel
    hide glow_burst
    "Тієї ж миті вгорі гасне інший рядок. Сіра крихта сиплеться тобі на рукав."
    show tik at right with dissolve
    tik sad "Ой-ой… Чого це він? Біля воріт же немає Імли!"
    rina thoughtful "Стривай… Це не туман. Це свіжий слід різця."
    show mira thoughtful with Dissolve(0.25)
    "Міра ховає щось у рукав. Швидко, але ти стоїш найближче: уламок каменя з недобитою літерою."

    menu:
        "Вона знає, що ти бачиш."
        "«Що у вас у рукаві?»":
            $ told = True
            $ closer("rina")
            mira angry "Службова річ. Прошу проходити."
            rina angry "Міро. Чиє це було ім’я?"
            show mira sad with Dissolve(0.25)
            "Міра не відповідає. Її пальці, завжди рівні, тремтять."
        "Промовчати й не відвести очей":
            $ closer("mira")
            show mira sad with Dissolve(0.25)
            "Вона витримує твій погляд. А тоді ледь помітно хитає головою: не тут."

    show kai sad at center
    hide mira
    with dissolve
    "Кай стоїть осторонь, блідий. Він дивиться не на Камінь, а на руки людей довкола."
    kai thoughtful "Ворота зачиняють на заході. Ходімо."
    "Крізь щілину між стулками, зсередини міста, виповзає тонка біла стрічка."

    jump first_evening


label ask_name:
    $ hero = clean_name(renpy.input(_("Як тебе звати?"), length=16, exclude="{}[]%"))
    if not hero:
        mira calm "Не чую. Прошу ще раз, чітко."
        jump ask_name
    return


label first_evening:
    scene bg street with fade
    play music evening_theme fadein 3.0
    "Перший вечір у місті, де в тебе є ім’я."

    menu:
        "Кого ти шукаєш серед вогнів?"
        "Кая. Він так і не сказав, чого злякався.":
            $ evening = "kai"
            jump evening_kai
        "Ріну. Вона сміється надто голосно.":
            $ evening = "rina"
            jump evening_rina
        "Міру. Вона знала, що ти бачиш.":
            $ evening = "mira"
            jump evening_mira
        "Тіка. Він один стоїть біля Каменя.":
            $ evening = "tik"
            jump evening_tik


label evening_kai:
    scene bg wall with Dissolve(1.2)
    show kai thoughtful at center with dissolve
    "Він на мурі, чистить ліхтар, який і так чистий."
    kai calm "Не спиться? Перша ніч з іменем завжди гучна."
    if trust["kai"] >= 2:
        kai love "Я… радий, що це тебе я знайшов сьогодні. Дивно таке казати, мабуть."
    else:
        kai joy "Сідай. Я погана компанія, зате тут не дме."
    "Ви сидите поруч. Його рукав торкається твого, і ніхто не відсувається."
    kai love "[hero]. Гарно звучить. Я просто… перевіряю, що пам’ятаю."
    "Він мовчить довго. А тоді каже зовсім тихо:"
    kai sad "Я бачив ту руку. З різцем. І якщо скажу чия — моя сестра не дочекається свого місця."
    jump probe_end


label evening_rina:
    scene bg street with Dissolve(1.2)
    show rina joy at center with dissolve
    "Вона знаходить тебе перша й тицяє в руки гарячий пиріжок."
    rina laugh "Їж! За ім’я годиться з’їсти щось гаряче. Я це щойно вигадала."
    if trust["rina"] >= 2:
        rina love "Знаєш… з тобою сьогодні було не страшно. А мені завжди страшно, тільки цсс."
    else:
        rina joy "І не думай, що я така добра до всіх. Просто два пиріжки дешевше."
    "Вона сміється, а тоді раптом затихає й хапає тебе за руку."
    rina thoughtful "Зажди. Скажи щось. Будь-що."
    rina sad "На мосту, коли ти… Мені здалося, що я згадала, як він сміявся."
    "Її долоня тепла. Руки вона не забирає, доки не гасне останнє вікно."
    jump probe_end


label evening_mira:
    scene bg workshop with Dissolve(1.2)
    show mira at center with dissolve
    "Майстерня різьбярки. Міра не дивується. На столі вже дві чашки."
    mira thoughtful "Я сподівалася, що ви прийдете. І сподівалася, що ні."
    if told:
        mira joy "Ви спитали вголос. При всіх. Знаєте, скільки років ніхто не питав уголос?"
    else:
        mira sad "Ви змовчали. Я весь вечір думаю, чи маю дякувати, чи боятися."
    "Вона кладе на стіл уламок. Пів літери, рівний свіжий зріз."
    mira sad "Накази приходять знизу, з плити в старій залі. Без підпису. Я зробила це один раз."
    mira cry "Один. І відтоді пам’ятаю лише те, що забула когось."
    show mira love with Dissolve(0.25)
    "Вона вперше дивиться не за статутом. Наливає тобі чаю, і чашка дзенькає об блюдце."
    mira love "Не йдіть одразу. Прошу. Це… теж не за статутом."
    jump probe_end


label evening_tik:
    scene bg stone with Dissolve(1.2)
    show tik at center with dissolve
    "Тік стоїть навшпиньки й міряє долонями порожнє місце на Камені."
    tik joy "Тут би влізло. «Тік» — це ж коротко. Три літери, чесне слово!"
    if trust["tik"] >= 2:
        tik proud "Слухай… а можна, я на карті напишу, що ми друзі? Щоб не забулося."
    else:
        tik sad "Мені кажуть: малий, зачекай. А якщо я не встигну?"
    "Ти підсаджуєш його, щоб дістав вище. Він притискає вухо до Каменя й раптом завмирає."
    tik thoughtful "Стоп-стоп. Чуєш? Туп. Туп. Воно не зверху."
    play sound chisel
    tik sad "Воно під містом. І карта там… порожня."
    jump probe_end


label probe_end:
    stop ambience fadeout 4.0
    pause 1.0
    scene black with Dissolve(2.0)
    show screen probe_card
    with dissolve
    pause
    hide screen probe_card
    stop music fadeout 2.0
    with dissolve
    return


screen probe_card():
    vbox:
        align (0.5, 0.45)
        spacing 24
        text _("Кінець проби") style "card_title"
        text _("Попереду три дні в Тихограні. Спробуй ще раз: з іншою людиною вечір буде інший.") style "card_text"

style card_title:
    font gui.name_text_font
    size 84
    color gui.accent_color
    xalign 0.5
    textalign 0.5

style card_text:
    font gui.text_font
    size 36
    color "#dfe8eb"
    xalign 0.5
    xmaximum 1100
    textalign 0.5
