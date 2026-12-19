<!doctype html>
<html lang="uk">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    <title>Чат ефіру · GameCon</title>
    {{-- Прозорий віджет для студії: «Браузер» у ПК-студії GameCon або браузерне джерело OBS. --}}
    <style>
        html, body { margin: 0; height: 100%; background: transparent; font-family: Onest, system-ui, sans-serif; color: #fff; overflow: hidden; }
        .feed { position: absolute; inset: 0; display: flex; flex-direction: column; justify-content: flex-end; gap: 6px; padding: 12px; }
        .msg { flex-shrink: 0; align-self: flex-start; max-width: 100%; background: rgba(18, 20, 26, .78); border: 1px solid rgba(255, 255, 255, .12); border-radius: 12px; padding: 6px 12px; font-size: 16px; line-height: 1.35; backdrop-filter: blur(12px); overflow-wrap: anywhere; animation: in .25s ease-out; }
        .name { font-weight: 700; color: #8fa6ff; margin-right: 6px; }
        .gift .name, .donation .name { color: #ffb86b; }
        .donation { border-color: rgba(255, 184, 107, .45); }
        @keyframes in { from { opacity: 0; transform: translateY(6px); } }
        @media (prefers-reduced-motion: reduce) { .msg { animation: none; } }
    </style>
</head>
<body>
<div class="feed" id="chat">
    @foreach ($messages as $m)
        <div class="msg {{ $m['kind'] }}"><span class="name">{{ $m['name'] }}</span>{{ $m['body'] }}</div>
    @endforeach
</div>
<script>
    (function () {
        var box = document.getElementById('chat');
        var url = @json(route('livecast.chat-data', $livecast));
        var after = @json(count($messages) ? $messages[count($messages) - 1]['id'] : 0);
        function add(m) {
            var el = document.createElement('div');
            el.className = 'msg ' + m.kind;
            var n = document.createElement('span');
            n.className = 'name';
            n.textContent = m.name;
            el.appendChild(n);
            el.appendChild(document.createTextNode(m.body));
            box.appendChild(el);
            while (box.children.length > 30) box.removeChild(box.firstChild);
        }
        setInterval(function () {
            fetch(url + '?after=' + after, { headers: { Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
                if (!d) return;
                (d.messages || []).forEach(function (m) { add(m); after = Math.max(after, m.id); });
            }).catch(function () {});
        }, 3000);
    })();
</script>
</body>
</html>
