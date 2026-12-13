<!doctype html>
<html lang="uk">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex">
    {{-- Оновлюється щохвилини: новий кліп чи вподобання з'являються самі. --}}
    <meta http-equiv="refresh" content="60">
    <title>Момент дня · GameCon</title>
    <style>
        html, body { margin: 0; height: 100%; background: transparent; font-family: Onest, system-ui, sans-serif; color: #fff; overflow: hidden; }
        .card { position: absolute; inset: 12px; display: flex; flex-direction: column; border-radius: 16px; overflow: hidden; background: rgba(18, 20, 26, .82); border: 1px solid rgba(255, 255, 255, .14); backdrop-filter: blur(12px); }
        .media { position: relative; flex: 1; min-height: 0; background: #000; }
        .media video, .media img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .badge { position: absolute; top: 10px; left: 10px; background: rgba(107, 138, 253, .9); border-radius: 99px; padding: 3px 10px; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
        .meta { display: flex; align-items: center; gap: 10px; padding: 10px 14px; }
        .title { flex: 1; min-width: 0; font-size: 16px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .likes { flex-shrink: 0; font-size: 14px; color: #ff8fa3; font-variant-numeric: tabular-nums; }
    </style>
</head>
<body>
@if ($moment)
    <div class="card">
        <div class="media">
            @if ($moment['video'])
                <video src="{{ $moment['video'] }}" @if ($moment['thumbnail']) poster="{{ $moment['thumbnail'] }}" @endif autoplay muted loop playsinline></video>
            @elseif ($moment['thumbnail'])
                <img src="{{ $moment['thumbnail'] }}" alt="">
            @endif
            <span class="badge">Момент дня</span>
        </div>
        <div class="meta">
            <span class="title">{{ $moment['title'] }}</span>
            <span class="likes">♥ {{ $moment['likes'] }}</span>
        </div>
    </div>
@endif
</body>
</html>
