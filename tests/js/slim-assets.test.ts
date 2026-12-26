import { readFileSync } from 'node:fs';
import { expect, test } from 'vite-plus/test';
import { compact } from '../../scripts/geo-web.mjs';
import { unwrapColorMix } from '../../scripts/slim-css.mjs';

/** Відносний шлях назад у точки (десяті). */
function points(path: string): string[] {
    const out: string[] = [];
    let start = [0, 0];
    for (const ring of path.match(/m[^m]*/g) ?? []) {
        const n = (ring.match(/-?(?:\d+(?:\.\d+)?|\.\d+)/g) ?? []).map((v) =>
            Math.round(Number(v) * 10),
        );
        let at = start;
        for (let i = 0; i < n.length; i += 2) {
            at = [at[0] + n[i], at[1] + n[i + 1]];
            if (i === 0) start = at;
            out.push(at.join());
        }
    }

    return out;
}

test('стиснуті межі мають ті самі точки, що й повні', () => {
    expect(compact('M1.0,2.0L1.5,1.8L0.9,2.0L1.0,2.0Z')).toBe(
        'm1 2 .5-.2-.6.2z',
    );
    const full = JSON.parse(
        readFileSync('mobile/assets/geo/ua-units.json', 'utf8'),
    ).units as { c: string; d: string }[];
    const web = JSON.parse(
        readFileSync('resources/js/data/ua-units.json', 'utf8'),
    ).units as { c: string; d: string }[];
    expect(web).toHaveLength(full.length);
    full.forEach((unit, i) => {
        const want = unit.d.split('Z').flatMap((ring) => {
            const list = [...ring.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map((m) =>
                [Math.round(+m[1] * 10), Math.round(+m[2] * 10)].join(),
            );

            return list.length > 1 && list[0] === list.at(-1)
                ? list.slice(0, -1)
                : list;
        });
        expect(points(web[i].d)).toEqual(want);
    });
});

test('color-mix лишається, простий дубль зникає, решта властивостей на місці', () => {
    const mix = '@supports (color:color-mix(in lab, red, red))';
    expect(
        unwrapColorMix(
            `.a{color:red;margin:0}${mix}{.a{color:color-mix(in oklab,red 5%,transparent)}}.b{top:0}`,
        ),
    ).toBe(
        '.a{margin:0;color:color-mix(in oklab,red 5%,transparent)}.b{top:0}',
    );
    // Пара лише для частини списку: решту селекторів не чіпаємо.
    const part = `.a,.b{color:red}${mix}{.b{color:blue}}`;
    expect(unwrapColorMix(part)).toBe(part);
    const other = `.a{color:red}${mix}{.b{color:blue}}`;
    expect(unwrapColorMix(other)).toBe(other);
});
