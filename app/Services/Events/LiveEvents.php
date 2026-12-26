<?php

namespace App\Services\Events;

use App\Jobs\SendPushNotification;
use App\Models\Clan;
use App\Models\ClanEvent;
use App\Models\CommunityEvent;
use App\Models\CommunityMember;
use App\Models\Family;
use App\Models\FamilyEvent;
use App\Models\FamilyEventAttendance;
use App\Models\FamilyMember;
use App\Models\PartyPost;
use App\Models\PushDevice;
use App\Models\ServerEvent;
use App\Models\ServerEventRsvp;
use App\Models\Tournament;
use App\Models\TournamentEntry;
use App\Models\TournamentMatch;
use App\Models\User;
use App\Models\VoiceParticipant;
use App\Models\VoiceRoom;
use App\Services\Push\FcmClient;
use App\Support\LiveCast\StreamerMode;
use App\Support\NotifyPrefs;
use App\Support\Plugins\Plugins;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Живе сповіщення в шторці телефону: скільки лишилося до події, хто йде, хто вже в голосі, рахунок матчу.
 *
 * Лише для подій, на які людина сама натиснула «Піду» (або взяла участь у паті чи турнірі). Відлік рахує сам
 * телефон, а сервер надсилає оновлення тільки тоді, коли щось змінилося, — батарея не витрачається.
 * Змахнули картку — застосунок пам’ятає це й більше її не показує (mobile/lib/live_cards.dart).
 */
class LiveEvents
{
    public const TYPE = 'event_live';

    /** За скільки хвилин до початку з’являється картка. */
    private const BEFORE = 30;

    /** Скільки хвилин після початку вона ще корисна; турнір — доки триває, але не довше TOURNAMENT. */
    private const AFTER = 45;

    private const TOURNAMENT = 180;

    /** Що вже надіслано: {подія: {людина: відбиток}}. */
    private const SENT = 'live-events.sent';

    public function __construct(private readonly FcmClient $fcm, private readonly Plugins $plugins) {}

    /** Раз на хвилину. Повертає, скільки оновлень надіслано. */
    public function tick(): int
    {
        if (! $this->fcm->configured()) {
            return 0;
        }
        /** @var array<string, array<int, string>> $sent */
        $sent = (array) Cache::get(self::SENT, []);
        $events = $this->events();
        if ($events === [] && $sent === []) {
            return 0;
        }

        $ids = array_values(array_unique(array_merge([], ...array_map(fn (array $e) => $e['going'], $events))));
        $phones = PushDevice::query()->whereIn('user_id', $ids ?: [0])->where('platform', 'android')->where('group_render', true)->distinct()->pluck('user_id')->all();
        // Імена — усім, хто йде; саму картку — лише тим, у кого є новий застосунок.
        $people = User::query()->whereIn('id', $ids ?: [0])->get()->keyBy('id');
        $count = 0;
        $now = [];
        foreach ($events as $event) {
            foreach (array_intersect($event['going'], $phones) as $id) {
                $user = $people->get($id);
                if (! $user instanceof User || ! NotifyPrefs::allowsKind($user, $event['kind']) || ! NotifyPrefs::allowsKind($user, 'event_reminder')) {
                    continue;
                }
                $data = $this->payload($event, $user, $people);
                $print = sha1((string) json_encode($data));
                $now[$event['key']][$id] = $print;
                if (($sent[$event['key']][$id] ?? null) !== $print) {
                    $this->send($id, $event['key'], $data);
                    $count++;
                }
            }
        }
        // Скасували, минуло або людина передумала — картка зникає.
        foreach ($sent as $key => $users) {
            foreach (array_keys(array_diff_key($users, $now[$key] ?? [])) as $id) {
                $this->send((int) $id, $key, ['state' => 'ended']);
                $count++;
            }
        }
        Cache::put(self::SENT, $now, now()->addHours(4));

        return $count;
    }

    /** @param  array<string, string>  $data */
    private function send(int $userId, string $key, array $data): void
    {
        SendPushNotification::dispatch($userId, $data['name'] ?? 'GameCon', '', ['type' => self::TYPE, 'key' => $key, ...$data], 'live', 'live-'.$key, dataOnly: true, appOnly: true, ttl: 600);
    }

    /**
     * @param  array{key: string, kind: string, title: string, where: string, starts_at: CarbonInterface, ends_at: CarbonInterface, url: string, going: list<int>, voice: array{type: string, id: int}|null, score: array<int, string>}  $event
     * @param  Collection<int, User>  $people
     * @return array<string, string>
     */
    private function payload(array $event, User $user, Collection $people): array
    {
        $hide = StreamerMode::active($user);
        $others = array_values(array_diff($event['going'], [$user->id]));
        $names = $hide ? [] : array_values(array_filter(array_map(fn (int $id) => $people->get($id)?->first_name, array_slice($others, 0, 3))));

        return array_filter([
            'state' => $event['starts_at']->isPast() ? 'started' : 'soon',
            'name' => $hide ? 'GameCon' : $event['title'],
            'where' => $hide ? '' : $event['where'],
            'starts_at' => (string) $event['starts_at']->getTimestamp(),
            'ends_at' => (string) $event['ends_at']->getTimestamp(),
            'names' => implode(', ', $names),
            'others' => (string) count($others),
            'in_voice' => (string) ($event['voice'] === null ? 0 : $this->inVoice($event['voice'])),
            'voice_type' => $event['voice']['type'] ?? '',
            'voice_id' => (string) ($event['voice']['id'] ?? ''),
            'score' => $event['score'][$user->id] ?? '',
            'url' => $event['url'],
        ], fn (string $v) => $v !== '');
    }

    /** @param  array{type: string, id: int}  $voice */
    private function inVoice(array $voice): int
    {
        return VoiceParticipant::query()->whereIn('voice_room_id', VoiceRoom::query()->where('owner_type', $voice['type'])->where('owner_id', $voice['id'])->select('id'))->distinct()->count('user_id');
    }

    /**
     * Події, до яких лишилося небагато або які щойно почалися.
     *
     * @return list<array{key: string, kind: string, title: string, where: string, starts_at: CarbonInterface, ends_at: CarbonInterface, url: string, going: list<int>, voice: array{type: string, id: int}|null, score: array<int, string>}>
     */
    private function events(): array
    {
        $window = [now()->subMinutes(self::AFTER), now()->addMinutes(self::BEFORE)];
        $ids = fn (iterable $list): array => array_values(array_unique(array_map('intval', [...$list])));
        $events = [];

        foreach (FamilyEvent::query()->with('attendance')->where('status', FamilyEvent::STATUS_PLANNED)->whereBetween('starts_at', $window)->get() as $e) {
            $family = Family::query()->find($e->family_id);
            if ($family instanceof Family) {
                $members = $e->attendance->whereIn('status', [FamilyEventAttendance::STATUS_GOING, FamilyEventAttendance::STATUS_ATTENDED])->pluck('member_id')->all();
                $events[] = $this->event('family-'.$e->id, 'family_event', $e->title, "[{$family->tag}] {$family->name}", $e->starts_at, '/f/'.$family->slug.'/events',
                    $ids(FamilyMember::query()->whereIn('id', $members ?: [0])->where('status', FamilyMember::STATUS_ACTIVE)->pluck('user_id')), ['type' => VoiceRoom::OWNER_FAMILY, 'id' => $family->id]);
            }
        }

        foreach (ClanEvent::query()->with('going:id')->whereBetween('starts_at', $window)->get() as $e) {
            $clan = Clan::query()->find($e->clan_id);
            if ($clan instanceof Clan) {
                $events[] = $this->event('clan-'.$e->id, 'clan_event', $e->title, $clan->display_name, $e->starts_at, '/clans/'.$clan->slug,
                    $ids($e->going->pluck('id')), $clan->hasFeature('voice') ? ['type' => VoiceRoom::OWNER_CLAN, 'id' => $clan->id] : null);
            }
        }

        if ($this->plugins->on('community_calendar')) {
            foreach (CommunityEvent::query()->with('community')->whereBetween('starts_at', $window)->get() as $e) {
                $events[] = $this->event('community-'.$e->id, 'community_event', $e->title, $e->community->name, $e->starts_at, '/c/'.$e->community->slug,
                    $ids(DB::table('community_event_rsvps')->where('event_id', $e->id)->where('status', 'going')
                        ->whereIn('user_id', CommunityMember::query()->where('community_id', $e->community_id)->where('status', CommunityMember::STATUS_ACTIVE)->select('user_id'))->pluck('user_id')),
                    ['type' => VoiceRoom::OWNER_COMMUNITY, 'id' => $e->community_id]);
            }
        }

        foreach (ServerEvent::query()->with('server')->whereBetween('starts_at', $window)->get() as $e) {
            $events[] = $this->event('server-'.$e->id, 'server_event', $e->title, $e->server->name ?? 'GameCon', $e->starts_at, '/events', $ids($e->rsvps()->where('status', ServerEventRsvp::GOING)->pluck('user_id')));
        }

        foreach (PartyPost::query()->with(['members', 'game'])->whereNull('closed_at')->whereBetween('starts_at', $window)->limit(500)->get() as $p) {
            // Автор без команди — ще не подія: відлік з’являється, коли хтось приєднався.
            if ($p->starts_at !== null && $p->members->isNotEmpty()) {
                $events[] = $this->event('party-'.$p->id, 'party_time', $p->title, $p->game->name ?? 'Паті', $p->starts_at, '/party/'.$p->id, $ids([$p->user_id, ...$p->members->pluck('user_id')]), ['type' => VoiceRoom::OWNER_PARTY, 'id' => $p->id]);
            }
        }

        if ($this->plugins->on('server_tournaments')) {
            foreach (Tournament::query()->with('server')->whereIn('status', [Tournament::OPEN, Tournament::RUNNING])->whereBetween('starts_at', [now()->subMinutes(self::TOURNAMENT), $window[1]])->limit(50)->get() as $t) {
                $entries = TournamentEntry::query()->where('tournament_id', $t->id)->pluck('user_id', 'id');
                $events[] = $this->event('tournament-'.$t->id, 'tournament', $t->title, $t->server->name, $t->starts_at, '/tournaments/'.$t->id, $ids($entries), null, self::TOURNAMENT, $this->scores($t, $entries));
            }
        }

        return array_values(array_filter($events, fn (array $e) => $e['going'] !== []));
    }

    /**
     * @param  list<int>  $going
     * @param  array{type: string, id: int}|null  $voice
     * @param  array<int, string>  $score
     * @return array{key: string, kind: string, title: string, where: string, starts_at: CarbonInterface, ends_at: CarbonInterface, url: string, going: list<int>, voice: array{type: string, id: int}|null, score: array<int, string>}
     */
    private function event(string $key, string $kind, string $title, string $where, CarbonInterface $at, string $url, array $going, ?array $voice = null, int $after = self::AFTER, array $score = []): array
    {
        return ['key' => $key, 'kind' => $kind, 'title' => $title, 'where' => $where, 'starts_at' => $at, 'ends_at' => $at->copy()->addMinutes($after), 'url' => $url, 'going' => $going, 'voice' => $voice, 'score' => $score];
    }

    /**
     * Рахунок матчу, який людина грає зараз, а між матчами — останнього зіграного.
     *
     * @param  Collection<int, int>  $entries
     * @return array<int, string>
     */
    private function scores(Tournament $tournament, Collection $entries): array
    {
        $scores = [];
        $matches = TournamentMatch::query()->where('tournament_id', $tournament->id)->where(fn ($q) => $q->where('done', true)->orWhereNotNull('live_at'))->orderBy('done', 'desc')->orderBy('round')->orderBy('id')->get();
        foreach ($matches as $match) {
            $score = $match->done ? $match->score : ($match->live_score ?? '0:0');
            foreach ([$match->a_entry_id, $match->b_entry_id] as $entry) {
                $user = $entry === null ? null : $entries->get($entry);
                if ($user !== null && filled($score)) {
                    $scores[(int) $user] = (string) $score;
                }
            }
        }

        return $scores;
    }
}
