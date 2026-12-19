@php
    $cs = $data['game'] === 'cs2';
    $gameName = $cs ? 'Counter-Strike 2 · Faceit' : 'Dota 2 · OpenDota';
    $at = \Illuminate\Support\Carbon::parse($data['generated_at'])->timezone('Europe/Kyiv')->format('d.m.Y H:i');
@endphp
<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>{{ $clan->display_name }} — статистика команди · GameCon</title>
{{-- Звіт для тренера: світла сторінка A4, кнопка друку зберігає її в PDF. --}}
<style>
:root{--text:#14161a;--soft:#5d6470;--line:#e4e7ee;--accent:#6264e0;--win:#059669;--loss:#dc2626}
*{box-sizing:border-box}
body{margin:0;background:#f4f5f8;color:var(--text);font:14px/1.45 Onest,system-ui,-apple-system,"Segoe UI",sans-serif}
.page{max-width:900px;margin:24px auto;background:#fff;border-radius:14px;padding:32px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
header{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;border-bottom:2px solid var(--text);padding-bottom:14px;margin-bottom:20px}
h1{margin:0;font-size:26px;letter-spacing:-.01em}
h2{font-size:15px;margin:26px 0 8px;text-transform:uppercase;letter-spacing:.06em;color:var(--soft)}
.sub{color:var(--soft);font-size:13px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
.kpi{border:1px solid var(--line);border-radius:10px;padding:10px 12px}
.kpi b{display:block;font-size:22px;font-variant-numeric:tabular-nums}
.kpi span{color:var(--soft);font-size:12px}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
th{text-align:left;font-size:12px;color:var(--soft);font-weight:600;border-bottom:1px solid var(--line);padding:6px 8px}
td{border-bottom:1px solid var(--line);padding:7px 8px}
td.n,th.n{text-align:right}
.good{color:var(--win);font-weight:600}.bad{color:var(--loss);font-weight:600}
.muted{color:var(--soft)}
.bar{display:inline-block;height:6px;border-radius:3px;background:var(--accent);vertical-align:middle;margin-left:6px}
.actions{display:flex;gap:8px}
.btn{appearance:none;border:0;border-radius:9px;background:var(--accent);color:#fff;font:inherit;font-weight:600;padding:8px 14px;cursor:pointer;text-decoration:none}
.btn.ghost{background:#eef0f5;color:var(--text)}
footer{margin-top:24px;color:var(--soft);font-size:12px}
@media (max-width:640px){.page{margin:0;border-radius:0;padding:18px}.kpis{grid-template-columns:repeat(2,1fr)}header{flex-direction:column;align-items:flex-start}}
@media print{body{background:#fff}.page{margin:0;box-shadow:none;padding:0;max-width:none}.actions{display:none}@page{size:A4;margin:14mm}}
</style>
</head>
<body>
<div class="page">
    <header>
        <div>
            <h1>[{{ $clan->tag }}] {{ $clan->name }}</h1>
            <div class="sub">Статистика команди · {{ $gameName }} · останні {{ \App\Services\Clans\ClanTeamStats::MATCHES }} матчів кожного гравця · {{ $at }}</div>
        </div>
        <div class="actions">
            <button class="btn" type="button" onclick="window.print()">Зберегти PDF</button>
            <a class="btn ghost" href="{{ URL::temporarySignedRoute('clans.team-stats.csv', now()->addMinutes(30), ['clan' => $clan->slug]) }}">CSV</a>
        </div>
    </header>

    <div class="kpis">
        <div class="kpi"><b>{{ $data['team']['linked'] }}/{{ $data['team']['players'] }}</b><span>гравців з даними</span></div>
        <div class="kpi"><b>{{ $data['team']['games'] }}</b><span>матчів у вибірці</span></div>
        <div class="kpi"><b>{{ $data['team']['win_rate'] }}%</b><span>перемог</span></div>
        <div class="kpi"><b>{{ number_format($data['team']['kd'], 2) }}</b><span>{{ $cs ? 'середній K/D' : 'середній KDA' }}</span></div>
    </div>

    <h2>Склад</h2>
    <table>
        <thead><tr><th>Гравець</th><th>Роль</th><th>{{ $cs ? 'Faceit' : 'Ранг' }}</th><th class="n">Матчів</th><th class="n">Перемог</th><th class="n">{{ $cs ? 'K/D' : 'KDA' }}</th></tr></thead>
        <tbody>
        @foreach ($data['players'] as $p)
            <tr>
                <td><b>{{ $p['user']['name'] }}</b>@if ($p['nickname']) <span class="muted">· {{ $p['nickname'] }}</span>@endif</td>
                <td>{{ $p['role_label'] ?? '—' }}</td>
                <td>
                    @if (! $p['steam'])<span class="muted">Steam не прив’язано</span>
                    @elseif ($p['nickname'] === null)<span class="muted">немає даних</span>
                    @elseif ($cs)рівень {{ $p['level'] }} · {{ $p['elo'] }} ELO
                    @else{{ $p['rank'] ?? '—' }}@endif
                </td>
                <td class="n">{{ $p['games'] }}</td>
                <td class="n {{ $p['games'] > 0 ? ($p['win_rate'] >= 50 ? 'good' : 'bad') : '' }}">{{ $p['games'] > 0 ? $p['win_rate'].'%' : '—' }}</td>
                <td class="n">{{ $p['games'] > 0 ? number_format($p['kd'], 2) : '—' }}</td>
            </tr>
        @endforeach
        </tbody>
    </table>

    @if ($data['maps'] !== [])
        <h2>{{ $cs ? 'Мапи' : 'Герої' }}</h2>
        <table>
            <thead><tr><th>{{ $cs ? 'Мапа' : 'Герой' }}</th><th class="n">Матчів</th><th class="n">Перемог</th><th class="n">{{ $cs ? 'K/D' : 'KDA' }}</th></tr></thead>
            <tbody>
            @foreach ($data['maps'] as $m)
                <tr>
                    <td>{{ $m['name'] }}</td>
                    <td class="n">{{ $m['games'] }}</td>
                    <td class="n {{ $m['win_rate'] >= 50 ? 'good' : 'bad' }}">{{ $m['win_rate'] }}%<span class="bar" style="width: {{ max(2, (int) round($m['win_rate'] * 0.6)) }}px"></span></td>
                    <td class="n">{{ number_format($m['kd'], 2) }}</td>
                </tr>
            @endforeach
            </tbody>
        </table>
    @endif

    @if ($data['by_role'] !== [])
        <h2>Ролі</h2>
        <table>
            <thead><tr><th>Роль</th><th class="n">Гравців</th><th class="n">Матчів</th><th class="n">Перемог</th><th class="n">{{ $cs ? 'K/D' : 'KDA' }}</th></tr></thead>
            <tbody>
            @foreach ($data['by_role'] as $r)
                <tr>
                    <td>{{ $r['label'] }}</td>
                    <td class="n">{{ $r['players'] }}</td>
                    <td class="n">{{ $r['games'] }}</td>
                    <td class="n {{ $r['win_rate'] >= 50 ? 'good' : 'bad' }}">{{ $r['win_rate'] }}%</td>
                    <td class="n">{{ number_format($r['kd'], 2) }}</td>
                </tr>
            @endforeach
            </tbody>
        </table>
    @endif

    <footer>Дані: {{ $cs ? 'Faceit Data API' : 'OpenDota' }} за прив’язаними Steam-акаунтами учасників. Звіт сформовано на GameCon.</footer>
</div>
</body>
</html>
