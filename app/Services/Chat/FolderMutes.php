<?php

namespace App\Services\Chat;

use App\Models\ConversationParticipant;
use App\Models\User;
use App\Support\Pause;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Eloquent\Builder;

/**
 * Тиша для цілої папки чатів. Живе в налаштуваннях людини, а не в чатах: чат, доданий до папки пізніше,
 * теж мовчить, а власне заглушення чату лишається, коли папка знову озветься.
 */
class FolderMutes
{
    public const PREF = 'muted_folders';

    public function __construct(private readonly Plugins $plugins) {}

    /** @return array<string, string> папка → коли закінчиться («on» — доки не вимкнуть) */
    public function active(User $user): array
    {
        if (! $this->plugins->on('chat_folders')) {
            return [];
        }

        return array_filter(array_map(Pause::current(...), (array) $user->pref(self::PREF, [])));
    }

    public function covers(User $user, ?string $folder): bool
    {
        return $folder !== null && $folder !== '' && isset($this->active($user)[$folder]);
    }

    /** @return string|null до якого часу мовчить папка */
    public function set(User $user, string $folder, string $duration): ?string
    {
        $until = Pause::until($user, $duration);
        $user->mergePref([self::PREF => array_filter([...$this->active($user), $folder => $until])]);

        return $until;
    }

    /**
     * Лише бесіди, що можуть озватися: без заглушених чатів і заглушених папок.
     *
     * @param  Builder<ConversationParticipant>  $query
     * @return Builder<ConversationParticipant>
     */
    public function audible(Builder $query, User $user): Builder
    {
        $query->where('is_muted', false);
        $folders = array_map(strval(...), array_keys($this->active($user)));

        return $folders === [] ? $query : $query->where(fn (Builder $q) => $q->whereNull('folder')->orWhereNotIn('folder', $folders));
    }
}
