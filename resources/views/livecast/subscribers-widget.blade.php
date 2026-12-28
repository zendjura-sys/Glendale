<!doctype html>
<html lang="uk">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Нові підписники · GameCon</title>
    {{-- Прозорий віджет для студії: показує кожну нову підписку за ефір на 6 секунд. --}}
    <style>
        html, body { margin: 0; height: 100%; background: transparent; font-family: Onest, system-ui, sans-serif; color: #fff; overflow: hidden; }
        .stage { position: absolute; inset: 0; display: grid; place-items: center; }
        .alert { min-width: 260px; max-width: 90%; text-align: center; background: rgba(18, 20, 26, .82); border: 1px solid rgba(143, 166, 255, .45); border-radius: 18px; padding: 14px 22px; backdrop-filter: blur(14px); box-shadow: 0 10px 40px rgba(107, 138, 253, .35); animation: pop .35s cubic-bezier(.2, .9, .3, 1.2); }
        .alert[hidden] { display: none; }
        .kicker { font-size: 13px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: #8fa6ff; }
        .who { margin-top: 4px; font-size: 26px; font-weight: 800; overflow-wrap: anywhere; }
        .tier { margin-top: 2px; font-size: 14px; color: rgba(255, 255, 255, .65); }
        @keyframes pop { from { opacity: 0; transform: scale(.9); } }
        @media (prefers-reduced-motion: reduce) { .alert { animation: none; } }
    </style>
</head>
<body>
<div class="stage">
    <div class="alert" id="alert" hidden>
        <div class="kicker">Нова підписка</div>
        <div class="who" id="who"></div>
        <div class="tier" id="tier"></div>
    </div>
</div>
<script>
    (function () {
        var url = @json(route('livecast.subscribers-data', $livecast));
        // Уже наявні до відкриття віджета не показуємо: лише нові.
        var seen = @json(array_column($subscribers, 'id'));
        var queue = [];
        var busy = false;
        var box = document.getElementById('alert');
        function next() {
            if (busy || !queue.length) return;
            busy = true;
            var s = queue.shift();
            document.getElementById('who').textContent = s.name;
            document.getElementById('tier').textContent = s.tier || '';
            box.hidden = false;
            setTimeout(function () { box.hidden = true; busy = false; setTimeout(next, 400); }, 6000);
        }
        setInterval(function () {
            fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
                if (!d) return;
                (d.subscribers || []).slice().reverse().forEach(function (s) {
                    if (seen.indexOf(s.id) === -1) { seen.push(s.id); queue.push(s); }
                });
                next();
            }).catch(function () {});
        }, 10000);
    })();
</script>
</body>
</html>
