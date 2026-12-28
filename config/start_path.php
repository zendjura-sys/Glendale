<?php

/*
| Шлях новачка: що відкривається в кожен із перших 7 днів тим, хто бере «Усе включено».
| Ключі — розділи (config/modules.php) або можливості режиму («feature:stories»).
| Розділ, якого тут немає, відкривається останнього дня. Відкрити все одразу можна будь-коли.
*/

return [
    'days' => [
        // Одразу: знайти людей і свою гру. Плюс розділ, який людина вибрала сама.
        1 => ['people', 'messages', 'games', 'feature:playing'],
        2 => ['music', 'photos', 'feature:stories'],
        3 => ['servers', 'families', 'clans', 'events'],
        4 => ['communities', 'discussions'],
        5 => ['party', 'moments', 'feature:live'],
        6 => ['quests', 'cinema', 'articles', 'phone'],
        7 => [],
    ],

    // З якого дня доступна підписка GameCon+ (7 — після шести днів знайомства).
    'plus_day' => 7,
];
