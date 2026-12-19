<?php

/*
 * Календар свят GameCon: події створюються самі (команда site-events:calendar, щодня) —
 * лише додаються, створену чи змінену адміном подію автоматика не чіпає.
 * start / end — «місяць-день» за Києвом (end може бути в наступному році).
 * badge_days — скільки днів після кінця події діє тимчасовий бейдж.
 * Нагороди — ключі з config/season_pass.php (cosmetics).
 */
return [
    'calendar' => [
        'newyear' => [
            'title' => 'Новорічний фест GameCon',
            'description' => 'Сніг, гірлянди й святкові завдання: діліться моментами року з друзями й заберіть сніжинку фесту біля імені.',
            'theme' => 'newyear',
            'start' => '12-20',
            'end' => '01-10',
            'tasks' => [['metric' => 'posts', 'target' => 3], ['metric' => 'comments', 'target' => 10], ['metric' => 'photos', 'target' => 2]],
            'goal' => ['metric' => 'posts', 'target' => 5000],
            'reward' => [['type' => 'badge', 'value' => 'ev_snow']],
            'badge_days' => 30,
        ],
        'halloween' => [
            'title' => 'Гелловін у GameCon',
            'description' => 'Гарбузи, кажани й моторошні моменти з ігор. Виконайте завдання — і привид оселиться біля вашого імені.',
            'theme' => 'halloween',
            'start' => '10-25',
            'end' => '11-02',
            'tasks' => [['metric' => 'moments', 'target' => 2], ['metric' => 'comments', 'target' => 8], ['metric' => 'reviews', 'target' => 1]],
            'goal' => ['metric' => 'moments', 'target' => 1000],
            'reward' => [['type' => 'badge', 'value' => 'ev_ghost']],
            'badge_days' => 21,
        ],
        'anniversary' => [
            'title' => 'Річниця GameCon',
            'description' => 'GameCon святкує день народження! Конфеті, святкові завдання й бейдж «Річниця» для всіх, хто з нами.',
            'theme' => 'anniversary',
            'start' => '10-01',
            'end' => '10-08',
            'tasks' => [['metric' => 'posts', 'target' => 2], ['metric' => 'comments', 'target' => 5], ['metric' => 'plays', 'target' => 10]],
            'goal' => ['metric' => 'posts', 'target' => 3000],
            'reward' => [['type' => 'badge', 'value' => 'ev_cake']],
            'badge_days' => 30,
        ],
    ],
    // За скільки днів до початку подія з’являється як «скоро».
    'announce_days' => 7,
];
