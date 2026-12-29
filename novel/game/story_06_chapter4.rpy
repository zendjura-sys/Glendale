# Файл зроблено з story/06-chapter4.txt. Правки — лише там.

# Розділ 4 за сценарієм власника, припасований до нашої історії.
# Сцена з купанням: Маріанна вибігає в закритому халаті й вежі з піни на голові. Без оголення, це фарс про втікача.
# Нитка сюжету: у скарбниці другий ключ — яйце, що чекало саме на героя.

define panta = Character(_("Панта"), image="panta", color="#ffffff")
default panta_name = _("Панта")


label chapter_four:
    $ hud_on = False
    play music einark_theme fadein 2.0
    call chapter(_("Розділ 4"), _("Сто грибів, подушка й п’ятсот мільйонів"), "bg roan_office", "page")
    $ hud_on = True
    $ quick_menu = True
    $ health = MAX_HEALTH
    call quest_open(17)
    show roan thoughtful at left
    show urara indifferent at center behind roan
    show toru calm at right
    with dissolve
    roan thoughtful "Ваш підривник заговорив. Точніше, він і не замовкав. Він — найслабший із людей Шостого Генерала."
    toru confused "Найслабший? Він так гарно розповідав."
    roan smile "Генералів шестеро. І всі шукають у руїнах якийсь «другий ключ». Мої вчені не знають, що це."
    "Граф підсуває тобі лист із зеленим сургучем. «Рекомендація. У столиці з нею відчиняються двері». Він і Урара перезираються. На мить."
    menu:
        "Лист важкуватий як для простого листа."
        "«Пане графе, у чому підступ?»":
            me thoughtful "Ви щойно подивилися на Урару так, як я дивлюся на Елію, коли розбив чашку."
            show roan smug
            call awaken("detector")
            roan smug "Гострий зір. Так: король шукає сильних людей, які не хваляться. Я пообіцяв йому написати, якщо таких зустріну."
            show urara smile
            urara smile "Я програла графові десять монет. Я казала, що ви помітите аж завтра."
            $ bond("urara")
        "Просто подякувати. Підступ знайдеться сам":
            me smile "Дякую. Якщо всередині щось вибухає, скажіть зараз."
            show roan joy
            roan joy "Лише політика. Вона вибухає пізніше."
            $ coins += 500
    show marianna joy at center behind roan
    hide urara
    with dissolve
    marianna joy "Тату! Я йду з ними в руїни! Я вже вдягла штани!"
    show roan shock
    "Граф дивиться на штани. На доньку. На портрет прадіда з ліхтарем."
    roan tired "…З Урарою. І з бутербродами. І щоб до вечері."
    $ trousers = True
    $ bond("marianna")
    call quest_close(17)
    jump mushrooms


label mushrooms:
    stop ambience fadeout 1.0
    play music dungeon_theme fadein 2.0
    scene bg ruins with turn("flame")
    call quest_open(18)
    show marianna joy at left
    show kaede thoughtful at center behind marianna
    show toru calm at right
    with dissolve
    "Третій ярус руїн. На стіні напис мовою Великої раси. Каеде перемальовує його в зошит, висунувши язика."
    if owns("language"):
        "Мова Всіх Рас перекладає: «Не годуйте гриби. Вони вважають це дружбою»."
    else:
        "Маріанна перекладає повільно: «Не годуйте… капелюхи? Вони вважають це… весіллям?»"
    scene bg mushroom_hall with Dissolve(1.0)
    show toru confused at right
    show marianna shock at left
    show kaede scared at center behind marianna
    with dissolve
    "За дверима — фіолетовий туман. У тумані сто двадцять грибів заввишки з дитину. Усі водночас повертають капелюшки до вас."
    kaede scared "Це отрута! У бабусі в книжці такі були на сторінці «НЕ ТРЕБА»."
    menu:
        "Туман повзе до черевиків."
        "Заварити на вході щось цілюще":
            call awaken("tea")
            play sound splash
            show kaede joy
            "П’ять горняток. Пара пахне м’ятою й трохи хмарами. Туман обходить вас, наче чемний сусід."
            marianna love "Чаювання посеред отруйної зали. Я напишу про це в щоденнику тричі."
            $ bond("marianna")
            $ bond("kaede")
            $ bond("elia")
        "Просто зайти разом із Тору й перевірити себе":
            show toru thoughtful
            "Ви заходите пліч-о-пліч. Вдих. Гриби чекають. Видих."
            toru confused "Пахне бабусиним комодом."
            call awaken("dragon")
            me proud "Отрута? Після лікарняної їдальні? Не смішіть."
            $ bond("toru", 10)
    play sound swing
    show toru angry
    with hpunch
    "Тору один раз змахує мечем у піхвах. Сто двадцять капелюшків злітають і чемно складаються на полиці."
    window hide
    play sound snap
    call screen alien_note(_("СКАРБНИЧКА ДОСВІДУ ПОВНА"), [_("Нові класи: Лицар-Дракон, Майстер-Приборкувач, Наслідувач, Великий Злодій."), _("Нова навичка: «Влада: Підземелля ×1»."), _("Місце зберігання: ваша кишеня.")])
    show toru scared
    toru scared "Воно… у мене в кишені. Підземелля Лунтатти. Я щойно намацав сходи."
    me laugh "То ми його не з’їли, а просто забрали з собою! Поклади й не дихай на нього."
    mind thoughtful "«Великий Злодій»… Хтось там, нагорі, має почуття гумору. І я, здається, знаю лише одну таку…"
    $ take("elixir")
    call quest_close(18)
    jump lessons


label lessons:
    play music stone_theme fadein 2.0
    scene bg ruins with turn("page")
    call quest_open(19)
    show marianna determined at left
    show urara thoughtful at center behind marianna
    show toru calm at right
    with dissolve
    marianna determined "Я хочу навчитися по-справжньому. Не «красиво тримати». По-справжньому."
    urara indifferent "Рівень шість. Меч легкий. Стійка — для портрета."
    menu:
        "Маріанна дивиться на тебе."
        "Показати, як падати й уставати":
            play sound wood
            "Ти показуєш. Тричі. Один раз навмисно. Маріанна падає четвертою — і встає швидше за тебе."
            show marianna laugh
            marianna laugh "Мене вчили не падати! Ніхто не казав, що це так весело!"
            $ bond("marianna", 12)
        "Попросити Урару показати справжню стійку":
            show urara proud
            "Урара знімає одну рукавичку. Поправляє лікоть, плече, підборіддя. Меч раптом стає на своє місце."
            urara smile "Я чекала, поки мене попросять. Шість років."
            show marianna shock
            $ bond("urara", 10)
            $ bond("marianna")
    play sound roar
    with vpunch
    show marianna shock
    "Статуї біля стіни повертають голови. Блакитні лінії на них спалахують."
    marianna determined "Не допомагайте! Тобто… допомагайте, але трошки!"
    label .golems:
        play music battle_theme fadein 0.6
        hide marianna
        hide urara
        hide toru
        call battle("golems", ["marianna determined", "toru calm"], "again_golems")
    play music stone_theme fadein 2.0
    show marianna joy at left
    show toru smile at right
    show urara shock at center behind marianna
    with dissolve
    play sound name_glow
    "Навколо Маріанни крутиться світло. Сьомий рівень, десятий, двадцятий… Множник Тору не знає слова «трошки»."
    marianna joy "Тридцять шість! Я сьогодні вранці була ШІСТЬ!"
    urara tired "Графові скажу, що вона підросла."
    call awaken("double")

    play sound snap
    "Меч Маріанни зачіпає колону. Колона чемно відсувається. За нею сходи й тепле золоте світло."
    play music evening_theme fadein 1.5
    scene bg treasury with turn("portal")
    show marianna love at left
    show kaede shock at center behind marianna
    show toru shock at right
    with dissolve
    "Скарбниця Великої раси. Три тисячі років ніхто не витирав пил, бо пилу тут немає."
    kaede joy "Пляшечки! Плащі! Шампунь!! Хазяїне, ТРИДЦЯТЬ шампунів! Для хвоста!"
    "Посередині на м’якій підставці лежать два яйця. Одне біле, як хліб. Друге тепле й тихенько муркоче."
    "На підставці знайомий круглий почерк: «ПЕРШЕ — ТОМУ, ХТО РОЗБИВАЄ ВСЕ, ЧОГО ТОРКАЄТЬСЯ. ДРУГЕ — ТОМУ, ХТО ПРИЙДЕ НЕ ЗА АДРЕСОЮ»."
    toru sorrow "Це… теж про мене?"
    me smile "Схоже, нас записали парою. Бери обережно."
    show toru scared
    play sound snap
    "Тору торкається білого яйця одним пальцем. Воно тріскає. Тору білішає сильніше за яйце."
    play sound chime
    with Fade(0.1, 0.2, 0.6, color="#ffffff")
    hide kaede
    show panta joy at floating(0.5, 0.34) with dissolve
    panta joy "Кюї!"
    "З яйця випливає пухнаста біла подушка з кришталево-синіми очима. Вона підлітає до Тору й лягає йому на голову. Наче завжди там жила."
    show toru love
    toru love "Воно… не зламалося."
    menu:
        "Подушка муркоче й дивиться на тебе."
        "Почухати за вушками й послухати, що вона каже":
            call awaken("language")
            show panta laugh
            "«Кюї» раптом складається в слова: «Він теплий! Він мій! Є булочка? Митися не буду. Ніколи. Це важливо»."
            me laugh "Тору, вітаю. Ти всиновлений. І про миття нас попередили."
        "Запропонувати ім’я":
            $ panta_name = clean_name(renpy.input(_("Як назвемо?"), default=__(panta_name), length=16)) or panta_name
            show panta joy
            panta joy "Кюї! КЮЇ-Ї!"
            "Подушка робить сальто. Ім’я прийнято: [panta_name!t]."
    $ bond("toru")
    $ bond("kaede")
    "Друге яйце не тріскає. Але коли ти береш його в руки, муркотіння стає гучнішим. Ніби воно спросоння каже: «Ще п’ять хвилинок»."
    call quest_close(19)
    jump sale


label again_golems:
    scene bg hall with turn("flame")
    show elia thoughtful with dissolve
    elia thoughtful "Тебе вдарив камінь, якому три тисячі років. У суді ти б програв: він тут прописаний."
    elia proud "Перемотую! Великий кулак — ухиляйся, малий гриб — не чіпай!"
    scene bg ruins with turn("portal")
    return


label sale:
    play music einark_theme fadein 2.0
    scene bg roan_office with turn("page")
    call quest_open(20)
    show roan shock at left
    show toru calm at right
    with dissolve
    "Ви викладаєте на стіл графа зайвий антикваріат. Стіл закінчується. Потім закінчується підлога."
    roan shock "Це ваза… Такої немає в короля. Це дзеркало… Такого немає НІДЕ. Чотириста… ні. П’ятсот мільйонів."
    toru confused "Мідяків?"
    play sound coins
    roan smile "Монетами з білого золота. Мідяків у світі стільки немає."
    show toru scared
    "Тору сідає на вазу. На щастя, на нашу."
    call quiet_night

    play music chase_theme fadein 0.6
    play sound splash
    scene bg guest_room with turn("clock")
    show roan thoughtful at left
    show toru calm at right
    with dissolve
    "Ранок. Граф саме каже: «Моя донька — взірець спокою й гідності»…"
    play sound door
    with vpunch
    show panta soap at floating(0.5, 0.3) with moveinleft
    panta soap "КЮЇ-Ї-Ї-Ї!!"
    "Крізь двері пролітає мокра намилена подушка з качкою з піни на голові. Хтось порушив найважливіше правило."
    show marianna angry at center behind roan with moveinleft
    marianna angry "СТІЙ! Ще вушка не змиті! Прадавній шампунь щипає в о… Тату?"
    show roan shock
    "Маріанна стоїть у величезному теплому халаті до п’ят. На голові вежа з піни заввишки з капелюх Себаса. У руці щітка, наче меч. Стійка, до речі, ідеальна."
    "Тиша. Граф повільно повертається до тебе."
    menu:
        "Треба щось сказати. Швидко."
        "«Навчальна тривога! Відпрацьовуємо втікачів!»":
            me proud "Рівень тридцять шість, пане графе. Противник слизький, видимість нуль. Подивіться на стійку!"
            show roan proud
            "Граф дивиться на стійку. Очі в нього вологі, і це не піна."
            roan smile "Точнісінько як у прадіда на портреті. Тільки в нього був ліхтар."
            $ bond("marianna", 10)
        "Мовчки накрити намилену подушку капелюхом":
            play sound wood
            "Капелюх летить через кімнату сам, підстрибує й сідає просто на вазу за два мільйони. Замість вази дзвенить лише Тору."
            show roan laugh
            roan joy "Я нічого не бачив. Себасе, ми нічого не бачили!"
            $ bond("marianna")
            $ bond("toru")
    call awaken("luck")
    window hide
    $ tries = 0
    label .towel:
        call screen grab(0.9 + 0.3 * tries, 0.1 + 0.05 * tries, "images/item/bag.png", _("Втікач у піні! Лови рушником у золотому полі!"), _("Лови!"))
        if not _return and tries < 2:
            $ tries += 1
            play sound splash
            "Втікач проскакує між ніг у дворецького. Себас не ворухнувся. Лише ноги стали чистіші."
            jump .towel
    show panta sleep at floating(0.5, 0.34)
    show marianna laugh
    "Загорнута в рушник подушка ображено сопе… і засинає. Вона чиста, і їй це подобається. Але вона нікому не скаже."
    call quest_close(20)
    stop music fadeout 3.0
    window hide
    $ hud_on = False
    $ quick_menu = False
    call screen chapter_card(_("Кінець розділу 4"))
    jump chapter_five


# Другий вечір в особняку: продовження особистих історій.
label quiet_night:
    play music evening_theme fadein 2.0
    scene bg roan_house with turn("clock")
    menu:
        "П’ятсот мільйонів лежать під ліжком. Заснути не виходить. Куди підеш?"
        "Знайти Маріанну біля портрета прадіда":
            show marianna thoughtful with dissolve
            marianna thoughtful "Я завжди думала, що він сумний на цьому портреті. А він просто втомлений. Він же щоночі ходив на мур."
            if near("marianna"):
                "Вона дістає з шафи старий ліхтар. Скло тріснуте. «Допоможеш? Я хочу, щоб він знову горів»."
                play sound chisel
                "Ви лагодите його до світанку, перемазані сажею. На мурі спалахує вогник. Десь на дорозі хтось махає у відповідь."
                show marianna love
                marianna love "Тепер я знаю, що таке герой. Це той, хто тримає викрутку й не питає навіщо."
                $ bond("marianna", 15)
            else:
                me smile "То й ти відпочинь. Завтра ще сто колон не зрушено."
                $ bond("marianna", 12)
        "Перевірити, чому в саду свистять голки":
            show urara thoughtful with dissolve
            urara indifferent "Не спиться. Я рахую не овець, а влучання. Триста дванадцять."
            if near("urara"):
                show urara sad
                urara sad "Того разу, три роки тому… Він вижив. Мій напарник. Він пише мені щовесни. А я не відповідаю."
                me thoughtful "Папір є? Я потримаю каламар."
                show urara love
                "Лист виходить на пів сторінки. Останній рядок: «Я більше не запізнююся. Мені допомагають»."
                $ bond("urara", 15)
            else:
                me smile "Навчиш? Обіцяю влучати хоча б у сад."
                "Ти влучаєш у сад. Троянда вижила. Урара каже, що це талант."
                $ bond("urara", 12)
        "Піти на запах диму: Фламіра знову на даху" if owns("oath"):
            show flamira gloomy with dissolve
            flamira gloomy "Під твоїм ліжком п’ятсот мільйонів. Я дракон. Я ЧУЮ їх крізь підлогу. Це жорстоко."
            if near("flamira"):
                me smile "Хочеш полежати на них? П’ять хвилин."
                show flamira love
                flamira love "…Ти щойно запропонував драконові свій скарб. У нас після цього знайомлять із мамою."
                "Вона бере одну монету. Одну. І кладе туди, де в людей серце."
                $ bond("flamira", 15)
            else:
                me laugh "Не дивися вниз. Дивися на зорі: їх більше, і їх не вкрадуть."
                $ bond("flamira", 12)
        "Допомогти Тору сховати підземелля в кишені":
            show toru confused with dissolve
            toru confused "Воно лоскоче. І, здається, мінотавр попросив вимкнути світло."
            "Ви зашиваєте кишеню вдвох. Криво, зате міцно. На ниточку Панта вішає свою шерстинку. Від крадіїв."
            if near("toru"):
                toru thoughtful "Якщо моя Система колись забере все назад… ти лишишся?"
                me smile "Я дружу не з рівнем. Рівень храпить гірше."
                show toru love
            $ bond("toru", 12)
        "Розпитати Елію про круглий почерк":
            mind thoughtful "Я перерила всі листівки! Завиток на «Д»… Він є лише на одній. «З тисячоліттям, моя дівчинко. Не бійся помилятися»."
            me thoughtful "Від кого вона?"
            mind shy "Підпису немає. Я завжди думала, що це від бухгалтерії."
            if near("elia"):
                mind love "Знаєш, я не боюся помилятися. Одна моя помилка зараз лежить на траві й питає, як я."
            $ bond("elia", 12)
    return
