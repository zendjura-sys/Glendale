<?php

namespace App\Services\Servers;

use App\Models\GtaServer;
use App\Models\RpCharacter;
use App\Models\User;
use App\Services\Ai\AiClient;
use App\Services\Ai\AiException;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * ШІ-квента: з анкети сервера (і відповідей гравця) пише біографію персонажа.
 * Гравець редагує чернетку й зберігає в персонажа (bio — коротко, story — повна квента).
 */
class ServerBackstory
{
    public const PER_HOUR = 6;

    public function __construct(private readonly AiClient $ai) {}

    /**
     * @param  array{name: string, age?: int|null, occupation?: string|null, traits?: string|null, answers?: list<string>}  $input
     * @return array{bio: string, story: string}
     *
     * @throws AiException|ValidationException
     */
    public function write(GtaServer $server, User $user, array $input): array
    {
        $key = 'server-backstory:'.$user->id;
        if (RateLimiter::tooManyAttempts($key, self::PER_HOUR)) {
            throw ValidationException::withMessages(['ai' => 'Помічник відпочиває — спробуйте за годину.']);
        }
        RateLimiter::hit($key, 3600);

        $questions = $server->whitelist_questions ?? [];
        $qa = [];
        foreach ($input['answers'] ?? [] as $i => $answer) {
            if (trim((string) $answer) !== '') {
                $qa[] = '— '.($questions[$i] ?? 'Деталь').': '.Str::limit(trim((string) $answer), 500);
            }
        }
        $raw = $this->ai->complete(
            'Ти пишеш квенту (біографію) RP-персонажа для GTA RP-сервера в соцмережі GameCon. Українською, живо, від третьої особи, '
            .'без мета-гейму, суперсил і зв’язків зі знаменитостями. Враховуй правила й атмосферу сервера, якщо вони є в описі. '
            .'Відповідай лише JSON: {"bio":"1–2 речення для картки","story":"квента 4–7 абзаців"}',
            [['role' => 'user', 'content' => "Сервер: {$server->name}. ".Str::limit((string) ($server->tagline ?? ''), 200).'
Опис сервера: '.Str::limit(strip_tags((string) $server->description), 800).'
Персонаж: '.Str::limit(trim($input['name']), 60)
                .(isset($input['age']) ? ', вік '.(int) $input['age'] : '')
                .(isset($input['occupation']) && $input['occupation'] !== '' ? ', заняття: '.Str::limit($input['occupation'], 80) : '').'.
Риси й побажання гравця: '.Str::limit((string) ($input['traits'] ?? ''), 800).'
'.($qa !== [] ? "Анкета сервера:\n".implode("\n", $qa) : '')]],
            4000,
            task: 'family',
        );
        $start = strpos($raw, '{');
        $end = strrpos($raw, '}');
        $data = $start !== false && $end !== false ? json_decode(substr($raw, $start, $end - $start + 1), true) : null;
        $story = is_array($data) ? Str::limit(trim((string) ($data['story'] ?? '')), 5000, '') : '';
        if ($story === '') {
            throw new AiException('ШІ не зміг написати квенту — додайте більше деталей.');
        }

        $bio = Str::limit(trim((string) ($data['bio'] ?? '')), 600, '');

        // Окрема вичитка коректором: ловить «діалагу» й «прийнятостя», яких модель не помітила сама.
        return ['bio' => $this->ai->proofread($bio, 'family'), 'story' => $this->ai->proofread($story, 'family')];
    }

    /** Зберегти відредаговану квенту в персонажа гравця. */
    public function save(RpCharacter $character, User $user, ?string $bio, string $story): void
    {
        if ($character->user_id !== $user->id) {
            throw ValidationException::withMessages(['character' => 'Це не ваш персонаж.']);
        }
        $character->forceFill(['bio' => $bio !== null ? Str::limit(trim($bio), 600, '') : $character->bio, 'story' => Str::limit(trim($story), 5000, '')])->save();
    }
}
