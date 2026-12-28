<?php

namespace App\Services\Music;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\Playlist;
use App\Models\PlaylistShare;
use App\Models\User;
use App\Services\Clans\ClanService;
use App\Services\Families\FamilyChat;
use App\Services\Messenger;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Плейлист, який ведуть разом: власник відкриває його своїй сім’ї, клану чи груповому чату, і всі
 * активні учасники слухають, додають і прибирають пісні. Вийшов із групи — доступ зник сам.
 */
class PlaylistShares
{
    /** Скільки плейлистів може мати одна група. */
    public const MAX_PER_GROUP = 20;

    public function __construct(private readonly Plugins $plugins, private readonly ModuleManager $modules) {}

    /** Чи відкрито плейлист людині через якусь із її груп. */
    public function reaches(Playlist $playlist, User $user): bool
    {
        return $this->plugins->on('shared_playlist') && $this->idsFor($user)->where('playlist_id', $playlist->id)->exists();
    }

    /** Id плейлистів, відкритих групам людини (для підзапитів). */
    public function idsFor(User $user): Builder
    {
        return DB::table('playlist_shares')->select('playlist_id')->where(fn (Builder $q) => $q
            ->where(fn (Builder $q) => $q->where('scope', 'family')->whereIn('scope_id', FamilyMember::query()->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->select('family_id')))
            ->orWhere(fn (Builder $q) => $q->where('scope', 'clan')->whereIn('scope_id', ClanMember::query()->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->select('clan_id')))
            ->orWhere(fn (Builder $q) => $q->where('scope', 'chat')->whereIn('scope_id', ConversationParticipant::query()->where('user_id', $user->id)->whereNull('left_at')->select('conversation_id'))));
    }

    public function member(User $user, string $scope, int $id): bool
    {
        return match ($scope) {
            'family' => FamilyMember::query()->where('family_id', $id)->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->exists(),
            'clan' => ClanMember::query()->where('clan_id', $id)->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->exists(),
            'chat' => ConversationParticipant::query()->where('conversation_id', $id)->where('user_id', $user->id)->whereNull('left_at')->exists(),
            default => false,
        };
    }

    /**
     * Групи людини, яким можна відкрити плейлист.
     *
     * @return list<array{scope: string, id: int, name: string}>
     */
    public function groups(User $user): array
    {
        $rows = [];
        if ($this->modules->enabled('families')) {
            foreach (Family::query()->whereIn('status', Family::WORKING)->whereIn('id', FamilyMember::query()->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->select('family_id'))->orderBy('name')->get() as $family) {
                $rows[] = ['scope' => 'family', 'id' => $family->id, 'name' => "[{$family->tag}] {$family->name}"];
            }
        }
        if ($this->modules->enabled('clans')) {
            foreach (Clan::query()->whereIn('id', ClanMember::query()->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->select('clan_id'))->orderBy('name')->get() as $clan) {
                $rows[] = ['scope' => 'clan', 'id' => $clan->id, 'name' => $clan->display_name];
            }
        }
        if ($this->modules->enabled('messages')) {
            // Чати сімей і кланів тут не потрібні: для них є самі сім’я й клан.
            $chats = Conversation::query()->where('type', Conversation::TYPE_GROUP)->whereNotNull('title')->whereNull('community_channel_id')
                ->whereIn('id', ConversationParticipant::query()->where('user_id', $user->id)->whereNull('left_at')->select('conversation_id'))
                ->whereNotIn('id', Family::query()->whereNotNull('conversation_id')->select('conversation_id'))
                ->whereNotIn('id', Clan::query()->whereNotNull('conversation_id')->select('conversation_id'))
                ->latest('last_message_at')->limit(50)->get();
            foreach ($chats as $chat) {
                $rows[] = ['scope' => 'chat', 'id' => $chat->id, 'name' => (string) $chat->title];
            }
        }

        return $rows;
    }

    /**
     * Кому відкрито цей плейлист (бачать ті, хто має до нього доступ як власник чи учасник).
     *
     * @return list<array{id: int, scope: string, scope_id: int, name: string, href: string|null}>
     */
    public function of(Playlist $playlist, User $viewer): array
    {
        if (! $this->plugins->on('shared_playlist')) {
            return [];
        }
        $own = $playlist->user_id === $viewer->id;

        return array_values(PlaylistShare::query()->where('playlist_id', $playlist->id)->oldest('id')->get()
            ->filter(fn (PlaylistShare $s) => $own || $this->member($viewer, $s->scope, $s->scope_id))
            ->map(function (PlaylistShare $s) {
                [$name, $href] = $this->label($s);

                return $name === null ? null : ['id' => $s->id, 'scope' => $s->scope, 'scope_id' => $s->scope_id, 'name' => $name, 'href' => $href];
            })->filter()->all());
    }

    public function share(Playlist $playlist, User $user, string $scope, int $id): void
    {
        abort_unless($this->member($user, $scope, $id), 403, 'Поділитися можна лише зі своєю групою.');
        if ($scope === 'chat' && Conversation::query()->whereKey($id)->where('type', Conversation::TYPE_GROUP)->whereNull('community_channel_id')->doesntExist()) {
            throw ValidationException::withMessages(['id' => 'Спільний плейлист — для групових чатів.']);
        }
        if (PlaylistShare::query()->where('scope', $scope)->where('scope_id', $id)->count() >= self::MAX_PER_GROUP) {
            throw ValidationException::withMessages(['id' => 'У цієї групи вже максимум спільних плейлистів.']);
        }
        $share = PlaylistShare::query()->firstOrCreate(['playlist_id' => $playlist->id, 'scope' => $scope, 'scope_id' => $id], ['user_id' => $user->id]);
        if ($share->wasRecentlyCreated) {
            $this->announce($share, "🎵 {$user->name} відкриває спільний плейлист «{$playlist->title}» — додавайте свої пісні!");
        }
    }

    /** Закрити доступ може власник плейлиста або той, хто веде групу. */
    public function unshare(PlaylistShare $share, User $user): void
    {
        abort_unless($share->playlist->user_id === $user->id || $user->isStaff() || $this->leads($user, $share->scope, $share->scope_id), 403);
        $share->delete();
    }

    /**
     * Спільні плейлисти групи — лише для її учасників.
     *
     * @return list<array<string, mixed>>
     */
    public function forGroup(string $scope, int $id, User $viewer): array
    {
        $leads = $this->leads($viewer, $scope, $id);

        return array_values(PlaylistShare::query()->with(['playlist.user', 'playlist.tracks' => fn ($q) => $q->limit(4)])
            ->where('scope', $scope)->where('scope_id', $id)->latest('id')->get()
            ->map(fn (PlaylistShare $s) => [
                ...$s->playlist->toCard(),
                'share_id' => $s->id,
                'owner' => $s->playlist->user->toCard(),
                'href' => '/music/playlists/'.$s->playlist_id,
                'can_remove' => $leads || $s->playlist->user_id === $viewer->id,
            ])->all());
    }

    private function leads(User $user, string $scope, int $id): bool
    {
        return match ($scope) {
            'family' => Family::query()->whereKey($id)->where('owner_id', $user->id)->exists(),
            'clan' => Clan::query()->whereKey($id)->where('owner_id', $user->id)->exists(),
            'chat' => ConversationParticipant::query()->where('conversation_id', $id)->where('user_id', $user->id)->whereNull('left_at')
                ->whereIn('role', [ConversationParticipant::ROLE_OWNER, ConversationParticipant::ROLE_ADMIN])->exists(),
            default => false,
        };
    }

    /**
     * @return array{0: string|null, 1: string|null}
     */
    private function label(PlaylistShare $share): array
    {
        if ($share->scope === 'family') {
            $family = Family::query()->find($share->scope_id);

            return [$family?->name, $family ? "/f/{$family->slug}" : null];
        }
        if ($share->scope === 'clan') {
            $clan = Clan::query()->find($share->scope_id);

            return [$clan?->display_name, $clan ? "/clans/{$clan->slug}" : null];
        }
        $chat = Conversation::query()->find($share->scope_id);

        return [$chat?->title, $chat ? "/messages/{$chat->id}" : null];
    }

    private function announce(PlaylistShare $share, string $text): void
    {
        if ($share->scope === 'family' && ($family = Family::query()->find($share->scope_id))) {
            app(FamilyChat::class)->announce($family, $text);
        } elseif ($share->scope === 'clan' && ($clan = Clan::query()->find($share->scope_id))) {
            app(ClanService::class)->announce($clan, $text);
        } elseif ($share->scope === 'chat' && ($chat = Conversation::query()->find($share->scope_id))) {
            app(Messenger::class)->announce($chat, $text);
        }
    }
}
