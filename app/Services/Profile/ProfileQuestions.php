<?php

namespace App\Services\Profile;

use App\Models\Post;
use App\Models\ProfileQuestion;
use App\Models\User;
use App\Services\Ai\AiClient;
use App\Services\Moderation\ContentFilter;
use App\Services\Moderation\ToxicComments;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Throwable;

/**
 * Анонімні питання в профілі: вмикає сам власник, кожне питання проходить модерацію (фільтр + ШІ),
 * відповідь публікується карткою в стрічку.
 */
class ProfileQuestions
{
    /** Скільки питань одна людина може поставити одному власнику за добу. */
    public const DAILY_PER_ASKER = 3;

    public function __construct(
        private readonly ToxicComments $toxic,
        private readonly ContentFilter $filter,
        private readonly AiClient $ai,
    ) {}

    public function open(User $owner): bool
    {
        return $owner->pref('questions_open', false) === true;
    }

    public function ask(User $owner, User $asker, string $body): ProfileQuestion
    {
        $body = trim($body);
        if (! $this->open($owner) || $owner->id === $asker->id) {
            throw ValidationException::withMessages(['body' => 'Ця людина не приймає анонімні питання.']);
        }
        $today = ProfileQuestion::query()->where('user_id', $owner->id)->where('asker_id', $asker->id)->where('created_at', '>', now()->subDay())->count();
        if ($today >= self::DAILY_PER_ASKER) {
            throw ValidationException::withMessages(['body' => 'Забагато питань цій людині за добу. Спробуйте завтра.']);
        }
        $verdict = $this->moderate($body);
        if ($verdict !== null) {
            throw ValidationException::withMessages(['body' => $verdict]);
        }

        return ProfileQuestion::query()->create(['user_id' => $owner->id, 'asker_id' => $asker->id, 'body' => $body, 'status' => ProfileQuestion::PENDING]);
    }

    /** Причина відмови або null, якщо питання можна показати власнику. */
    public function moderate(string $body): ?string
    {
        $score = $this->toxic->score($body)['score'];
        if ($score >= 50 || $this->filter->hasProfanity($body)) {
            return 'Питання не пройшло модерацію: без образ і мату.';
        }
        if (! $this->ai->configured()) {
            return null;
        }
        try {
            $raw = mb_strtolower($this->ai->complete(
                'Ти модератор анонімних питань у соцмережі геймерів. Відповідай одним словом: ok — якщо питання доречне; reject — якщо це цькування, погроза, сексуальний зміст, доксинг чи спам.',
                [['role' => 'user', 'content' => $body]],
                5,
                [],
                'moderation',
            ));

            return str_contains($raw, 'reject') ? 'Питання не пройшло модерацію ШІ.' : null;
        } catch (Throwable $e) {
            Log::info('profile question ai moderation failed', ['error' => $e->getMessage()]);

            return null;
        }
    }

    public function answer(ProfileQuestion $question, User $owner, string $answer): ProfileQuestion
    {
        abort_unless($question->user_id === $owner->id, 403);
        abort_unless($question->status === ProfileQuestion::PENDING, 422);
        $answer = (string) $this->filter->clean(trim($answer));
        $post = Post::query()->create([
            'author_id' => $owner->id,
            'wall_type' => $owner->getMorphClass(),
            'wall_id' => $owner->id,
            'body' => $answer,
            'card' => self::card($owner, $question->body),
            'visibility' => Post::VISIBILITY_PUBLIC,
        ]);
        $question->update(['answer' => $answer, 'status' => ProfileQuestion::ANSWERED, 'post_id' => $post->id, 'answered_at' => now()]);

        return $question;
    }

    /** @return array<string, mixed> */
    public static function card(User $owner, string $question): array
    {
        return [
            'kind' => 'question',
            'title' => $question,
            'hint' => 'Анонімне питання',
            'href' => '/'.$owner->username.'#questions',
            'image' => null,
        ];
    }

    /** @return list<array<string, mixed>> */
    public function answered(User $owner, int $limit = 10): array
    {
        return array_values(ProfileQuestion::query()->where('user_id', $owner->id)->where('status', ProfileQuestion::ANSWERED)
            ->latest('answered_at')->limit($limit)->get()
            ->map(fn (ProfileQuestion $q) => self::present($q))->all());
    }

    /** @return list<array<string, mixed>> */
    public function inbox(User $owner): array
    {
        return array_values(ProfileQuestion::query()->where('user_id', $owner->id)->where('status', ProfileQuestion::PENDING)
            ->latest('id')->limit(50)->get()->map(fn (ProfileQuestion $q) => self::present($q))->all());
    }

    /**
     * Без asker_id: хто питав, не бачить ніхто, крім сервера.
     *
     * @return array<string, mixed>
     */
    public static function present(ProfileQuestion $q): array
    {
        return ['id' => $q->id, 'body' => $q->body, 'answer' => $q->answer, 'status' => $q->status, 'post_id' => $q->post_id,
            'at' => $q->created_at?->toIso8601String(), 'answered_at' => $q->answered_at?->toIso8601String()];
    }
}
