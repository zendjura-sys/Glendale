// Стеля ваги збірки (gzip, КБ): сторінка не має непомітно розростись. Запуск: npm run size:check (після npm run build).
// Перевищено — спершу шукайте, що потрапило в спільний файл; піднімайте число лише свідомо.
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const LIMITS = [
    [/^app-.*\.css$/, 95, 'стилі сайту'],
    [/^app-.*\.js$/, 50, 'спільний код'],
    [/^livekit-client\.esm-.*\.js$/, 170, 'дзвінки (лише коли дзвонять)'],
    [/^alerts-.*\.js$/, 105, 'мапа тривог'],
    [/\.(js|css)$/, 115, 'будь-який інший файл'],
];

const dir = new URL('../public/build/assets/', import.meta.url);
let failed = 0;
for (const file of readdirSync(dir)) {
    const [, limit, label] = LIMITS.find(([re]) => re.test(file)) ?? [];
    if (!limit) continue;
    const kb = gzipSync(readFileSync(new URL(file, dir))).length / 1024;
    if (kb > limit) {
        failed += 1;
        console.error(
            `${file}: ${kb.toFixed(0)} КБ, стеля ${limit} КБ — ${label}`,
        );
    }
}
if (failed) process.exit(1);
console.log('Вага збірки в межах.');
