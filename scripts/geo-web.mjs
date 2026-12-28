// Межі для мапи тривог сайту з повних файлів застосунку (mobile/assets/geo): ті самі точки з тією ж точністю (0,1),
// але відносними кроками — файл удвічі менший. Громади — окремо за областями: вантажимо лише ті, де є тривога.
// Запуск після оновлення меж: node scripts/geo-web.mjs
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const from = new URL('../mobile/assets/geo/', import.meta.url);
const to = new URL('../resources/js/data/', import.meta.url);
const read = (name) => JSON.parse(readFileSync(new URL(name, from), 'utf8'));

/** 12 → «1.2», -4 → «-.4» */
const num = (tenths) => String(tenths / 10).replace(/^(-?)0\./, '$1.');

/** «M1.0,2.0L3.0,4.0Z» → «m1 2 2 2z»: цілі десяті, тож похибка не накопичується. */
export function compact(path) {
    let start = [0, 0];

    return path
        .match(/M[^M]*/g)
        .map((ring) => {
            const points = [...ring.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(
                (m) => [Math.round(m[1] * 10), Math.round(m[2] * 10)],
            );
            const last = points.at(-1);
            if (
                points.length > 1 &&
                last[0] === points[0][0] &&
                last[1] === points[0][1]
            )
                points.pop();
            let at = start;
            start = points[0];
            const steps = points.flatMap(([x, y]) => {
                const step = [num(x - at[0]), num(y - at[1])];
                at = [x, y];

                return step;
            });

            return `m${steps
                .join(' ')
                .replace(/ -/g, '-')
                .replace(/(?<=\.\d) (?=\.)/g, '')}z`;
        })
        .join('');
}

const shrink = (value) =>
    Array.isArray(value)
        ? value.map(shrink)
        : value && typeof value === 'object'
          ? Object.fromEntries(
                Object.entries(value).map(([k, v]) => [
                    k,
                    k === 'd' ? compact(v) : shrink(v),
                ]),
            )
          : value;

if (process.argv[1] === new URL(import.meta.url).pathname) {
    const save = (name, data) =>
        writeFileSync(new URL(name, to), JSON.stringify(data));
    save('ua-units.json', shrink(read('ua-units.json')));

    rmSync(new URL('hromadas', to), { recursive: true, force: true });
    mkdirSync(new URL('hromadas', to));
    const byOblast = Object.groupBy(read('ua-hromadas.json'), (h) => h.o);
    for (const [oblast, list] of Object.entries(byOblast))
        save(
            `hromadas/${oblast}.json`,
            shrink(list.map(({ c, n, o, d }) => ({ c, n, o, d }))),
        );
}
