<?php

namespace App\Support;

use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\Response;

/**
 * Службові англійські відповіді фреймворку («No query results for model…», «Too Many Attempts.») — людськими словами.
 * Власні пояснення сайту не чіпаємо: вони вже зрозумілі. Дані розробників (API, боти) лишаються як у документації.
 */
class PlainErrors
{
    private const WORDS = [
        401 => ['/^Unauthenticated\.?$/', 'Сеанс закінчився. Увійдіть ще раз.'],
        403 => ['/^(This action is unauthorized\.?|Forbidden|Invalid signature\.?)$/', 'Дію заборонено.'],
        404 => ['/^(No query results for model .*|Not Found|)$/', 'Цього вже немає або адреса змінилася.'],
        413 => ['/^(The POST data is too large\.?|Payload Too Large|Content Too Large|)$/', 'Файл завеликий.'],
        419 => ['/^(CSRF token mismatch\.?|Page Expired|)$/', 'Сторінка застаріла. Оновіть її та спробуйте ще раз.'],
        429 => ['/^(Too Many Attempts\.?|Too Many Requests|)$/', 'Забагато спроб. Зачекайте хвилину й спробуйте ще раз.'],
        500 => ['/^(Server Error|Internal Server Error)$/', 'На сервері стався збій. Ми вже знаємо про нього — спробуйте за кілька хвилин.'],
    ];

    public static function rewrite(Response $response): Response
    {
        $known = self::WORDS[$response->getStatusCode()] ?? null;
        if ($known === null || ! $response instanceof JsonResponse) {
            return $response;
        }
        $data = $response->getData(true);
        if (is_array($data) && is_string($data['message'] ?? null) && preg_match($known[0], $data['message']) === 1) {
            $response->setData([...$data, 'message' => $known[1]]);
        }

        return $response;
    }
}
