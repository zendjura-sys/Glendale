"""Робить із story/*.txt сценарій game/*.rpy і переклади game/tl.

python tools/story.py <тека Ren'Py SDK> [--check]
Рядок історії: «українська¦російська¦англійська». --check лише звіряє, чи файли свіжі.
"""
import os
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
GAME = ROOT / "game"
SDK = pathlib.Path(sys.argv[1]).resolve()
CHECK = "--check" in sys.argv
LANGS = {"russian": 1, "english": 2}
QUOTED = re.compile(r'"((?:[^"\\]|\\.)*¦(?:[^"\\]|\\.)*)"')
texts: dict[str, tuple[str, ...]] = {}


def remember(raw: str) -> str:
    parts = tuple(p.strip() for p in raw.split("¦"))
    if len(parts) != 3 or not all(parts):
        sys.exit(f"Потрібні три мови: {raw}")
    if texts.setdefault(parts[0], parts) != parts:
        sys.exit(f"Той самий рядок перекладено по-різному: {parts[0]}")
    for tag in re.findall(r"\[\w+\]", parts[0]):
        if not all(tag in p for p in parts):
            sys.exit(f"У перекладі загубилося {tag}: {raw}")
    return parts[0]


def pairs(lang: str) -> dict[str, str]:
    """Стандартний переклад Ren'Py: англійська → lang."""
    result = {}
    for name in ("common", "error", "screens", "gui", "options"):
        source = (SDK / f"launcher/game/tl/{lang}/{name}.rpy").read_text("utf-8-sig")
        result |= dict(re.findall(r'^\s+old "(.*)"\n\s+new "(.+)"$', source, re.M))
    return result


def renpy(*args: str) -> None:
    env = {**os.environ, "SDL_VIDEODRIVER": "dummy", "SDL_AUDIODRIVER": "dummy"}
    done = subprocess.run([str(SDK / "renpy.sh"), str(ROOT), *args], env=env, capture_output=True, text=True)
    if done.returncode:
        sys.exit(done.stdout + done.stderr)


before = {p: p.read_bytes() for p in GAME.rglob("*.rp*") if p.suffix in (".rpy", ".rpym")}

for line in (ROOT / "story/00-menu.txt").read_text("utf-8").splitlines():
    if line and not line.startswith("#"):
        remember(line)
for source in sorted((ROOT / "story").glob("*.txt"))[1:]:
    body = QUOTED.sub(lambda m: f'"{remember(m[1])}"', source.read_text("utf-8"))
    target = GAME / f"story_{source.stem.replace('-', '_')}.rpy"
    target.write_text(f"# Файл зроблено з story/{source.name}. Правки — лише там.\n\n{body}", "utf-8")

for old in (GAME / "tl").rglob("*.rp*"):
    old.unlink()
uk, ru = pairs("ukrainian"), pairs("russian")
back = {new: old for old, new in uk.items()}
missing = []


def fill(path: pathlib.Path, lang: str | None) -> None:
    out, old = [], None
    for line in path.read_text("utf-8-sig").splitlines():
        if m := re.match(r'\s+old "(.*)"$', line):
            old = m[1]
        elif re.match(r'\s+new "', line) and old is not None:
            if lang is None:
                new = uk.get(old, old)
            elif old in texts:
                new = texts[old][LANGS[lang]]
            else:
                english = back.get(old, old)
                new = english if lang == "english" else ru.get(english)
                if new is None:
                    # Службові рядки рушія без перекладу лишаємо англійською, свої — помилка.
                    if re.search("[а-яіїєґ]", old, re.I):
                        missing.append((lang, old))
                    new = old
                elif lang == "english" and re.search("[а-яіїєґ]", new, re.I):
                    missing.append((lang, old))
            line, old = f'    new "{new}"', None
        elif lang and not line.lstrip().startswith("#") and (m := re.search(r'"((?:[^"\\]|\\.)*)"', line)) and m[1] in texts:
            line = line.replace(m[0], f'"{texts[m[1]][LANGS[lang]]}"')
        elif re.match(r"# TODO: Translation updated", line):
            continue
        out.append(line)
    path.write_text("\n".join(out) + "\n", "utf-8")


renpy("translate", "None", "--common-only", "--strings-only", "--no-todo")
for path in (GAME / "tl/None").glob("*.rpym"):
    fill(path, None)
for lang in LANGS:
    renpy("translate", lang, "--no-todo")
    for path in (GAME / "tl" / lang).rglob("*.rpy"):
        fill(path, lang)

if missing:
    print("Без перекладу:", *(f"{lang}: {old}" for lang, old in missing), sep="\n  ")
    sys.exit(1)
after = {p: p.read_bytes() for p in GAME.rglob("*.rp*") if p.suffix in (".rpy", ".rpym")}
changed = sorted(str(p.relative_to(ROOT)) for p in before.keys() | after.keys() if before.get(p) != after.get(p))
print(f"Рядків: {len(texts)}. Змінено файлів: {len(changed)}")
if CHECK and changed:
    sys.exit("Файли не свіжі, запусти tools/story.py: " + ", ".join(changed))
