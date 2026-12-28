<?php

namespace App\Services\Notify;

use App\Models\ClanMember;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Models\FamilyShift;
use App\Models\Friendship;
use App\Models\Message;
use App\Models\PlayedPlace;
use App\Models\Post;
use App\Models\User;
use App\Services\Achievements;
use App\Services\Chat\FolderMutes;
use App\Services\Engagement\Streaks;
use App\Services\EventCalendar;
use App\Services\FriendshipService;
use App\Services\Messenger;
use App\Services\ParentalControl;
use App\Support\NetworkModes;
use App\Support\Plugins\Plugins;
use Carbon\CarbonImmutable;
use DateTimeZone;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * «Підсумок дня»: що сталося в людини за сьогодні й що чекає завтра. Збирається з 19:00 за її часом.
 * Рядки без готового тексту: 'kind' і числа, підписи складають сайт і застосунок своєю мовою.
 * Ранкове зведення (/today) каже, що чекає сьогодні; тут лише те, що вже відбулося, і завтра.
 */
class DayRecap
{
    public const FROM_HOUR = 19;

    public const TZ = 'Europe/Kyiv';

    /** Рядки, заради яких самих підсумок не показуємо: вони є щодня. */
    private const BACKGROUND = ['streak', 'unread'];

    public function __construct(private readonly FriendshipService $friendships) {}

    /** Чи ввімкнено функцію для людини: сайт, її режим (і у фоні) та власний перемикач. */
    public function enabled(User $user): bool
    {
        return app(Plugins::class)->on('day_recap')
            && ! in_array('day_recap', app(NetworkModes::class)->for($user)['plugins_off'], true)
            && $user->pref('day_recap', true) === true;
    }

    /** Часовий пояс: із пристрою, інакше останній відомий, інакше київський. */
    public function zone(User $user, ?string $tz = null): string
    {
        foreach ([$tz, $user->pref('tz')] as $candidate) {
            if (is_string($candidate) && in_array($candidate, DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC), true)) {
                return $candidate;
            }
        }

        return self::TZ;
    }

    /**
     * Застосунок знає лише зсув годинника пристрою (хвилини від UTC), а не назву поясу:
     * лишаємо відомий пояс, якщо він збігається, інакше київський або перший із таким зсувом.
     */
    public function zoneFor(User $user, int $offset): string
    {
        $fits = fn (string $tz) => CarbonImmutable::now($tz)->utcOffset() === $offset;
        foreach ([$this->zone($user), self::TZ] as $tz) {
            if ($fits($tz)) {
                return $tz;
            }
        }

        return collect(DateTimeZone::listIdentifiers())->first($fits) ?? self::TZ;
    }

    /**
     * @return array{enabled: bool, ready: bool, hidden: bool, from_hour: int, date: string, tz: string, sections: list<array{key: string, rows: list<array<string, mixed>>}>}
     */
    public function for(User $user, ?string $tz = null): array
    {
        $tz = $this->zone($user, $tz);
        $now = CarbonImmutable::now($tz);
        $enabled = $this->enabled($user);
        $sections = $enabled && $now->hour >= self::FROM_HOUR && ! app(ParentalControl::class)->resting($user)
            ? $this->sections($user, $now->startOfDay()) : [];
        $kinds = array_merge(...array_map(fn (array $s) => array_column($s['rows'], 'kind'), $sections) ?: [[]]);
        $ready = array_diff($kinds, self::BACKGROUND) !== [];

        return [
            'enabled' => $enabled,
            'ready' => $ready,
            'hidden' => $user->pref('day_recap_hidden') === $now->toDateString(),
            'from_hour' => self::FROM_HOUR,
            'date' => $now->toDateString(),
            'tz' => $tz,
            'sections' => $ready ? $sections : [],
        ];
    }

    /**
     * @return list<array{key: string, rows: list<array<string, mixed>>}>
     */
    private function sections(User $user, CarbonImmutable $day): array
    {
        $modules = app(NetworkModes::class)->modulesFor($user);
        $has = fn (string $key) => in_array($key, $modules, true);
        $from = $day->utc();
        $to = $day->addDay()->utc();

        $sections = [
            'friends' => $this->friends($user, $from, $to),
            'groups' => [
                ...($has('families') ? $this->families($user, $from, $to) : []),
                ...($has('clans') ? $this->clans($user, $from, $to) : []),
            ],
            'messages' => $has('messages') ? $this->messages($user, $from, $to) : [],
            'progress' => $this->progress($user, $day, $from, $to, $has),
            'tomorrow' => $this->tomorrow($user, $day->addDay(), $has),
        ];

        $out = [];
        foreach ($sections as $key => $rows) {
            if ($rows !== []) {
                $out[] = ['key' => $key, 'rows' => array_values($rows)];
            }
        }

        return $out;
    }

    /** @return list<array<string, mixed>> */
    private function friends(User $user, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = [];
        $new = Friendship::query()->where('status', Friendship::ACCEPTED)
            ->where(fn (Builder $q) => $q->where('requester_id', $user->id)->orWhere('addressee_id', $user->id))
            ->where('accepted_at', '>=', $from)->where('accepted_at', '<', $to)->latest('accepted_at')->get();
        if ($new->isNotEmpty()) {
            $ids = $new->map(fn (Friendship $f) => $f->requester_id === $user->id ? $f->addressee_id : $f->requester_id);
            $rows[] = ['kind' => 'new_friends', 'n' => $new->count(), 'names' => $this->names($ids->take(3)->all()), 'href' => '/friends'];
        }

        $friendIds = $this->friendships->friendIds($user);
        if ($friendIds !== []) {
            $posts = Post::query()->visibleTo($user, $friendIds)->whereIn('author_id', $friendIds)->where('as_community', false)
                ->where('created_at', '>=', $from)->where('created_at', '<', $to)->count();
            if ($posts > 0) {
                $rows[] = ['kind' => 'friend_posts', 'n' => $posts, 'href' => '/feed'];
            }
        }

        // Реакції, коментарі й згадки за день, разом із тими, що чекали вечірнього зведення без сповіщення.
        $responses = $user->notifications()->where('created_at', '>=', $from)->where('created_at', '<', $to)
            ->where(fn ($q) => $q->where('data->kind', 'like', '%like%')->orWhere('data->kind', 'like', '%comment%')->orWhere('data->kind', 'mention'))
            ->count();
        if ($responses > 0) {
            $rows[] = ['kind' => 'responses', 'n' => $responses, 'href' => '/notifications'];
        }

        return $rows;
    }

    /** @return list<array<string, mixed>> */
    private function families(User $user, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = [];
        $mine = FamilyMember::query()->with('family')->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->whereHas('family')->get();
        foreach ($mine as $member) {
            $family = $member->family;
            $joined = FamilyMember::query()->where('family_id', $family->id)->where('status', FamilyMember::STATUS_ACTIVE)
                ->where('user_id', '!=', $user->id)->where('joined_at', '>=', $from)->where('joined_at', '<', $to)->count();
            if ($joined > 0) {
                $rows[] = ['kind' => 'group_members', 'n' => $joined, 'name' => $family->name, 'href' => '/f/'.$family->slug.'/members'];
            }
            $reports = FamilyReport::query()->where('family_id', $family->id)->where('beneficiary_id', $member->id)
                ->where('status', FamilyReport::STATUS_APPROVED)->where('reviewed_at', '>=', $from)->where('reviewed_at', '<', $to)->count();
            if ($reports > 0) {
                $rows[] = ['kind' => 'family_reports', 'n' => $reports, 'name' => $family->name, 'href' => '/f/'.$family->slug.'/reports'];
            }
        }

        return $rows;
    }

    /** @return list<array<string, mixed>> */
    private function clans(User $user, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = [];
        $mine = ClanMember::query()->with('clan')->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->whereHas('clan')->get();
        foreach ($mine as $member) {
            $joined = ClanMember::query()->where('clan_id', $member->clan_id)->where('status', ClanMember::STATUS_ACTIVE)
                ->where('user_id', '!=', $user->id)->where('joined_at', '>=', $from)->where('joined_at', '<', $to)->count();
            if ($joined > 0) {
                $rows[] = ['kind' => 'group_members', 'n' => $joined, 'name' => $member->clan->name, 'href' => '/clans/'.$member->clan->slug];
            }
        }

        return $rows;
    }

    /** @return list<array<string, mixed>> */
    private function messages(User $user, CarbonImmutable $from, CarbonImmutable $to): array
    {
        $rows = [];
        // Ті самі бесіди, що й у лічильнику непрочитаного: без вимкнених і без каналів спільнот. Лише кількість.
        $received = Message::query()
            ->whereIn('conversation_id', ConversationParticipant::query()->where('user_id', $user->id)->whereNull('left_at')->whereNull('request')->tap(fn ($q) => app(FolderMutes::class)->audible($q, $user))
                ->whereIn('conversation_id', Conversation::query()->whereNull('community_channel_id')->select('id'))->select('conversation_id'))
            ->whereNotNull('user_id')->where('user_id', '!=', $user->id)
            ->where('created_at', '>=', $from)->where('created_at', '<', $to)
            ->where(fn (Builder $q) => $q->whereNull('publish_at')->orWhere('publish_at', '<=', now()))
            ->where(fn (Builder $q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->count();
        if ($received > 0) {
            $rows[] = ['kind' => 'messages', 'n' => $received, 'href' => '/messages'];
        }
        $unread = app(Messenger::class)->unreadConversations($user);
        if ($unread > 0) {
            $rows[] = ['kind' => 'unread', 'n' => $unread, 'href' => '/messages'];
        }

        return $rows;
    }

    /**
     * Серія, досягнення, завдання й ігри дня.
     *
     * @param  callable(string): bool  $has
     * @return list<array<string, mixed>>
     */
    private function progress(User $user, CarbonImmutable $day, CarbonImmutable $from, CarbonImmutable $to, callable $has): array
    {
        $rows = [];
        $badges = collect(app(Achievements::class)->catalog())->keyBy('key');
        $unlocked = DB::table('achievement_unlocks')->where('user_id', $user->id)->where('silent', false)
            ->where('unlocked_at', '>=', $from)->where('unlocked_at', '<', $to)->orderBy('unlocked_at')->pluck('badge')
            ->map(fn ($key) => $badges->get((string) $key))
            ->filter(fn ($badge) => is_array($badge) && (! is_string($badge['module'] ?? null) || $has($badge['module'])));
        if ($unlocked->isNotEmpty()) {
            $rows[] = ['kind' => 'achievements', 'n' => $unlocked->count(), 'names' => $unlocked->pluck('title')->take(3)->values()->all(), 'href' => '/'.$user->username];
        }
        if ($has('quests')) {
            $quests = DB::table('quest_claims')->where('user_id', $user->id)->where('created_at', '>=', $from)->where('created_at', '<', $to)
                ->selectRaw('COUNT(*) as total, SUM(xp) as xp')->first();
            if ($quests !== null && (int) $quests->total > 0) {
                $rows[] = ['kind' => 'quests', 'n' => (int) $quests->total, 'xp' => (int) $quests->xp, 'href' => '/quests'];
            }
        }
        if ($has('games')) {
            $games = DB::table('play_days')->join('games', 'games.id', '=', 'play_days.subject_id')
                ->where('play_days.user_id', $user->id)->where('play_days.kind', PlayedPlace::GAME)
                ->where('play_days.day', $day->toDateString())->orderBy('games.name')->pluck('games.name');
            if ($games->isNotEmpty()) {
                $rows[] = ['kind' => 'games', 'n' => $games->count(), 'names' => $games->take(3)->values()->all(), 'href' => app(Plugins::class)->on('my_week') ? '/my-week' : '/games'];
            }
        }
        $streak = app(Streaks::class)->state($user);
        if ($streak !== null && $streak['days'] > 1) {
            $rows[] = ['kind' => 'streak', 'n' => $streak['days'], 'best' => $streak['best'], 'href' => '/'.$user->username];
        }

        return $rows;
    }

    /**
     * Плани на завтра: події, куди людина йде, зміни сім’ї й дні народження друзів.
     *
     * @param  callable(string): bool  $has
     * @return list<array<string, mixed>>
     */
    private function tomorrow(User $user, CarbonImmutable $day, callable $has): array
    {
        $rows = [];
        $from = $day->utc();
        $to = $day->addDay()->utc();
        if ($has('events')) {
            $events = array_filter(app(EventCalendar::class)->upcoming($user), fn (array $e) => ($e['status'] ?? null) === 'going'
                && CarbonImmutable::parse($e['starts_at'])->betweenIncluded($from, $to->subSecond()));
            foreach (array_slice(array_values($events), 0, 3) as $event) {
                $rows[] = ['kind' => 'event', 'name' => (string) $event['title'], 'at' => (string) $event['starts_at'], 'href' => '/events'];
            }
        }
        if ($has('families')) {
            $members = FamilyMember::query()->with('family')->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->whereHas('family')->get()->keyBy('id');
            FamilyShift::query()->whereIn('member_id', $members->keys())->where('starts_at', '>=', $from)->where('starts_at', '<', $to)
                ->orderBy('starts_at')->limit(3)->get()
                ->each(function (FamilyShift $shift) use (&$rows, $members) {
                    $family = $members->get($shift->member_id)?->family;
                    if ($family !== null) {
                        $rows[] = ['kind' => 'shift', 'name' => $shift->title, 'at' => $shift->starts_at->toIso8601String(), 'href' => '/f/'.$family->slug.'/shifts'];
                    }
                });
        }
        $birthdays = User::query()->whereIn('id', $this->friendships->friendIds($user))->whereNotNull('birthday')
            ->whereMonth('birthday', $day->month)->whereDay('birthday', $day->day)->limit(20)->pluck('id');
        if ($birthdays->isNotEmpty()) {
            $rows[] = ['kind' => 'birthdays', 'n' => $birthdays->count(), 'names' => $this->names($birthdays->take(3)->all()), 'href' => '/friends'];
        }

        return $rows;
    }

    /**
     * @param  array<int, int>  $ids
     * @return list<string>
     */
    private function names(array $ids): array
    {
        return array_values(User::query()->whereIn('id', $ids)->get(['id', 'first_name', 'last_name', 'username'])
            ->map(fn (User $u) => (string) ($u->first_name ?: $u->name))->all());
    }
}
