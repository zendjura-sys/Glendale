"""Моди: читає ZIP, перевіряє його й розбирає сценарій. Ren'Py тут не потрібен.

Мод — це лише дані: текст, малюнки, звук. Код із мода ніколи не виконується: сценарій розбираємо самі,
а архів не розпаковуємо, файли з нього читає сама гра. Опис для авторів — на сайті, «Розробникам → Моди».
"""
import io
import json
import os
import re
import struct
import threading
import zipfile

GAME = "wrong-system"
PICTURES = (".webp", ".png", ".jpg", ".jpeg")
SOUNDS = (".ogg", ".opus", ".mp3")
MB = 1024 * 1024
MAX_ZIP, MAX_FILE, MAX_TOTAL, MAX_FILES = 200 * MB, 40 * MB, 300 * MB, 2000
MAX_SIDE, MAX_TEXT, MAX_LINES = 4096, 2 * MB, 40000

HEROES = ("elia", "toru", "kaede", "sein", "lisa", "nei", "soara", "merchant", "goblin", "me")
TURNS = ("dissolve", "none", "clock", "flame", "portal", "page")
PLACES = ("left", "center", "right")
STYLES = re.compile(r"/?[bius]|/?color|color=#[0-9a-fA-F]{6}|/?size|size=[+-]\d{1,2}|w|p|nw")
WORD = re.compile(r"[a-z][a-z0-9_]{0,39}")
TEST = re.compile(r"([a-z][a-z0-9_]{0,39}) *(>=|<=|==|!=|>|<) *(\S.*)")
SAFE_PATH = re.compile(r"(?:images|audio|story)/[\w .()+-]+(?:/[\w .()+-]+)*")


class ModError(Exception):
    """Перше — готовий рядок для перекладу, далі — те, що в нього вставити. where — файл і рядок сценарію."""

    where = None

    def words(self, translate=str):
        text = translate(self.args[0]) % self.args[1:]
        if self.where:
            text = "%s, %s: %s" % (self.where[0], translate("рядок %d") % self.where[1], text)
        return clean(text, 600)

    def __str__(self):
        return self.words()


def picture_size(data):
    """Ширина й висота з заголовка файлу: величезний малюнок відкидаємо ще до розпакування."""
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", data[16:24])
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        kind = data[12:16]
        if kind == b"VP8X":
            return 1 + int.from_bytes(data[24:27], "little"), 1 + int.from_bytes(data[27:30], "little")
        if kind == b"VP8L":
            bits = int.from_bytes(data[21:25], "little")
            return 1 + (bits & 0x3FFF), 1 + (bits >> 14 & 0x3FFF)
        if kind == b"VP8 ":
            wide, tall = struct.unpack("<HH", data[26:30])
            return wide & 0x3FFF, tall & 0x3FFF
    if data[:2] == b"\xff\xd8":
        at = 2
        while at + 9 < len(data) and data[at] == 0xFF:
            if 0xC0 <= data[at + 1] <= 0xCF and data[at + 1] not in (0xC4, 0xC8, 0xCC):
                tall, wide = struct.unpack(">HH", data[at + 5:at + 9])
                return wide, tall
            at += 2 + struct.unpack(">H", data[at + 2:at + 4])[0]
    return None


def clean(text, limit):
    """Рядок для екрана: одним рядком і без знаків, які рушій читає як команди."""
    return re.sub(r"[\x00-\x1f{}]+", " ", str(text)).replace("[", "(").replace("]", ")").strip()[:limit]


def own_language(text, lang):
    """«українська¦російська¦англійська» або одна мова на всіх."""
    parts = text.split("¦")
    return parts[{"russian": 1, "english": 2}.get(lang, 0)].strip() if len(parts) == 3 else text


class Mod:
    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        try:
            if os.path.getsize(path) > MAX_ZIP:
                raise ModError("Архів завеликий: дозволено до %d МБ.", MAX_ZIP // MB)
            self.zip = zipfile.ZipFile(path)
        except (zipfile.BadZipFile, OSError, ValueError):
            raise ModError("Це не ZIP-архів або він пошкоджений.")
        try:
            self.files = self.collect()
            self.read_card()
        except BaseException:
            self.zip.close()
            raise

    def collect(self):
        """Назва в грі → запис в архіві. Беремо лише відомі файли в трьох теках, решту не чіпаємо."""
        infos = [i for i in self.zip.infolist() if not i.is_dir()]
        if len(infos) > MAX_FILES:
            raise ModError("Забагато файлів: дозволено до %d.", MAX_FILES)
        cards = [i.filename for i in infos if i.filename.split("/")[-1] == "mod.json" and i.filename.count("/") < 2
                 and not i.filename.startswith("__MACOSX")]
        if len(cards) != 1:
            raise ModError("В архіві немає файлу mod.json.")
        # Часто пакують теку цілком: тоді все лежить на рівень глибше.
        root, found, total = cards[0][:-len("mod.json")], {}, 0
        for info in infos:
            name = info.filename[len(root):]
            if not info.filename.startswith(root):
                continue
            known = name == "mod.json" or SAFE_PATH.fullmatch(name) and ".." not in name and name.lower().endswith(
                {"images": PICTURES, "audio": SOUNDS, "story": (".txt",)}[name.split("/")[0]])
            if not known:
                continue
            if info.flag_bits & 1:
                raise ModError("Архів під паролем. Зніми пароль.")
            if info.file_size > MAX_FILE:
                raise ModError("Файл %s завеликий: дозволено до %d МБ.", name, MAX_FILE // MB)
            total += info.file_size
            found[name.lower()] = info
        if total > MAX_TOTAL:
            raise ModError("Мод завеликий: дозволено до %d МБ.", MAX_TOTAL // MB)
        return found

    def read(self, name, limit=MAX_FILE + 1):
        try:
            with self.lock, self.zip.open(self.files[name]) as source:
                data = source.read(limit)
        except (zipfile.BadZipFile, OSError, ValueError, NotImplementedError, RuntimeError, EOFError):
            raise ModError("Файл %s пошкоджений.", name)
        except Exception as error:
            # Помилка розпакування: zlib.error, lzma.LZMAError.
            if type(error).__name__ in ("error", "LZMAError"):
                raise ModError("Файл %s пошкоджений.", name)
            raise
        if len(data) > MAX_FILE:
            raise ModError("Файл %s завеликий: дозволено до %d МБ.", name, MAX_FILE // MB)
        return data

    def text(self, name):
        try:
            return self.read(name).decode("utf-8-sig")
        except UnicodeDecodeError:
            raise ModError("Файл %s має бути в кодуванні UTF-8.", name)

    def read_card(self):
        try:
            card = json.loads(self.text("mod.json"))
        except (ValueError, RecursionError):
            raise ModError("Файл mod.json записано з помилкою.")
        if not isinstance(card, dict) or not isinstance(card.get("id"), str) or not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,39}", card["id"]):
            raise ModError("У mod.json потрібен id: латинські літери, цифри й дефіс.")
        if card.get("game") != GAME:
            raise ModError("Цей мод зроблено для іншої гри.")
        if card.get("format") != 1:
            raise ModError("Цей мод потребує новішої версії гри.")
        if not str(card.get("name") or "").strip():
            raise ModError("У mod.json немає назви мода.")
        self.id = card["id"]
        self.name, self.author = clean(card["name"], 200), clean(card.get("author") or "", 60)
        self.version, self.about = clean(card.get("version") or "1", 20), clean(card.get("about") or "", 900)
        self.start = str(card.get("start") or "start")
        self.cover = self.find("images", str(card.get("cover") or "cover"))

    def find(self, folder, name):
        """Файл за назвою без розширення: `sea` → images/sea.webp."""
        name = name.lower()
        for ending in PICTURES if folder == "images" else SOUNDS:
            for full in ("%s/%s%s" % (folder, name, ending), name if name.startswith(folder + "/") and name.endswith(ending) else ""):
                if full in self.files:
                    return full
        return None

    def check(self, has_game_file):
        """Повна перевірка: усі малюнки й увесь сценарій. Повертає розібраний сценарій."""
        for name in self.files:
            if name.startswith("images/"):
                size = picture_size(self.read(name, MB))
                if not size:
                    raise ModError("Малюнок %s пошкоджений.", name)
                if max(size) > MAX_SIDE:
                    raise ModError("Малюнок %s завеликий: сторона до %d точок.", name, MAX_SIDE)
        return Script(self, has_game_file)


class Script:
    """Сценарій: мітка → список кроків. Крок — кортеж (команда, …)."""

    def __init__(self, mod, has_game_file):
        self.mod, self.has = mod, has_game_file
        self.labels, self.order, self.heroes, self.names, self.faces = {}, [], {}, set(), {}
        self.where = ("mod.json", 0)
        self.choice = None
        jumps, texts = [], []
        self.jumps, self.texts = jumps, texts
        stories = sorted(n for n in mod.files if n.startswith("story/"))
        if not stories:
            raise ModError("У теці story немає жодного файлу .txt.")
        lines = []
        for name in stories:
            lines += [(name, n, line.strip()) for n, line in enumerate(mod.text(name).splitlines(), 1)]
        if len(lines) > MAX_LINES:
            raise ModError("Сценарій задовгий: дозволено до %d рядків.", MAX_LINES)
        # Героїв читаємо наперед: файл із ними може стояти будь-де.
        for name, number, line in lines:
            if line.startswith("hero "):
                self.where = (name, number)
                self.add_hero(line[5:].strip())
        for name, number, line in lines:
            self.where = (name, number)
            if line and not line.startswith("#") and not line.startswith("hero "):
                self.add(line)
        for where, label in jumps:
            self.where = where
            if label not in self.labels:
                self.fail("немає мітки %s", label)
        for where, text in texts:
            self.where = where
            self.check_text(text)
        if mod.start not in self.labels:
            self.where = ("mod.json", 0)
            self.fail("немає мітки %s", mod.start)
        del self.jumps, self.texts, self.has

    def fail(self, message, *args):
        error = ModError(message, *args)
        error.where = self.where
        raise error

    def add_hero(self, rest):
        found = re.fullmatch(r'([a-z][a-z0-9_]{0,39}) +"([^"]+)"(?: +(#[0-9a-fA-F]{6}))?', rest)
        if not found:
            self.fail('герой пишеться так: hero anna "Анна" #ffcc88')
        self.heroes[found[1]] = (clean(found[2], 120), found[3] or "#ffe3a0")

    def word(self, text, what):
        if not WORD.fullmatch(text):
            self.fail("%s — лише малі латинські літери, цифри та _", what)
        return text

    def say_text(self, text):
        if not text:
            self.fail("порожня репліка")
        self.texts.append((self.where, text))
        return text

    def check_text(self, text):
        for tag in re.findall(r"\{([^{}]*)\}", text):
            if not STYLES.fullmatch(tag) and tag not in self.names:
                self.fail("невідома позначка %s", tag)
        # Кожну відкриту позначку треба закрити, інакше рушій зупиниться.
        for part in text.split("¦"):
            open_tags = []
            for tag in re.findall(r"\{([^{}]*)\}", part):
                kind = tag.split("=")[0]
                if kind in ("b", "i", "u", "s", "color", "size") and (kind not in ("color", "size") or "=" in tag):
                    open_tags.append(kind)
                elif kind.startswith("/") and (not open_tags or open_tags.pop() != kind[1:]):
                    self.fail("позначку %s не відкрито", tag)
            if open_tags:
                self.fail("позначку %s не закрито", open_tags[-1])

    def target(self, label):
        self.jumps.append((self.where, self.word(label, "мітка")))
        return label

    def test(self, text):
        found = TEST.fullmatch(text.strip())
        if not found:
            self.fail("умова пишеться так: coins >= 5")
        return found[1], found[2], self.value(found[3])

    def value(self, text):
        text = text.strip()
        if re.fullmatch(r"-?\d{1,9}", text):
            return int(text)
        return clean(text, 60)

    def picture(self, *names):
        for name in names:
            if found := self.mod.find("images", name):
                return found
        return None

    def add(self, line):
        command, _, rest = line.partition(" ")
        rest = rest.strip()
        if command == "label":
            self.word(rest, "мітка")
            if rest in self.labels:
                self.fail("мітка %s уже є", rest)
            self.labels[rest] = []
            self.order.append(rest)
            self.choice = None
            return
        if not self.order:
            self.fail("спершу потрібна мітка: label start")
        if command == "*":
            if self.choice is None:
                self.fail("варіант має стояти одразу після choice")
            found = re.fullmatch(r"(.+?) *-> *([a-z][a-z0-9_]*)(?: +if +(.+))?", rest)
            if not found:
                self.fail("варіант пишеться так: * Текст -> мітка")
            self.choice.append((self.say_text(found[1]), self.target(found[2]), self.test(found[3]) if found[3] else None))
            return
        self.choice = None
        step = self.step(command, rest, line)
        self.labels[self.order[-1]].append(self.where + step)

    def step(self, command, rest, line):
        words = rest.split()
        if command == ">":
            return "say", None, None, self.say_text(rest)
        if command == "choice":
            self.choice = []
            return "choice", self.say_text(rest) if rest else None, self.choice
        if command == "scene":
            if not 1 <= len(words) <= 3:
                self.fail("місце пишеться так: scene sea dissolve")
            turn = words.pop() if len(words) > 1 and words[-1] in TURNS else "dissolve"
            return "scene", self.place(" ".join(words)), turn
        if command == "show":
            return self.show(words)
        if command == "hide" and len(words) == 1:
            return "hide", self.known(words[0])
        if command in ("music", "ambience", "sound") and len(words) == 1:
            if words[0] == "stop":
                return command, None
            found = self.mod.find("audio", words[0]) or self.has("audio/%s.ogg" % words[0]) and "game:audio/%s.ogg" % words[0]
            if not found:
                self.fail("немає звуку %s", words[0])
            return command, found
        if command == "title":
            parts = [p.strip() for p in rest.split("|")]
            if not 3 <= len(parts) <= 4 or len(parts) == 4 and parts[3] not in TURNS[2:]:
                self.fail("розділ пишеться так: title Розділ 1 | Назва | місце | portal")
            return "title", clean(parts[0], 200), clean(parts[1], 300), self.place(parts[2]), parts[3] if len(parts) == 4 else "page"
        if command in ("set", "add") and len(words) >= 2:
            name = self.word(words[0], "назва змінної")
            value = self.value(rest[len(name):])
            if command == "add" and not isinstance(value, int):
                self.fail("add додає лише число")
            self.names.add(name)
            return command, name, value
        if command == "ask" and len(words) >= 2:
            name = self.word(words[0], "назва змінної")
            self.names.add(name)
            return "ask", name, self.say_text(rest[len(name):].strip())
        if command == "if":
            test, arrow, label = rest.rpartition("->")
            if not arrow:
                self.fail("умова пишеться так: if coins >= 5 -> rich")
            return "if", self.test(test), self.target(label.strip())
        if command == "jump" and len(words) == 1:
            return "jump", self.target(words[0])
        if command == "pause" and re.fullmatch(r"\d{1,2}(\.\d)?", rest):
            return "pause", float(rest)
        if line in ("shake", "end"):
            return (line,)
        found = re.fullmatch(r"([a-z][a-z0-9_]*)(?: +([a-z][a-z0-9_]*))?: *(.*)", line)
        if found:
            hero = self.known(found[1])
            if found[2]:
                self.faces[hero, found[2]] = self.face(hero, found[2])
            return "say", hero, found[2], self.say_text(found[3])
        self.fail("не розумію команду «%s»", clean(command, 30))

    def known(self, hero):
        if hero not in self.heroes and hero not in HEROES and not self.has("face:" + hero):
            self.fail("немає героя %s", hero)
        return hero

    def place(self, name):
        if name == "black":
            return None
        found = self.picture(name)
        if not found and self.has("images/bg %s.jpg" % name):
            found = "game:images/bg %s.jpg" % name
        if not found:
            self.fail("немає малюнка %s", clean(name, 60))
        return found

    def face(self, hero, mood):
        """Малюнок героя: свій у моді або той, що вже є в грі."""
        own = self.picture("%s_%s" % (hero, mood) if mood else hero)
        if own:
            return own
        ready = "%s %s" % (hero, mood) if mood else hero
        if hero not in self.heroes and self.has("face:" + ready):
            return "game:" + ready
        self.fail("немає малюнка %s", "%s_%s" % (hero, mood) if mood else hero)

    def show(self, words):
        spot = words.pop() if words and words[-1] in PLACES else None
        if not 1 <= len(words) <= 2:
            self.fail("герой з’являється так: show anna joy left")
        hero = self.known(words[0])
        return "show", hero, self.face(hero, words[1] if len(words) == 2 else None), spot


def holds(test, values):
    """Чи виконується умова. Змінної ще не було — це нуль."""
    name, sign, right = test
    left = values.get(name, 0 if isinstance(right, int) else "")
    if sign == "==":
        return left == right
    if sign == "!=":
        return left != right
    if not isinstance(left, int) or not isinstance(right, int):
        return False
    return {">": left > right, "<": left < right, ">=": left >= right, "<=": left <= right}[sign]


def fill(text, values, lang):
    """Текст для екрана: мова гравця, змінні на місцях, квадратні дужки рушій не побачить."""
    text = own_language(text, lang).replace("[", "(").replace("]", ")")
    text = re.sub(r"\{([^{}]*)\}", lambda m: m[0] if STYLES.fullmatch(m[1]) else clean(values.get(m[1], 0), 60), text)
    # Самотня фігурна дужка для рушія — теж початок позначки.
    return re.sub(r"\{(?!(?:%s)\})" % STYLES.pattern, "(", text)


# Відкриті моди. Живуть поза збереженнями: тут файли, а не стан гри.
opened, scripts = {}, {}
chosen = ""


def forget(key):
    scripts.pop(key, None)
    if mod := opened.pop(key, None):
        mod.zip.close()


def scan(folder):
    """Усі моди в теці. Зіпсований файл пропускаємо."""
    fresh, known = {}, {mod.path: mod for mod in opened.values()}
    for name in sorted(os.listdir(folder)) if os.path.isdir(folder) else ():
        path = os.path.join(folder, name)
        if not name.lower().endswith(".zip"):
            continue
        try:
            mod = known.get(path) or Mod(path)
        except ModError:
            continue
        fresh[mod.id] = opened[mod.id] = mod
    for key in set(opened) - set(fresh):
        forget(key)
    return sorted(fresh.values(), key=lambda m: m.name.lower())


def install(source, folder, has_game_file):
    """Перевіряє архів і кладе його в теку гри. Старий мод із тим самим id замінює."""
    os.makedirs(folder, exist_ok=True)
    draft = os.path.join(folder, "draft.tmp")
    try:
        size = 0
        with open(draft, "wb") as copy:
            while piece := source.read(MB):
                size += len(piece)
                if size > MAX_ZIP:
                    raise ModError("Архів завеликий: дозволено до %d МБ.", MAX_ZIP // MB)
                copy.write(piece)
        mod = Mod(draft)
        try:
            mod.check(has_game_file)
        finally:
            mod.zip.close()
        forget(mod.id)
        os.replace(draft, os.path.join(folder, mod.id + ".zip"))
    finally:
        if os.path.exists(draft):
            os.unlink(draft)
    return mod.id


def remove(key, folder):
    if re.fullmatch(r"[a-z0-9][a-z0-9-]{1,39}", key):
        forget(key)
        path = os.path.join(folder, key + ".zip")
        if os.path.exists(path):
            os.unlink(path)


def split(name):
    """mods/<id>/images/sea.png → мод і назва в ньому."""
    if name.startswith("mods/"):
        key, _, inner = name[5:].partition("/")
        if key in opened and inner in opened[key].files:
            return opened[key], inner
    return None


def loadable(name):
    return split(name) is not None


def load(name):
    if found := split(name):
        try:
            return io.BytesIO(found[0].read(found[1]))
        except ModError:
            return None
    return None
