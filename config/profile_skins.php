<?php

/*
 * Скіни профілю: кольори сторінки, візерунок фону шапки й анімований банер.
 * unlock: free — усім; level — з рівня профілю (за досягнення); plus — у GameCon+.
 * pattern — grid | stars | waves | hex (ті самі, що в темах GameCon+); header — aurora | rim | null.
 */
return [
    'skins' => [
        'ocean' => ['name' => 'Океан', 'colors' => ['#0ea5e9', '#22d3ee', '#1e3a8a'], 'pattern' => 'waves', 'header' => null, 'unlock' => 'free'],
        'forest' => ['name' => 'Ліс', 'colors' => ['#10b981', '#a3e635', '#064e3b'], 'pattern' => 'grid', 'header' => null, 'unlock' => 'free'],
        'graphite' => ['name' => 'Графіт', 'colors' => ['#6b8afd', '#94a3b8', '#1e293b'], 'pattern' => 'grid', 'header' => null, 'unlock' => 'free'],
        'neon' => ['name' => 'Неон', 'colors' => ['#22d3ee', '#e879f9', '#6366f1'], 'pattern' => 'hex', 'header' => 'rim', 'unlock' => 'level', 'level' => 5],
        'sunset' => ['name' => 'Захід сонця', 'colors' => ['#f97316', '#ec4899', '#facc15'], 'pattern' => 'waves', 'header' => 'aurora', 'unlock' => 'level', 'level' => 10],
        'galaxy' => ['name' => 'Галактика', 'colors' => ['#8b5cf6', '#0ea5e9', '#f472b6'], 'pattern' => 'stars', 'header' => 'aurora', 'unlock' => 'level', 'level' => 20],
        'royal' => ['name' => 'Королівський', 'colors' => ['#f59e0b', '#fde68a', '#7c3aed'], 'pattern' => 'stars', 'header' => 'aurora', 'unlock' => 'plus'],
        'void' => ['name' => 'Безодня', 'colors' => ['#a855f7', '#0f172a', '#22d3ee'], 'pattern' => 'hex', 'header' => 'rim', 'unlock' => 'plus'],
    ],
];
