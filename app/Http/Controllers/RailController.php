<?php

namespace App\Http\Controllers;

use App\Models\Clan;
use App\Models\ClanMember;
use App\Models\Community;
use App\Models\CommunityChannel;
use App\Models\CommunityMember;
use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\GtaServer;
use App\Models\User;
use App\Models\VoiceRoom;
use App\Services\Achievements;
use App\Services\Engagement\LoginRewards;
use App\Services\Engagement\Streaks;
use App\Services\FriendshipService;
use App\Services\Messenger;
use App\Services\MessengerPresenter;
use App\Services\Music\MusicCatalog;
use App\Services\Quests\SeasonPass;
use App\Services\Voice\VoiceRooms;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use App\Support\Profile\ProfileTrack;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Бічна колонка: заявки в друзі (прийняти/відхилити), контакти з непрочитаними, друзі онлайн
 * й останні бесіди — праворуч у стрічці й у четвертій колонці на великих екранах.
 */
class RailController extends Controller
{
    public function __invoke(Request $request, FriendshipService $friendships, MessengerPresenter $presenter, Messenger $messenger, ModuleManager $modules): JsonResponse
    {
        $user = $request->user();
        $friendIds = $friendships->friendIds($user);

        $chats = $modules->enabled('messages') ? $presenter->inbox($user, $messenger) : [];
        $unread = [];
        foreach ($chats as $chat) {
            if (is_array($chat['peer'] ?? null) && isset($chat['peer']['id'])) {
                $unread[(int) $chat['peer']['id']] = ['chat' => (int) $chat['id'], 'unread' => (int) $chat['unread']];
            }
        }

        $contacts = User::query()->whereIn('id', $friendIds === [] ? [0] : $friendIds)
            ->orderByDesc('last_seen_at')->limit(10)->get();
        $listening = $modules->enabled('music')
            ? app(MusicCatalog::class)->listeningMap($user, array_values($contacts->pluck('id')->map(fn ($id) => (int) $id)->all()))
            : [];

        return response()->json([
            // Ліва колонка (Gamer Dock): картка гравця, голосові кімнати груп, друзі в грі.
            'me' => $this->me($user, $modules),
            'voice' => $this->voice($user, $modules),
            // Віджети в стрічці: сезонний пропуск і топ серверів за онлайном.
            'season' => $this->season($user, $modules),
            'servers' => $this->servers($modules),
            'in_game' => User::query()->whereIn('id', $friendIds === [] ? [0] : $friendIds)
                ->where('last_seen_at', '>=', now()->subMinutes(10))->where('playing_until', '>', now())
                ->orderByDesc('last_seen_at')->limit(6)->get()
                ->map(fn (User $u) => [...$u->toCard(), 'playing' => $u->playing()])->values(),
            'requests' => $friendships->incomingQuery($user)->latest('id')->limit(3)->get()
                ->map(fn (User $u) => [...$u->toCard(), 'gender' => $u->is_private ? null : $u->gender])->values(),
            'requests_total' => $friendships->incomingCount($user),
            'contacts' => $contacts->map(fn (User $u) => [
                ...$u->toCard(),
                'chat_id' => $unread[$u->id]['chat'] ?? null,
                'unread' => $unread[$u->id]['unread'] ?? 0,
                // Що друг слухає зараз — «Слухати разом» з того самого місця.
                'listening' => $listening[$u->id] ?? null,
            ])->values(),
            'contacts_total' => count($friendIds),
            'online' => User::query()->whereIn('id', $friendIds === [] ? [0] : $friendIds)
                ->where('last_seen_at', '>=', now()->subMinutes(5))
                ->orderByDesc('last_seen_at')->limit(16)->get()
                ->map(fn (User $u) => $u->toCard())->values(),
            'chats' => $modules->enabled('messages')
                ? array_map(fn (array $c) => [
                    'id' => $c['id'],
                    'title' => $c['title'],
                    'avatar_url' => $c['avatar_url'],
                    'peer' => $c['peer'],
                    'unread' => $c['unread'],
                ], array_slice($chats, 0, 8))
                : [],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function me(User $user, ModuleManager $modules): array
    {
        $membership = $modules->enabled('families')
            ? FamilyMember::query()->with('family.server')->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->first()
            : null;
        // Рівень профілю (з досвіду за активність), а не рівень сезонного пропуску.
        $level = null;
        try {
            $level = app(Achievements::class)->for($user)['level'];
        } catch (\Throwable $e) {
            report($e);
        }

        return [
            'level' => $level,
            'streak' => app(Streaks::class)->state($user)['days'] ?? null,
            // Нагорода дня з календаря входу ще не забрана.
            'reward' => $modules->enabled('quests') && ! app(LoginRewards::class)->claimedToday($user),
            'family' => $membership?->family ? $membership->dossier() : null,
            'track' => app(Plugins::class)->on('profile_track') ? ProfileTrack::of($user) : null,
            'playing' => $user->playing(),
        ];
    }

    /**
     * Голосові кімнати сімей людини, де зараз хтось є (лише читання — нічого не створюємо).
     *
     * @return list<array<string, mixed>>
     */
    /**
     * Голосові кімнати всіх груп людини (сім’ї, клани, спільноти), де зараз хтось є.
     * Лише кімнати, куди людина може зайти (ранги сім’ї, приватні канали) — інакше не видно, хто всередині.
     *
     * @return list<array<string, mixed>>
     */
    private function voice(User $user, ModuleManager $modules): array
    {
        /** @var array<string, array<int, array{name: string, href: string, app: string, model: Family|Clan|Community}>> $owners */
        $owners = [VoiceRoom::OWNER_FAMILY => [], VoiceRoom::OWNER_CLAN => [], VoiceRoom::OWNER_COMMUNITY => []];
        if ($modules->enabled('families')) {
            foreach (FamilyMember::query()->with('family')->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->get() as $m) {
                if ($m->family instanceof Family) {
                    $owners[VoiceRoom::OWNER_FAMILY][$m->family->id] = ['name' => $m->family->name, 'href' => '/f/'.$m->family->slug, 'app' => '/families/'.$m->family->slug, 'model' => $m->family];
                }
            }
        }
        if ($modules->enabled('clans')) {
            foreach (ClanMember::query()->with('clan')->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->get() as $m) {
                if ($m->clan instanceof Clan && $m->clan->hasFeature('voice')) {
                    $owners[VoiceRoom::OWNER_CLAN][$m->clan->id] = ['name' => $m->clan->display_name, 'href' => '/clans/'.$m->clan->slug, 'app' => '/clans/'.$m->clan->slug, 'model' => $m->clan];
                }
            }
        }
        if ($modules->enabled('communities')) {
            foreach (CommunityMember::query()->with('community')->where('user_id', $user->id)->where('status', CommunityMember::STATUS_ACTIVE)->get() as $m) {
                if ($m->community instanceof Community) {
                    $owners[VoiceRoom::OWNER_COMMUNITY][$m->community->id] = ['name' => $m->community->name, 'href' => '/c/'.$m->community->slug, 'app' => '/communities/'.$m->community->slug, 'model' => $m->community];
                }
            }
        }
        if (array_filter($owners) === []) {
            return [];
        }

        $rooms = VoiceRoom::query()
            ->where(function ($q) use ($owners) {
                foreach ($owners as $type => $list) {
                    if ($list !== []) {
                        $q->orWhere(fn ($w) => $w->where('owner_type', $type)->whereIn('owner_id', array_keys($list)));
                    }
                }
            })
            ->whereHas('participants')->withCount('participants')->with(['participants.user'])
            ->orderByDesc('participants_count')->limit(12)->get();

        $voice = app(VoiceRooms::class);
        $out = [];
        foreach ($rooms as $room) {
            $owner = $owners[$room->owner_type][$room->owner_id] ?? null;
            if ($owner === null || ! $voice->canEnter($user, $room, $owner['model'])) {
                continue;
            }
            $href = $owner['href'];
            if ($room->owner_type === VoiceRoom::OWNER_COMMUNITY) {
                $channel = CommunityChannel::query()->where('voice_room_id', $room->id)->value('id');
                $href .= $channel ? '/channels/'.$channel : '';
            }
            $out[] = [
                'id' => $room->id,
                'name' => $room->name,
                'owner' => $owner['name'],
                'owner_type' => $room->owner_type,
                'href' => $href,
                // Екран групи в застосунку (свої шляхи, не як на сайті).
                'app_route' => $owner['app'],
                'count' => $room->participants->count(),
                'people' => $room->participants->pluck('user')->filter()->take(4)->map(fn (User $u) => $u->toCard())->values()->all(),
            ];
            if (count($out) === 4) {
                break;
            }
        }

        return $out;
    }

    /**
     * Сезонний пропуск коротко: рівень і скільки до наступного.
     *
     * @return array<string, mixed>|null
     */
    private function season(User $user, ModuleManager $modules): ?array
    {
        if (! $modules->enabled('quests')) {
            return null;
        }
        try {
            $pass = app(SeasonPass::class);
            $season = $pass->find();
            $level = $pass->levelFor($pass->points($user, $season->key), $pass->costs($season));

            return [
                'title' => $season->title,
                'level' => $level['level'],
                'into' => $level['into'],
                'need' => $level['need'],
                'max_level' => $pass->maxLevel(),
            ];
        } catch (\Throwable $e) {
            report($e);

            return null;
        }
    }

    /**
     * Три сервери з найбільшим онлайном зараз.
     *
     * @return list<array<string, mixed>>
     */
    private function servers(ModuleManager $modules): array
    {
        if (! $modules->enabled('servers')) {
            return [];
        }

        return array_values(GtaServer::query()->published()->where('players_online', '>', 0)
            ->orderByDesc('players_online')->limit(3)->get()
            ->map(fn (GtaServer $s) => [
                'id' => $s->id,
                'name' => $s->name,
                'href' => '/servers/'.$s->slug,
                'tagline' => $s->tagline,
                'website' => $s->website,
                'online' => (int) $s->players_online,
                'max' => $s->players_max !== null ? (int) $s->players_max : null,
                'featured' => (bool) $s->is_featured,
            ])->all());
    }
}
