"""Перевірка модів без гри: python3 tools/test_modkit.py — добрий архів, зіпсовані й шкідливі."""
import io
import json
import pathlib
import struct
import sys
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "game"))
sys.dont_write_bytecode = True
import modkit  # noqa: E402

GAME = {"audio/%s.ogg" % n for n in ("shore_theme", "surf", "chime", "wood")} | {"images/bg road.jpg"} | {
    "face:me smile", "face:me joy", "face:kaede", "face:kaede joy"}
CARD = {"game": "wrong-system", "format": 1, "id": "probe", "name": "Проба"}
PNG = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR" + struct.pack(">II", 64, 64) + b"\x08\x06\0\0\0"


def archive(story="label start\n> Привіт", card=CARD, extra=(), root=""):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as pack:
        if card is not None:
            pack.writestr(root + "mod.json", card if isinstance(card, (str, bytes)) else json.dumps(card))
        if story is not None:
            pack.writestr(root + "story/a.txt", story)
        for name, data in extra:
            pack.writestr(root + name, data)
    return out.getvalue()


def install(data):
    with tempfile.TemporaryDirectory() as folder:
        try:
            key = modkit.install(io.BytesIO(data), folder, GAME.__contains__)
            assert [p.name for p in pathlib.Path(folder).iterdir()] == [key + ".zip"]
            mods = modkit.scan(folder)
            assert [m.id for m in mods] == [key]
            script = mods[0].check(GAME.__contains__)
            modkit.remove(key, folder)
            assert not any(pathlib.Path(folder).iterdir()) and not modkit.opened
            return script
        except modkit.ModError as error:
            assert not any(pathlib.Path(folder).iterdir()), "після відмови лишився файл"
            return str(error)


def refused(part, data):
    said = install(data)
    assert isinstance(said, str) and part in said, f"чекали «{part}», маємо {said!r}"


sample = install((ROOT / "mods/lantern.zip").read_bytes())
assert sample.order == ["start", "ask_around", "box", "light", "bright"], sample
# Архів із тією самою текою всередині теж годиться, а чужі файли нічого не ламають.
assert not isinstance(install(archive(root="my-mod/", extra=[("evil.rpy", "init python: 1/0"), ("images/x.exe", "MZ")])), str)

refused("не ZIP", b"not a zip")
refused("не ZIP", archive()[:60])
refused("немає файлу mod.json", archive(card=None))
refused("з помилкою", archive(card="{oops"))
refused("з помилкою", archive(card="[" * 100000))
refused("потрібен id", archive(card={**CARD, "id": "../../evil"}))
refused("іншої гри", archive(card={**CARD, "game": "other"}))
refused("новішої версії", archive(card={**CARD, "format": 2}))
refused("назви мода", archive(card={**CARD, "name": " "}))
refused("UTF-8", archive(story="label start\n> Привіт".encode("cp1251")))
refused("story немає", archive(story=None))
refused("пошкоджений", archive(extra=[("images/sea.png", "це не малюнок")]))
refused("завеликий: сторона", archive(extra=[("images/sea.png", PNG[:16] + struct.pack(">II", 90000, 90000) + PNG[24:])]))
refused("завеликий: дозволено до 40", archive(extra=[("audio/big.ogg", b"\0" * (41 * modkit.MB))]))
refused("Мод завеликий", archive(extra=[("audio/%d.ogg" % n, b"\0" * (39 * modkit.MB)) for n in range(8)]))
refused("Забагато файлів", archive(extra=[("images/%d.txt" % n, "") for n in range(2001)]))
# Виходу з теки немає: такі назви просто не потрапляють у мод.
for name in ("images/../../x.png", "/images/x.png", "images\\..\\x.png", "../images/x.png"):
    assert not isinstance(install(archive(extra=[(name, PNG)])), str)
locked = bytearray(archive())
for at in range(len(locked) - 4):
    if locked[at:at + 4] == b"PK\x01\x02":
        locked[at + 8] |= 1
refused("під паролем", bytes(locked))

for part, story in (
    ("рядок 1: спершу потрібна мітка", "> Привіт"),
    ("немає мітки start", "label other\n> Привіт"),
    ("рядок 2: немає мітки nowhere", "label start\njump nowhere"),
    ("мітка start уже є", "label start\nlabel start"),
    ("не розумію команду «python»", "label start\npython 1/0"),
    ("не розумію команду «$»", "label start\n$ 1/0"),
    ("немає героя", "label start\nanna: Привіт"),
    ("немає малюнка", "label start\nscene moon"),
    ("немає малюнка", "label start\nshow kaede fly"),
    ("немає звуку", "label start\nmusic moon"),
    ("невідома позначка image=x", "label start\n> {image=x}"),
    ("невідома позначка a=http://x", "label start\n> {a=http://x}клац{/a}"),
    ("позначку b не закрито", "label start\n> {b}Привіт"),
    ("позначку /i не відкрито", "label start\n> Привіт{/i}"),
    ("варіант має стояти", "label start\n* Так -> start"),
    ("умова пишеться", "label start\nif coins -> start"),
    ("порожня репліка", "label start\n>"),
    ("add додає лише число", "label start\nadd coins багато"),
):
    refused(part, archive(story))

# Дужки, через які рушій міг би виконати чужий код, до нього не доходять.
assert modkit.fill("[__import__('os')] {b}{coins}{/b} {", {"coins": 5}, None) == "(__import__('os')) {b}5{/b} ("
assert modkit.fill("{who}", {"who": "{image=x}[1/0]"}, None) == "image=x (1/0)"
assert modkit.fill("а¦б¦в", {}, "english") == "в" and modkit.fill("а¦б", {}, "english") == "а¦б"
assert modkit.holds(("coins", ">=", 0), {}) and not modkit.holds(("coins", ">", 0), {}) and not modkit.holds(("name", ">", 1), {"name": "я"})
print("Моди: усе гаразд")
