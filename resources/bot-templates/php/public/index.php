<?php

declare(strict_types=1);

// Стартовий бот GameCon: /interactions (команди й кнопки), /events (вебхук подій), /health.
require __DIR__.'/../src/GameCon.php';
require __DIR__.'/../src/Commands.php';
GameCon::loadEnv(__DIR__.'/../.env');

header('Content-Type: application/json');
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
$raw = (string) file_get_contents('php://input');

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $path === '/interactions') {
    if (! GameCon::verifyInteraction($raw, $_SERVER['HTTP_X_SIGNATURE_ED25519'] ?? null, $_SERVER['HTTP_X_SIGNATURE_TIMESTAMP'] ?? null, (string) getenv('GAMECON_PUBLIC_KEY'))) {
        http_response_code(401);
        exit(json_encode(['error' => 'bad signature']));
    }
    $interaction = json_decode($raw, true);
    exit(json_encode($interaction['type'] === 1 ? ['type' => GameCon::PONG] : Commands::handle($interaction), JSON_UNESCAPED_UNICODE));
}

if ($_SERVER['REQUEST_METHOD'] === 'POST' && $path === '/events') {
    if (! GameCon::verifyWebhook($raw, $_SERVER['HTTP_X_GAMECON_SIGNATURE'] ?? null, $_SERVER['HTTP_X_GAMECON_TIMESTAMP'] ?? null, (string) getenv('GAMECON_WEBHOOK_SECRET'))) {
        http_response_code(401);
        exit(json_encode(['error' => 'bad signature']));
    }
    $event = json_decode($raw, true);
    // MESSAGE_CREATE, GUILD_CREATE тощо — увімкніть потрібні в картці застосунку.
    if (($event['event'] ?? '') === 'GUILD_CREATE') {
        error_log('Бота додали в групу '.($event['data']['name'] ?? ''));
    }
    http_response_code(204);
    exit;
}

if ($path === '/health') {
    exit(json_encode(['ok' => true]));
}
http_response_code(404);
echo json_encode(['error' => 'not found']);
