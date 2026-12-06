<?php

/*
| Сезонний пропуск (App\Services\Quests\SeasonPass): місячний сезон, 30 рівнів, очки сезону —
| з щоденних завдань. Дві доріжки нагород: безкоштовна й GameCon+. Нагороди лише косметичні.
|
| Тема, очки за рівні й нагороди конкретного сезону задає адміністратор (Адмінка → Сезони);
| тут — типові значення й каталог косметики, з якого адміністратор обирає нагороди.
| Лише значення з каталогу: жодного довільного CSS чи кольору з форми.
*/

return [
    'levels' => 30,

    // Очок сезону на кожен рівень (≈ 3 завдання на день × 30 днів ≈ 1500 очок за місяць).
    'points_per_level' => 50,

    // Теми шапки сезону: назва й кольори фону (градієнт).
    'themes' => [
        'neon' => ['name' => 'Неон', 'colors' => ['#1e1b4b', '#4338ca']],
        'frost' => ['name' => 'Іній', 'colors' => ['#0c4a6e', '#0ea5e9']],
        'ember' => ['name' => 'Жар', 'colors' => ['#450a0a', '#c2410c']],
        'forest' => ['name' => 'Ліс', 'colors' => ['#052e16', '#0f766e']],
        'void' => ['name' => 'Безодня', 'colors' => ['#0b0b12', '#3f3f46']],
    ],

    'cosmetics' => [
        // Рамка аватара (стрічка, профіль, коментарі).
        'frame' => [
            'pass_steel' => ['name' => 'Сталь', 'colors' => ['#94a3b8', '#e2e8f0']],
            'pass_mint' => ['name' => 'М’ята', 'colors' => ['#34d399', '#06b6d4']],
            'pass_dusk' => ['name' => 'Сутінки', 'colors' => ['#f472b6', '#6366f1']],
            'pass_gold' => ['name' => 'Золото сезону', 'colors' => ['#f59e0b', '#fde68a']],
            'pass_ember' => ['name' => 'Жар', 'colors' => ['#f43f5e', '#f97316']],
            'pass_ice' => ['name' => 'Лід', 'colors' => ['#38bdf8', '#e0f2fe']],
            // Нагороди сезонних подій (не з пропуску — лише за подію).
            'ev_frost' => ['name' => 'Зимовий фест', 'colors' => ['#e0f2fe', '#38bdf8', '#6366f1']],
            'ev_pumpkin' => ['name' => 'Хелловін', 'colors' => ['#f97316', '#7c2d12', '#a855f7']],
            'ev_heart' => ['name' => 'День закоханих', 'colors' => ['#fb7185', '#f472b6']],
            'ev_flag' => ['name' => 'Незалежність', 'colors' => ['#0057b7', '#ffd700']],
            'ev_raid' => ['name' => 'Осінній рейд', 'colors' => ['#f59e0b', '#ef4444', '#7c3aed']],
            // Нагороди за рівень профілю.
            'login_month' => ['name' => 'Постійний гість', 'colors' => ['#22d3ee', '#6366f1', '#22d3ee']],
            'lvl_bronze' => ['name' => 'Бронза рівня', 'colors' => ['#b45309', '#fbbf24']],
            'lvl_veteran' => ['name' => 'Ветеран', 'colors' => ['#64748b', '#e2e8f0', '#64748b']],
            'lvl_legend' => ['name' => 'Легенда', 'colors' => ['#f59e0b', '#a855f7', '#22d3ee']],
            // Магазин оформлення (№255) — лише за покупку, окремо від нагород.
            'shop_neon' => ['name' => 'Неонова', 'colors' => ['#22d3ee', '#a855f7']],
            'shop_lava' => ['name' => 'Лава', 'colors' => ['#ef4444', '#f59e0b', '#ef4444']],
            'shop_galaxy' => ['name' => 'Галактика', 'colors' => ['#312e81', '#a855f7', '#f472b6']],
            'shop_jade' => ['name' => 'Нефрит', 'colors' => ['#065f46', '#34d399']],
            'shop_mono' => ['name' => 'Графіт', 'colors' => ['#e5e7eb', '#4b5563']],
        ],
        // Колір ніку.
        'name' => [
            'pass_sky' => ['name' => 'Небо', 'colors' => ['#38bdf8']],
            'pass_lime' => ['name' => 'Лайм', 'colors' => ['#a3e635']],
            'pass_coral' => ['name' => 'Корал', 'colors' => ['#fb7185']],
            'pass_aurora' => ['name' => 'Сяйво', 'colors' => ['#4f8bff', '#a855f7']],
            'pass_sunset' => ['name' => 'Захід', 'colors' => ['#f97316', '#ec4899']],
            'shop_mint' => ['name' => 'М’ятний', 'colors' => ['#5eead4']],
            'shop_peach' => ['name' => 'Персик', 'colors' => ['#fdba74']],
            'shop_berry' => ['name' => 'Ягідний', 'colors' => ['#e879f9', '#f472b6']],
        ],
        // Значок біля імені: іконка Lucide і колір.
        'badge' => [
            'pass_star' => ['name' => 'Зірка сезону', 'icon' => 'star', 'color' => '#facc15'],
            'pass_flame' => ['name' => 'Полум’я', 'icon' => 'flame', 'color' => '#f97316'],
            'pass_bolt' => ['name' => 'Блискавка', 'icon' => 'zap', 'color' => '#38bdf8'],
            'pass_shield' => ['name' => 'Щит', 'icon' => 'shield', 'color' => '#34d399'],
            'pass_crown' => ['name' => 'Корона сезону', 'icon' => 'crown', 'color' => '#f59e0b'],
            'pass_gem' => ['name' => 'Самоцвіт', 'icon' => 'gem', 'color' => '#a78bfa'],
            'ev_snow' => ['name' => 'Сніжинка фесту', 'icon' => 'snowflake', 'color' => '#7dd3fc'],
            'ev_ghost' => ['name' => 'Привид', 'icon' => 'ghost', 'color' => '#c084fc'],
            'ev_cake' => ['name' => 'Річниця GameCon', 'icon' => 'cake', 'color' => '#f472b6'],
            'ev_swords' => ['name' => 'Учасник рейду', 'icon' => 'swords', 'color' => '#f59e0b'],
            'lvl_myth' => ['name' => 'Міф GameCon', 'icon' => 'crown', 'color' => '#f472b6'],
            'shop_star' => ['name' => 'Бірюзова зірка', 'icon' => 'star', 'color' => '#2dd4bf'],
            'shop_bolt' => ['name' => 'Рожева блискавка', 'icon' => 'zap', 'color' => '#f472b6'],
            'shop_gem' => ['name' => 'Смарагд', 'icon' => 'gem', 'color' => '#34d399'],
        ],
        // Ефект шапки профілю (ті самі, що в GameCon+).
        'header' => [
            'aurora' => ['name' => 'Сяйво в шапці'],
            'rim' => ['name' => 'Жива рамка шапки'],
        ],
        // Разовий досвід у рівень профілю (без очок сезону).
        'xp' => [
            'xp_50' => ['name' => '+50 XP', 'xp' => 50],
            'xp_100' => ['name' => '+100 XP', 'xp' => 100],
            'xp_250' => ['name' => '+250 XP', 'xp' => 250],
        ],
        // Набори стікерів беруться з Адмінка → Стікери (значення — slug набору).
    ],
];
