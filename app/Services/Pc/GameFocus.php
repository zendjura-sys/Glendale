<?php

namespace App\Services\Pc;

use App\Models\ConversationParticipant;
use App\Models\Message;
use App\Models\User;
use App\Services\Chat\FolderMutes;
use App\Support\NotifyPrefs;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Carbon;

/**
 * «Не турбувати» в повноекранній грі: ПК-програма вмикає його на час гри — сповіщення чекають,
 * телефон мовчить (крім повідомлень від близьких), друзі бачать «Не турбувати»; дзвінки від близьких проходять.
 * Після гри — зведення: що прийшло, від кого, скільки непрочитаних бесід.
 */
class GameFocus
{
    /** Довше гра без підтвердження від ПК не вважається (програму закрили, ПК заснув). */
    public const TTL_HOURS = 6;

    /** Налаштування за замовчуванням. */
    public const DEFAULTS = ['focus_auto' => true, 'focus_phone' => true, 'focus_close_calls' => true];

    public function __construct(private readonly Plugins $plugins) {}

    public function on(): bool
    {
        return $this->plugins->on('pc_focus');
    }

    /**
     * Почати чи закінчити гру. Повертає стан і (на завершення) зведення за час гри.
     *
     * @return array<string, mixed>
     */
    public function set(User $user, bool $on, ?string $game): array
    {
        $was = $this->state($user);
        if ($on) {
            $user->mergePref(['game_focus' => ['since' => $was['since'] ?? now()->toIso8601String(), 'game' => $game !== null ? mb_substr(trim($game), 0, 120) : ($was['game'] ?? null)]]);

            return ['focus' => $this->state($user), 'summary' => null];
        }
        $user->mergePref(['game_focus' => null]);

        return ['focus' => null, 'summary' => $was !== null ? $this->summary($user, Carbon::parse($was['since'])) : null];
    }

    /**
     * @return array{since: string, game: string|null}|null
     */
    public function state(User $user): ?array
    {
        $focus = $user->pref('game_focus');
        if (! $this->on() || ! is_array($focus) || ! is_string($focus['since'] ?? null)) {
            return null;
        }
        $since = rescue(fn () => Carbon::parse($focus['since']), null, false);
        if ($since === null || $since->lt(now()->subHours(self::TTL_HOURS))) {
            return null;
        }

        return ['since' => $since->toIso8601String(), 'game' => is_string($focus['game'] ?? null) ? $focus['game'] : null];
    }

    public function active(User $user): bool
    {
        return $this->state($user) !== null;
    }

    /** Телефон мовчить, поки людина в грі (якщо не вимкнула це в налаштуваннях). */
    public function mutesPhone(User $user): bool
    {
        return $this->active($user) && (bool) $this->settings($user)['focus_phone'];
    }

    /** Людина з «Близьких друзів» — її повідомлення й дзвінки проходять крізь «Не турбувати». */
    public function isClose(User $user, ?int $otherId): bool
    {
        return $otherId !== null && (bool) $this->settings($user)['focus_close_calls'] && in_array($otherId, array_map('intval', (array) $user->pref('close_friends', [])), true);
    }

    /**
     * @return array{focus_auto: bool, focus_phone: bool, focus_close_calls: bool}
     */
    public function settings(User $user): array
    {
        $out = self::DEFAULTS;
        foreach (self::DEFAULTS as $key => $default) {
            $out[$key] = (bool) $user->pref($key, $default);
        }

        return $out;
    }

    /**
     * @param  array<string, bool>  $patch
     * @return array{focus_auto: bool, focus_phone: bool, focus_close_calls: bool}
     */
    public function saveSettings(User $user, array $patch): array
    {
        $user->mergePref(array_intersect_key(array_map(fn ($v) => (bool) $v, $patch), self::DEFAULTS));

        return $this->settings($user);
    }

    /**
     * Що прийшло за час гри: сповіщення за розділами, хто писав, скільки бесід із новими повідомленнями.
     *
     * @return array<string, mixed>
     */
    public function summary(User $user, Carbon $since): array
    {
        $notes = NotifyPrefs::visible($user->notifications())->where('created_at', '>=', $since)->latest()->limit(200)->get(['data', 'created_at']);
        $sections = [];
        foreach ($notes as $note) {
            $kind = (string) ($note->data['kind'] ?? '');
            $section = NotifyPrefs::section($kind);
            $label = $section !== null ? (NotifyPrefs::SECTIONS[$section] ?? 'Інше') : 'Інше';
            $sections[$label] = ($sections[$label] ?? 0) + 1;
        }
        arsort($sections);

        $conversationIds = ConversationParticipant::query()->where('user_id', $user->id)->whereNull('left_at')->whereNull('request')->tap(fn ($q) => app(FolderMutes::class)->audible($q, $user))->pluck('conversation_id');
        $messages = $conversationIds->isEmpty() ? collect() : Message::query()->whereIn('conversation_id', $conversationIds)
            ->where('user_id', '!=', $user->id)->where('created_at', '>=', $since)->with('user:id,name')
            ->latest()->limit(300)->get(['id', 'conversation_id', 'user_id', 'created_at']);
        $people = $messages->pluck('user.name')->filter()->countBy()->sortDesc()->take(4)->keys()->values()->all();

        return [
            'minutes' => (int) round($since->diffInMinutes(now())),
            'notifications' => $notes->count(),
            'sections' => collect($sections)->map(fn (int $n, string $label) => ['label' => $label, 'count' => $n])->values()->all(),
            'messages' => $messages->count(),
            'chats' => $messages->pluck('conversation_id')->unique()->count(),
            'people' => $people,
        ];
    }
}
