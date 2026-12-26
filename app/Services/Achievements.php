<?php

namespace App\Services;

use App\Models\Clan;
use App\Models\Comment;
use App\Models\Family;
use App\Models\FamilyEventAttendance;
use App\Models\FamilyMember;
use App\Models\Like;
use App\Models\ListenParty;
use App\Models\Photo;
use App\Models\Post;
use App\Models\Story;
use App\Models\Track;
use App\Models\User;
use App\Models\WatchParty;
use App\Services\Clans\ClanLeaguePredictions;
use App\Services\Moments\ClipOfWeek;
use App\Services\Quests\DailyQuests;
use App\Services\Quests\SeasonPass;
use App\Services\Servers\ServerQuests;
use App\Services\Servers\ServerVotes;
use App\Services\Servers\TournamentSpectator;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Досягнення й рівні. Рахуються з реальної активності (без окремої таблиці), тож бейджі
 * одразу з’являються й у старих користувачів. Результат кешується на 10 хвилин.
 */
class Achievements
{
    /** Скільки досвіду дає кожна дія. */
    private const XP = [
        'posts' => 10, 'comments' => 2, 'likes' => 1, 'friends' => 5, 'days' => 1,
        'photos' => 3, 'tracks' => 8, 'stories' => 4, 'events' => 15, 'parties' => 10,
        'votes' => ServerVotes::XP,
        'quest_xp' => 1,
        'pass_xp' => 1,
        'referrals' => Referrals::XP,
        'predictions' => ClanLeaguePredictions::POINTS,
        'tournament_mvp' => TournamentSpectator::MVP_XP,
        'server_quest_xp' => 1,
    ];

    /** Назви рівнів: з якого рівня яка. */
    private const TITLES = [
        1 => 'Новачок', 3 => 'Гравець', 6 => 'Бувалий', 10 => 'Ветеран', 15 => 'Легенда', 25 => 'Міф GameCon',
    ];

    /**
     * Бейджі: лічильник, поріг, назва, опис, іконка Lucide.
     *
     * Бейдж із 'module' показується, лише якщо розділ є в режимі глядача (у «Класиці» — без сімей і кланів).
     *
     * @var list<array{key: string, stat: string, target: int, title: string, text: string, icon: string, module?: string, secret?: bool}>
     */
    private const BADGES = [
        ['key' => 'first_post', 'stat' => 'posts', 'target' => 1, 'title' => 'Перший запис', 'text' => 'Опублікувати перший запис.', 'icon' => 'pen-line'],
        ['key' => 'posts_100', 'stat' => 'posts', 'target' => 100, 'title' => '100 записів', 'text' => 'Опублікувати 100 записів.', 'icon' => 'newspaper'],
        ['key' => 'friends_10', 'stat' => 'friends', 'target' => 10, 'title' => 'Компанія', 'text' => 'Мати 10 друзів.', 'icon' => 'users-round'],
        ['key' => 'friends_100', 'stat' => 'friends', 'target' => 100, 'title' => 'Душа компанії', 'text' => 'Мати 100 друзів.', 'icon' => 'party-popper'],
        ['key' => 'likes_100', 'stat' => 'likes', 'target' => 100, 'title' => 'Подобається людям', 'text' => 'Зібрати 100 вподобань на записах.', 'icon' => 'heart'],
        ['key' => 'likes_1000', 'stat' => 'likes', 'target' => 1000, 'title' => 'Зірка', 'text' => 'Зібрати 1000 вподобань на записах.', 'icon' => 'star'],
        ['key' => 'month', 'stat' => 'days', 'target' => 30, 'title' => 'Місяць у GameCon', 'text' => 'Бути з нами 30 днів.', 'icon' => 'calendar-check'],
        ['key' => 'year', 'stat' => 'days', 'target' => 365, 'title' => 'Рік у GameCon', 'text' => 'Бути з нами рік.', 'icon' => 'cake'],
        ['key' => 'family', 'stat' => 'in_family', 'target' => 1, 'title' => 'У сім’ї', 'text' => 'Вступити до сім’ї.', 'icon' => 'house', 'module' => 'families'],
        ['key' => 'family_leader', 'stat' => 'family_leader', 'target' => 1, 'title' => 'Лідер сім’ї', 'text' => 'Очолювати підтверджену сім’ю.', 'icon' => 'crown', 'module' => 'families'],
        ['key' => 'events_10', 'stat' => 'events', 'target' => 10, 'title' => 'Завжди на зборах', 'text' => 'Відвідати 10 подій сім’ї.', 'icon' => 'calendar-days', 'module' => 'families'],
        ['key' => 'clan_founder', 'stat' => 'clan_founder', 'target' => 1, 'title' => 'Засновник клану', 'text' => 'Створити клан або гільдію.', 'icon' => 'swords', 'module' => 'clans'],
        ['key' => 'musician', 'stat' => 'tracks', 'target' => 1, 'title' => 'Музикант', 'text' => 'Завантажити перший трек.', 'icon' => 'music', 'module' => 'music'],
        ['key' => 'photographer', 'stat' => 'photos', 'target' => 50, 'title' => 'Фотограф', 'text' => 'Завантажити 50 фото.', 'icon' => 'camera', 'module' => 'photos'],
        ['key' => 'stories', 'stat' => 'stories', 'target' => 10, 'title' => 'Сторісмейкер', 'text' => 'Опублікувати 10 сторіс.', 'icon' => 'circle-play'],
        ['key' => 'host', 'stat' => 'parties', 'target' => 1, 'title' => 'Ведучий', 'text' => 'Влаштувати спільний перегляд або прослуховування.', 'icon' => 'clapperboard'],
        ['key' => 'verified', 'stat' => 'verified', 'target' => 1, 'title' => 'Верифікований', 'text' => 'Мати підтверджений профіль.', 'icon' => 'badge-check'],
        ['key' => 'voter', 'stat' => 'votes', 'target' => 30, 'title' => 'Голос спільноти', 'text' => 'Проголосувати за сервери 30 разів.', 'icon' => 'vote', 'module' => 'servers'],
        ['key' => 'quests_30', 'stat' => 'quests', 'target' => 30, 'title' => 'Сезонний гравець', 'text' => 'Виконати 30 щоденних завдань.', 'icon' => 'target', 'module' => 'quests'],
        ['key' => 'invite_1', 'stat' => 'referrals', 'target' => 1, 'title' => 'Запросив друга', 'text' => 'Запросити друга, який підтвердив пошту.', 'icon' => 'user-plus'],
        ['key' => 'invite_5', 'stat' => 'referrals', 'target' => 5, 'title' => 'Збирач команди', 'text' => 'Запросити 5 друзів.', 'icon' => 'users-round'],
        ['key' => 'invite_25', 'stat' => 'referrals', 'target' => 25, 'title' => 'Амбасадор GameCon', 'text' => 'Запросити 25 друзів.', 'icon' => 'megaphone'],
        ['key' => 'prophet_5', 'stat' => 'predictions', 'target' => 5, 'title' => 'Провидець', 'text' => 'Вгадати 5 матчів ліги кланів.', 'icon' => 'target'],
        ['key' => 'tournament_mvp', 'stat' => 'tournament_mvp', 'target' => 1, 'title' => 'MVP турніру', 'text' => 'Стати MVP турніру за голосами глядачів.', 'icon' => 'trophy'],
        ['key' => 'prophet_25', 'stat' => 'predictions', 'target' => 25, 'title' => 'Оракул ліги', 'text' => 'Вгадати 25 матчів ліги кланів.', 'icon' => 'trophy'],
        ['key' => 'clip_of_week', 'stat' => 'clip_wins', 'target' => 1, 'title' => 'Кліп тижня', 'text' => 'Ваш кліп переміг у «Кліпі тижня».', 'icon' => 'trophy', 'module' => 'moments'],
        ['key' => 'pioneer', 'stat' => 'pioneer', 'target' => 1, 'title' => 'Перші 100', 'text' => 'Бути серед перших ста користувачів.', 'icon' => 'rocket'],
        ['key' => 'konami', 'stat' => 'secret_konami', 'target' => 1, 'title' => 'Старий код', 'text' => '↑↑↓↓←→←→BA — ви знаєте, що робите.', 'icon' => 'gamepad-2', 'secret' => true],
        ['key' => 'night_owl', 'stat' => 'secret_night_owl', 'target' => 1, 'title' => 'Нічна сова', 'text' => 'Опублікувати запис між третьою й п’ятою ранку.', 'icon' => 'moon', 'secret' => true],
        ['key' => 'pumpkin', 'stat' => 'secret_pumpkin', 'target' => 1, 'title' => 'Гарбуз', 'text' => 'Опублікувати запис на Хелловін.', 'icon' => 'ghost', 'secret' => true],
    ];

    /**
     * Перелік досягнень (ключ, назва й розділ) — для правил ролей в адмінці й «Підсумку дня».
     *
     * @return list<array{key: string, title: string, module: string|null}>
     */
    public function catalog(): array
    {
        return array_values(array_map(fn (array $b) => ['key' => $b['key'], 'title' => $b['title'], 'module' => $b['module'] ?? null], self::BADGES));
    }

    /**
     * Рівень, досвід і бейджі людини.
     *
     * @return array{level: int, title: string, xp: int, level_xp: int, next_xp: int, earned: int, total: int, badges: list<array<string, mixed>>}
     */
    public function for(User $user): array
    {
        /** @var array{level: int, title: string, xp: int, level_xp: int, next_xp: int, earned: int, total: int, badges: list<array<string, mixed>>} */
        $data = Cache::remember("achievements.{$user->id}", now()->addMinutes(10), fn () => $this->compute($user));
        $modules = app(ModuleManager::class);
        $data['badges'] = array_values(array_filter($data['badges'], fn (array $badge) => ! is_string($badge['module'] ?? null) || $modules->enabled($badge['module'])));
        $rarity = $this->rarity();
        $data['badges'] = array_map(fn (array $badge) => [...$badge, 'rarity' => $rarity[$badge['key']] ?? null], $data['badges']);
        $data['earned'] = count(array_filter($data['badges'], fn (array $badge) => (bool) ($badge['earned'] ?? false)));
        $data['total'] = count($data['badges']);

        return $data;
    }

    /**
     * @return array{level: int, title: string, xp: int, level_xp: int, next_xp: int, earned: int, total: int, badges: list<array<string, mixed>>}
     */
    private function compute(User $user): array
    {
        $stats = $this->stats($user);
        $xp = 0;
        $sources = [];
        foreach (self::XP as $stat => $points) {
            $gain = ($stats[$stat] ?? 0) * $points;
            $xp += $gain;
            $sources[] = ['key' => $stat, 'count' => (int) ($stats[$stat] ?? 0), 'per' => $points, 'xp' => $gain];
        }
        $level = $this->level($xp);

        $badges = [];
        foreach (self::BADGES as $badge) {
            $current = $stats[$badge['stat']] ?? 0;
            // Секретне без відкриття: ні назви, ні умови — лише замок.
            if (($badge['secret'] ?? false) && $current < $badge['target']) {
                if (! app(Plugins::class)->on('secret_achievements')) {
                    continue;
                }
                $badges[] = ['key' => $badge['key'], 'title' => 'Секретне досягнення', 'text' => 'Умову не розкриваємо — його можна лише знайти.', 'icon' => 'lock', 'earned' => false, 'progress' => 0, 'target' => 1, 'module' => null, 'secret' => true];

                continue;
            }
            $badges[] = [
                'key' => $badge['key'],
                'title' => $badge['title'],
                'text' => $badge['text'],
                'icon' => $badge['icon'],
                'earned' => $current >= $badge['target'],
                'progress' => min($current, $badge['target']),
                'target' => $badge['target'],
                'module' => $badge['module'] ?? null,
                'secret' => $badge['secret'] ?? false,
            ];
        }
        $this->recordUnlocks($user, $badges);
        $title = 'Новачок';
        foreach (self::TITLES as $from => $name) {
            if ($level >= $from) {
                $title = $name;
            }
        }

        return [
            'level' => $level,
            'title' => $title,
            'xp' => $xp,
            'level_xp' => $this->xpFor($level),
            'next_xp' => $this->xpFor($level + 1),
            'earned' => count(array_filter($badges, fn (array $b) => $b['earned'])),
            'total' => count($badges),
            'badges' => $badges,
            'sources' => $sources,
        ];
    }

    /**
     * Назви рівнів: з якого рівня яка.
     *
     * @return array<int, string>
     */
    public function titles(): array
    {
        return self::TITLES;
    }

    /** Менше скількох активних людей — рідкість не показуємо (замало даних). */
    public const RARITY_MIN_USERS = 20;

    /**
     * Частка активних людей (у відсотках) з кожним бейджем.
     *
     * @return array<string, float>
     */
    public function rarity(): array
    {
        if (! app(Plugins::class)->on('badge_rarity')) {
            return [];
        }

        /** @var array<string, float> */
        return Cache::remember('achievements.rarity', now()->addHour(), fn () => DB::table('achievement_rarity')
            ->where('total', '>=', self::RARITY_MIN_USERS)->get()
            ->mapWithKeys(fn ($row) => [(string) $row->badge => round($row->holders / max(1, $row->total) * 100, 1)])
            ->all());
    }

    /** Перерахувати рідкість за людьми, що заходили за 90 днів. Повертає, скількох порахували. */
    public function recountRarity(): int
    {
        $holders = array_fill_keys(array_column(self::BADGES, 'key'), 0);
        $total = 0;
        User::query()->whereNull('banned_at')->where('last_seen_at', '>=', now()->subDays(90))
            ->orderBy('id')->chunkById(200, function ($users) use (&$holders, &$total) {
                foreach ($users as $user) {
                    $total++;
                    foreach ($this->compute($user)['badges'] as $badge) {
                        if ($badge['earned']) {
                            $holders[$badge['key']]++;
                        }
                    }
                }
            });
        $now = now();
        DB::table('achievement_rarity')->upsert(
            array_map(fn (string $key) => ['badge' => $key, 'holders' => $holders[$key], 'total' => $total, 'updated_at' => $now], array_keys($holders)),
            ['badge'], ['holders', 'total', 'updated_at'],
        );
        Cache::forget('achievements.rarity');

        return $total;
    }

    /** Службовий рядок: перший облік людини вже був — далі нові бейджі йдуть у стрічку друзів. */
    private const SYNCED = '_synced';

    /**
     * Записати щойно відкриті бейджі (для «Досягнень друзів»). Перший облік — «тихий»: бейджі,
     * зароблені до появи таблиці, у стрічку не потрапляють.
     *
     * @param  list<array<string, mixed>>  $badges
     */
    private function recordUnlocks(User $user, array $badges): void
    {
        $earned = array_values(array_map(fn (array $b) => (string) $b['key'], array_filter($badges, fn (array $b) => (bool) $b['earned'])));
        $known = DB::table('achievement_unlocks')->where('user_id', $user->id)->pluck('badge')->all();
        $first = ! in_array(self::SYNCED, $known, true);
        $fresh = array_diff($earned, $known);
        if (! $first && $fresh === []) {
            return;
        }
        $now = now();
        $rows = array_map(fn (string $key) => ['user_id' => $user->id, 'badge' => $key, 'silent' => $first, 'unlocked_at' => $now], array_values($fresh));
        if ($first) {
            $rows[] = ['user_id' => $user->id, 'badge' => self::SYNCED, 'silent' => true, 'unlocked_at' => $now];
        }
        DB::table('achievement_unlocks')->insertOrIgnore($rows);
    }

    /**
     * Свіжі досягнення друзів за тиждень: хто, що, коли (новіші спершу).
     *
     * @param  list<int>  $friendIds
     * @return list<array{user: array<string, mixed>, key: string, title: string, icon: string, at: string}>
     */
    public function friendsFeed(array $friendIds, int $limit = 6): array
    {
        if ($friendIds === []) {
            return [];
        }
        $catalog = collect(self::BADGES)->keyBy('key');
        $modules = app(ModuleManager::class);
        $rows = DB::table('achievement_unlocks')->whereIn('user_id', $friendIds)->where('silent', false)
            ->where('unlocked_at', '>=', now()->subDays(7))->orderByDesc('unlocked_at')->limit($limit * 2)->get();
        $users = User::query()->whereIn('id', $rows->pluck('user_id')->unique()->all())->get()->keyBy('id');
        $out = [];
        foreach ($rows as $row) {
            $badge = $catalog->get($row->badge);
            $user = $users->get($row->user_id);
            if ($badge === null || $user === null || (is_string($badge['module'] ?? null) && ! $modules->enabled($badge['module']))) {
                continue;
            }
            $out[] = ['user' => $user->toCard(), 'key' => $badge['key'], 'title' => $badge['title'], 'icon' => $badge['icon'], 'at' => Carbon::parse($row->unlocked_at)->toIso8601String()];
            if (count($out) === $limit) {
                break;
            }
        }

        return $out;
    }

    /** Досвід, потрібний для рівня: 50·(n−1)² — перші рівні швидкі, далі повільніше. */
    public function xpFor(int $level): int
    {
        return 50 * ($level - 1) ** 2;
    }

    public function level(int $xp): int
    {
        return (int) floor(sqrt(max(0, $xp) / 50)) + 1;
    }

    /**
     * @return array<string, int>
     */
    private function stats(User $user): array
    {
        $memberIds = FamilyMember::query()->where('user_id', $user->id)->pluck('id')->all();

        return [
            'posts' => Post::query()->where('author_id', $user->id)->where('is_draft', false)->where(fn ($query) => $query->whereNull('publish_at')->orWhere('publish_at', '<=', now()))->count(),
            'comments' => Comment::query()->where('user_id', $user->id)->count(),
            'likes' => Like::query()->where('likeable_type', 'post')
                ->whereIn('likeable_id', Post::query()->where('author_id', $user->id)->select('id'))
                ->where('user_id', '!=', $user->id)->count(),
            'friends' => count(app(FriendshipService::class)->friendIds($user)),
            'days' => $user->created_at ? (int) $user->created_at->diffInDays(now(), true) : 0,
            'photos' => Photo::query()->where('user_id', $user->id)->count(),
            'tracks' => Track::query()->where('user_id', $user->id)->count(),
            'stories' => Story::query()->where('user_id', $user->id)->count(),
            'events' => $memberIds === [] ? 0 : FamilyEventAttendance::query()->whereIn('member_id', $memberIds)->where('status', FamilyEventAttendance::STATUS_ATTENDED)->count(),
            'parties' => WatchParty::query()->where('host_id', $user->id)->count() + ListenParty::query()->where('host_id', $user->id)->count(),
            'in_family' => FamilyMember::query()->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->exists() ? 1 : 0,
            'family_leader' => Family::query()->where('owner_id', $user->id)->whereIn('status', Family::WORKING)->exists() ? 1 : 0,
            'clan_founder' => Clan::query()->where('owner_id', $user->id)->exists() ? 1 : 0,
            'verified' => $user->is_verified ? 1 : 0,
            'pioneer' => $user->id <= 100 ? 1 : 0,
            'votes' => app(ServerVotes::class)->countFor($user),
            'quest_xp' => app(DailyQuests::class)->totalXp($user),
            'pass_xp' => app(SeasonPass::class)->bonusXp($user),
            'quests' => app(DailyQuests::class)->completed($user),
            'referrals' => app(Referrals::class)->active($user),
            'predictions' => app(ClanLeaguePredictions::class)->hits($user),
            'tournament_mvp' => app(TournamentSpectator::class)->mvpWins($user),
            'server_quest_xp' => app(ServerQuests::class)->totalXp($user),
            'clip_wins' => app(ClipOfWeek::class)->wins($user),
            ...collect(app(SecretAchievements::class)->of($user))->mapWithKeys(fn (string $key) => ["secret_{$key}" => 1])->all(),
        ];
    }
}
