# Файл зроблено з story/03-chapter1.txt. Правки — лише там.

# Розділ 1 за сценарієм власника, припасований до прологу.
# Дві гілки: дракона приручено (owns("oath"): він — Фламіра, а в горах її брат Вуглик) або ні.
# Каеде 16: дружба й турбота, для Тору й героя вона як молодша сестра. Аптекарка, стражник, Мія (малюнок mirel) — дорослі.

define healer = Character(_("Аптекарка"), image="healer", color="#cdb4f0")
define mia = Character(_("Мія"), image="mirel", color="#9ad9a4")
define guard = Character(_("Стражник"), image="guard", color="#e0b27a")
define cook = Character(_("Кухар"), image="cook", color="#f2c9a0")
define smith = Character(_("Коваль"), image="smith", color="#c7ccd6")
define ember = Character(_("Вуглик"), image="dragon", color="#ff9a5c")


label chapter_one:
    $ hud_on = False
    play music road_theme fadein 2.0
    call chapter(_("Розділ 1"), _("Дракон на сніданок"), "bg road", "flame", _("лисячі вушка й порожній п’єдестал"))
    $ hud_on = True
    $ health = MAX_HEALTH
    call quest_open(5)
    play ambience forest fadein 2.0
    "Ліс під горами зустрічає тишею. Підозріло мертвою: ні пташки, ні жука."
    show toru calm at right with dissolve
    if owns("oath"):
        show flamira smile at left behind toru with dissolve
    show goblin scared at short behind toru with dissolve
    play sound bucket
    "З кущів із вереском вискакують гоблін і два орки. Дубин вони навіть не шукають. Перечіпляються через коріння й тікають."
    if goblin_way in ("talk", "bucket"):
        show goblin joy
        "Один повертається. На голові в нього відро. Він квапливо махає тобі рукою й тікає далі."
        me joy "О, Буба! Привіт, Бубо!"
    hide goblin with moveoutleft
    toru confused "Дивно. Орки тут нахабні. Вони що, відчувають мій рівень?"
    me thoughtful "Або дві наші Системи разом гудуть так, що в місцевих вуха закладає."
    mind laugh "Точно друге! Удвох у вас аура ходячої катастрофи. О, попереду скеля. Готуйся!"

    stop ambience fadeout 1.0
    play music dragon_theme fadein 0.5
    scene bg mountains with Dissolve(1.0)
    show toru shock at right
    if owns("oath"):
        show flamira smug at left behind toru
    with dissolve
    play sound roar
    with vpunch
    show dragon rage behind toru at overhead
    if owns("oath"):
        "Рев. З розколини здіймається Червоний дракон, десять метрів вогню й поганого настрою."
        toru angry "Другий?!"
        flamira laugh "Це Вуглик, мій молодший брат. Спершу дихає, потім думає. Людям він мене так просто не віддасть."
        flamira smug "Покажіть йому, чого варті. Тільки не пошкодьте: мама засмутиться."
    else:
        "Рев. З розколини здіймається той самий Червоний дракон, десять метрів вогню й поганого настрою. Трава лягає до землі."
        toru angry "Драконе! Мені потрібні ліки для Каеде. Без образ!"

    $ flank = False
    menu:
        "Дракон розправляє крила."
        "Розсміятися: «Лише десять метрів? А галасу!»":
            show dragon indifferent
            "Дракон ображено закриває пащу. Він явно не звик, щоб сміялися."
            call awaken("dragon")
        "Стати пліч-о-пліч із Тору й прикрити його бік":
            $ flank = True
            toru smile "Давно в мене не було нікого збоку. Дякую."
            $ bond("toru")

    mind angry "Втягує повітря — збивай навичкою або відволікай ухилом! А коли закашляється, бийте вдвох!"
    hide toru
    hide dragon
    hide flamira
    call battle("Duel", ["toru angry"], "mountain_rewind")
    play music road_theme fadein 2.0
    show toru shock at right
    if owns("oath"):
        show flamira laugh at left behind toru
    with dissolve
    if flank:
        call awaken("sync")
    if owns("oath"):
        jump lair
    jump last_blow


label mountain_rewind:
    play sound name_glow
    scene bg mountains with Dissolve(0.5)
    mind scared "Ой, підсмажило! Перемотую, перемотую! Зачіска теж повернеться, обіцяю!"
    mind worried "Вдих — навичка або ухил. Закашлявся — бий. Заніс лапу — бий першим."
    window hide
    return


# Гілка з Фламірою: брат здається, вогонь серця віддають самі.
label lair:
    show dragon scared at overhead behind flamira, toru
    "Вуглик гепається на хвіст, гикає димом і ображено дивиться на сестру."
    if owns("language"):
        ember "Вони вдвох! І той, другий, теж дракон! Нечесно!"
        flamira laugh "Ти теж не сам: ти з мамою."
    else:
        flamira laugh "Каже, що нечесно: вас двоє. Каже, ви йому подобаєтеся. Другого він не казав, але я ж бачу."
    hide dragon with dissolve
    "У глибині печери на камені тремтить крапля вогню. Фламіра торкається грудей, і крапля сама сходить у склянку."
    flamira smile "Живе полум’я серця. Тепер у вашої малої буде трохи драконячої впертості."
    toru sad "Ти не мусила. Дякую. Справді."
    $ bond("flamira")
    menu:
        "По всій печері лежить стара луска. Блищить, як монети."
        "«Можна забрати всю?»":
            flamira laugh "Триста років ніхто не прибирав. Забирай хоч із пилом!"
            "Ти намагаєшся підняти купу, вищу за себе. Сумка зітхає… і раптом ковтає все."
            call awaken("storage")
        "Узяти стільки, скільки вміститься в руки":
            flamira smug "Скромний. Дракони таких запам’ятовують."
            $ bond("flamira")
    jump pharmacy


# Гілка без Фламіри: остання нагода простягнути руку.
label last_blow:
    show dragon scared at overhead behind toru
    "Дракон валиться на камені, важко дихає й більше не підводиться. На галявині тихо."
    toru shock "Ми… перемогли справжнього дракона? За пів хвилини?"
    $ chance = min(95, taming() + 15)
    menu:
        "Дракон дивиться просто на тебе. В очах не лють, а втома."
        "Кивнути Тору: ліки важливіші":
            pass
        "Простягнути руку. Шанс приручити: [chance] зі 100":
            $ tamed = renpy.random.randint(1, 100) <= chance
            if tamed:
                jump second_hand
            show dragon indifferent
            "Дракон торкається носом твоєї долоні, повільно видихає… і заплющує очі. На цей раз назавжди."
            me sad "Він… пробачив нам?"
            mind sorrow "Мабуть, так. Іскра лишилася в тебе на долоні."
            $ dragon_spark = True
    hide dragon with dissolve
    "Тору схиляє голову, а тоді береться до справи. Серце дракона гаряче й світиться, мов ліхтар."
    menu:
        "Дракон великий. Дуже великий."
        "«Серце — аптекарці, решту забираємо всю!»":
            toru confused "Усю? Він десять метрів завдовжки."
            "Ти береш дракона за хвіст і тягнеш. Сумка зітхає… і раптом ковтає все."
            call awaken("storage")
        "«Досить серця й кількох шматків на вечерю»":
            me proud "Решту лишимо горам. Хай буде по-чесному."
            $ bond("toru")
    $ take("meat")
    toru thoughtful "Слухай… а драконяче м’ясо взагалі їстівне?"
    me thoughtful "На вигляд — чиста мармурова вирізка. Перевіримо!"
    jump pharmacy


label second_hand:
    show dragon indifferent
    "Гарячий ніс лягає тобі в долоню. На ній спалахує золотий знак, той самий, що не загорівся біля воріт."
    play sound name_glow
    hide dragon
    show flamira sad at left behind toru
    with Fade(0.2, 0.3, 0.9, color="#fff4d6")
    "Спалах. На камені сидить висока жінка з рубіновим волоссям і золотими рогами й потирає забитий бік."
    toru shock "Дракон… жінка?!"
    flamira thoughtful "Ти міг ударити, а подав руку. Я Фламіра з роду Червоних драконів. І бік у мене болить через вас."
    me shy "Вибач. Є чай, зілля й дуже щире «вибач»."
    flamira laugh "Приймаю все три. Серця не віддам, а краплю його полум’я — будь ласка. Лікуйте свою малу."
    call awaken("oath")
    $ bond("flamira")
    flamira smug "І луски старої наберіть. У місті за неї, кажуть, непритомніють."
    jump pharmacy


label pharmacy:
    play music stone_theme fadein 2.0
    play sound door
    scene bg pharmacy with Dissolve(1.0)
    show healer stern at center
    show toru calm at right behind healer
    if owns("oath"):
        show flamira smile at left behind healer
    with dissolve
    if owns("oath"):
        "Ти ставиш на прилавок склянку з живим полум’ям і мішок червоної луски. Ступка завмирає."
        healer scared "Полум’я серця… Свіже… Дракон віддав його САМ?! За пів дня?!"
        flamira smug "Дракон ще й дорогу показав."
    else:
        "Ти ставиш на прилавок горнець, що світиться зсередини, і мішок червоної луски. Ступка завмирає."
        healer scared "Серце Червоного дракона… Свіже… Ви його здолали?! Удвох?! За пів дня?!"
    toru smile "Я ж обіцяв. Зробите зілля для Каеде, бабусю?"
    play sound hit
    with hpunch
    healer rage "Кого ти назвав бабусею?! Мені лише шістдесят чотири!"
    show toru sorrow
    "Воїн трьохсотого рівня дістає запотиличника. Аптекарці для цього довелося стати на табурет."
    play sound coins
    healer joy "Готово, ще тепле! А луску беру всю. Вона тягне на тридцять мільйонів. Ось золото, ось вексель."
    me shock "Тридцять… За мішок трав мені дали вісімдесят!"
    healer scared "Тільки нікому ні слова! Дізнається варта — місто на радощах рознесуть!"
    call quest_close(5)
    jump breakfast


label breakfast:
    play music friends_theme fadein 2.0
    play ambience crowd fadein 2.0
    scene bg tavern inside with turn("page")
    call quest_open(6)
    "Ранок. Уперше за багато днів у готелі не чути кашлю. Каеде сама спускається сходами, тримаючись за поручень."
    show toru smile at right
    show kaede smile at center
    if owns("oath"):
        show flamira joy at left behind kaede
    with dissolve
    kaede joy "Доброго ранку! Я… я зголодніла. По-справжньому!"
    toru joy "Чуєш, [hero]? Вона зголодніла!"
    if owns("oath"):
        flamira smug "Я дещо впіймала дорогою. Віверна. Не дивіться так, вона мені не рідня. Це курка із зависокою самооцінкою."
        hide flamira
        show cook smile at left behind kaede with dissolve
        cook shock "Свинина?.. Ні, надто червона… Стоп, а чому в неї крила?!"
    else:
        show cook smile at left behind kaede with dissolve
        cook shock "Свинина?.. Ні, надто червона… Стоп, це що — ДРАКОН?!"
        $ drop("meat")
    "Кухар сідає просто на мішок із борошном. Білим стає не лише фартух."

    menu:
        "Пательня вже гаряча."
        "Стати до плити: стейки й бургери зі спеціями":
            window hide
            $ quick_menu = False
            call screen grab(1.5, 0.12, "images/skill/chef.png", _("Зніми стейк, коли він у золотому полі!"), _("Знімай!"))
            $ perfect = _return
            $ quick_menu = True
            $ renpy.block_rollback()
            play sound chime
            if perfect:
                cook cry "Скоринка… сік… Майстре! Візьміть мене в учні! Мені лише п’ятдесят!"
            else:
                me proud "Трохи підгоріло. На моїй батьківщині це зветься «з димком» і коштує вдвічі дорожче."
            call awaken("chef")
            $ bond("kaede")
        "Зачекати за столом разом із Тору":
            toru thoughtful "Знаєш, я роками їв сам. Або стоячи, або на бігу."
            me smile "Звикай. Тепер у нас є стіл."
            $ bond("toru")

    hide cook
    if owns("oath"):
        show flamira joy at left behind kaede
    with dissolve
    show kaede shock
    "Каеде чемно бере ніж і виделку, наче її вчили при дворі. Кусає. Очі спалахують, і манери закінчуються."
    me laugh "Спокійно, ніхто не відбирає. У тебе соус на щоці. І на другій теж."
    kaede grateful "П-пробачте! Просто це… найсмачніше, що я їла в житті!"
    if owns("detector"):
        "Детектор мовчить: чиста правда. Зате він тихо блимає на її манери. Хто ж її так виховав?"
    toru smile "Їж. А тоді на ринок: у нас тридцять мільйонів, а в тебе одна сукня."
    jump market


label market:
    play music stone_theme fadein 1.5
    scene bg market with Dissolve(0.8)
    show toru confused at right
    show merchant joy at center behind toru
    with dissolve
    merchant "О! Мій рятівник! А це моя друга ятка. Одяг, чоботи, капелюхи!"
    "Тору тримає дві мереживні сукні, наче двох мокрих котів. У бою з драконом він виглядав певніше."
    toru sorrow "Їх… треба вдягати з якогось боку?"
    if owns("oath"):
        show flamira laugh at left behind merchant with dissolve
        flamira laugh "Дайте сюди. Дівчині в похід, а не на бал! Сорочка, шкіряні чобітки, плащ. Усе."
    else:
        me laugh "Дай сюди. Їй у похід, а не на бал. Сорочка, шкіряні чобітки, теплий плащ."
    menu:
        "Торговець називає ціну: триста монет."
        "Похвалити крам і поторгуватися":
            me smile "Шви рівні, шкіра м’яка… Видно майстра. Мені аж незручно просити двісті."
            show merchant love
            "Торговець шаріється, витирає очі шарфом і віддає за двісті. Ще й капелюха дарує."
            $ pay(200)
            call awaken("charm")
        "Заплатити без торгу, щоб Каеде не ніяковіла":
            $ pay(300)
            merchant joy "Жодного слова! Оце люди! Оце я розумію!"
            $ bond("kaede")
    hide merchant
    hide flamira
    show kaede grateful at center behind toru
    with dissolve
    kaede grateful "Можна, я вдягну його в перший справжній похід? Шкода псувати таке гарне на ринку."
    "Вона складає згорток так обережно, наче він скляний. А біля збройової ятки раптом зупиняється."
    kaede thoughtful "Бойове віяло… Темний сплав. Я колись бачила, як із таким танцюють."
    toru confused "Воно ж залізне. Не заважке?"
    kaede smile "Трохи. Але коли я зміцнію, то впораюся. Обіцяю."
    me smile "Беремо! І в бою стане в пригоді, і в спеку. А поки що понесу я."
    $ pay(1200)
    play sound coins

    "Дорогою назад Каеде надовго завмирає біля вітрини пекарні. Булочки з кремом."
    show toru gloomy
    "Тору хмурніє: колись Ліза любила такі самі. Ти плескаєш його по плечу й купуєш цілий пакет."
    me joy "На всіх. І нехай хтось спробує сказати, що це не обід."
    toru smile "…Дякую, що помітив."
    $ bond("toru")
    show kaede joy
    "Ви сидите на лавці в затінку. І тут щось хрускає, наче всередині Тору тріснуло скло."
    window hide
    play sound snap
    with hpunch
    call screen alien_note(_("СКАРБНИЧКИ ПОВНІ"), [_("«Скарбничка магії» і «Скарбничка навичок» досягли межі."), _("Нагороду помножено: ×100 і ×10 («Ефективна прокачка»)."), _("Межу навичок пробито. Базові навички: рівень 50.")])
    toru scared "Знову… Навички стрибнули з десятого рівня на п’ятдесятий. Я вже не розумію, що зі мною коїться."
    me laugh "Вітаю, тепер ти офіційно стихійне лихо. Булочку?"
    mind shock "[hero], десятий рівень — стеля! Її не можна пробити! Хто зібрав йому цю Систему?!"
    jump evening


label evening:
    stop ambience fadeout 1.5
    play music evening_theme fadein 2.0
    scene bg inn room with Dissolve(1.0)
    show toru calm at right
    show kaede smile at center behind toru
    with dissolve
    "Увечері Каеде просить підрівняти їй чубчик: він весь час лізе в очі. Ножиці довіряють тобі, бо в Тору вони ламаються."
    me proud "Готово. На палець коротше, і світ одразу ширший."
    show kaede shock
    "І тут її лисячі вушка смикаються. Одне повертається до дверей, друге до вікна. Наче прокинулися."
    me joy "Ого, вони крутяться! Каеде, ти маєш вигляд здорової людини. Здорової лисички!"
    show toru love
    "Тору відвертається до вікна. Каже, що щось потрапило в око. В обидва."
    kaede joy "Коли я хворію, вони нічого не чують. Так довго було тихо… А тепер я чую, як унизу кухар хропе!"
    toru confused "Стривай. А чому в тебе й лисячі вуха, і людські?"
    kaede thoughtful "Кажуть, бог, який створив звіролюдів, дуже любив звірячі вушка. Але й людські пошкодував прибирати."
    mind angry "Гей! Це, між іншим, мій старший колега! Не обговорюйте чужий смак!"
    if owns("tea"):
        "Перед сном ти заварюєш їй чашку Чаю Елії. Просто так, на добраніч."
        $ bond("kaede")
    hide kaede with dissolve
    play music chase_theme fadein 2.0
    "Каеде засинає вперше без кашлю. Тору сідає підточити свій старий меч. Проводить бруском раз, другий…"
    play sound snap
    with hpunch
    show toru shock
    "Дзень. Лезо тріскає навпіл."
    toru sorrow "Він витримав дракона. А мене — ні."
    call quest_close(6)
    jump smithy


label smithy:
    play music stone_theme fadein 2.0
    scene bg market with turn("page")
    call quest_open(7)
    play sound hit
    with vpunch
    "Ранок починається з гуркоту. Збройова ятка на ринку втрачає дах, вивіску й половину стіни."
    show toru sad at right with dissolve
    show smith angry at left with dissolve
    smith rage "Він просто МАХНУВ! Моїм найважчим дворучником! Меч навпіл, ятка в сусідньому кварталі!"
    me shy "Скільки за ремонт? І за вивіску. І за… це була шафа?"
    $ pay(5000)
    toru gloomy "Він просив не підходити до ятки ближче, ніж на гарматний постріл."
    hide smith
    show kaede thoughtful at center behind toru with dissolve
    kaede thoughtful "Хазяїне… За пів дня дороги звідси є Білий Храм Священної Зброї. Священний меч не зламається."
    toru confused "Його ж можуть витягти лише герої."
    kaede smile "У вас вийде. І чомусь мені здається, що [hero] там теж щось знайде."

    play ambience wind fadein 2.0
    play music shore_theme fadein 2.0
    scene bg temple_gate with Dissolve(1.2)
    show toru calm at right
    show kaede confused at center behind toru
    if owns("oath"):
        show flamira thoughtful at left behind kaede
    with dissolve
    "Храм давно вріс у скелю. Білий мармур, плющ, а на дверях золоте сонце-годинник без стрілок. Ні варти, ні паломників, лише запечатані двері."
    if owns("oath"):
        flamira thoughtful "Мій дід дихав на ці двері тиждень. Навіть не нагрілися."
    "Тору чемно стукає. По каменю пробігає хвиля світла, і стулки самі роз’їжджаються."
    toru shock "Я… просто постукав."

    play sound name_glow
    scene bg temple_hall with turn("portal")
    show toru shock at right
    show kaede shock at center behind toru
    if owns("oath"):
        show flamira confused at left behind kaede
    with dissolve
    "Смолоскипи спалахують один за одним. Білий мармур, золоті колони, годинники без стрілок. Ти вже стояв тут босоніж."
    me shock "Еліє… це ж твоя зала!"
    mind scared "Н-ні! Моя нагорі! Це копія! Хтось із наших збудував її з пам’яті… і нічого мені не сказав!"
    "Замість трону тут п’єдестал, а в ньому — тонкий одноручний меч. Тору береться за руків’я і тягне з усієї сили."
    play sound name_glow
    with Fade(0.1, 0.2, 0.7, color="#fff4d6")
    play sound blade
    with vpunch
    "Спалах! Меч вискакує, як морквина з грядки. Воїн трьохсотого рівня з’їжджає сходами на спині."
    kaede scared "Хазяїне! Ви цілі?!"
    toru confused "Е-е… здається, так. І, схоже, він у мене в руці."
    play sound chime
    "Клинок витягується, ширшає й стає важким дворучником. Наступної миті навколо нього з’являються піхви."
    mind shock "[hero], стій! Стіна за п’єдесталом світиться. І відгукується на ТВОЮ ману!"
    if owns("detector"):
        "Детектор підсвічує тонку щілину в мармурі: таємна ніша. Пасток немає."

    menu:
        "Тору досі сидить на підлозі."
        "Оглянути сяйво за п’єдесталом":
            "Мармур прочиняється від дотику. Усередині амулет на ланцюжку й записка: «Для того, хто прийде не за адресою»."
            me shock "Це… про мене. Хтось знав, що богиня промахнеться?"
            mind scared "Я сама не знала, що промахнуся!"
            $ take("amulet")
            $ wear("amulet")
            call awaken("detector")
        "«Красива посадка!» Подати Тору руку":
            me laugh "Дев’ять із десяти. Бал зняли за вигук «ой»."
            "Ти робиш крок, послизаєшся на тій самій сходинці… і приземляєшся на рівні ноги просто перед ним. Навіть кланяєшся."
            toru laugh "Як ти це зробив?!"
            $ bond("toru")
            $ bond("kaede")
            call awaken("luck")
    if straw:
        "З твого коміра випадає соломинка. Остання, ще з бальсейського сіна. Ти цього не помічаєш."
    else:
        "Каеде поправляє згорток, і на сходи падає сухе стебельце лаванди. Ніхто цього не помічає."
    call quest_close(7)
    jump luntatta


label luntatta:
    stop ambience fadeout 2.0
    play music road_theme fadein 2.0
    scene bg luntatta with Dissolve(0.8)
    show toru smile at right
    show kaede joy at center behind toru
    if owns("oath"):
        show flamira gloomy at left behind kaede
    with dissolve
    "Найнятий екіпаж везе вас через ліси й перевали до Лунтатти, міста авантюристів."
    if owns("oath"):
        flamira gloomy "Дві доби в дерев’яній коробці. А могла б за годину донести вас у пазурах."
        me scared "Саме тому ми в коробці."
    else:
        kaede joy "Хазяїне, [hero], дивіться, вежі! Я чую їхні дзвони звідси!"

    play ambience crowd fadein 2.0
    play music guild_theme fadein 2.0
    scene bg guild with turn("portal")
    call quest_open(8)
    show toru calm at right
    show kaede scared at center behind toru
    with dissolve
    "Гільдія гуде: найманці, кухлі, суперечки про те, чий шрам старіший. Каеде ховається за Тору, лише вушка видно."
    show mirel smile at left behind kaede with dissolve
    mia "Вітаю в Гільдії Лунтатти! Я Мірель, для друзів — Мія. Ви або дуже сильні, або дуже загубилися."
    me shy "Чесно? І те, й інше."
    mia laugh "Мені подобається! Анкети сюди, внесок туди. «Особливі прикмети» можна не заповнювати, я й так бачу."
    $ pay(400)
    play sound coins
    show toru thoughtful
    "Тору довго дивиться на графу «Рівень» і пише: «Достатній»."
    if owns("oath"):
        "Фламіра в графі «Раса» малює маленький вогник. У графі «Вік» — ще один, злий."
    if owns("hidden"):
        "Прихований Профіль працює: у твоїй картці вже стоїть «Селянин, рівень 5, любить ріпу». Мія підіймає брову."
    kaede confused "А я… теж можу? Навіть якщо поки що лише ношу трави?"
    mia love "Учениця загону. З правом на казенне какао. Підпис отут, сонечко."
    $ bond("mia")
    show kaede joy
    mia smile "Готово: загін, ранг D. До речі, у місті щойно відкрилося недосліджене підземелля. Монстри злющі, та я б поставила на вас."

    menu:
        "Мія киває на дошку: три дрібні доручення вже місяць ніхто не бере."
        "Узяти всі три":
            mia joy "Усі три?! Я зараз розплачуся просто на бланки!"
            $ bond("mia")
            call errands
        "Спершу виспатися: завтра підземелля":
            mia smile "Мудро. Герої, які не сплять, потім сплять у мене на лавці."
    call quest_close(8)
    jump meanwhile


label errands:
    hide mirel
    hide kaede
    with dissolve
    "Доручення перше: зняти кота з вежі. Кіт триста разів казав, що йому там добре."
    if owns("dash"):
        "Блискавичний Ривок — і кіт у тебе на руках раніше, ніж устиг образитися."
    elif owns("language"):
        "Ти кажеш котові дві фрази його мовою. Він спускається сам і довго тисне тобі руку."
    else:
        "Тору просто підіймає вежу разом із котом і нахиляє."
    "Доручення друге: віднести листа чарівникові. Він живе в криниці й дуже просить не кричати вниз «агов»."
    "Доручення третє написане вугіллям: «ШУКАЮ ВІДРО. СТАРЕ ТИСНЕ. Б.»"
    show goblin joy at short with dissolve
    if goblin_way == "talk":
        goblin joy "Добрий з травою! Мелка вже не кхе-кхе! Мелка тепер кусається!"
    elif goblin_way == "knock":
        goblin scared "Гик! Той, що робить бо-о-ом! Буба буде чемний! Буба платить!"
    else:
        goblin joy "Добрий, що любить відро! Допоможи вибрати! Буба довіряє смаку!"
    "Нове відро сідає ідеально. Буба дивиться у вітрину, повертається боком і схлипує від щастя."
    hide goblin with moveoutleft
    $ coins += 90
    call awaken("double")
    return


# Тим часом у «Білих іклів».
label meanwhile:
    $ hud_on = False
    window hide
    stop ambience fadeout 1.0
    play music villain_theme fadein 1.5
    scene bg mansion with turn("clock")
    "Тим часом. Найдорожча кімната найдорожчого готелю під Лівіо."
    show lisa love at right
    show nei smile at left
    show sein smug at center
    with dissolve
    "Ліза, Ней і Соара усміхаються. Однаково. І однаково дивляться крізь Сейна, наче крізь вікно."
    sein smug "(Зручна річ — «Демонічне око зваблення». Раніше ці троє дослухалися до Тору. А тепер вірять кожному моєму слову.)"
    sein laugh "Уб’ю дракона, заберу Священний меч, і вся країна буде біля моїх ніг!"
    play sound door
    hide nei
    show guard scared at left behind sein
    with dissolve
    if owns("oath"):
        guard "Пане Герою! Радість! Дракона більше немає! Кажуть, він… пішов снідати з якимось хлопцем. Ввічливо зачинив за собою гори."
    else:
        guard "Пане Герою! Радість! Дракона вже здолали! Кажуть, удвох і за пів хвилини!"
    play sound snap
    show sein shock
    "Келих у руці Сейна тріскає."
    sein rage "ЩО?! Хто посмів украсти мій дебют?! Байдуже! Герой доводить себе мечем! До храму, негайно!"

    scene bg temple_hall with turn("portal")
    show lisa scared at right
    show soara shock at left
    show sein smug at center
    with dissolve
    sein smug "Відійдіть. Зараз ви побачите історію."
    show sein shock
    if straw:
        "П’єдестал порожній. На сходинці лежить соломинка."
        sein rage "Соломинка… Точнісінько таку мені дав той… той… ВОЛОЦЮГА З СІНА?!"
    else:
        "П’єдестал порожній. На сходинці лежить чиясь лаванда."
        sein rage "Ні… НІ! ХТО ЗАБРАВ МІЙ МЕЧ?! Усе йде шкереберть від того дня, як ми вигнали Тору!"
    lisa confused "Тору… Дивно. Чому мені раптом стало сумно?"
    play sound chime
    show sein angry
    "Очі Сейна спалахують лиловим. Сум зникає з обличчя Лізи, наче його витерли ганчіркою."
    show lisa indifferent
    sein angry "Їдемо в Лунтатту. Там відкрилося підземелля. Я зачищу його першим і знайду того, хто краде мою славу!"
    hide lisa
    hide soara
    hide sein
    with moveoutright
    "Він іще не знає, що в Лунтатті на нього вже чекають. Щоправда, поки що сплять."
    jump chapter_one_end


label chapter_one_end:
    $ quick_menu = False
    window hide
    stop music fadeout 3.0
    call screen chapter_card(_("Кінець розділу 1"))
    jump chapter_two
