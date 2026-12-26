<?php

/*
 * Версія сайту під час оновлення: php stamp-release.php <нова версія> <робочий сайт> <повний sha нової>
 *  - у коді з'явилися нові рядки config/release.php — вони вже дали +1 за кожне завдання й кодове слово;
 *  - код змінився, а рядків не додали — ставимо +1 і випадкове слово самі;
 *  - код той самий — версія та сама.
 * Дописані рядки живуть у deploy/release-extra.json поруч із кодом, тож відкат повертає й версію.
 */
[, $src, $app, $sha] = $argv;
$file = '/deploy/release-extra.json';
$release = fn (string $dir): array => is_file($dir.'/config/release.php') ? require $dir.'/config/release.php' : [];

$extra = is_file($app.$file) ? json_decode((string) file_get_contents($app.$file), true) : [];
$extra = is_array($extra) ? $extra : [];
$save = fn (array $rows) => file_put_contents($src.$file, json_encode((object) $rows, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT)."\n");
$save($extra);

$old = $release($app);
$new = $release($src);
$was = strtok((string) @file_get_contents($app.'/REVISION'), " \n");
$same = is_string($was) && strlen($was) >= 7 && str_starts_with($sha, $was);

if (! $same && count($new['log']) <= count($old['log'] ?? [])) {
    $names = require __DIR__.'/codenames.php';
    $fresh = array_diff_key($names, array_flip($new['names'])) ?: $names;
    $word = array_rand($fresh);
    $today = (new DateTimeImmutable('now', new DateTimeZone('Europe/Kyiv')))->format('Y-m-d');
    $last = (string) end($new['log']);
    // Ключ одразу після останнього: «2026-12-25.117» → «2026-12-25.117s1» → «…117s2».
    if (substr($last, 0, 10) < $today) {
        $key = $today.'.1s1';
    } elseif (preg_match('/^(.+s)(\d+)$/', $last, $m) === 1) {
        $key = $m[1].($m[2] + 1);
    } else {
        $key = $last.(strlen($last) === 10 ? '.1' : '').'s1';
    }
    $save([...$extra, $key => [$word, "Сузір’я {$fresh[$word]}."]]);
    $new = $release($src);
}
echo ($new['version'] === ($old['version'] ?? '') ? 'Версія лишається: ' : 'Нова версія: ')."{$new['version']} «{$new['codename']}»\n";
