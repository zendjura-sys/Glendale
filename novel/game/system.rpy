# Система: стан героя, навички, бій, погоня й усі її вікна. Слова — story/02-skills.txt і story/00-menu.txt.

default skills = []        # обрані в богині
default awakened = []      # пробудилися самі
default offer = []         # дюжина, що випала цього разу
default bag = {}
default worn = []
default health = 100
default xp = 0
default coins = 0
default quest = 0
default hud_on = False
default fight = None

define MAX_HEALTH = 100
define PICK = 6
# Поки відкрите одне з цих вікон, швидке меню й куток героя ховаються.
define WINDOWS = ("skill_select", "awaken_window", "quest_done", "sys_menu", "search", "inspect", "conflict", "battle", "chase", "grab", "chapter_card", "chapter_title", "input", "alien_note")
define OFFER = 12
define EARNED = ("oath",)   # у богині не випадає, лише здобувається
default dragon_spark = False  # дракон запам’ятав героя з першої спроби
default chance = 0
default trust = {}  # довіра від 0 до 100: ключі — як у FRIENDS
default rozuke = False  # дух-хранитель на правій руці (розділ 5)
default straw = False  # соломинка, яку герой подарував Сейнові

# Поки речі немає власного значка, показуємо схожий. Поклади images/item/<річ>.png — і він стане сам.
define STAND_IN = {"scale": "skill/dragon", "meat": "skill/chef", "fan": "skill/flurry", "amulet": "skill/luck", "card": "item/pass",
    "mask_ring": "item/ring", "elixir": "skill/tea", "antidote": "item/potion", "shampoo": "item/potion", "cloak": "skill/hidden", "egg": "skill/storage",
    "letter": "item/pass", "whitegold": "item/coin", "seal": "skill/spirit", "candy": "skill/charm", "medal": "skill/oath", "contract": "item/map"}

init python:
    import math
    import random
    import time

    def level():
        return 1 + store.xp // 60

    def owns(key):
        return key in store.skills or key in store.awakened

    def deal():
        """Дванадцять випадкових із вісімнадцяти; серед них завжди є обидва ранги."""
        keys = [k for k in SKILLS if k not in EARNED]
        while True:
            hand = renpy.random.sample(keys, OFFER)
            if len({SKILLS[k][0] for k in hand}) == 2:
                return sorted(hand, key=keys.index)

    def pick(key):
        if key in store.skills:
            store.skills.remove(key)
        elif len(store.skills) < PICK:
            store.skills.append(key)
        else:
            renpy.notify(_("Лише шість. Торкнися обраної, щоб прибрати."))

    def taming():
        """Шанс приручити дракона у відсотках: невеликий, але навички й перша спроба додають."""
        return 10 + 10 * owns("dragon") + 5 * owns("language") + 5 * owns("charm") + 10 * store.dragon_spark

    def loadout():
        """Що бачить чужа Оцінка: обране в богині. Пробуджене вона ще не помічає."""
        ranks = {SKILLS[k][0] for k in store.skills}
        return "both" if len(ranks) == 2 else ranks.pop() if ranks else "none"

    def take(key, count=1):
        if key in ITEMS:
            store.bag[key] = store.bag.get(key, 0) + count

    def drop(key):
        store.bag[key] -= 1
        if not store.bag[key]:
            del store.bag[key]

    def drink():
        drop("potion")
        store.health = min(MAX_HEALTH, store.health + (60 if owns("chef") else 40))
        renpy.play("audio/splash.ogg", "sound")

    def wear(key):
        if key not in store.worn:
            store.worn.append(key)
            renpy.play("audio/chisel.ogg", "sound")

    def item_icon(key):
        path = "images/item/%s.png" % key
        return path if renpy.loadable(path) else "images/%s.png" % STAND_IN[key]

    def thousands(number):
        return "{:,}".format(number).replace(",", "\u202f")

    def pay(price):
        store.coins = max(0, store.coins - price)

    def bond(who, points=5):
        """Довіра, 0–100. Магніт Гарему діє лише на дорослих супутниць, Каеде серед них немає."""
        if who in LOVES and owns("magnet"):
            points *= 3
        before = rank(who)
        store.trust[who] = min(100, store.trust.get(who, 0) + points)
        if rank(who) != before and before:
            renpy.notify("%s: %s" % (__(FRIENDS[who]), __(rank(who))))
        else:
            renpy.notify(__("Довіра зростає: %s") % __(FRIENDS[who]))

    def rank(who):
        """Щабель довіри: 21, 46, 71, 90. У Тору й Каеде щаблі лише дружні."""
        points = store.trust.get(who, 0)
        return (LOVE_RANKS if who in LOVES else FRIEND_RANKS)[sum(points >= edge for edge in (21, 46, 71, 90))] if points else ""

    def near(who, points=46):
        return store.trust.get(who, 0) >= points

    def beloved():
        """Кому належить серце: дорослі супутниці, що дійшли до романтики, найближча перша."""
        return sorted((who for who in LOVES if near(who, 71)), key=lambda who: -store.trust[who])

    def in_rows(keys, most):
        """Ділить список на рівні ряди, не довші за most: 12 → 6 + 6, а не 10 + 2."""
        rows = -(-len(keys) // most)
        return [keys[len(keys) * i // rows:len(keys) * (i + 1) // rows] for i in range(rows)]

    def bonds():
        return [(who, store.trust[who], rank(who)) for who in FRIENDS if store.trust.get(who)]

    def finish_quest(number):
        """Зараховує нагороду й повертає (досвід, монети) з урахуванням навичок."""
        gained, money = QUESTS[number][3], QUESTS[number][4]
        if QUESTS[number][5:] and owns("double"):
            gained *= 2
        # Мільйони — тверда ціна, про неї говорять у сюжеті.
        if owns("charm") and money < 1000000:
            money = money * 13 // 10
        store.xp += gained
        store.coins += money
        for key, name in QUESTS[number][2]:
            if key not in store.bag:
                take(key)
        return gained, money

    class Hound(object):
        full = 40

        def __init__(self, life=40, kind=None):
            self.kind = kind
            self.life = self.full = life
            self.open = False
            self.shaken = 0

    def ranks(count, left, right, figure, biggest):
        """Хто де стоїть у бою: (x, земля, масштаб). Що більше фігур на ділянці, то вони дрібніші; кожен другий стоїть далі."""
        step = (right - left) / count
        zoom = min(biggest, step * 1.12 / figure)
        return [(int(left + step * (i + 0.5)), 664 if i % 2 else 722, zoom * (0.84 if i % 2 else 1)) for i in range(count)]

    def figure(kind, mood):
        """Малюнок ворога (шлях і барва). Поки свого немає — схожий силует. Поклади images/<хто>.webp — і він стане сам."""
        body, tint = (kind, None) if renpy.loadable("images/%s.webp" % kind) else STAND_FOE[kind]
        # Немає потрібної пози — беремо найближчу: замах замість злості, переляк замість розгубленості.
        for pose in (mood, {"angry": "smug", "confused": "scared"}.get(mood)):
            path = "images/pose/%s/%s.webp" % (body, pose)
            if renpy.loadable(path):
                return path, tint
        return "images/%s.webp" % body, tint

    foe_sizes = {}

    def foe_size(kind):
        if kind not in foe_sizes:
            foe_sizes[kind] = renpy.image_size(figure(kind, "angry")[0])
        return foe_sizes[kind]

    class Fight(object):
        """Бій із трьома псами. Щоходу один готується: стрибок треба пропустити повз себе, укус — випередити."""
        # Вигляд ворога: пози, розмір малюнка, значки намірів, ширина смужки життя.
        looks = {"idle": "images/pose/dog/indifferent.webp", "leap": "images/pose/dog/rage.webp", "bite": "images/dog.webp", "hurt": "images/pose/dog/scared.webp", "open": "images/pose/dog/scared.webp"}
        size = (800, 612)
        icons = {"leap": "images/item/leap.png", "bite": "images/item/bite.png"}
        wide = 260
        voice = "growl"

        def look(self, i, mood):
            return self.looks[mood]

        def size_of(self, i):
            return self.size

        def say(self, key):
            return BATTLE.get(key, "")

        def growls(self):
            return GROWLS

        def grumbles(self):
            return GRUMBLES

        def cool(self, turns):
            """Амулет Покликання: навички готові на хід раніше."""
            return turns - 1 if "amulet" in store.worn else turns

        def __init__(self, team=()):
            self.pack = [Hound(), Hound(), Hound()]
            # Соратники (назви малюнків): стають ліворуч, пси — праворуч мордою до них. Без них дивимося очима героя.
            self.team = list(team)
            self.target = 1
            self.attacker = 1
            self.intent = "leap"
            self.wait = {}
            self.spent = set()
            self.turn = 0
            self.word = self.say("start")
            self.aside = ""  # буркотіння духа або переклад гарчання
            self.hits = []
            self.busy = False
            self.slash = False

        def places(self):
            return ranks(len(self.pack), 980 if self.team else 150, 1880 if self.team else 1770, 800, 0.74)

        def order(self):
            """Спершу дальні: ближні їх заступають."""
            places = self.places()
            return sorted(range(len(places)), key=lambda i: places[i][1])

        def alive(self):
            return [i for i, h in enumerate(self.pack) if h.life > 0]

        def over(self):
            return not self.alive()

        def spirit(self):
            """Обличчя кишенькового духа: радіє влучанням, боїться за героя."""
            if self.over():
                return "joy"
            if store.health * 3 <= store.MAX_HEALTH:
                return "scared"
            if any(crit for _i, _amount, crit in self.hits):
                return "laugh"
            return "smug" if self.hits else "calm"

        def aim(self, i):
            self.target = i

        def harm(self, i, amount):
            hound = self.pack[i]
            crit = hound.open
            if crit:
                amount *= 2
                hound.open = False
            hound.life = max(0, hound.life - amount)
            hound.shaken += 1
            self.hits.append((i, amount, crit))
            return crit

        def act(self, move):
            """Хід гравця."""
            self.hits = []
            self.slash = move not in ("dodge", "potion", "tea")
            self.wait = {k: v - 1 for k, v in self.wait.items() if v > 1}
            if self.pack[self.target].life <= 0:
                self.target = self.alive()[0]
            self.word = self.say(move)
            if move == "strike":
                if self.harm(self.target, renpy.random.randint(14, 18)):
                    self.word = self.say("crit")
            elif move == "blade":
                self.harm(self.target, 34)
                self.wait[move] = self.cool(3)
            elif move == "dash":
                self.pack[self.target].open = True
                self.harm(self.target, 14)
                self.wait[move] = self.cool(2)
            elif move == "flurry":
                for i in self.alive():
                    self.harm(i, 18)
                self.wait[move] = self.cool(4)
            elif move == "tea":
                store.health = min(MAX_HEALTH, store.health + 45)
                self.wait[move] = self.cool(4)
            elif move == "potion":
                drink()
            mate = self.mate()
            if mate and self.slash and self.turn % 3 == 2 and self.pack[self.target].life > 0:
                self.aside = __("Парний прийом: %s") % __(FRIENDS[mate])
                self.pack[self.target].life = max(0, self.pack[self.target].life - 15)
                self.hits.append((self.target, 15, False))
            if owns("oath") and self.turn % 2 == 0:
                # Вогонь Фламіри не витрачає оглушення: критичний удар лишається героєві.
                self.aside = self.say("oath")
                for i in self.alive():
                    self.pack[i].life = max(0, self.pack[i].life - 10)
                    self.hits.append((i, 10, False))

        def mate(self):
            """Хто б’є в парі з героєм: найближчий друг у загоні, від 46 довіри."""
            here = [TEAM_KEYS.get(name.split()[0], name.split()[0]) for name in self.team]
            return max((who for who in here if near(who)), key=lambda who: store.trust[who], default=None)

        def answer(self, dodged):
            """Відповідь пса. Повертає True, якщо герой упав."""
            hound = self.pack[self.attacker]
            self.hits = []
            self.slash = False
            if hound.life <= 0:
                return False
            if self.once("magnet"):
                self.word = self.say("magnet")
                return False
            if dodged and self.intent == "leap":
                hound.open = True
                hound.shaken += 1
                self.word = self.say("crash")
                return False
            if self.once("luck"):
                self.word = self.say("luck")
                self.harm(self.attacker, 15)
                return False
            damage = 30 if self.intent == "leap" else 14
            if dodged:
                damage //= 2
            if owns("dragon"):
                damage = damage * 6 // 10
            if owns("oath"):
                damage //= 2
            if any(near(who, 90) for who in LOVES):
                damage = damage * 9 // 10
            if damage >= store.health and store.rozuke and "rozuke" not in self.spent:
                self.spent.add("rozuke")
                self.word = self.say("rozuke")
                return False
            if damage >= store.health and self.once("truck"):
                self.word = self.say("truck")
                self.harm(self.attacker, 40)
                return False
            store.health = max(0, store.health - damage)
            self.word = self.say("graze" if dodged else "hurt")
            return store.health == 0

        def once(self, key):
            if owns(key) and key not in self.spent:
                self.spent.add(key)
                return True
            return False

        def prepare(self):
            """Хто й що готує далі."""
            self.aside = ""
            self.turn += 1
            self.hits = []
            self.slash = False
            ready = [i for i in self.alive() if not self.pack[i].open] or self.alive()
            self.attacker = ready[self.turn % len(ready)]
            self.intent = "leap" if self.turn % 2 == 0 else "bite"
            stunned = [i for i in self.alive() if self.pack[i].open]
            if stunned:
                self.target = stunned[0]
                self.word = self.say("open")
            else:
                self.word = self.say(self.intent)
            if self.pack[self.target].life <= 0:
                self.target = self.attacker

    class Duel(Fight):
        """Бій із драконом разом із Тору. Вдих збиває навичка або ухил; оглушеного добивають удвох; після цього — пазурі."""
        looks = {"idle": "images/pose/dragon/indifferent.webp", "leap": "images/pose/dragon/rage.webp", "bite": "images/dragon.webp", "hurt": "images/pose/dragon/scared.webp", "open": "images/pose/dragon/scared.webp"}
        size = (1280, 720)
        icons = {"leap": "images/skill/dragon.png", "bite": "images/item/bite.png"}
        wide = 420
        voice = "fire"

        def say(self, key):
            return DUEL.get(key) or BATTLE.get(key, "")

        def growls(self):
            return ROARS

        def grumbles(self):
            return MUTTERS

        def __init__(self, team=()):
            super(Duel, self).__init__(team)
            self.pack = [Hound(170)]
            self.target = self.attacker = 0
            self.last = "leap"
            self.broken = False

        def places(self):
            return [(1400, 722, 0.78)]

        def act(self, move):
            hound = self.pack[0]
            stunned = hound.open
            self.broken = self.intent == "leap" and move in ("blade", "dash", "flurry")
            super(Duel, self).act(move)
            if self.slash and (stunned or owns("sync")):
                # Спільний удар: Тору добиває оглушеного, а із Синхронізацією б'є щоразу.
                extra = 30 * stunned + 10 * owns("sync")
                hound.life = max(0, hound.life - extra)
                self.hits.append((0, extra, stunned))
                if stunned:
                    self.word = self.say("both")
            if self.hits:
                self.hits = [(0, sum(h[1] for h in self.hits), any(h[2] for h in self.hits))]

        def answer(self, dodged):
            hound = self.pack[0]
            if hound.life > 0 and (self.broken or self.intent == "rest"):
                self.hits = []
                self.slash = False
                hound.open = self.broken
                if self.broken:
                    hound.shaken += 1
                    self.word = self.say("broken")
                self.broken = False
                return False
            return super(Duel, self).answer(dodged)

        def prepare(self):
            super(Duel, self).prepare()
            if self.pack[0].open:
                self.intent = "rest"
            else:
                self.intent = self.last = "bite" if self.last == "leap" else "leap"
                self.word = self.say(self.intent)

    class Foes(object):
        """Спільне для ворогів із FOES (story/02-skills.txt): склад зграї, малюнки, слова."""
        MOODS = {"idle": "indifferent", "leap": "rage", "bite": "angry", "hurt": "scared", "open": "confused"}

        def __init__(self, key, team=()):
            self.key = key
            self.spec = FOES[key]
            self.voice = self.spec["voice"]
            super(Foes, self).__init__(team)
            self.pack = [Hound(life, kind) for kind, life in self.spec["pack"]]
            self.target = self.attacker = len(self.pack) // 2

        def look(self, i, mood):
            path, tint = figure(self.pack[i].kind, self.MOODS[mood])
            return Transform(path, matrixcolor=ColorizeMatrix("#150c28", tint)) if tint else path

        def size_of(self, i):
            return foe_size(self.pack[i].kind)

        def say(self, key):
            return self.spec["words"].get(key) or (self.boss and BOSS.get(key)) or BRAWL.get(key) or BATTLE.get(key, "")

        def growls(self):
            return self.spec["growls"]

        def grumbles(self):
            return self.spec["grumbles"]

    class Brawl(Foes, Fight):
        boss = False
        icons = {"leap": "images/item/leap.png", "bite": "images/item/bite.png"}

        def places(self):
            sizes = [self.size_of(i) for i in range(len(self.pack))]
            tall = min(0.74, self.spec["tall"] / float(max(h for w, h in sizes)))
            # Полотно ширше за звіра (місце на замах), тож сусіди можуть стояти щільніше.
            return ranks(len(self.pack), 980 if self.team else 150, 1880 if self.team else 1770, 0.84 * max(w for w, h in sizes), tall)

    class Boss(Foes, Duel):
        boss = True

        def places(self):
            w, h = self.size_of(0)
            return [(1410, 722, min(940.0 / w, self.spec["tall"] / float(h)))]

    def new_fight(kind, team=()):
        if kind in FOES:
            return (Boss if len(FOES[kind]["pack"]) == 1 else Brawl)(kind, team)
        return getattr(store, kind)(team)

    def sway(started, slow):
        """Де зараз бігунок перехоплення, 0…1."""
        t = ((time.time() - started) / slow) % 2
        return t if t < 1 else 2 - t

    def caught(started, slow, wide):
        return abs(sway(started, slow) - 0.5) <= wide

    class Runner(renpy.Displayable):
        def __init__(self, started, slow, mark, **kwargs):
            super(Runner, self).__init__(**kwargs)
            self.started, self.slow = started, slow
            self.mark = Transform(mark, xysize=(160, 160))

        def render(self, width, height, st, at):
            out = renpy.Render(1200, 160)
            out.blit(renpy.render(self.mark, 160, 160, st, at), (int(sway(self.started, self.slow) * 1040), 0))
            renpy.redraw(self, 0)
            return out

        def visit(self):
            return [self.mark]

    config.overlay_screens.append("hud")


################################################################################
## Рух і стилі
################################################################################

image sparks = Fixed(
    SnowBlossom("images/spark.png", count=26, yspeed=(-70, -24), xspeed=(-24, 24), start=2, fast=True),
    SnowBlossom(Transform("images/spark.png", zoom=0.45), count=34, yspeed=(-46, -14), xspeed=(-14, 14), start=2, fast=True))

transform turning(speed=70):
    subpixel True
    anchor (0.5, 0.5) rotate_pad False transform_anchor True
    rotate 0
    linear speed rotate 360
    repeat

# Обкладинка в головному меню ледь дихає.
transform cover_drift:
    subpixel True
    align (0.5, 0.5) zoom 1.0
    ease 16 zoom 1.04
    ease 16 zoom 1.0
    repeat

transform opening(wait=0.0):
    subpixel True
    alpha 0.0 zoom 0.94
    pause wait
    easeout_cubic 0.28 alpha 1.0 zoom 1.0

transform rising(wait=0.0):
    subpixel True
    alpha 0.0 yoffset 26
    pause wait
    easeout_cubic 0.3 alpha 1.0 yoffset 0

transform beating:
    subpixel True
    anchor (0.5, 0.5)
    ease 0.7 zoom 1.1
    ease 0.7 zoom 1.0
    repeat

transform torn:
    # Чужа Система рветься поверх нашої.
    alpha 0.0 xoffset -90
    linear 0.05 alpha 0.9 xoffset 60
    linear 0.05 alpha 0.2 xoffset -40
    linear 0.05 alpha 1.0 xoffset 24
    linear 0.05 xoffset 0
    block:
        choice:
            pause 1.6
        choice:
            pause 0.9
        choice:
            pause 2.3
        xoffset 14 alpha 0.75
        pause 0.05
        xoffset -9 alpha 1.0
        pause 0.05
        xoffset 0
        repeat

transform dying:
    # Наше вікно миготить перед розривом.
    alpha 1.0
    block:
        alpha 0.35 xoffset -12
        pause 0.07
        alpha 0.9 xoffset 8
        pause 0.09
        alpha 0.5 xoffset 0
        pause 0.05
        alpha 1.0
        pause 0.16
        repeat

# Дихає грудьми, а лапи стоять на землі.
transform hound_idle(wait):
    subpixel True
    yzoom 1.0
    pause wait
    block:
        ease 0.9 yzoom 1.018
        ease 0.9 yzoom 1.0
        repeat

transform hover:
    subpixel True
    yoffset 0
    block:
        ease 0.8 yoffset 10
        ease 0.8 yoffset 0
        repeat

# Камера ближче до землі: інакше її ховає панель і чудовиська висять у повітрі.
transform battle_view:
    subpixel True
    align (0.5, 1.0) zoom 1.0
    ease 0.5 zoom 1.24

transform hound_crouch:
    subpixel True
    xoffset 0
    block:
        linear 0.06 xoffset -5
        linear 0.06 xoffset 5
        repeat

transform hound_hit:
    matrixcolor BrightnessMatrix(0.9)
    xoffset 34
    linear 0.08 xoffset -20
    linear 0.1 matrixcolor BrightnessMatrix(0.0) xoffset 0

transform fly_number:
    subpixel True
    alpha 1.0 yoffset 0 zoom 1.35
    easeout 0.18 zoom 1.0
    easeout 0.7 yoffset -110 alpha 0.0

transform cut:
    subpixel True
    alpha 0.0 xzoom 0.2
    easeout 0.12 alpha 1.0 xzoom 1.0
    linear 0.25 alpha 0.0

style sys_text is gui_text:
    font gui.text_font
    size 32
    color "#efe8ff"

style sys_small is sys_text:
    size 28
    color "#c3b9e6"

style sys_title is sys_text:
    font gui.name_text_font
    size 54
    color "#ffe3a0"
    outlines [(2, "#1a103a", 0, 2)]

style sys_head is sys_title:
    size 40

style sys_panel is default:
    background Frame("gui/sys/panel.png", 100, 100)
    padding (64, 54, 64, 54)

style alien_text is sys_text:
    font "DejaVuSans.ttf"
    size 28
    color "#ffd9c9"

style sys_button is button:
    background Frame("gui/sys/plate_[prefix_].png", 80, 40)
    idle_background Frame("gui/sys/plate_idle.png", 80, 40)
    hover_background Frame("gui/sys/plate_hover.png", 80, 40)
    selected_background Frame("gui/sys/plate_hover.png", 80, 40)
    insensitive_background Frame("gui/sys/plate_insensitive.png", 80, 40)
    padding (84, 16, 84, 18)
    minimum (280, 92)

style sys_button_text is button_text:
    font gui.name_text_font
    size 38
    align (0.5, 0.5)
    textalign 0.5
    idle_color "#f3ead0"
    hover_color "#ffffff"
    selected_color "#ffffff"
    insensitive_color "#857d99"


################################################################################
## Вікна
################################################################################

# Тло будь-якого вікна Системи: темрява, магічне коло, іскри.
screen sys_shade(dark="#0a0720c8"):
    add dark
    add "images/magic_circle.png" at turning:
        pos (960, 540)
        alpha 0.28
    add "sparks"


# Куток екрана: рівень, здоров'я, досвід. Дотик відкриває вікно Системи.
screen hud():
    zorder 60
    if hud_on and not renpy.get_screen(WINDOWS):
        button:
            id "hud_button"
            pos (22, 18)
            padding (24, 14, 44, 14)
            background Frame("gui/sys/card_sss.png", 40, 40)
            hover_background Frame("gui/sys/card_sss_on.png", 40, 40)
            action Show("sys_menu")
            alt _("Система")
            hbox:
                spacing 18
                add Transform("images/skill/spirit.png" if owns("spirit") else "images/item/coin.png", xysize=(76, 76)) yalign 0.5
                vbox:
                    yalign 0.5
                    spacing 7
                    text _("Рівень [level()]") style "sys_text" size 28
                    use sys_bar(health, MAX_HEALTH, "#ff6b81", 200)
                    use sys_bar(xp % 60, 60, "#6fd0ff", 200)


screen sys_bar(value, full, color, wide, tall=10):
    fixed:
        xysize (wide, tall)
        add Solid("#00000088")
        add Solid(color) xsize max(1, int(wide * value / float(full)))


screen quest_toast(number):
    zorder 70
    frame at rising:
        align (1.0, 0.0)
        offset (-26, 22)
        xmaximum 820
        style "sys_panel"
        background Frame("gui/sys/card_ex.png", 40, 40)
        padding (36, 20, 36, 22)
        vbox:
            spacing 4
            text _("Нове завдання") style "sys_small"
            text QUESTS[number][0] style "sys_head"
            text QUESTS[number][1] style "sys_small"
    timer 4.0 action Hide("quest_toast", dissolve)


screen quest_done(number, gained, money):
    modal True
    zorder 80
    use sys_shade
    frame at opening:
        style "sys_panel"
        align (0.5, 0.46)
        xsize 1320
        vbox:
            xfill True
            spacing 22
            text _("Завдання виконано") style "sys_small" xalign 0.5
            text QUESTS[number][0] style "sys_title" xalign 0.5 textalign 0.5
            hbox:
                xalign 0.5
                spacing 44
                for n, (key, name) in enumerate(QUESTS[number][2]):
                    vbox at rising(0.15 + n * 0.12):
                        spacing 10
                        xsize 300
                        add Transform(item_icon(key), xysize=(160, 160)) xalign 0.5
                        text name style "sys_small" xalign 0.5 textalign 0.5
                if money:
                    vbox at rising(0.35):
                        spacing 10
                        xsize 220
                        add Transform("images/item/coin.png", xysize=(160, 160)) xalign 0.5
                        text _("[thousands(money)] монет") style "sys_small" xalign 0.5 textalign 0.5
                if gained:
                    vbox at rising(0.45):
                        spacing 10
                        xsize 220
                        add Transform("images/skill/double.png", xysize=(160, 160)) xalign 0.5
                        text _("[gained] досвіду") style "sys_small" xalign 0.5
            textbutton _("Забрати") style "sys_button" text_style "sys_button_text" xalign 0.5 id "go" action Return()


# Окно вибору: дванадцять карток ліворуч, пояснення праворуч.
screen skill_select():
    modal True
    zorder 80
    default seen = offer[0]
    use sys_shade
    hbox:
        pos (60, 24)
        spacing 30
        text _("Сховище богині") style "sys_title"
        text _("Випало 12 із 18. Обери від однієї до шести.") style "sys_small" yalign 0.65
    grid 4 3:
        pos (44, 116)
        spacing 12
        for n, key in enumerate(offer):
            $ rank, name, about, how = SKILLS[key]
            $ on = key in skills
            button at rising(0.03 * n):
                id "skill_%d" % n
                xysize (306, 262)
                padding (18, 18, 18, 14)
                background Frame("gui/sys/card_%s%s.png" % (rank, "_on" if on else ""), 40, 40)
                hover_foreground "#ffffff10"
                action [SetScreenVariable("seen", key), Function(pick, key)]
                add Transform("images/skill/%s.png" % key, xysize=(124, 124)) xalign 0.5
                text rank.upper() style "sys_head" size 32 xalign 1.0 color ("#ffc46b" if rank == "ex" else "#b9a2ff")
                text name style "sys_text" size 27 align (0.5, 1.0) textalign 0.5 line_spacing -4 adjust_spacing False
    frame:
        style "sys_panel"
        pos (1330, 116)
        xysize (546, 810)
        padding (48, 44, 48, 40)
        $ rank, name, about, how = SKILLS[seen]
        vbox:
            xfill True
            spacing 16
            add Transform("images/skill/%s.png" % seen, xysize=(150, 150)) xalign 0.5
            text name style "sys_head" size 38 xalign 0.5 textalign 0.5
            text about style "sys_text" size 30
            text _("Якщо не взяти, пробудиться так:") style "sys_small" size 25 color "#8fd6ff"
            text how style "sys_small" size 27
    hbox:
        pos (60, 954)
        spacing 20
        for n in range(PICK):
            if n < len(skills):
                add Transform("images/skill/%s.png" % skills[n], xysize=(88, 88)) at opening
            else:
                add Transform("images/item/lock.png", xysize=(88, 88), alpha=0.35)
        text "%d / %d" % (len(skills), PICK) style "sys_title" yalign 0.5
    textbutton _("Підписати"):
        id "go"
        style "sys_button"
        text_style "sys_button_text"
        pos (1330, 948)
        xsize 546
        sensitive bool(skills)
        action Return()


screen awaken_window(key):
    modal True
    zorder 85
    use sys_shade
    $ rank, name, about, how = SKILLS[key]
    frame at opening:
        style "sys_panel"
        align (0.5, 0.45)
        xsize 1120
        vbox:
            xfill True
            spacing 20
            text (_("Дракон склав тобі клятву") if key in EARNED else _("Навичка пробудилася сама")) style "sys_small" xalign 0.5
            fixed:
                xysize (190, 190)
                xalign 0.5
                add Transform("images/skill/%s.png" % key, xysize=(170, 170)) at beating:
                    pos (95, 95)
            text name style "sys_title" xalign 0.5 textalign 0.5
            text about style "sys_text" xalign 0.5 textalign 0.5
            text _("Чужа Оцінка її поки не бачить.") style "sys_small" xalign 0.5
            textbutton _("Прийняти") style "sys_button" text_style "sys_button_text" xalign 0.5 id "go" action Return()


# Вікно героя. У навчанні lesson=True: далі можна лише з мечем у руках.
screen sys_menu(tab="state", lesson=False):
    modal True
    zorder 82
    default page = tab
    default seen = None
    use sys_shade
    frame at opening:
        style "sys_panel"
        align (0.5, 0.4)
        xysize (1640, 830)
        vbox:
            spacing 26
            hbox:
                spacing 14
                for code, name in (("state", _("Стан")), ("skills", _("Навички")), ("bag", _("Сумка")), ("quests", _("Завдання"))):
                    textbutton name style "sys_button" text_style "sys_button_text" selected page == code action [Play("sound", "audio/page.ogg"), SetScreenVariable("page", code), SetScreenVariable("seen", None)] xsize 366 id "tab_%s" % code
            if page == "state":
                hbox:
                    spacing 50
                    vbox:
                        spacing 18
                        xsize 660
                        text (hero or _("Герой")) style "sys_title"
                        text _("Рівень [level()] · Людина · Гість з іншого світу") style "sys_text"
                        text _("Здоров’я [health] / 100") style "sys_text"
                        use sys_bar(health, MAX_HEALTH, "#ff6b81", 640, 18)
                        text _("Досвід [xp % 60] / 60") style "sys_text"
                        use sys_bar(xp % 60, 60, "#6fd0ff", 640, 18)
                        text _("Монети: [thousands(coins)]") style "sys_text"
                    vbox:
                        spacing 18
                        text _("Споряджено") style "sys_head"
                        if worn:
                            for key in worn:
                                hbox:
                                    spacing 20
                                    add Transform(item_icon(key), xysize=(100, 100))
                                    text ITEMS[key][0] style "sys_text" yalign 0.5 xsize 230
                        else:
                            text _("Поки що нічого.") style "sys_small"
                        null width 370
                    add Crop((72, 0, 830, 1040), "images/hero.webp") zoom 0.54 xoffset -58 yoffset 65
            elif page == "skills":
                viewport:
                    mousewheel True
                    draggable True
                    scrollbars "vertical"
                    ysize 560
                    vbox:
                        spacing 22
                        for key in skills + awakened:
                            hbox:
                                spacing 26
                                add Transform("images/skill/%s.png" % key, xysize=(110, 110))
                                vbox:
                                    xsize 1280
                                    text SKILLS[key][1] style "sys_head" size 36 color ("#ffc46b" if SKILLS[key][0] == "ex" else "#b9a2ff")
                                    text SKILLS[key][2] style "sys_text" size 29
            elif page == "bag":
                hbox:
                    spacing 50
                    vpgrid:
                        cols 4
                        spacing 18
                        xsize 780
                        ysize 560
                        mousewheel True
                        draggable True
                        scrollbars ("vertical" if len(bag) > 12 else None)
                        for key in bag:
                            button:
                                id "item_%s" % key
                                xysize (170, 170)
                                padding (0, 0)
                                background None
                                action SetScreenVariable("seen", key)
                                add Transform(item_icon(key), xysize=(150, 150)) align (0.5, 0.5)
                                if seen == key:
                                    add Transform("images/spark.png", xysize=(60, 60)) align (1.0, 0.0)
                                if bag[key] > 1:
                                    text "×%d" % bag[key] style "sys_text" align (0.95, 0.95) outlines [(3, "#120d2e", 0, 0)]
                    vbox:
                        xsize 660
                        spacing 18
                        if seen in bag:
                            text ITEMS[seen][0] style "sys_title" size 46
                            text ITEMS[seen][1] style "sys_text"
                            if seen == "potion":
                                textbutton _("Випити") style "sys_button" text_style "sys_button_text" sensitive health < MAX_HEALTH action Function(drink) id "use"
                            elif seen == "sword":
                                textbutton (_("У руках") if "sword" in worn else _("Узяти в руки")) style "sys_button" text_style "sys_button_text" sensitive "sword" not in worn action Function(wear, "sword") id "use"
                        elif lesson:
                            text _("Торкнися меча й візьми його в руки. Зілля поверне здоров’я.") style "sys_text"
                        else:
                            text _("Торкнися речі, щоб роздивитися.") style "sys_small"
            else:
                viewport:
                    mousewheel True
                    draggable True
                    scrollbars "vertical"
                    yinitial 1.0
                    ysize 560
                    vbox:
                        spacing 16
                        for n, q in enumerate(QUESTS[:quest + 1]):
                            hbox:
                                spacing 24
                                add Transform("images/item/%s.png" % ("coin" if n < quest else "map"), xysize=(72, 72))
                                vbox:
                                    text q[0] style "sys_text" color ("#9d94bd" if n < quest else "#ffe3a0")
                                    text q[1] style "sys_small" size 25
    textbutton (_("У дорогу") if lesson else _("Закрити")):
        id "go"
        style "sys_button"
        text_style "sys_button_text"
        align (0.5, 0.95)
        xsize 420
        sensitive (not lesson or "sword" in worn)
        action (Return() if lesson else Hide("sys_menu", dissolve))
    if not lesson:
        key "game_menu" action Hide("sys_menu")


# Луг: торкнися трьох блискіток.
screen search():
    modal True
    zorder 50
    default found = []
    for key, x, y in (("bag", 560, 800), ("sword", 250, 620), ("ring", 1130, 890)):
        if key not in found:
            button:
                id "find_%s" % key
                pos (x, y)
                anchor (0.5, 0.5)
                xysize (210, 210)
                background None
                action [AddToSet(found, key), Function(take, key), Play("sound", "audio/chime.ogg")]
                alt ITEMS.get(key, (_("Сумка новачка"),))[0]
                add Transform("images/spark.png", xysize=(170, 170)) at beating:
                    pos (105, 105)
                add Transform("images/item/%s.png" % key, xysize=(96, 96)) align (0.5, 0.5)
    frame at rising:
        align (0.5, 0.05)
        background Frame("gui/sys/card_ex.png", 40, 40)
        padding (46, 22, 46, 24)
        text _("Знайди три речі, що блищать: [len(found)] / 3") style "sys_text" size 38
    if len(found) == 3:
        timer 0.6 action Return()


# Де на малюнку обличчя: ліво, верх, ширина, висота.
define FACES = {"sein": (315, 20, 344, 300), "lisa": (315, 146, 344, 300), "nei": (330, 60, 344, 300), "soara": (315, 60, 344, 300)}

# Системний Огляд звичайних людей.
screen inspect(rows):
    modal True
    zorder 80
    add "#0a072088"
    hbox at opening:
        align (0.5, 0.42)
        spacing 20
        for face, name, lv, role, note in rows:
            frame:
                style "sys_panel"
                xysize (436, 700)
                padding (46, 40, 40, 40)
                vbox:
                    spacing 10
                    add Crop(FACES[face], "images/%s.webp" % face) xalign 0.5
                    text name style "sys_title" size 50
                    text _("Рівень [lv]") style "sys_text" color "#8fd6ff"
                    text role style "sys_text"
                    text note style "sys_small"
    textbutton _("Закрити") style "sys_button" text_style "sys_button_text" align (0.5, 0.9) id "go" action Return()


# Чужа Система сповіщає про себе, а ми підглядаємо.
screen alien_note(head, lines):
    modal True
    zorder 80
    add "#1a0408a0"
    frame at torn:
        background Frame("gui/sys/panel_alien.png", 100, 100)
        align (0.5, 0.36)
        xsize 1300
        padding (80, 64, 70, 60)
        vbox:
            spacing 20
            text head style "alien_text" size 38 color "#ff8a6b"
            for line in lines:
                text line style "alien_text" size 30 line_spacing 4
    textbutton _("Закрити") style "sys_button" text_style "sys_button_text" align (0.5, 0.86) id "go" action Return()


# Чужа Система: інший колір, інший шрифт, і вона рве наше вікно.
screen conflict(rows, talents):
    modal True
    zorder 80
    add "#1a0408c8"
    frame at dying:
        style "sys_panel"
        align (0.12, 0.2)
        xysize (820, 460)
        vbox:
            spacing 16
            text _("Системний Огляд") style "sys_title"
            text _("Помилка. Ціль має власну Систему.") style "sys_text"
            text "█▓▒░  ?? / ??  ░▒▓█" style "alien_text" color "#6fd0ff"
    frame at torn:
        background Frame("gui/sys/panel_alien.png", 100, 100)
        align (0.62, 0.36)
        xysize (1240, 680)
        padding (70, 58, 60, 50)
        vbox:
            spacing 13
            text _("ВИЯВЛЕНО СТОРОННЮ СИСТЕМУ") style "alien_text" size 38 color "#ff8a6b"
            for label, value in rows:
                hbox:
                    fixed:
                        xysize (230, 44)
                        text label style "alien_text" yalign 0.5 color "#d18a80"
                    text value style "alien_text" size (46 if value == "300" else 30) yalign 0.5
            null height 4
            text talents style "alien_text" size 26 line_spacing 4
    textbutton _("Закрити") style "sys_button" text_style "sys_button_text" align (0.62, 0.86) id "go" action Return()


################################################################################
## Бій
################################################################################

screen battle():
    zorder 50
    modal True
    $ f = fight
    $ places = f.places()
    # Соратників намальовано до колін, тож їхній низ за панеллю.
    if f.team:
        for name, (x, y, zoom) in zip(f.team, ranks(len(f.team), 30, 930, 830, 0.58)):
            add name:
                pos (x, 770)
                anchor (0.5, 1.0)
                zoom zoom
    # Пси: торкнися, щоб обрати ціль.
    for i in f.order():
        $ hound = f.pack[i]
        $ x, y, zoom = places[i]
        $ side = -1 if f.team else 1
        if hound.life > 0 or [h for h in f.hits if h[0] == i]:
            add "images/shadow.png":
                pos (x, y - int(18 * zoom))
                anchor (0.5, 0.5)
                xysize (int(820 * zoom), int(130 * zoom))
            button:
                id "hound_%d" % i
                pos (x, y)
                anchor (0.5, 1.0)
                xysize (int(f.size_of(i)[0] * zoom), int(f.size_of(i)[1] * zoom))
                background None
                padding (0, 0)
                action Function(f.aim, i)
                sensitive not f.busy
                # Поза підказує хід: притиснувся — стрибне, вишкірився — вкусить, злякався — оглушений.
                if [h for h in f.hits if h[0] == i]:
                    add Transform(f.look(i, "hurt"), zoom=zoom, xzoom=side) at hound_hit:
                        align (0.5, 1.0)
                elif hound.open:
                    add Transform(f.look(i, "open"), zoom=zoom, xzoom=side) at hound_idle(0):
                        align (0.5, 1.0)
                elif i == f.attacker and f.intent == "leap" and not f.busy:
                    add Transform(f.look(i, "leap"), zoom=zoom, xzoom=side) at hound_crouch:
                        align (0.5, 1.0)
                elif i == f.attacker and not f.busy:
                    add Transform(f.look(i, "bite"), zoom=zoom, xzoom=side) at hound_idle(0):
                        align (0.5, 1.0)
                else:
                    add Transform(f.look(i, "idle"), zoom=zoom, xzoom=side) at hound_idle(i * 0.3):
                        align (0.5, 1.0)
            $ wide = min(f.wide, int(f.size_of(i)[0] * 0.55 * zoom))
            vbox:
                pos (x, y - int((f.size_of(i)[1] - 2) * zoom))
                anchor (0.5, 1.0)
                spacing 8
                if i == f.attacker and not f.busy and not hound.open:
                    add Transform(f.icons[f.intent], xysize=(wide // 3, wide // 3)) xalign 0.5
                elif hound.open:
                    add Transform("images/item/stun.png", xysize=(wide // 3, wide // 3)) xalign 0.5
                fixed:
                    xysize (wide, 20)
                    xalign 0.5
                    use sys_bar(hound.life, hound.full, "#ffe3a0" if i == f.target else "#c0596b", wide, 20)
    for i, amount, crit in f.hits:
        $ x, y, zoom = places[i]
        text ("%d!" % amount if crit else "%d" % amount) at fly_number:
            style "sys_title"
            size (110 if crit else 76)
            color ("#ffcf4d" if crit else "#ffffff")
            pos (x, y - int((f.size_of(i)[1] - 152) * zoom))
            xanchor 0.5
        if f.slash:
            add Transform("images/slash.png", zoom=zoom / 0.74) at cut:
                pos (x, y - int(300 * zoom))
                anchor (0.5, 0.5)
    if owns("spirit"):
        add "spirit " + f.spirit() at hover:
            pos (1680, 16)
            zoom 0.32
    # Панель героя.
    frame:
        style "sys_panel"
        background Frame("gui/sys/panel.png", 100, 100)
        align (0.5, 1.0)
        yoffset 24
        xysize (1880, 370)
        padding (84, 40, 64, 40)
        vbox:
            spacing 18
            hbox:
                spacing 40
                vbox:
                    spacing 8
                    text _("Здоров’я [health]") style "sys_text"
                    use sys_bar(health, MAX_HEALTH, "#ff6b81" if health > 30 else "#ff2b3f", 420, 22)
                vbox:
                    yalign 0.5
                    xsize 1250
                    text f.word style "sys_text" size 38
                    if f.aside:
                        text f.aside style "sys_small" color "#8fd6ff"
            hbox:
                spacing 14
                button:
                    id "act_strike"
                    style "sys_button"
                    ysize 124
                    padding (54, 6, 58, 6)
                    sensitive not f.busy
                    action Return("strike")
                    hbox:
                        yalign 0.5
                        spacing 12
                        add Transform("images/item/sword.png", xysize=(96, 96)) yalign 0.5
                        text _("Удар") style "sys_button_text" yalign 0.5
                button:
                    id "act_dodge"
                    style "sys_button"
                    ysize 124
                    padding (54, 6, 58, 6)
                    sensitive not f.busy
                    action Return("dodge")
                    hbox:
                        yalign 0.5
                        spacing 12
                        add Transform("images/item/dodge.png", xysize=(96, 96)) yalign 0.5
                        text _("Ухил") style "sys_button_text" yalign 0.5
                for key in ("blade", "dash", "flurry", "tea"):
                    if owns(key):
                        button:
                            id "act_%s" % key
                            style "sys_button"
                            xysize (150, 124)
                            padding (30, 6)
                            sensitive not f.busy and key not in f.wait
                            action Return(key)
                            alt SKILLS[key][1]
                            add Transform("images/skill/%s.png" % key, xysize=(110, 110), alpha=(0.35 if key in f.wait else 1.0)) align (0.5, 0.5)
                            if key in f.wait:
                                text "%d" % f.wait[key] style "sys_title" align (0.5, 0.5)
                if bag.get("potion"):
                    button:
                        id "act_potion"
                        style "sys_button"
                        xysize (150, 124)
                        padding (30, 6)
                        sensitive not f.busy and health < MAX_HEALTH
                        action Return("potion")
                        alt ITEMS["potion"][0]
                        add Transform("images/item/potion.png", xysize=(110, 110)) align (0.5, 0.5)
                        text "×%d" % bag["potion"] style "sys_text" align (0.95, 0.95)


# Бій: показує хід, відповідь пса й готує наступний. Поразка перемотує бій: на смерть богиня вже не має бланків.
label battle_hounds(team=()):
    call battle("Fight", team, "battle_rewind")
    return

# kind — "Fight" (пси), "Duel" (дракон) чи ключ із FOES, rewind — мітка, куди богиня перемотує після поразки.
label battle(kind, team, rewind):
    $ quick_menu = False
    window hide
    camera at battle_view
    $ before = dict(bag)
    label .again:
        $ fight = new_fight(kind, team)
        $ health = MAX_HEALTH
        show screen battle
    label .turn:
        $ renpy.block_rollback()
        $ move = ui.interact()
        $ fight.busy = True
        $ fight.act(move)
        if move in ("blade", "flurry"):
            play sound blade
        elif fight.slash:
            play sound hit
        elif move == "dodge":
            play sound swing
        elif move == "tea":
            play sound chime
        $ renpy.pause(0.55, modal=False)
        if fight.over():
            jump .won
        $ wounded = health
        $ fell = fight.answer(move == "dodge")
        if health < wounded or (move == "dodge" and not fell):
            # Голос ворога — окремим каналом, щоб удар його не обривав.
            $ renpy.play("audio/%s.ogg" % fight.voice, "audio")
        if health < wounded:
            play sound wood
            with hpunch
        elif fight.word in (fight.say("crash"), fight.say("broken")) or fight.hits:
            play sound hit
        $ renpy.pause(0.8, modal=False)
        if fell:
            jump .lost
        if fight.over():
            jump .won
        $ fight.prepare()
        $ fight.busy = False
        if owns("spirit") and fight.turn in (1, 3, 5):
            $ fight.aside = fight.grumbles()[fight.turn // 2]
        elif owns("language") and fight.turn in (1, 2, 4):
            $ fight.aside = fight.growls()[fight.turn // 2]
        jump .turn
    label .lost:
        hide screen battle
        call expression rewind
        $ bag = dict(before)
        jump .again
    label .won:
        $ renpy.pause(0.4, modal=False)
        hide screen battle
        camera
        with dissolve
        $ health = MAX_HEALTH
        $ quick_menu = True
        $ renpy.block_rollback()
        return


################################################################################
## Погоня за гобліном
################################################################################

screen chase(step, lost):
    modal True
    zorder 50
    $ clue, right = TRACKS[step]
    add "#0a072066"
    frame at opening:
        style "sys_panel"
        align (0.5, 0.36)
        xsize 1360
        vbox:
            xfill True
            spacing 30
            hbox:
                xalign 0.5
                spacing 26
                for n in range(len(TRACKS) + 1):
                    add Transform("images/item/%s.png" % ("bag" if n == len(TRACKS) else "map"), xysize=(96, 96), alpha=(1.0 if n <= step else 0.4))
            text clue style "sys_text" size 38 xalign 0.5 textalign 0.5
            if owns("detector"):
                text (_("Детектор: ліворуч пастка.") if right else _("Детектор: праворуч нікого.")) style "sys_text" color "#8fd6ff" xalign 0.5
            hbox:
                xalign 0.5
                spacing 60
                textbutton _("Ліворуч") style "sys_button" text_style "sys_button_text" xsize 420 action Return(0) id "way_0"
                textbutton _("Праворуч") style "sys_button" text_style "sys_button_text" xsize 420 action Return(1) id "way_1"
            if lost:
                text _("Не туди. Гоблін виграв трохи часу.") style "sys_small" xalign 0.5


screen grab(slow, wide, mark="images/item/bag.png", hint=_("Перехопи, коли мішок буде в золотому полі!"), act=_("Хапай!")):
    modal True
    zorder 50
    default started = time.time()
    frame at opening:
        style "sys_panel"
        align (0.5, 0.9)
        xysize (1400, 470)
        vbox:
            xfill True
            spacing 20
            text hint style "sys_text" size 38 xalign 0.5
            fixed:
                xysize (1200, 160)
                xalign 0.5
                add Solid("#00000077") pos (0, 60) xysize (1200, 40)
                add Solid("#e7c06acc") pos (int(80 + 1040 * (0.5 - wide)), 40) xysize (int(2080 * wide), 80)
                add Runner(started, slow, mark)
            textbutton act style "sys_button" text_style "sys_button_text" xalign 0.5 xsize 460 id "go" action Function(caught, started, slow, wide)


label chase_goblin:
    $ quick_menu = False
    $ step = 0
    $ misses = 0
    window hide
    while step < len(TRACKS):
        $ lost = False
        label .fork:
            call screen chase(step, lost)
            if _return != TRACKS[step][1]:
                $ lost = True
                $ misses += 1
                play sound wood
                jump .fork
        play sound chime
        $ step += 1
    show goblin at short with dissolve
    $ tries = 0
    if not owns("dash"):
        label .grab:
            call screen grab(1.1 + 0.3 * tries + (0.2 if misses == 0 else 0), 0.09 + 0.05 * tries)
            if not _return and tries < 2:
                $ tries += 1
                play sound wood
                with hpunch
                jump .grab
    play sound hit
    with vpunch
    $ quick_menu = True
    $ renpy.block_rollback()
    return


################################################################################
## Виклики з сюжету
################################################################################

label quest_open(number):
    $ quest = number
    play sound chime
    show screen quest_toast(number)
    return

label quest_close(number):
    hide screen quest_toast
    $ gained, money = finish_quest(number)
    play sound name_glow
    window hide
    call screen quest_done(number, gained, money)
    $ renpy.block_rollback()
    return

label awaken(key):
    if not owns(key):
        $ awakened.append(key)
        play sound name_glow
        window hide
        call screen awaken_window(key)
        $ renpy.block_rollback()
    return
