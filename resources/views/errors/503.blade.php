{{-- «Оновлюємо»: artisan down --render=errors.503 зберігає готовий HTML, тож сторінка живе без бази, збірки й PHP-коду сайту.
     Щойно сайт відкриється, вона сама повертає людину на ту саму адресу. --}}
<!DOCTYPE html>
<html lang="uk">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="robots" content="noindex">
    <title>GameCon оновлюється</title>
    <style>
        :root { color-scheme: dark light; --bg: #0d121c; --slot: #202838; --ink: #f1f4fa; --mute: #a6b0c6; --action: #2f5df0; }
        @media (prefers-color-scheme: light) { :root { --bg: #edf0f6; --slot: #dbe2ee; --ink: #131a28; --mute: #55607a; } }
        * { box-sizing: border-box; }
        body { margin: 0; min-height: 100vh; min-height: 100dvh; display: grid; place-items: center; padding: 24px; background: var(--bg); color: var(--ink); font-family: Geologica, system-ui, -apple-system, "Segoe UI", sans-serif; }
        main { width: 100%; max-width: 440px; }
        .logo svg { display: block; width: 56px; height: 56px; }
        h1 { margin: 28px 0 0; font-size: clamp(28px, 8vw, 38px); line-height: 1.12; letter-spacing: -0.02em; }
        p { margin: 14px 0 0; color: var(--mute); font-size: 16px; line-height: 1.55; }
        .track { position: relative; height: 6px; margin-top: 32px; border-radius: 6px; background: var(--slot); overflow: hidden; }
        .track i { position: absolute; inset: 0 auto 0 0; width: 34%; border-radius: 6px; background: var(--action); animation: run 1.8s cubic-bezier(.65, 0, .35, 1) infinite alternate; }
        @keyframes run { to { transform: translateX(194%); } }
        .open .track i { width: 100%; animation: none; }
        .time { font-size: 14px; font-variant-numeric: tabular-nums; }
        @media (prefers-reduced-motion: reduce) { .track i { animation: none; width: 100%; opacity: .45; } }
    </style>
</head>
<body>
    <main>
        <div class="logo" aria-hidden="true">{!! @file_get_contents(public_path('favicon.svg')) !!}</div>
        <h1 id="title">GameCon оновлюється</h1>
        <p id="text">Зазвичай це менше хвилини. Нічого не натискайте: ми самі повернемо вас сюди.</p>
        <div class="track" aria-hidden="true"><i></i></div>
        <p class="time" id="time" role="status"></p>
        <noscript><p>Оновіть сторінку за хвилину.</p></noscript>
    </main>
    <script>
        (function () {
            var en = !/^(uk|ru|be)/i.test(navigator.language || 'uk');
            var say = en
                ? { title: 'GameCon is updating', text: 'This usually takes less than a minute. We’ll bring you right back here.', wait: 'Waiting: ', sec: ' s', long: 'Taking longer than usual. We’re still checking.', open: 'Ready, opening…' }
                : { title: 'GameCon оновлюється', text: 'Зазвичай це менше хвилини. Нічого не натискайте: ми самі повернемо вас сюди.', wait: 'Чекаємо: ', sec: ' с', long: 'Сьогодні трохи довше. Ми й далі перевіряємо.', open: 'Готово, відкриваємо…' };
            var el = function (id) { return document.getElementById(id); };
            if (en) { document.documentElement.lang = 'en'; document.title = say.title; el('title').textContent = say.title; el('text').textContent = say.text; }
            var started = Date.now(), busy = false;
            setInterval(function () {
                var seconds = Math.round((Date.now() - started) / 1000);
                // role=status читає вголос кожну зміну, тож текст міняємо раз на 10 секунд.
                if (seconds % 10 === 0) el('time').textContent = seconds >= 90 ? say.long : seconds ? say.wait + seconds + say.sec : '';
            }, 1000);
            setInterval(function () {
                if (busy) return;
                busy = true;
                fetch('/up', { cache: 'no-store', credentials: 'omit' }).then(function (r) {
                    if (r.status >= 500) { busy = false; return; }
                    document.body.className = 'open';
                    el('time').textContent = say.open;
                    // replace, а не reload: повторно надсилати форму не треба.
                    location.replace(location.href);
                }).catch(function () { busy = false; });
            }, 3000);
        })();
    </script>
</body>
</html>
