<?php

/*
 * Категорії живих блоків лобі. Категорія — розділ сайту (модуль або наскрізна річ на кшталт
 * голосових кімнат), підкатегорії — весь функціонал цього розділу. Людина обирає категорії й
 * підкатегорії, блоки з’являються самі, коли там щось відбувається (мітка в куті блоку).
 * 'module' — розділ зникає разом із вимкненим модулем або режимом людини.
 * Підкатегорія — 'ключ' => 'Назва' або ['label' => 'Назва', 'added' => 'YYYY-MM-DD'];
 * 'added' (і в категорії) — 7 днів після дати показується червона бірка «New!».
 */
return [
    'categories' => [
        'messages' => ['label' => 'Повідомлення', 'module' => 'messages', 'subs' => [
            'unread' => ['label' => 'Непрочитані бесіди', 'added' => '2026-11-20'], 'groups' => 'Групи й канали', 'calls' => 'Дзвінки', 'saved' => 'Збережене',
        ]],
        'friends' => ['label' => 'Друзі', 'module' => 'friends', 'subs' => [
            'requests' => 'Заявки', 'contacts' => 'Контакти', 'online' => 'Онлайн', 'suggestions' => 'Можливо, знайомі',
            'birthdays' => 'Дні народження', 'activity' => 'Активність друзів',
            'achievements' => ['label' => 'Досягнення друзів', 'added' => '2026-11-21'],
        ]],
        'feed' => ['label' => 'Новини', 'module' => 'feed', 'subs' => [
            'posts' => 'Стрічка', 'topics' => 'Мої теми', 'while_away' => 'Поки тебе не було',
        ]],
        'profile' => ['label' => 'Моя сторінка', 'module' => 'profile', 'subs' => [
            'visitors' => 'Гості профілю', 'streak' => 'Серія днів', 'badges' => 'Значки й досягнення', 'memories' => 'Спогади',
        ]],
        'discussions' => ['label' => 'Обговорення', 'module' => 'discussions', 'added' => '2026-11-27', 'subs' => [
            'hot' => ['label' => 'Гарячі теми', 'added' => '2026-11-27'],
            'mine' => ['label' => 'Мої теми й відповіді', 'added' => '2026-11-27'],
        ]],
        'phone' => ['label' => 'Телефон', 'module' => 'phone', 'subs' => [
            'missed' => 'Пропущені дзвінки', 'sms' => 'Повідомлення за номером',
        ]],
        'communities' => ['label' => 'Спільноти', 'module' => 'communities', 'subs' => [
            'posts' => 'Нове в моїх спільнотах', 'channels' => 'Канали й голос', 'requests' => 'Заявки на вступ', 'discover' => 'Огляд спільнот', 'quiz' => ['label' => 'Живі вікторини', 'added' => '2026-11-21'],
        ]],
        'photos' => ['label' => 'Фото', 'module' => 'photos', 'subs' => [
            'friends' => 'Нові альбоми друзів', 'mine' => 'Мої альбоми',
        ]],
        'families' => ['label' => 'Сім’я', 'module' => 'families', 'subs' => [
            'shifts' => ['label' => 'Зміни', 'added' => '2026-11-20'], 'events' => 'Події сім’ї', 'reports' => 'Звіти', 'queue' => 'Перевірка звітів',
            'bank' => 'Банк і виплати', 'warehouse' => 'Склад', 'members' => 'Учасники й заявки', 'discipline' => 'Дисципліна',
            'rating' => 'Рейтинг', 'relations' => 'Союзи й війни', 'chat' => 'Чат сім’ї',
            'polls' => ['label' => 'Голосування', 'added' => '2026-12-04'],
            'assets' => ['label' => 'Майно в мене', 'added' => '2026-12-04'],
            'swaps' => ['label' => 'Шукають заміну на зміну', 'added' => '2026-12-04'],
            'newbies' => ['label' => 'Новачки й наставники', 'added' => '2026-12-05'],
        ]],
        'clans' => ['label' => 'Клани й гільдії', 'module' => 'clans', 'subs' => [
            'events' => 'Події', 'shifts' => 'Зміни', 'matches' => 'Матчі', 'news' => 'Новини клану', 'members' => 'Учасники',
            'league' => ['label' => 'Ліга кланів', 'added' => '2026-11-28'],
            'predictions' => ['label' => 'Прогнози на матчі ліги', 'added' => '2026-12-05'],
            'lineup' => ['label' => 'Склад на матч ліги', 'added' => '2026-12-05'],
            'faceit' => ['label' => 'Результати матчів з Faceit', 'added' => '2026-12-05'],
        ]],
        'servers' => ['label' => 'Сервери', 'module' => 'servers', 'subs' => [
            'top' => 'Топ за онлайном', 'vote' => 'Голосування дня', 'characters' => 'Мої персонажі', 'mine' => 'Мої сервери',
        ]],
        'music' => ['label' => 'Музика', 'module' => 'music', 'subs' => [
            'player' => ['label' => 'Грає зараз', 'added' => '2026-11-20'], 'new' => 'Нове', 'friends' => 'Що слухають друзі', 'playlists' => 'Плейлисти', 'together' => 'Слухати разом',
        ]],
        'cinema' => ['label' => 'Кіно', 'module' => 'cinema', 'subs' => [
            'continue' => ['label' => 'Продовжити перегляд', 'added' => '2026-11-20'], 'watch' => 'Що подивитися', 'new' => 'Нові серії', 'together' => 'Дивитися разом', 'picks' => 'Добірки', 'episodes' => ['label' => 'Обговорення серій', 'added' => '2026-11-21'],
        ]],
        'games' => ['label' => 'Ігри', 'module' => 'games', 'subs' => [
            'playing' => 'Друзі в грі', 'same' => 'Грають у те саме', 'giveaways' => 'Роздачі й знижки', 'backlog' => 'Мій список', 'cards' => 'Колекційні картки',
            'guides' => ['label' => 'Корисні гіди', 'added' => '2026-11-21'],
            'matches' => ['label' => 'Матчі CS2 і Dota 2', 'added' => '2026-11-28'],
            'inventory' => ['label' => 'Інвентар CS2', 'added' => '2026-11-28'],
        ]],
        'party' => ['label' => 'Пошук паті', 'module' => 'party', 'subs' => [
            'ready' => 'Готові грати', 'board' => 'Дошка паті', 'teammates' => 'Підбір тімейтів',
        ]],
        'events' => ['label' => 'Події', 'module' => 'events', 'subs' => [
            'soon' => 'Найближчі', 'mine' => 'Мої події', 'tournaments' => 'Турніри',
            'predictions' => ['label' => 'Прогнози на матчі', 'added' => '2026-11-21'],
            'formats' => ['label' => 'Подвійне вибування, швейцарка й групи', 'added' => '2026-12-05'],
            'live' => ['label' => 'Турнір наживо: рахунок, ефір, моменти, MVP', 'added' => '2026-12-05'],
        ]],
        'quests' => ['label' => 'Завдання й сезон', 'module' => 'quests', 'subs' => [
            'daily' => 'Завдання дня', 'weekly' => ['label' => 'Челенджі тижня', 'added' => '2026-11-21'], 'season' => 'Сезонний пропуск', 'rewards' => 'Нагороди',
        ]],
        'moments' => ['label' => 'Моменти', 'module' => 'moments', 'subs' => [
            'stories' => 'Історії друзів', 'clips' => 'Кліпи', 'week' => 'Найкраще за тиждень',
        ]],
        'articles' => ['label' => 'Статті', 'module' => 'articles', 'subs' => [
            'new' => 'Нові статті', 'drafts' => 'Мої чернетки',
        ]],
        'voice' => ['label' => 'Голосові кімнати', 'subs' => [
            'rooms' => 'Кімнати з людьми', 'stage' => 'Сцена',
        ]],
        'live' => ['label' => 'Ефіри', 'subs' => [
            'streams' => 'Стріми друзів', 'livecast' => 'LiveCast', 'gamecast' => 'GameCast',
            'recordings' => ['label' => 'Записи ефірів', 'added' => '2026-11-28'],
        ]],
        'alerts' => ['label' => 'Тривоги', 'subs' => [
            'air' => 'Повітряні тривоги',
        ]],
    ],
];
