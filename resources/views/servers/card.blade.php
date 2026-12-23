@php
    $c = $card;
    $label = ['online' => 'Онлайн', 'offline' => 'Не працює', 'unknown' => 'Стан невідомий'][$c['status']];
@endphp
<!doctype html>
<html lang="uk">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
{{-- Картка оновлюється сама: на чужому сайті показує свіжий онлайн без скриптів. --}}
<meta http-equiv="refresh" content="60">
<title>{{ $c['name'] }} · GameCon</title>
<style>
:root{--bg:#0d121c;--card:#161c29;--line:#2b3448;--text:#f1f4fa;--soft:#a6b0c6;--accent:#7ea2ff;--ok:#4fce8c;--bad:#f87171}
@if($light):root{--bg:#edf0f6;--card:#ffffff;--line:#dfe4ee;--text:#121827;--soft:#525d74;--accent:#2350dd;--ok:#0f7546;--bad:#dc2626}@endif
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:14px/1.4 Onest,system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:inherit;text-decoration:none}
.card{display:flex;gap:12px;align-items:center;padding:14px 16px;background:var(--card);border:1px solid var(--line);border-radius:16px;margin:8px}
.icon{width:48px;height:48px;border-radius:12px;object-fit:cover;background:var(--line);flex-shrink:0}
.name{font-weight:700;font-size:16px}
.row{display:flex;flex-wrap:wrap;gap:4px 12px;color:var(--soft);font-size:12.5px;margin-top:2px}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px;vertical-align:middle}
.big{margin-left:auto;text-align:right}
.big b{font-size:20px;display:block}
.by{font-size:11px;color:var(--soft)}
</style>
</head>
<body>
<a class="card" href="{{ $c['url'] }}" target="_blank" rel="noopener">
    @if($c['icon_url'])<img class="icon" src="{{ $c['icon_url'] }}" alt="">@else<span class="icon"></span>@endif
    <div>
        <div class="name">{{ $c['name'] }}</div>
        <div class="row">
            <span><span class="dot" style="background:var({{ $c['status'] === 'online' ? '--ok' : ($c['status'] === 'offline' ? '--bad' : '--soft') }})"></span>{{ $label }}</span>
            @if($c['uptime_30d'] !== null)<span>Аптайм 30 днів: {{ rtrim(rtrim(number_format($c['uptime_30d'], 2, '.', ''), '0'), '.') }}%</span>@endif
            @if($c['queue'])<span>Черга: {{ $c['queue'] }}</span>@endif
            @if($c['connect'])<span>{{ $c['connect'] }}</span>@endif
        </div>
    </div>
    <div class="big">
        <b>{{ $c['online'] ?? '—' }}@if($c['max'])<span style="font-size:13px;color:var(--soft)"> / {{ $c['max'] }}</span>@endif</b>
        <span class="by">GameCon</span>
    </div>
</a>
</body>
</html>
