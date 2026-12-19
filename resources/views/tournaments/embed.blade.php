@php
    $t = $tournament;
    $status = ['open' => 'Реєстрація', 'running' => 'Триває', 'finished' => 'Завершено', 'cancelled' => 'Скасовано'][$t['status']] ?? $t['status'];
    $roundName = function (int $i, int $total): string {
        $left = $total - $i;
        return match ($left) { 1 => 'Фінал', 2 => 'Півфінал', 3 => 'Чвертьфінал', default => 'Раунд '.($i + 1) };
    };
    $format = $t['format'] ?? 'single';
    // Дошки сітки: основна (або раунди швейцарки), нижня, гранд-фінал.
    $boards = [];
    if ($rounds !== []) {
        $boards[] = [$format === 'double' ? 'Верхня сітка' : ($format === 'groups' ? 'Плей-оф' : null), $rounds, $format === 'swiss' ? fn (int $i) => 'Раунд '.($i + 1) : $roundName];
    }
    if (($lower ?? []) !== []) {
        $boards[] = ['Нижня сітка', $lower, fn (int $i, int $n) => $i === $n - 1 ? 'Фінал нижньої' : 'Нижній '.($i + 1)];
    }
    if (($final ?? null) !== null) {
        $boards[] = ['Гранд-фінал', [[$final]], fn () => 'Гранд-фінал'];
    }
    $tables = [];
    if (($standings ?? []) !== []) {
        $tables[] = ['Таблиця', $standings];
    }
    foreach ($groups ?? [] as $g) {
        $tables[] = ['Група '.chr(64 + $g['no']), $g['table']];
    }
@endphp
<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
{{-- Сітка оновлюється сама: віджет на чужому сайті показує свіжі результати без скриптів. --}}
<meta http-equiv="refresh" content="60">
<title>{{ $t['title'] }} · GameCon</title>
<style>
:root{--bg:#131313;--card:#22252c;--line:#2e333d;--text:#f2f3f5;--soft:#9aa0ab;--accent:#6b8afd;--win:#34d399}
@if($light):root{--bg:#f9fafc;--card:#ffffff;--line:#e4e7ee;--text:#14161a;--soft:#5d6470;--accent:#7678ed;--win:#059669}@endif
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:14px/1.4 Onest,system-ui,-apple-system,"Segoe UI",sans-serif}
.wrap{padding:16px}
.head{display:flex;flex-wrap:wrap;align-items:baseline;gap:8px 12px;margin-bottom:12px}
h1{margin:0;font-size:18px;font-weight:700}
.pill{font-size:12px;font-weight:600;padding:2px 8px;border-radius:99px;background:var(--line);color:var(--soft)}
.meta{color:var(--soft);font-size:12px}
.grid{display:flex;gap:12px;overflow-x:auto;padding-bottom:6px}
.col{min-width:190px;display:flex;flex-direction:column;justify-content:space-around;gap:8px}
.sub{margin:14px 0 6px;font-size:13px;font-weight:700}
.col h2{margin:0 0 2px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--soft)}
.m{background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden}
.r{display:flex;justify-content:space-between;gap:8px;padding:6px 10px;white-space:nowrap}
.r+.r{border-top:1px solid var(--line)}
.r span:first-child{overflow:hidden;text-overflow:ellipsis}
.w{color:var(--win);font-weight:700}
.tbd{color:var(--soft)}
table{width:100%;border-collapse:collapse}
td{padding:6px 8px;border-top:1px solid var(--line)}
td.n{width:28px;color:var(--soft)}
td.v{text-align:right;font-variant-numeric:tabular-nums;font-weight:600}
.champ{margin:0 0 12px;padding:8px 12px;border-radius:10px;background:var(--card);border:1px solid var(--line)}
.foot{margin-top:12px;font-size:12px}
a{color:var(--accent);text-decoration:none}
</style>
</head>
<body>
<div class="wrap">
    <div class="head">
        <h1>{{ $t['title'] }}</h1>
        <span class="pill">{{ $status }}</span>
        <span class="meta">{{ $t['server']['name'] }}@if($t['prize']) · 🎁 {{ $t['prize'] }}@endif</span>
    </div>
    @if($winner)
        <p class="champ">🏆 Переможець: <strong>{{ $winner['name'] }}</strong></p>
    @endif
    @if($t['kind'] === 'bracket')
        @if($boards === [] && $tables === [])
            <p class="meta">Сітка з’явиться після старту. Учасників: {{ count($entries) }} з {{ $t['size'] }}.</p>
        @endif
        @foreach($tables as [$title, $rows])
            <h2 class="sub">{{ $title }}</h2>
            <table>
                @foreach($rows as $i => $row)
                    <tr><td class="n">{{ $i + 1 }}</td><td>{{ $row['entry']['name'] ?? '—' }}</td><td class="v">{{ $row['wins'] }}–{{ $row['losses'] }}</td></tr>
                @endforeach
            </table>
        @endforeach
        @foreach($boards as [$title, $board, $namer])
            @if($title)<h2 class="sub">{{ $title }}</h2>@endif
            <div class="grid">
                @foreach($board as $i => $matches)
                    <div class="col">
                        <h2>{{ $namer($i, count($board)) }}</h2>
                        @foreach($matches as $m)
                            <div class="m">
                                @foreach(['a', 'b'] as $side)
                                    @php $e = $m[$side]; @endphp
                                    <div class="r {{ $e && $m['winner_id'] === $e['id'] ? 'w' : '' }}">
                                        <span class="{{ $e ? '' : 'tbd' }}">{{ $e['name'] ?? '—' }}</span>
                                        @if($e && $m['winner_id'] === $e['id'])<span>✓</span>@endif
                                    </div>
                                @endforeach
                                @if($m['score'])<div class="r tbd">{{ $m['score'] }}</div>@endif
                            </div>
                        @endforeach
                    </div>
                @endforeach
            </div>
        @endforeach
    @else
        @if($leaderboard === [])
            <p class="meta">Результатів ще немає.</p>
        @else
            <table>
                @foreach(array_slice($leaderboard, 0, 20) as $row)
                    <tr><td class="n">{{ $row['place'] }}</td><td>{{ $row['entry']['name'] }}</td><td class="v">{{ rtrim(rtrim(number_format($row['value'], 2, '.', ' '), '0'), '.') }} {{ $t['metric'] }}</td></tr>
                @endforeach
            </table>
        @endif
    @endif
    <p class="foot"><a href="{{ $url }}" target="_blank" rel="noopener">Відкрити турнір на GameCon →</a></p>
</div>
</body>
</html>
