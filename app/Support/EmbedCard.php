<?php

namespace App\Support;

use Illuminate\Http\Response;

/** Скрипт картки для чужих сайтів: один вигляд для гравця, сервера й спільноти (resources/embed/card.js). */
class EmbedCard
{
    public static function source(): string
    {
        return (string) file_get_contents(resource_path('embed/card.js'));
    }

    /** <script src="…/card.js" data-theme="dark|light|auto" async></script> */
    public static function script(string $endpoint): Response
    {
        $url = json_encode($endpoint, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
        $card = self::source();

        return self::javascript(<<<JS
(function () {
{$card}
    var current = document.currentScript;
    if (!current || !current.parentNode) return;
    var host = document.createElement('div');
    current.parentNode.insertBefore(host, current);
    gameconCard(host, {$url}, current.getAttribute('data-theme'));
})();
JS);
    }

    public static function javascript(string $code, int $seconds = 3600): Response
    {
        return response($code, 200, [
            'Content-Type' => 'application/javascript; charset=UTF-8',
            'Access-Control-Allow-Origin' => '*',
            // Старий скрипт працює, поки свіжий вантажиться: чужий сайт на нас не чекає.
            'Cache-Control' => "public, max-age={$seconds}, stale-while-revalidate=86400",
        ]);
    }
}
