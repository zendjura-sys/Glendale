# Файл зроблено з story/04-chapter2.txt. Правки — лише там.

# Розділ 2 за сценарієм власника, припасований до нашої історії.
# Каеде 16: сила зробила її здоровою, а не старшою. Смішне — величезний хвіст. Лише дружба, жодної романтики.
# Фламіра з нами, лише якщо є owns("oath"): кожна її репліка — під цією умовою.
# Ниті сюжету: хтось скопіював залу Елії (розділ 1) → у Ядрі та сама рука й напис «Для того, хто прийде не за адресою».

define tailor = Character(_("Кравчиня"), image="tailor", color="#f0c4a4")
define core = Character(_("Ядро"), color="#9fd8ff", what_italic=True)
default modest = False   # перед Мією прикинулися скромними
default soup = ""        # хто варив суп на привалі: me, toru


label chapter_two:
    $ hud_on = False
    $ travel = False
    play music dungeon_theme fadein 2.0
    call chapter(_("Розділ 2"), _("Діра на дев’ятнадцять поверхів"), "bg dungeon_upper", "portal")
    $ hud_on = True
    $ quick_menu = True
    $ health = MAX_HEALTH
    call quest_open(9)
    "Підземелля Лунтатти знайшли місяць тому. Мапи немає, квитки є: два мідяки з людини, діти й чарівники в капелюхах — безплатно."
    show toru calm at right
    show kaede scared at center behind toru
    if owns("oath"):
        show flamira thoughtful at left behind kaede
    with dissolve
    kaede scared "Тут так темно… І пахне мокрим каменем. І сиром. Чому сиром?"
    toru calm "Тримайся за мною. Поріжеш когось — скажеш. Тебе поріжуть — я скажу їм."
    if owns("oath"):
        flamira smug "Затишно. Мій двоюрідний дядько тримав таке підземелля під комору."
    play sound growl
    with hpunch
    show kaede shock
    "Із темряви світяться три пари очей. Тепер зрозуміло, хто з’їв сир."
    me smile "Каеде, це твоя перша розвідка. Дуй вітром, ми прикриємо."
    label .rats:
        hide toru
        hide kaede
        hide flamira
        play music battle_theme fadein 0.6
        call battle("rats", ["toru angry", "kaede angry"], "again_dungeon")
    play music dungeon_theme fadein 2.0
    show toru calm at right
    show kaede joy at center behind toru
    with dissolve
    kaede joy "Я влучила! Хазяїне, [hero], ви бачили? Він аж перекинувся!"
    play sound name_glow
    show kaede shock
    "Навколо Каеде спалахує світло. Потім іще раз. І ще. Схоже на новорічну ялинку, яку заїло."
    kaede shock "Рівень вісім… Дванадцять… П’ятнадцять?! За трьох щурів?!"
    window hide
    play sound snap
    with hpunch
    call screen alien_note(_("ПРИХОВАНА НАВИЧКА"), [_("«Множник досвіду»: рівень 50."), _("Діє на всіх, хто йде поруч."), _("Чому ви не читаєте сповіщень? Це дев’яте.")])
    show toru confused
    toru confused "Воно було вимкнене. Тобто… воно було в самому низу списку. Я думав, там реклама."
    mind shock "П’ятдесят?! У МОЇЙ Системі такого немає! Я хочу цю Систему!"
    mind thoughtful "…Стривай. Хто взагалі має право так щедро роздавати? На це потрібен підпис. З самого верху."
    "До третього поверху Каеде сягає двадцять п’ятого рівня. Кашлю немає зовсім. Щури тепер просто поступаються дорогою."
    $ bond("kaede")

    play music guild_theme fadein 2.0
    play ambience crowd fadein 2.0
    scene bg guild with turn("page")
    show toru calm at right
    show mirel smile at left behind toru
    with dissolve
    "Увечері Мія дивиться на ваш мішок. Мішок не проходить у двері."
    mia confused "Це… все з перших трьох поверхів? За пів дня? Утрьох?"
    menu:
        "Тору дивиться на стелю. Каеде дивиться на Тору. Відповідати доведеться тобі."
        "«Воно вже там лежало». Прикинутися новачками":
            $ modest = True
            me shy "Щури… послизнулися. Усі сто. Ми самі здивувалися."
            toru confused "Там дуже слизька підлога."
            show mirel laugh
            mia laugh "Так і запишу: «слизька підлога». Не хвилюйтеся, я вмію не бачити."
            $ bond("mia")
            call awaken("hidden")
        "Чесно здати всю гору трофеїв":
            play sound coins
            show mirel shock
            mia shock "Одна, дві… сорок… Так. Мені потрібна драбина. І другий рахівник."
            "До ночі половина гільдії знає про загін, який приніс щурів більше, ніж їх було."
            $ coins += 150
            mia love "Премія від закладу. І… бережіть себе там, добре? Я щойно вивчила, як пишеться твоє ім’я, [hero]."
            $ bond("mia", 8)
    call quest_close(9)
    jump big_tail


# Поразка: богиня перемотує бій.
label again_dungeon:
    scene bg hall with turn("flame")
    show elia cry with dissolve
    elia cry "Знову?! У мене скінчилося місце в журналі «Не загинув, просто спіткнувся»!"
    elia proud "Перемотую! І цього разу дивися на того, хто присідає!"
    scene bg dungeon_upper with turn("portal")
    return


label big_tail:
    stop ambience fadeout 1.0
    play music shore_theme fadein 2.0
    scene bg inn room with turn("clock")
    call quest_open(10)
    play sound wood
    with vpunch
    "П’ята сорок ранку. Щось важке й м’яке падає з ліжка за стіною."
    kaede shock "ХАЗЯЇНЕ! [hero]! Воно… воно ВИРОСЛО!"
    show toru shock at right with dissolve
    "Тору виносить двері. Разом зі стіною. Ти вбігаєш слідом, тримаючи подушку, наче щит."
    show kaede scared at center behind toru with dissolve
    "Каеде сидить на підлозі, загорнута у власний хвіст. Хвіст завбільшки з диван. Дивана в кімнаті, до речі, більше не видно."
    me shock "Це… усе один хвіст?"
    kaede sad "Один! Він не пролазить у двері! І я чхнула, а він побіг!"
    window hide
    play sound snap
    call screen alien_note(_("ТІЛО НАДОЛУЖУЄ"), [_("Лисиця хворіла, тому хвіст не ріс десять років."), _("Борг повернуто за одну ніч. З відсотками."), _("Здоров’я: чудове. Апетит: обережно.")])
    show toru love
    toru love "Ти здорова. Зовсім. Зовсім-зовсім."
    show kaede confused
    kaede confused "Хазяїне, ви плачете?"
    toru gloomy "Це пил. Я щойно стіну зніс."
    if owns("oath"):
        show flamira laugh at left behind kaede with dissolve
        flamira laugh "Вітаю, сестричко! Перший великий хвіст! У нас на честь цього палять ліс."
        me scared "Ми обійдемося тортом."
    "У старої накидки немає місця для такого хвоста, а ще на ньому тепер висить фіранка, ковдра й одна подушка. Потрібна майстриня. Негайно."

    play sound door
    scene bg atelier with turn("page")
    show tailor tired at left
    show toru sorrow at right
    with dissolve
    tailor angry "Шоста. Ранку. Хто помер?"
    toru sorrow "Ніхто. Поки що. Вибачте. Дуже вибачте."
    menu:
        "Ножиці в руках кравчині клацають дуже виразно."
        "Похвалити роботу: такий шов на вивісці бачиш уперше":
            me proud "Я йшов повз і подумав: якщо хтось у місті здатен одягти таку красу, то це рука, яка вишила ВИВІСКУ."
            show tailor love
            tailor love "Двадцять років! Двадцять років ніхто не помічав, що вона ВИШИТА! Заходьте. Чаю?"
            call awaken("charm")
            $ pay(9000)
        "Просто заплатити подвійну ціну":
            $ pay(18000)
            play sound coins
            show tailor shock
            tailor shock "За такі гроші я прокинулася. Де ваш хвіст?"
            toru calm "На вулиці. Решта хвоста ще йде."
    show tailor proud
    "Ширма, шпильки, крейда. Кравчиня бурчить, що такий виріз для хвоста шила лише раз, і то для намету."
    tailor proud "Червоне! Генеральське!"
    "Каеде ввічливо хитає головою. Хвіст хитає теж, але рішучіше."
    show tailor love
    $ travel = True
    show kaede joy at center behind toru with dissolve
    kaede joy "Лілове пальто! З кишенями! І хвіст дихає! Дякую!"
    show toru smile
    "Каеде крутиться перед дзеркалом. Хвіст трохи відстає й збиває два манекени."
    me laugh "Тепер у нас у загоні є власний диван. Пухнастий і з характером."
    kaede smile "Я не диван… Але якщо комусь холодно, можна притулитися спиною. Хазяїнові й тобі — безплатно."
    $ bond("kaede")
    call quest_close(10)
    jump deeper


label deeper:
    play music dungeon_theme fadein 2.0
    scene bg dungeon_upper with turn("flame")
    call quest_open(11)
    show toru calm at right
    show kaede angry at center behind toru
    if owns("oath"):
        show flamira smug at left behind kaede
    with dissolve
    show wolfrider rage at beast(0.2, 0.6)
    with dissolve
    "Десятий поверх. Назустріч вилітає десяток гоблінів верхи на вовках: списи, каструлі на головах, бойовий клич."
    play sound horn
    show kaede rage
    show wolfrider scared
    "Каеде розкриває віяло. Один помах — і десяток гоблінів летить назад тією самою дорогою, але вже без вовків."
    play sound swing
    with hpunch
    hide wolfrider with moveoutleft
    show kaede smile
    "Вовки обнюхують хвіст, радяться й сідають поруч. Чекають, коли їх почухають."
    if goblin_way:
        me confused "Перепрошую, а ви Бубу не знаєте? З відром?"
        "З темряви тремтливо: «Буба КАЗАВ не лізти до того, хто любить відра! Чому ми не слухали Бубу?!»"

    play music evening_theme fadein 2.0
    scene bg dungeon_camp with Dissolve(1.0)
    show toru calm at right
    show kaede tired at center behind toru
    if owns("oath"):
        show flamira gloomy at left behind kaede
    with dissolve
    "Двадцятий поверх. Привал. Під ногами тепла скеля, над головою дев’ятнадцять поверхів каменю."
    menu:
        "Хто варить суп?"
        "«Дайте мені казанок і відійдіть»":
            $ soup = "me"
            $ tries = 0
            label .salt:
                call screen grab(1.3 + 0.3 * tries, 0.1 + 0.05 * tries, "images/item/potion.png", _("Сіль! Кинь, коли пляшечка буде в золотому полі!"), _("Сип!"))
                if not _return and tries < 2:
                    $ tries += 1
                    play sound splash
                    "Повз. Сіль отримав Тору. Він каже, що теж непогано."
                    jump .salt
            play sound splash
            show kaede joy
            kaede joy "Смачно! Хвіст сам виляє, я ні до чого!"
            $ bond("kaede")
            $ bond("toru")
            call awaken("chef")
        "«Тору, ти ж п’ятдесятого рівня в усьому…»":
            $ soup = "toru"
            show toru thoughtful
            "Тору варить мовчки, наче готується до страти. Суп виходить ідеальний. Настільки ідеальний, що трохи світиться."
            toru smile "Я десять років готував для загону. Вони казали, що їжа береться сама."
            me smile "Вона не береться сама. Дякую, що варив."
            $ bond("toru", 10)
    show kaede thoughtful
    kaede thoughtful "Хазяїне, вогнище згасає. Можна маленький вогник? Манюсінький?"
    show toru smile
    toru calm "Маленький. Звісно. Я контролюю."
    play sound fire
    with Fade(0.1, 0.3, 0.6, color="#ffcf7a")
    with vpunch
    play sound fire
    "БА-БАХ."
    play sound chime
    show toru shock
    show kaede shock
    "Тиша. Згори падає один камінчик. Потім стає світло."
    "У стелі ідеально кругла діра. Крізь дев’ятнадцять поверхів видно зорі. Зорі, здається, теж здивовані."
    "Дуже довга мовчанка."
    kaede joy "Яка… гарна погода."
    if owns("oath"):
        show flamira smug
        flamira smug "Нічого не бачила. Але якби бачила — вісім із десяти. Край трохи нерівний."
    me smile "Протяг. У старих підземеллях завжди протяги."
    toru sorrow "…Так. Протяг."
    mind laugh "Я теж нічого не бачила! І астрономи нагорі теж нічого не бачили, вони зараз під столами!"
    call night_talk
    jump darkness


# Розмова біля вогнища: кому віддати вечір.
label night_talk:
    hide kaede with dissolve
    menu:
        "Каеде засинає, обійнявши хвіст. Можна посидіти ще трохи."
        "Сісти поруч із Тору":
            show toru thoughtful
            toru thoughtful "Колись я рахував зорі, щоб не думати. Нас тоді було четверо. Ліза казала, що кожна — чиясь мрія."
            me thoughtful "А тепер ти зробив для них вікно. Дев’ятнадцять поверхів завдовжки."
            show toru laugh
            "Тору сміється. Уперше на повний голос. Десь угорі відвалюється ще шматок стелі."
            $ bond("toru", 10)
        "Підкинути дров там, де сидить Фламіра" if owns("oath"):
            show flamira thoughtful at left
            flamira thoughtful "Дракони не гріються біля вогню. Ми біля нього згадуємо."
            me thoughtful "І що ти згадуєш?" 
            flamira shy "Одного нахабу, який простягнув долоню замість меча. Триста років ніхто так не робив."
            "Вона кладе голову тобі на плече. Плече трохи димиться. Ти вирішуєш про це не казати."
            $ bond("flamira", 10)
        "Подумки гукнути Елію: як ти там?":
            mind shock "Ти… питаєш, як Я? Мене ніхто не питав із минулого тисячоліття!"
            mind shy "Я втомилася. Бланків гора. Але коли ти смієшся, у залі світлішає. Це, мабуть, збіг."
            me smile "Тоді я сміятимуся частіше."
            mind love "…Збіг повторився. Записую в журнал спостережень."
            $ bond("elia", 10)
    call quest_close(11)
    return


label darkness:
    play music dungeon_theme fadein 2.0
    scene bg dungeon with turn("flame")
    call quest_open(12)
    show toru calm at right
    show kaede confused at center behind toru
    with dissolve
    "Двадцять п’ятий поверх. Смолоскипи тут не горять: темрява їх з’їдає. Чутно, як вона жує."
    menu:
        "Попереду коридор, якого не видно."
        "Іти наосліп: Система якось виведе":
            me smile "Ідіть за моїм голосом. Якщо я скажу «ой» — обходьте."
            play sound wood
            me shock "Ой."
            if not owns("spirit"):
                "Над вухом хтось дуже втомлено зітхає. Спалахує маленьке світло. У світла є обличчя, і воно тобою незадоволене."
                call awaken("spirit")
            show spirit smug at floating(0.3, 0.3) with dissolve
            "Дух: «Стіна. Стіна. Скриня. Знову стіна. Боги, хто вас випустив без няньки?»"
            $ take("potion")
            "Зі скрині ти дістаєш червоне зілля. Дух вимагає десять відсотків."
            hide spirit with dissolve
        "Попросити Каеде запалити кулю світла":
            show kaede joy
            kaede smile "Я вчора прочитала, як це робиться! Одну сторінку!"
            play sound chime
            with Fade(0.1, 0.1, 0.5, color="#fff8e0")
            "Над віялом злітає біла куля. У її світлі видно пастку, скриню й кажана, який закрив очі крилом."
            show kaede joy
            toru smile "Одна сторінка. А я три роки вчився її гасити."
            $ bond("kaede", 10)
    play sound roar
    with hpunch
    show toru angry
    "Двадцять дев’ятий поверх. Скелети в іржавих обладунках. За ними здіймаються роги. Дуже високо здіймаються."
    toru angry "Я беру лівий коридор, там їх сорок. Цих трьох залишаю тобі."
    me shock "Чекай, а домовлятися?.."
    label .elite:
        hide toru
        hide kaede
        play music battle_theme fadein 0.6
        call battle("elite", [], "again_elite")
    show toru smile at right with dissolve
    toru smile "У мене все. О, ти теж? Добре впорався. Тобто… чудово."
    $ bond("toru")
    call awaken("flurry")
    jump core_hall


label again_elite:
    scene bg hall with turn("flame")
    show elia scared with dissolve
    elia scared "Це був МІНОТАВР. Роги в нього ось такі! Навіщо ти стояв ПРОСТО перед ними?!"
    elia sorry "Гаразд. Глибокий вдих. Перемотую. Пий зілля, я для кого їх смакувала вишнею?"
    scene bg dungeon with turn("portal")
    return


label core_hall:
    play music stone_theme fadein 2.0
    scene bg dungeon_core with turn("portal")
    show toru calm at right
    show kaede joy at center behind toru
    if owns("oath"):
        show flamira thoughtful at left behind kaede
    with dissolve
    "Тридцятий поверх. Кругла зала, гладкий чорний камінь, а в повітрі висить блакитний кристал заввишки з дім."
    if owns("detector"):
        "Детектор мовчить. Потім пише: «Пасток немає. Мені тут страшно»…"
    core "ВІТАЮ ПЕРЕМОЖЦІВ. ДОТОРКНІТЬСЯ РАЗОМ. ТРИ ДОЛОНІ."
    kaede thoughtful "На рахунок «три»! Чи після «три»?"
    window hide
    $ tries = 0
    label .touch:
        call screen grab(1.1 + 0.3 * tries, 0.1 + 0.05 * tries, "images/item/ring.png", _("Три долоні водночас! Торкнись, коли каблучка буде в золотому полі!"), _("Три!"))
        if not _return and tries < 2:
            $ tries += 1
            play sound wood
            "Зарано. Кристал терпляче кашляє й чекає ще раз."
            jump .touch
    play sound name_glow
    with Fade(0.1, 0.4, 0.8, color="#d8f0ff")
    core "ПІДЗЕМЕЛЛЯ ПРОЙДЕНО. НАГОРОДА: ТРИ ПЕРСНІ. ОСОБЛИВА НАГОРОДА: УСЕ ПІДЗЕМЕЛЛЯ."
    show toru confused
    toru confused "У якому сенсі «усе»?"
    play sound snap
    "По гладкому каменю біжать світні лінії. Ти впізнаєш малюнок: такі самі були на годинниках без стрілок."
    "Лінії складаються в рядок. «ДЛЯ ТОГО, ХТО ПРИЙДЕ НЕ ЗА АДРЕСОЮ. ДРУГИЙ КЛЮЧ — ПІД МІСТОМ, ДЕ КАМІНЬ МАЄ ОБЛИЧЧЯ»."
    me shock "Знову я. Мене тут чекають більше, ніж удома."
    mind scared "Це почерк бога! Кругленький, із завитком на «Д»! Я його десь бачила… на якійсь вітальній листівці…"
    show kaede thoughtful
    kaede thoughtful "Місто, де камінь має обличчя… Це Ейнарк! Там у старих стінах кам’яні обличчя, мені бабуся розповідала."
    play sound roar
    with vpunch
    play music chase_theme fadein 0.5
    scene bg crater with Fade(0.2, 0.4, 0.8, color="#d8f0ff")
    show toru shock at right
    show kaede shock at center behind toru
    if owns("oath"):
        show flamira laugh at left behind kaede
    with dissolve
    "Стіни зникають. Поверхи зникають. Скелети з мінотавром зникають, помахавши на прощання."
    "Ви стоїте на дні велетенської круглої ями. Згори, з висоти тридцяти поверхів, визирає місяць. І один кіт."
    toru sorrow "Ми… з’їли підземелля."
    kaede scared "Хазяїне, а нас за це посадять?"
    me confused "За крадіжку в особливо глибоких розмірах? Можливо. Пропоную піти. Швидко, красиво і ввічливо."
    if owns("oath"):
        flamira joy "Нарешті! Сідайте на спину. І тримайтеся за луску, а не за вуха."
    else:
        "Тору бере вас обох під пахви й стрибає. Один раз. Цього вистачає."
    play sound swing

    stop music fadeout 2.0
    play music friends_theme fadein 2.0
    scene bg luntatta with turn("clock")
    show mirel shy at left with dissolve
    "Північ. Біля міських воріт стоїть Мія. У руках кошик, на плечах накинутий плащ."
    mia smile "Я щойно відчула, як підскочила чорнильниця. І подумала: треба скласти комусь бутерброди в дорогу."
    show toru sorrow at right with dissolve
    toru sorrow "Ми можемо пояснити."
    mia laugh "Не можете. Тому я й не питаю. Ось ваші картки: ранг B. Причина підвищення — «слизька підлога»."
    menu:
        "Мія простягає кошик і чомусь не відпускає ручку."
        "«Я напишу тобі з Ейнарка»":
            show mirel love
            mia love "Тоді я навчуся чекати на пошту. Досі я її тільки сортувала."
            $ bond("mia", 15)
        "«Якщо питатимуть про діру — це був протяг»":
            show mirel laugh
            mia laugh "Протяг! Я поставлю це окремим рядком у звіті. Їдь уже, поки я серйозна!"
            $ bond("mia", 5)
    $ wear("mask_ring")
    call quest_close(12)
    jump who_ate_it


# Наступний ранок у Лунтатті.
label who_ate_it:
    $ hud_on = False
    window hide
    stop music fadeout 1.0
    play music villain_theme fadein 1.5
    play ambience crowd fadein 2.0
    scene bg crater_day with turn("clock")
    "Наступного ранку до Лунтатти в’їжджають «Білі ікла». Сурми, квіти, білий кінь."
    show sein smug at center
    show lisa love at right
    show soara joy at left
    with dissolve
    sein laugh "Де тут підземелля, яке досі ніхто не здолав? Герой уже…"
    show sein shock
    "Герой дивиться вниз. Унизу діра. У дірі нічого. Довкола вже стоїть парканчик і продають пиріжки."
    sein rage "ХТО З’ЇВ МОЄ ПІДЗЕМЕЛЛЯ?!"
    show lisa confused
    "Ліза піднімає з землі білу шерстинку завдовжки з лікоть. Довго дивиться на рівний край діри."
    lisa thoughtful "Такий рівний край… Так пробивав скелі лише… лише… Забула. Чому я забула?"
    show sein angry
    play sound chime
    sein smug "Не думай, Лізо. Тобі не личить. Дивися на мене."
    show lisa indifferent
    "Лілове світло. Шерстинка падає. Але цього разу Ліза встигає наступити на неї черевиком, щоб не здуло вітром."
    window hide
    stop music fadeout 3.0
    stop ambience fadeout 3.0
    $ quick_menu = False
    call screen chapter_card(_("Кінець розділу 2"))
    jump chapter_three
