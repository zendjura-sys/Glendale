<!doctype html>
<html lang="uk">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Цілі ефіру · GameCon</title>
    {{-- Прозорий віджет для студії: вставити як «браузерне джерело» (OBS / ПК-студія GameCon). --}}
    <style>
        html, body { margin: 0; background: transparent; font-family: Onest, system-ui, sans-serif; color: #fff; }
        .goals { display: grid; gap: 10px; padding: 12px; max-width: 420px; }
        .goal { background: rgba(18, 20, 26, .78); border: 1px solid rgba(255, 255, 255, .14); border-radius: 14px; padding: 10px 14px; backdrop-filter: blur(12px); }
        .row { display: flex; justify-content: space-between; font-size: 15px; font-weight: 600; }
        .count { color: #8fa6ff; font-variant-numeric: tabular-nums; }
        .bar { height: 8px; margin-top: 8px; border-radius: 99px; background: rgba(255, 255, 255, .12); overflow: hidden; }
        .fill { height: 100%; border-radius: 99px; background: linear-gradient(90deg, #6b8afd, #8fa6ff); transition: width .6s ease; }
        .done .fill { background: linear-gradient(90deg, #30a46c, #4cc38a); }
        .done .count { color: #4cc38a; }
        @media (prefers-reduced-motion: reduce) { .fill { transition: none; } }
    </style>
</head>
<body>
<div class="goals" id="goals">
    @foreach ($goals as $goal)
        <div class="goal {{ $goal['done'] ? 'done' : '' }}">
            <div class="row"><span>{{ $goal['label'] }}</span><span class="count">{{ $goal['value'] }} / {{ $goal['target'] }}</span></div>
            <div class="bar"><div class="fill" style="width: {{ min(100, (int) round($goal['value'] / max(1, $goal['target']) * 100)) }}%"></div></div>
        </div>
    @endforeach
</div>
<script>
    (function () {
        var box = document.getElementById('goals');
        var url = @json(route('livecast.goals-data', $livecast));
        function esc(s) { var d = document.createElement('div'); d.textContent = String(s); return d.innerHTML; }
        function render(goals) {
            box.innerHTML = goals.map(function (g) {
                var pct = Math.min(100, Math.round(g.value / Math.max(1, g.target) * 100));
                return '<div class="goal ' + (g.done ? 'done' : '') + '"><div class="row"><span>' + esc(g.label) + '</span><span class="count">' + g.value + ' / ' + g.target + '</span></div><div class="bar"><div class="fill" style="width:' + pct + '%"></div></div></div>';
            }).join('');
        }
        setInterval(function () {
            fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { if (d) render(d.goals || []); }).catch(function () {});
        }, 10000);
    })();
</script>
</body>
</html>
