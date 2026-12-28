"""Збирає шрифти гри з частин @fontsource: python fonts.py <тека з forum/ і geologica/> <куди>."""
import pathlib
import sys

from fontTools.merge import Merger
from fontTools.ttLib import TTFont

src, out = map(pathlib.Path, sys.argv[1:3])
out.mkdir(parents=True, exist_ok=True)
# Ліцензія Forum забороняє зміненому шрифту зватися Forum, тому свої назви.
for family, weight, name in (("forum", 400, "ShoreTitle"), ("geologica", 400, "ShoreText"), ("geologica", 500, "ShoreTextMedium")):
    parts = []
    for subset in ("latin", "latin-ext", "cyrillic", "cyrillic-ext"):
        font = TTFont(src / family / "package/files" / f"{family}-{subset}-{weight}-normal.woff2")
        font.flavor = None
        for table in ("GSUB", "GPOS", "GDEF", "STAT"):
            if table in font:
                del font[table]
        part = out / f"_{subset}.ttf"
        font.save(part)
        parts.append(part)
    merged = Merger().merge([str(p) for p in parts])
    for record in merged["name"].names:
        if record.nameID in (1, 3, 4, 6, 16):
            record.string = name
    merged.save(out / f"{name}.ttf")
    for part in parts:
        part.unlink()
    cmap = merged.getBestCmap()
    missing = [c for c in "ҐґЄєІіЇїЁёЪъЫыЭэ’«»—…№" if ord(c) not in cmap]
    print(name, len(cmap), "немає:", missing)
