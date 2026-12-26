"""«GC Read» — шрифт для легкого читання: Andika (SIL OFL 1.1) з латиницею й кирилицею, висота рядка як в Onest.

Змінений шрифт за OFL не може зватися «Andika», тому своя назва.
Запуск: python3 -I scripts/reading-font.py <тека з Andika_400Regular.ttf і Andika_700Bold.ttf> (pip: fonttools brotli)
"""
import pathlib
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

SRC = pathlib.Path(sys.argv[1])
WEB = pathlib.Path('resources/fonts/gc-read')
APP = pathlib.Path('mobile/fonts')
KEEP = 'U+0020-007E,U+00A0-017F,U+02BC,U+0301,U+0400-045F,U+0490-0491,U+04B0-04B1,U+2010-2015,U+2018-201E,U+2020-2022,U+2026,U+2030,U+2032-2033,U+2039-203A,U+20AC,U+20B4,U+2116,U+2122,U+2190-2193,U+2212,U+2248,U+2260,U+2264-2265'

WEB.mkdir(parents=True, exist_ok=True)
for source, name, weight in (('Andika_400Regular.ttf', 'Regular', 400), ('Andika_700Bold.ttf', 'Bold', 700)):
    font = TTFont(next(SRC.rglob(source)))
    options = subset.Options(layout_features=['kern', 'mark', 'mkmk', 'ccmp', 'locl', 'tnum'], hinting=False, name_IDs=[0, 1, 2, 3, 4, 5, 6, 13, 14])
    cutter = subset.Subsetter(options)
    cutter.populate(unicodes=subset.parse_unicodes(KEEP))
    cutter.subset(font)
    # Висота рядка — як в Onest (0,97 + 0,305), щоб кнопки й рядки не розсунулися.
    em = font['head'].unitsPerEm
    up, down = round(0.97 * em), round(0.305 * em)
    font['hhea'].ascent, font['hhea'].descent, font['hhea'].lineGap = up, -down, 0
    os2 = font['OS/2']
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = up, -down, 0
    os2.usWinAscent, os2.usWinDescent = round(1.22 * em), round(0.39 * em)
    for ids, value in (((1,), 'GC Read'), ((3, 6), f'GCRead-{name}'), ((4,), f'GC Read {name}')):
        for i in ids:
            font['name'].setName(value, i, 3, 1, 0x409)
    font.save(APP / f'GCRead-{name}.ttf')
    font.flavor = 'woff2'
    font.save(WEB / f'{weight}.woff2')
