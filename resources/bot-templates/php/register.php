<?php

declare(strict_types=1);

// Реєстрація глобальних команд «/» (PUT замінює весь список). Запуск: php register.php
require __DIR__.'/src/GameCon.php';
require __DIR__.'/src/Commands.php';
GameCon::loadEnv(__DIR__.'/.env');

$saved = GameCon::request('PUT', '/applications/'.getenv('GAMECON_APP_ID').'/commands', Commands::definitions());
echo 'Зареєстровано команд: '.count($saved ?? []).PHP_EOL;
