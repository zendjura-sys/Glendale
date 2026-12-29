# Файл зроблено з story/05-chapter3.txt. Правки — лише там.

# Розділ 3 за сценарієм власника, припасований до нашої історії.
# Маріанні 20, Урарі 25: романтика можлива лише з дорослими. Каеде 16 — сестричка загону.
# Нитка сюжету: демони копають під Ейнарком той самий «другий ключ», про який написало Ядро.

define marianna = Character(_("Маріанна"), image="marianna", color="#ffc2d6")
define urara = Character(_("Урара"), image="urara", color="#c3b2ff")
define sebas = Character(_("Себас"), image="sebas", color="#d5d8e0")
define roan = Character(_("Граф Роан"), image="roan", color="#b8d8b0")
define bandit = Character(_("Отаман розбійників"), image="bandit", color="#d9b48a")
define bomber = Character(_("Напівдемон-підривник"), image="demon", color="#ff9ab0")
default party = _("Блукаюча бригада")
default garland = False  # гірлянду з містян підняли з першого разу


label chapter_three:
    $ hud_on = False
    play music road_theme fadein 2.0
    call chapter(_("Розділ 3"), _("Графський матрац і покоївка S-рангу"), "bg mountain_road", "page")
    $ hud_on = True
    $ quick_menu = True
    $ health = MAX_HEALTH
    call quest_open(13)
    play ambience wind fadein 2.0
    show toru calm at right
    show kaede joy at center behind toru
    if owns("oath"):
        show flamira smile at left behind kaede
    with dissolve
    "Гори, сосни, сонце. Персні Маскування показують усім, що ви скромний загін тридцятого рівня. Каеде тренується чхати й не зносити дерев."
    toru thoughtful "Мія писала в картці «загін» і лишила порожній рядок. Нам потрібна назва."
    menu:
        "Усі дивляться на тебе. Навіть сосна."
        "«Блукаюча бригада»":
            $ party = _("Блукаюча бригада")
            toru smile "Чесно. Ми справді постійно не там, де треба."
        "«Випадкові чітери»":
            $ party = _("Випадкові чітери")
            mind laugh "ТАК! Бери цю! Я намалюю герб: дві руки й табличка «воно саме»!"
            toru confused "Я не знаю, що таке «чітери». Але звучить так, ніби за нами прийдуть."
        "Придумати свою":
            $ party = clean_name(renpy.input(_("Назва загону"), length=16)) or party
            kaede joy "«[party!t]»! Гарно! Я вишию це на хвості! Тобто на пальті!"

    play sound horn
    show kaede shock
    play music danger fadein 0.6
    "Лисячі вушка повертаються до повороту. «Там кричать! І ще хтось дуже спокійно зітхає»…"
    hide flamira
    hide kaede
    show bandit angry at left
    with dissolve
    "За поворотом біла карета без коней. Довкола десяток розбійників. Отаман вимахує кривим мечем."
    bandit angry "Гаманці, коштовності й бутерброди! Саме в такому порядку!"
    me angry "Бутерброди пакувала Мія. Оце ти даремно."
    play sound swing
    with hpunch
    show toru angry
    show bandit shock
    "Тору робить крок. Восьмеро розбійників чомусь уже висять на соснах за коміри. Акуратно, за зростом."
    show bandit scared
    bandit scared "Відступаємо! Я відступаю! Ви висіть!"
    window hide
    $ tries = 0
    label .catch:
        call screen grab(1.0 + 0.3 * tries + 0.3 * owns("dash"), 0.09 + 0.05 * tries, "images/item/sword.png", _("Він тікає до лісу! Перехопи в золотому полі!"), _("Ривок!"))
        if not _return and tries < 2:
            $ tries += 1
            play sound wood
            "Ти обіймаєш сосну. Сосна проти."
            jump .catch
    play sound swing
    with vpunch
    "Мить — і ти вже стоїш перед ним, спершись на його ж меч."
    call awaken("dash")
    show bandit cry
    bandit cry "Я взагалі кондитер! Мене змусила оренда!"
    if owns("language") or owns("charm"):
        me smile "В Ейнарку, кажуть, повно крамниць із солодощами. Іди працювати. Меч лиши."
    hide bandit with moveoutleft

    play sound door
    play music friends_theme fadein 2.0
    show marianna joy at left with dissolve
    marianna joy "Це було ДИВОВИЖНО! Ви з’явилися, як у книжці! Тільки в книжці ніхто не обіймав сосну!"
    "Із карети вистрибує дівчина в рожевій сукні. За нею нечутно, як тінь, виходить покоївка в чорному."
    hide toru
    show urara thoughtful at center behind marianna
    with dissolve
    urara indifferent "Панно Маріанно. Ви обіцяли сидіти під лавкою."
    marianna shy "Я сиділа! Одним оком."
    "Ти помічаєш: у колесах, у дверцятах і в капелюсі отамана, що лежить на дорозі, стирчать тонкі срібні голки. Не менше сотні."
    me shock "Вони б до карети й не дійшли, так?"
    urara smile "Мене звати Урара. Я подаю чай. І прибираю."
    mind scared "Це колишній S-ранг! «Прибираю»! Не став при ній чашку повз блюдце!"
    marianna smile "Я Маріанна Роан. Мій тато — граф Ейнарка. Ви їдете до нас. Це не запитання!"
    $ bond("marianna")
    call quest_close(13)
    jump mattress


label mattress:
    stop ambience fadeout 2.0
    play music einark_theme fadein 2.0
    scene bg roan_house with turn("page")
    call quest_open(14)
    show sebas smile at left
    show toru confused at right
    with dissolve
    "Особняк графа. Троянди пострижені під лінійку. Дворецький, здається, теж."
    sebas smile "Себас, до ваших послуг. Обід о другій. Капці — за розміром душі."
    scene bg guest_room with Dissolve(0.8)
    show kaede shock at center
    show toru confused at right behind kaede
    with dissolve
    "У гостьовій кімнаті стоїть ліжко. Воно займає половину кімнати й частину майбутнього."
    kaede joy "Хазяїне! Воно пружинить! Можна?! Один раз?!"
    toru calm "Один раз."
    play sound swing
    show kaede laugh at floating(0.5, 0.3)
    show sebas proud at left behind kaede with dissolve
    "Каеде стрибає. Хвіст розкривається, як парашут, і вона дуже повільно спускається. Себас мовчки ставить їй оцінку: дев’ять."
    hide sebas with dissolve
    menu:
        "Тору дивиться на ліжко. Він ніколи не стрибав на ліжку."
        "«Твоя черга, триста рівнів»":
            show toru scared
            play sound wood
            with vpunch
            "Тору обережно підстрибує. Ліжко проходить крізь підлогу. З кухні знизу чемно: «Обід уже летить?»"
            $ pay(20000)
            toru sorrow "Я обережно. Я ДУЖЕ обережно."
            $ bond("toru", 10)
        "Стрибнути самому, поки Себас не бачить":
            play sound swing
            "Ти стрибаєш, відчуваєш себе хмаринкою і в польоті зустрічаєш погляд Урари в дверях. Вона стоїть там уже хвилину."
            show urara smile at left with dissolve
            urara smile "Панна Маріанна стрибає вище."
            $ bond("urara")

    play ambience crowd fadein 2.0
    scene bg einark with turn("page")
    show marianna joy at left
    show urara indifferent at center behind marianna
    show kaede joy at right
    with dissolve
    marianna joy "Ейнарк! Половині каменів тут три тисячі років, а другій половині соромно!"
    "Зі старих стін на вас дивляться кам’яні обличчя. «Місто, де камінь має обличчя». Ви переглядаєтеся з Каеде."
    marianna gloomy "Мені можна гуляти до фонтана. За фонтаном починається «небезпечно». Мені двадцять, а я жодного разу не була ЗА фонтаном."
    menu:
        "Крамниця солодощів. За прилавком — знайома пов’язка на оці. Кондитер робить вигляд, що ви незнайомі."
        "Купити всім. І Урарі теж":
            $ pay(300)
            play sound coins
            show marianna love
            show urara shock
            "Смугаста цукерка в чорній рукавичці. Урара дивиться на неї так, наче це виклик на дуель."
            urara shy "Я на службі. Служба солодкого не їсть."
            me smile "То віддай її тій, хто не на службі. Після шостої."
            "Цукерка зникає. Ніхто не бачив як. Кінчики вух в Урари рожеві."
            $ bond("urara", 10)
            $ bond("marianna")
            if not owns("magnet"):
                call awaken("magnet")
            else:
                call awaken("charm")
        "Розпитати Маріанну про статую на площі":
            show marianna love
            marianna love "Це татів прадід. Він не переміг жодного чудовиська. Він просто щоночі ставив на мур ліхтар, щоб подорожні не губилися."
            me thoughtful "То він найкращий герой, про якого я тут чув."
            "Маріанна довго мовчить. Потім тихо каже: «Ти перший, хто не засміявся»."
            $ bond("marianna", 12)
    call quest_close(14)
    jump collapse


label collapse:
    stop music fadeout 0.8
    play sound roar
    with vpunch
    play music danger fadein 0.5
    show marianna shock
    "Бруківка здригається. Статуя графського прадіда хитається, ніби щось згадала."
    play sound wood
    with vpunch
    scene bg einark_pit with Fade(0.1, 0.2, 0.6, color="#d8c8b0")
    show urara shock at center
    show kaede scared at right
    show marianna scared at left
    with dissolve
    "Площа провалюється. З ями вистрілюють довгі бірюзові щупальця: хапають ліхтар, вивіску, трьох торговців… і Маріанну."
    marianna scared "Я ЗА ФОНТАНОМ! Не так я це уявля-а-а!.."
    hide marianna with moveoutbottom
    show urara rage
    "Дванадцять голок летять у темряву. Щупальце відпускає вивіску. Але не Маріанну."
    urara scared "Я… запізнилася. На пів секунди. Я ніколи не запізнююся."
    me angry "Тоді надолужимо. Каеде, вітер униз. Урара, показуй, куди тягне слиз."
    call quest_open(15)

    stop ambience fadeout 1.0
    play music dungeon_theme fadein 1.0
    scene bg ruins with turn("flame")
    show urara gloomy at left
    show toru angry at right
    with dissolve
    "Під містом друге місто. Білі колони, блакитні лінії, статуї без облич. І широкий слизький слід."
    urara sad "Три роки тому я була авантюристкою S-рангу. На останньому завданні я теж прийшла на пів секунди пізніше. Відтоді я ношу фартух."
    me thoughtful "Сьогодні нас четверо. На кожного по одній восьмій секунди. Впораємось."
    show urara smile
    play sound snap
    with vpunch
    show urara shock
    "Стеля тріскає. Просто над Урарою. Вона дивиться на слід і не бачить."
    menu:
        "Пів секунди."
        "Закрити її собою":
            play sound hit
            with hpunch
            show toru rage
            "Ти стаєш над нею. Каміння не долітає: над тобою вже стоїть Тору. Ви навіть не домовлялися."
            urara shy "Ви… могли не встигнути."
            me smile "Міг. Але ти б тоді не дізналася, що встигати можна й гуртом."
            $ bond("urara", 12)
            $ bond("toru")
            call awaken("sync")
        "Крикнути «Ліворуч!» і довіритися їй":
            play sound swing
            "Чорна блискавка. Урара вже за колоною, а в кожному уламку стирчить по голці. Вона дивиться на свої руки."
            urara smile "Встигла."
            $ bond("urara", 8)
            call awaken("sync")

    play sound horn
    scene bg ruins_bridge with Dissolve(0.8)
    show kaede thoughtful at center
    show toru angry at right
    show demon_soldier calm at beast(0.3, 0.52) behind kaede
    show demon_soldier smug as captain at beast(0.12, 0.62)
    with dissolve
    "Міст через підземний канал. На мості два десятки демонів у чорних обладунках. У бойовому порядку й дуже нудьгують."
    if owns("oath"):
        "Згори долинає задоволений голос Фламіри: вона лишилася ловити щупальця, які лізуть у пекарні."
    kaede rage "Не чіпайте нашу Маріанну! Вона обіцяла показати мені бібліотеку!"
    play sound name_glow
    with Fade(0.1, 0.2, 0.7, color="#cfe8ff")
    show demon_soldier scared
    show demon_soldier scared as captain
    "Віяло розкривається. Канал встає дибки й замерзає двома стінами. Демони замерзають разом із ним, по пояс. Дехто навіть зручно сперся."
    hide demon_soldier
    hide captain
    show urara smile at left
    show kaede scared
    with dissolve
    kaede scared "Ой. Вибачте. Я хотіла просто підлогу зробити слизькою."
    toru calm "Слизька підлога. Наше все."
    $ bond("kaede")
    call quest_close(15)
    jump bomber_hall


label bomber_hall:
    call quest_open(16)
    play music villain_theme fadein 1.0
    scene bg demon_hall with turn("flame")
    show demon smug at center
    with dissolve
    "Чорні прапори. Бочки. На стінах плани з написом «ГЕНІАЛЬНО». За спиною офіцера булькає гора бірюзового желе. З неї визирають містяни й дуже сердита Маріанна."
    show marianna angry at left behind demon with dissolve
    marianna angry "Він уже годину розповідає про себе! Рятуйте не мене, рятуйте мої вуха!"
    bomber smug "Тремтіть! Перед вами командир саперів Армії Короля Демонів! Рівень… СІМДЕСЯТ!"
    "Пауза. Він чекає. Тору ввічливо киває. Каеде тихенько плескає, щоб він не образився."
    bomber smug "Я довго йшов до цієї величі. Усе почалося в дитинстві, коли моя перша бомба…"
    menu:
        "Промова на дванадцяти аркушах. Він гортає перший."
        "Урвати його: «Сімдесят? Серйозно?»":
            me proud "Вибач, що перебиваю. У нас тут дехто носить триста й соромиться казати."
            play sound blade
            with hpunch
            show demon shock
            "Удар! Дванадцять аркушів розлітаються по залі. Підривник ловить свою промову, а не меч."
            call awaken("blade")
        "Послухати й тихенько розпитати, хто його начальник":
            me thoughtful "А ваш начальник це цінує? Мабуть, у відпустку вас не пускає?"
            show demon sad
            bomber sad "Жодного разу. «Копай, — каже, — шукай другий ключ». А хто похвалить? Шостий Генерал навіть імені мого не пам’ятає."
            "Половину слів він каже демонською. Ти раптом розумієш, що розумієш."
            call awaken("language")
            bomber angry "…Стривай. Ти мене ДОПИТУЄШ?!"
    show demon rage
    bomber rage "Досить! Желе! Руки вгору! УСІ!"
    label .fight:
        scene bg demon_hall
        play music boss_theme fadein 0.6
        call battle("kraken", ["toru angry", "urara angry"], "again_kraken")
    play music danger fadein 0.6
    scene bg demon_hall
    show demon scared at center
    show marianna joy at left behind demon
    show toru calm at right
    with dissolve
    "Желе розтікається калюжею й дивиться знизу сумними очима. Містяни сідають рядочком на бочки. Не ті бочки."
    bomber rage "Ха! Це міни! Моя найкраща серія! Прощавайте, я йду в історію!"
    menu:
        "Ґніт шипить. Маріанна стоїть найближче."
        "Стати перед Маріанною":
            play sound fire
            with Fade(0.1, 0.2, 0.7, color="#ffd0a0")
            with vpunch
            "Спалах летить просто в тебе… і раптом передумує."
            call awaken("shield")
            play sound hit
            show demon sad
            "Вибух чемно повертається до власника. Мундир у диму, роги в сажі, а промова — у конфеті."
            show marianna love
            marianna love "Ти став переді мною. Навіть не подумав."
            me shy "Думати я збирався одразу після."
            $ bond("marianna", 12)
        "Гукнути Тору: «Лови!»":
            show toru thoughtful
            "Тору згрібає всі бочки в оберемок, наче дрова, і накриває собою."
            play sound fire
            with vpunch
            "Пшик. Із-під Тору виходить кілечко диму."
            toru confused "Лоскотно."
            show demon sad
            bomber sad "Моя найкраща серія…"
            $ bond("toru", 10)
            $ bond("marianna")
            call awaken("shield")
    play sound wood
    with hpunch
    hide demon with moveoutbottom
    show urara smile at center behind marianna with dissolve
    "Урара зв’язує його фартушною стрічкою. Бантиком. Міцнішого вузла в королівстві немає."
    marianna thoughtful "А як ми піднімемо звідси вісімнадцять людей? Драбини немає."
    show toru smile
    toru smile "Є мотузка. Зробимо гірлянду."
    window hide
    call screen grab(1.5, 0.14, "images/item/bag.png", _("Раз, два… Смикай, коли гірлянда буде в золотому полі!"), _("Тягни!"))
    $ garland = _return
    play sound swing
    scene bg einark_pit with Fade(0.1, 0.2, 0.6, color="#ffffff")
    show toru smile at right
    show marianna laugh at left
    show urara tired at center behind marianna
    with dissolve
    if garland:
        "Із ями вилітає гірлянда з вісімнадцяти містян і рівненько сідає на лавки. Площа плескає."
    else:
        "Із ями вилітає гірлянда з вісімнадцяти містян, робить коло над ратушею й сідає з другого разу. Площа плескає ще гучніше."
    mind laugh "Я мільйон років на цій роботі й уперше бачу, щоб людей рятували ОПТОМ!"
    jump feast


label again_kraken:
    scene bg hall with turn("flame")
    show elia sorry with dissolve
    elia sorry "Тебе поклало ЖЕЛЕ. Я напишу в журналі «героїчно послизнувся», добре?"
    elia angry "Коли воно піднімає ВСІ щупальця — збивай навичкою або стрибай убік! Перемотую!"
    scene bg demon_hall with turn("portal")
    return


label feast:
    stop music fadeout 1.0
    play music feast_theme fadein 2.0
    scene bg dining with turn("clock")
    show roan sorry at left
    show marianna smile at center behind roan
    show toru confused at right
    with dissolve
    roan sorry "Ви повернули мені доньку й вісімнадцять платників податків. Просіть що завгодно."
    toru confused "Можна… хліба? Він дуже смачний."
    show roan joy
    roan joy "І п’ятсот тисяч монет до хліба! Себасе, масла!"
    play sound coins
    show marianna proud
    marianna proud "Тату, я сьогодні була ЗА фонтаном! І ПІД ним!"
    show roan tired
    "Граф закриває обличчя долонею. З-під долоні видно усмішку."
    roan smile "Під містом прокинулися старі механізми. Мої люди бояться. Я прошу вас спуститися глибше. Але спершу — десерт."
    call quest_close(16)
    call evening_guests
    stop music fadeout 3.0
    window hide
    $ hud_on = False
    $ quick_menu = False
    call screen chapter_card(_("Кінець розділу 3"))
    jump chapter_four


# Вечір в особняку: до кого підеш. Глибша сцена — від 46 довіри.
label evening_guests:
    play music evening_theme fadein 2.0
    scene bg roan_house with Dissolve(1.0)
    menu:
        "Вечір пахне трояндами. Особняк затихає. Куди підеш?"
        "На балкон, де світиться рожева стрічка":
            show marianna thoughtful with dissolve
            marianna thoughtful "Звідси видно дорогу до столиці. Я щовечора вибираю на ній місце, куди б дійшла."
            me smile "І куди дійшла сьогодні?"
            show marianna shy
            marianna shy "До того дуба. Але сьогодні я йшла не сама."
            $ bond("marianna", 12)
            if near("marianna"):
                show marianna love
                "Вона знімає з кінчика стрічки нитку й зав’язує тобі на зап’ясті. «Це щоб не загубився. Прадід ставив ліхтар, а я — отак»."
                $ bond("marianna")
        "На кухню: там хтось не спить і гострить голки":
            show urara shock with dissolve
            "Урара стоїть перед мідною каструлею й тренує усмішку. У відбитку вийшло чотири з десяти. На столі папірець від смугастої цукерки."
            urara shy "Панна Маріанна каже, що я лякаю гостей. Ви цього не бачили."
            me laugh "Думай не про усмішку. Думай про обличчя отамана за прилавком."
            show urara laugh
            "Урара пирскає в рукавичку. Каструля чесно показує десять із десяти."
            $ bond("urara", 12)
            if near("urara"):
                show urara love
                urara love "Сьогодні ви стояли між мною й камінням. Я не звикла, щоб між мною й камінням хтось стояв. Це… незручно. Не припиняйте."
                $ bond("urara")
        "На дах, звідки тягне димком" if owns("oath"):
            show flamira joy with dissolve
            flamira joy "Я спіймала сорок два щупальця й один кренделик! Кренделик здався сам!"
            show flamira thoughtful
            flamira thoughtful "Ці люди махали мені. Не тікали. Махали. Я не знала, що робити, і теж помахала. Хвостом. Вибач за дах."
            $ bond("flamira", 12)
            if near("flamira"):
                show flamira love
                "Вона простягає тобі пів кренделика. Для дракона це більше, ніж половина скарбу."
                $ bond("flamira")
        "Лишитися з Тору й поганими жартами":
            show toru thoughtful with dissolve
            toru thoughtful "Нас сьогодні запросили за стіл. Не поставили біля дверей. Я два рази перевірив."
            me smile "Звикай. Далі буде гірше: торт, свічки й танці."
            show toru laugh
            toru laugh "Тільки не танці. Підлога не винна."
            $ bond("toru", 12)
        "Просто лягти на траву й поговорити з Елією":
            mind thoughtful "Знаєш, я ніколи не бачила троянд знизу. Лише згори. Згори вони як крапки."
            "Ти довго дивишся на одну троянду й розповідаєш їй усе: колір, краплю, жука з важливим обличчям."
            mind love "Жука запиши обов’язково. …Дякую, [hero]. Я тепер теж там трошки була."
            $ bond("elia", 12)
    return
