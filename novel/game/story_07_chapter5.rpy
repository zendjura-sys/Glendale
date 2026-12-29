# Файл зроблено з story/07-chapter5.txt. Правки — лише там.

# Розділ 5 за сценарієм власника, припасований до нашої історії. Кінець першої дії.
# Каеде 16: суп — подарунок загонові, похвала — як молодшій сестричці. Романтичні сцени лише з дорослими.
# Нитки сюжету: круглий почерк — це Доля; третій ключ у столиці; Ліза починає пригадувати Тору.

define rozuke_voice = Character(_("Розуке"), image="rozuke", color="#dfe8ff")
define jonathan = Character(_("Джонатан Рокбелл"), image="jonathan", color="#ffb08a")
define king = Character(_("Король Армана"), image="king", color="#ffe3a0")
define mini = Character(_("Міні-Елія"), image="elia_mini", color="#ffe3a0")
define destiny = Character(_("Незнайомка"), image="fate", color="#e6b8ff")
default promise = False  # Маріанні обіцяли місце в загоні


label chapter_five:
    $ hud_on = False
    $ trousers = True
    play music einark_theme fadein 2.0
    call chapter(_("Розділ 5"), _("Фіолетовий суп і Королева мурах"), "bg roan_house", "page")
    $ hud_on = True
    $ quick_menu = True
    $ health = MAX_HEALTH
    call quest_open(21)
    show marianna sad at left
    show urara indifferent at center behind marianna
    show toru calm at right
    with dissolve
    "Біля воріт чекає екіпаж. Себас уже втретє перев’язує той самий мотузок, аби ви поїхали на хвилину пізніше."
    marianna sad "Я потрібна місту: полагодити площу, поставити прадіда на місце. Я це знаю. Просто… за фонтаном так цікаво."
    menu:
        "Вона не плаче. Просто дуже уважно дивиться на колесо."
        "«Коли захочеш — поклич. Місце в загоні твоє»":
            $ promise = True
            show marianna love
            marianna love "Тоді не займай його нікому. Я приїду. З власною ложкою."
            $ bond("marianna", 15)
        "«Ти тепер сильніша за ворота. Просто відчини»":
            show marianna laugh
            marianna laugh "Я пробувала вчора! Ворота тепер у ремонті!"
            $ bond("marianna", 5)
    show urara smile
    "Урара простягає пакунок: дванадцять голок і смугаста цукерка. «Голки — для ворогів. Не переплутайте»."
    $ bond("urara")
    play sound snap
    show toru shock
    "І саме тоді друге яйце каже «хрусь»."
    play sound name_glow
    with Fade(0.1, 0.2, 0.7, color="#e8f0ff")
    hide urara
    show rozuke joy at floating(0.5, 0.34) with dissolve
    "Срібний дим звивається в довгого звіра із золотими очима й крихітними ріжками. Він позіхає. Обнюхує твою долоню."
    show rozuke sneeze
    play sound chime
    rozuke_voice sneeze "Апчхи! Три тисячі років, а пил той самий. Ти не за адресою?"
    me shock "Усі так кажуть."
    rozuke_voice proud "Тоді ти правильний. Я Розуке. Буду жити тут, на руці. Рукавички не носи, мені душно."
    show rozuke sleep with dissolve
    "Він згортається бубликом, кладе носа на хвіст і тане. Просто в руці."
    hide rozuke with dissolve
    $ rozuke = True
    "Дим лягає на праву руку срібною спіраллю. Вона тепла й тихенько хропе."
    mind shock "Другий ключ — ЖИВИЙ?! А в інструкції було «зберігати в сухому місці»!"
    $ drop("egg")
    $ wear("seal")
    call quest_close(21)
    jump eye_fails

# Тим часом: око Сейна вперше дає збій.
label eye_fails:
    $ trousers = False
    $ hud_on = False
    window hide
    play music villain_theme fadein 1.0
    scene bg einark with turn("clock")
    show sein smug at right
    show marianna smile at left
    with dissolve
    "Через день до Ейнарка в’їжджають «Білі ікла». Сейн бачить графську доньку й поправляє чуб."
    sein smug "Панно. Подивіться мені в очі."
    play sound chime
    marianna thoughtful "Дивлюся. У вас віія в лівому."
    show sein shock
    "Око блимає. Дзижчить. І показує йому рядок, якого Сейн ніколи не бачив."
    window hide
    play sound snap
    with hpunch
    call screen alien_note(_("ОКО ЗВАБЛЕННЯ: ВІДМОВА"), [_("Рівень цілі вищий за ваш."), _("Порада: спробуйте бути приємною людиною.")])
    sein rage "Вища?! Графська лялька?! Хто її НАВЧИВ?!"
    marianna proud "Друзі. Двері он там, пане з віією."
    hide marianna
    show lisa thoughtful at left
    with dissolve
    "Ліза стоїть позаду. У кулаці — біла шерстинка. Щойно Сейн відволікся, у голові стало тихо. І в цій тиші хтось варить суп і мовчки ставить їй миску."
    lisa sorrow "…Тору?"
    $ hud_on = True
    jump purple_soup


label purple_soup:
    play ambience forest fadein 2.0
    play music shore_theme fadein 2.0
    scene bg camp_forest with turn("page")
    call quest_open(22)
    show toru calm at right
    show kaede joy at center behind toru
    if owns("oath"):
        show flamira smile at left behind kaede
    with dissolve
    hide flamira
    show panta carry at floating(0.2, 0.36)
    with dissolve
    "[panta_name!t] приносить казанок, ковдри, намет і половину сусідньої ялини. Сідло їй личить. Вона про це знає."
    hide panta with dissolve
    if owns("oath"):
        show flamira smile at left behind kaede with dissolve
    kaede cook "Сьогодні готую Я! Ніхто не допомагає! Усі сидять!"
    "Казанок булькає. Суп фіолетовий. З нього піднімається бульбашка у формі маленького здивованого обличчя."
    if owns("detector"):
        "Детектор довго думає. «Не отрута. Мабуть»."
    "Каеде тримає ложку двома руками. Хвіст завмер. Здається, завмер і ліс."
    menu:
        "Вона вперше готує для інших."
        "Скуштувати першим, не кліпнувши":
            play sound splash
            "Ти ковтаєш. Чекаєш смерті. Смерть не приходить. Приходить добавка."
            me shock "Каеде… це СМАЧНО. Це неймовірно смачно! Чому воно фіолетове?!"
            show kaede grateful
            kaede grateful "Бо фіолетове — гарне! …Дякую, що перший. Ти зараз був зовсім як старший брат."
            $ bond("kaede", 20)
            if not owns("tea"):
                call awaken("tea")
            else:
                call awaken("chef")
        "Підсунути ложку Тору: триста рівнів витримають":
            show toru scared
            "Тору їсть. Заплющує око. Друге. Розплющує обидва."
            toru shock "Це краще за мій. У мене п’ятдесятий рівень кулінарії. Це КРАЩЕ."
            show kaede laugh
            "Каеде підстрибує так, що суп отримують усі дерева довкола. Дерева не проти."
            $ bond("kaede", 10)
            $ bond("toru")
    stop ambience fadeout 0.5
    play sound roar
    with vpunch
    play music chase_theme fadein 0.4
    show kaede shock
    hide flamira
    show ceratops rage at beast(0.24, 0.8) with moveinleft
    "Дорогою мчить трирогий ящір завбільшки з хату. За ним на одному колесі скаче фургон, а за фургоном — дядечко в капелюсі."
    "Просто на дорозі стоїш ти. З мискою."
    me angry "Після вантажівки мене якимось ящером не злякаєш!"
    window hide
    $ tries = 0
    label .stop:
        call screen grab(1.1 + 0.3 * tries, 0.1 + 0.05 * tries, "images/skill/truck.png", _("Він мчить на тебе! Стій до останнього й крикни в золотому полі!"), _("Стій!"))
        if not _return and tries < 2:
            $ tries += 1
            play sound wood
            "Зарано! Він лише здивувався. Зате трохи пригальмував."
            jump .stop
    play sound horn
    show ceratops scared
    with vpunch
    "БІ-БІ-И-ИП!"
    call awaken("truck")
    show ceratops confused
    with dissolve
    "Ящір гальмує всіма чотирма. Сідає. Нюхає миску. Їсть суп. Виляє хвостом і зносить сосну."
    show jonathan shock at right with dissolve
    jonathan shock "Ви… спинили Марточку? Мискою?!"
    kaede joy "Їй сподобалося! Хазяїне, їй сподобалося!"
    show jonathan smile
    jonathan smile "Джонатан Рокбелл, перевезення. Прошу до моєї контори, коли будете в столиці. З мене кава. І, мабуть, робота."
    hide ceratops with moveoutleft
    call quest_close(22)
    jump capital


label capital:
    play ambience crowd fadein 2.0
    play music capital_theme fadein 2.0
    scene bg capital_gate with turn("page")
    call quest_open(23)
    show toru shock at right
    show kaede joy at center behind toru
    if owns("oath"):
        show flamira thoughtful at left behind kaede
    with dissolve
    "Королівська Столиця. Стіни білі, прапори сині, пиріжки дорогі."
    toru calm "Мене звідси виганяли двічі. Один раз через цей самий вхід."
    me proud "Тепер зайдемо втрьох. Хай спробують підняти."
    if owns("oath"):
        flamira smug "Вчотирьох."
    show guard shock at left with dissolve
    "Вартовий читає листа із зеленим сургучем, виструнчується й кланяється Тору. Тору озирається: кому?"
    stop ambience fadeout 1.0
    scene bg rockbell_office with turn("page")
    show jonathan smile at left
    show toru calm at right
    with dissolve
    jonathan smile "Цукор? Молоко? Державна таємниця?"
    "На його персні крихітна корона. Папери на столі лежать надто рівно. Навіть панцир Марточки на портреті застебнутий на всі ґудзики."
    menu:
        "Кава дуже добра. Підозріло добра."
        "«То ви возите вантажі чи таємниці?»":
            show jonathan smug
            jonathan smug "Вантажі. Деякі з них — таємниці. Граф не збрехав: очі у вас на місці."
            call awaken("detector")
            $ coins += 5000
        "Мовчки допити й попросити другу чашку":
            show jonathan joy
            jonathan joy "Дев’ять із десяти одразу питають про гроші. Ви — про каву. Беру!"
            $ bond("toru")
            call awaken("charm")
    show jonathan angry
    jonathan angry "Тепер серйозно. Три дні шляху звідси — гніздо Мурах Смерті. Армія пробувала тричі. Дороги закриті, села порожні."
    jonathan scared "І ще. Вони риють не навмання. Вони копають до ЧОГОСЬ. Рівно під столицю."
    show toru angry
    toru calm "Села порожні. Цього досить. Ми йдемо."
    call quest_close(23)
    call capital_evening
    jump ants


# Вечір перед боєм: головні особисті сцени. Освідчення — від 71 довіри.
label capital_evening:
    play music evening_theme fadein 2.0
    scene bg capital_gate with turn("clock")
    "Вечір перед дорогою. Столиця запалює ліхтарі. На столику в готелі лежить пошта: три листи."
    menu:
        "Кому віддаси цей вечір?"
        "Прочитати листа з рожевою стрічкою":
            show marianna smile with dissolve
            "«[hero]! Я сьогодні сама дійшла до того дуба. І далі. І ще далі. Урара каже, що я у відпустці без дозволу»."
            if promise:
                "«Ложку вже спакувала. Не сідай на моє місце»."
            $ bond("marianna", 15)
            if near("marianna", 71):
                show marianna love
                "Між рядками намальовано ліхтар. Унизу дрібно: «Прадід світив усім. А я — тобі. Якщо ти не проти. Відповідай одним словом, бо я не засну»."
                menu:
                    "Перо вже в руці."
                    "Написати: «Світи»":
                        $ bond("marianna", 20)
                    "Написати: «Друзі назавжди»":
                        "Наступного дня приходить відповідь: «Гаразд. Але ложка все одно моя»."
        "Прочитати листа без жодної плями":
            show urara smile with dissolve
            "«Звіт. Панна Маріанна ціла. Щеплення від дурниць не діє. Мій колишній напарник відповів. Він сміявся. Я теж. Чотири секунди»."
            $ bond("urara", 15)
            if near("urara", 71):
                show urara love
                "На звороті, ледь помітно: «Я вмію прибирати все, крім одного. Думки про вас не прибираються. Прошу вказівок»."
                menu:
                    "До листа доданий конверт для відповіді. Уже з маркою."
                    "«Вказівка: не прибирати»":
                        $ bond("urara", 20)
                    "«Ти найкращий друг, який уміє кидати голки»":
                        "Відповідь — одна цукерка. Смугаста. Значить, усе гаразд."
        "Прочитати листа з чорнильним сердечком, перекресленим двічі":
            show mirel smile with dissolve
            "«Діра процвітає, продаємо квитки. Начальство питало про вас. Я сказала “протяг” і зробила чесні очі»."
            $ bond("mia", 15)
            if near("mia", 71):
                show mirel love
                "«Сердечко — це клякса. Обидві клякси. Гаразд, це не клякса. Повертайся, поки я не написала цього без клякс»."
                menu:
                    "Чорнильниця поруч."
                    "Поставити у відповідь таку саму «кляксу»":
                        $ bond("mia", 20)
                    "Попросити залишити квиток до діри, на згадку":
                        "Квиток приходить. Місце перше, ряд перший, «для своїх»."
        "Полетіти з Фламірою над нічною столицею" if owns("oath"):
            show flamira joy with dissolve
            play sound swing
            flamira joy "Тримайся за луску! Не за вуха! ЗА ЛУСКУ!"
            "Унизу ліхтарі — наче скарб, який ніхто не ховає. Фламіра вперше не рахує."
            $ bond("flamira", 15)
            if near("flamira", 71):
                show flamira love
                flamira love "Дракони дають клятву раз. Я дала її від злості. Хочу дати ще одну — не від злості. Можна?"
                menu:
                    "Вітер гріє, наче влітку."
                    "«Можна»":
                        $ bond("flamira", 20)
                    "«Друзям клятви не потрібні»":
                        "«Гм. Мудро, — каже вона. — І дешевше»."
        "Сидіти з Тору на даху й нічого не казати":
            show toru calm with dissolve
            "Ви мовчите. Подушка муркоче. Нижня черепиця тріскає, але тихо."
            $ bond("toru", 15)
            if near("toru", 71):
                show toru love
                toru love "Колись я мав загін. Тепер маю родину. Різниця — у родині питають, чи ти їв."
                me smile "Ти їв?"
                toru laugh "Ні."
        "Поставити на підвіконня булочку для Елії":
            mind shock "Це… мені? Але я не можу її взяти! Я… СТРИВАЙ. Вона гріє мені пальці. ЗВІДСИ."
            "На булочці з’являється маленький відбиток, наче хтось надкусив. Дуже охайно."
            $ bond("elia", 15)
            if near("elia", 71):
                mind love "Богиням не можна мати улюбленців. Я перечитала правила тричі. Там нічого немає про «одного-єдиного»."
                menu:
                    "Зорі сьогодні дуже близько."
                    "«Тоді правила не порушено»":
                        $ bond("elia", 20)
                    "«Я твій найкращий друг. Це теж не заборонено»":
                        mind joy "Запишу! Золотим чорнилом!"
    return


label ants:
    stop ambience fadeout 1.0
    play music danger fadein 1.0
    scene bg ant_forest with turn("flame")
    call quest_open(24)
    show toru angry at right
    show kaede thoughtful at center behind toru
    if owns("oath"):
        show flamira gloomy at left behind kaede
    with dissolve
    "Ліс без птахів. Чорні пагорби. І шурхіт, наче хтось гортає дуже велику книгу."
    hide flamira
    show ant confused at beast(0.2, 0.55)
    with dissolve
    kaede thoughtful "Їх там тисячі. Крокують у ногу. Я чую одну, яка збивається."
    menu:
        "Вхід один. Вони вже знають, що ви тут."
        "Каеде заморожує бічні тунелі, ви йдете головним":
            play sound name_glow
            with Fade(0.1, 0.2, 0.6, color="#cfe8ff")
            show kaede rage
            "Мороз біжить по землі. Тунелі закриваються один за одним, наче крамниці ввечері."
            $ bond("kaede", 10)
        "Випустити Розуке вперед":
            show rozuke rage at floating(0.3, 0.3) with dissolve
            "Спіраль на руці розкручується. Срібний дим летить у тунель. Звідти чути чхання й тупіт тисячі ніг у протилежний бік."
            rozuke_voice proud "Я сказав їм, що ви податкова."
            hide rozuke with dissolve
            $ bond("toru")
    play sound roar
    with vpunch
    scene bg ant_nest with turn("portal")
    show ant_queen smug at beast(0.5, 1.0)
    with dissolve
    "Величезна зала. Бурштинове світло. На троні з землі — Королева в короні, яка в неї росте з голови."
    if owns("language"):
        "«Ви запізнилися на прийом! — клацає вона. — І без запрошення! І В ЧОБОТЯХ!»"
    else:
        "Вона клацає щось довге й дуже ображене. Здається, про ваші чоботи."
    me proud "Тору?"
    toru calm "Поруч."
    kaede angry "І я!"
    label .queen:
        scene bg ant_nest
        play music boss_theme fadein 0.5
        call battle("queen", ["toru angry", "kaede angry"], "again_queen")
    play music road_theme fadein 1.5
    scene bg ant_nest
    show toru smile at right
    show kaede joy at center behind toru
    show ant calm at beast(0.2, 0.55, -1) behind kaede
    with dissolve
    "Корона котиться по підлозі. Тисячі мурах завмирають, радяться й шикуються в чергу. До виходу. Без командира їм просто хочеться додому."
    if not owns("flurry"):
        call awaken("flurry")
    else:
        call awaken("sync")
    $ bond("toru")
    $ bond("kaede")
    "За троном — стіна з гладкого каменю. Мурахи майже докопали. На ній годинник без стрілок і круглий почерк."
    "«ТРЕТІЙ КЛЮЧ СПУСТИТЬСЯ САМ. ПРИГОТУЙТЕ СОЛОДОЩІ»."
    me confused "Солодощі?.. Еліє, ти нічого не хочеш сказати?"
    mind scared "Я… ні! Я не ключ! Я богиня! …Правда ж?"
    jump throne_room


label again_queen:
    scene bg hall with turn("flame")
    show elia cry with dissolve
    elia cry "Вона плюється! Це навіть не по-королівськи!"
    elia proud "Горло зелене — збивай навичкою або вбік! Клацає — бий! І зілля! Перемотую!"
    scene bg ant_nest with turn("portal")
    return


label throne_room:
    play music feast_theme fadein 2.0
    scene bg throne with turn("portal")
    show king smile at left
    show toru scared at right
    show kaede joy at center behind toru
    with dissolve
    "Тронна зала. Синій килим. Тору йде по ньому навшпиньки, щоб не потоптати королівство."
    king angry "До мене щомісяця приходять люди з титулами й без жодного подряпаного чобота. Ви прийшли без титулу. І чоботи в кислоті."
    king smile "Сімсот мільйонів — за дороги, села й тишу. І ще дещо, чого не купиш. Підійдіть."
    show king proud
    play sound name_glow
    "Королівський жезл торкається плеча. Твого. Тору. Каеде, яка стоїть навшпиньки, щоб дотягтися."
    king proud "Відсьогодні «[party!t]» — Герої королівства Арман!"
    play sound horn
    show toru sorrow
    toru sorrow "Ні. Тобто… дякую. Але мене ж вигнали. Я той, хто носить сумки."
    menu:
        "Уся зала дивиться на Тору."
        "«Герой і є той, хто несе. Просто ніхто не помічав»":
            show toru love
            "Тору нічого не каже. Але вперше стоїть рівно. Стеля виявляється нижчою, ніж він думав."
            $ bond("toru", 15)
        "«Тоді оголошую сумку скарбом королівства»":
            show king laugh
            king laugh "Підписую!"
            show toru laugh
            "Сміється король, сміється Тору, сміється варта. Сумка скромно мовчить."
            $ bond("toru", 10)
    $ wear("medal")
    call quest_close(24)
    if beloved():
        "На зап’ясті раптом теплішає. Десь далеко хтось думає про тебе в цю саму мить: [__(FRIENDS[beloved()[0]])]."
    show kaede laugh
    show panta joy at floating(0.24, 0.24) with dissolve
    "Каеде показує всім медаль. Варті. Килиму. Подушці на голові в Тору. Подушка каже «Кюї» й намагається її з’їсти."

    stop music fadeout 1.5
    play sound chime
    hide king
    hide panta
    show elia_mini shock at floating(0.2, 0.3)
    with dissolve
    play music menu_theme fadein 2.0
    mini shock "Ой!"
    "Просто над килимом висить богиня. Завбільшки з долоню. Німб з’їхав на вухо."
    mini joy "[hero]! Я БАЧУ ТЕБЕ! Не згори! Прямо! Ти… вищий, ніж у бланку!"
    me shock "Еліє?! Ти маленька!"
    mini angry "Я ВЕЛИЧНА! Просто канал вузький! Ще трохи людської віри — і я спущуся вся. Готуй солодощі!"
    $ bond("elia", 10)
    "Вона чхає золотими іскрами й зникає. На килимі лишається крихітна крихта булочки."

    $ hud_on = False
    window hide
    play music villain_theme fadein 1.5
    scene bg temple_hall with turn("clock")
    show fate thoughtful at center with dissolve
    "Тієї ж миті. Зала з годинниками без стрілок. Жінка в темному плащі ставить на листівці завиток над «Д»."
    destiny smile "Два ключі на місці. Третій щойно висунув носа. А вони й досі думають, що хтось помилився адресою."
    show archivist gloomy at left with dissolve
    "Старий Архіваріус зітхає й стирає пил із порожньої полиці. На полиці напис: «ГЕРОЙ. ВИДАНО»."
    destiny proud "Адреса була правильна. Просто я її не підписала."
    window hide
    stop music fadeout 3.0
    $ quick_menu = False
    call screen chapter_card(_("Кінець першої дії"))
    call chapter(_("Дія друга"), _("Богиня з доставкою"), "bg capital_gate", "portal", _("Далі буде"))
    pause 1.5
    $ quick_menu = True
    return
