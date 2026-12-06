<?php

/*
 * Скіни профілю: кольори сторінки, візерунок фону шапки й анімований банер.
 * unlock: free — усім; level — з рівня профілю (за досягнення); plus — у GameCon+.
 * image — фон шапки профілю (public/{image}.webp, мініатюра — {image}-thumb.webp).
 * pattern — grid | stars | waves | hex (ті самі, що в темах GameCon+); header — aurora | rim | null.
 */
return [
    'skins' => [
        'ocean' => ['image' => 'images/skins/ocean', 'name' => 'Океан', 'colors' => ['#0ea5e9', '#22d3ee', '#1e3a8a'], 'pattern' => 'waves', 'header' => null, 'unlock' => 'free'],
        'forest' => ['image' => 'images/skins/forest', 'name' => 'Ліс', 'colors' => ['#10b981', '#a3e635', '#064e3b'], 'pattern' => 'grid', 'header' => null, 'unlock' => 'free'],
        'graphite' => ['image' => 'images/skins/graphite', 'name' => 'Графіт', 'colors' => ['#6b8afd', '#94a3b8', '#1e293b'], 'pattern' => 'grid', 'header' => null, 'unlock' => 'free'],
        'neon' => ['image' => 'images/skins/neon', 'name' => 'Неон', 'colors' => ['#22d3ee', '#e879f9', '#6366f1'], 'pattern' => 'hex', 'header' => 'rim', 'unlock' => 'level', 'level' => 5],
        'sunset' => ['image' => 'images/skins/sunset', 'name' => 'Захід сонця', 'colors' => ['#f97316', '#ec4899', '#facc15'], 'pattern' => 'waves', 'header' => 'aurora', 'unlock' => 'level', 'level' => 10],
        'galaxy' => ['image' => 'images/skins/galaxy', 'name' => 'Галактика', 'colors' => ['#8b5cf6', '#0ea5e9', '#f472b6'], 'pattern' => 'stars', 'header' => 'aurora', 'unlock' => 'level', 'level' => 20],
        'royal' => ['image' => 'images/skins/royal', 'name' => 'Королівський', 'colors' => ['#f59e0b', '#fde68a', '#7c3aed'], 'pattern' => 'stars', 'header' => 'aurora', 'unlock' => 'plus'],
        'void' => ['image' => 'images/skins/void', 'name' => 'Безодня', 'colors' => ['#a855f7', '#0f172a', '#22d3ee'], 'pattern' => 'hex', 'header' => 'rim', 'unlock' => 'plus'],
        // Ігрові скіни — усім.
        'gta6' => ['image' => 'images/skins/gta6', 'name' => 'GTA 6', 'colors' => ['#ec4899', '#f97316', '#22d3ee'], 'pattern' => 'waves', 'header' => 'aurora', 'unlock' => 'free'],
        'mw3' => ['image' => 'images/skins/mw3', 'name' => 'Call of Duty: MW3', 'colors' => ['#f59e0b', '#1e3a8a', '#0f172a'], 'pattern' => 'grid', 'header' => null, 'unlock' => 'free'],
        'cs2' => ['image' => 'images/skins/cs2', 'name' => 'CS2', 'colors' => ['#f59e0b', '#64748b', '#1f2937'], 'pattern' => 'grid', 'header' => null, 'unlock' => 'free'],
        'minecraft' => ['image' => 'images/skins/minecraft', 'name' => 'Minecraft', 'colors' => ['#65a30d', '#a16207', '#facc15'], 'pattern' => 'grid', 'header' => null, 'unlock' => 'free'],
        'warhammer' => ['image' => 'images/skins/warhammer', 'name' => 'Warhammer 40,000', 'colors' => ['#b91c1c', '#d4a017', '#18181b'], 'pattern' => 'hex', 'header' => 'rim', 'unlock' => 'free'],
        'genshin' => ['image' => 'images/skins/genshin', 'name' => 'Genshin Impact', 'colors' => ['#38bdf8', '#a7f3d0', '#fde68a'], 'pattern' => 'stars', 'header' => 'aurora', 'unlock' => 'free'],
        'warships' => ['image' => 'images/skins/warships', 'name' => 'World of Warships', 'colors' => ['#fbbf24', '#475569', '#0f172a'], 'pattern' => 'waves', 'header' => 'aurora', 'unlock' => 'free'],
        // Аніме-скіни — усім.
        'arpeggio' => ['image' => 'images/skins/arpeggio', 'name' => 'Arpeggio of Blue Steel', 'colors' => ['#22d3ee', '#a3e635', '#7c3aed'], 'pattern' => 'hex', 'header' => 'rim', 'unlock' => 'free'],
        'fairytail' => ['image' => 'images/skins/fairytail', 'name' => 'Fairy Tail', 'colors' => ['#dc2626', '#f9a8d4', '#d4a017'], 'pattern' => 'stars', 'header' => 'aurora', 'unlock' => 'free'],
        'sao' => ['image' => 'images/skins/sao', 'name' => 'Sword Art Online', 'colors' => ['#2563eb', '#e2e8f0', '#38bdf8'], 'pattern' => 'grid', 'header' => 'aurora', 'unlock' => 'free'],
    ],
];
