<?php

namespace App\Services\Broadcasts;

use App\Models\BroadcastRecording;
use App\Models\Livecast;
use App\Models\LivecastGuest;
use App\Models\LivecastMessage;
use App\Models\LivecastPoll;
use App\Models\LivecastSchedule;
use App\Models\Moment;
use App\Models\Post;
use App\Models\User;
use App\Notifications\LivecastNotice;
use App\Services\Crosspost\Crossposting;
use App\Services\FriendshipService;
use App\Support\Plugins\Plugins;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;

/**
 * Група 8 LiveCast: цілі на екрані, «Ставка ефіру», гість в ефірі, рейд, розклад з автоанонсом
 * і підсумок після ефіру. Ефір і чат — у LiveCastService; тут — те, що навколо.
 */
class LiveCastExtras
{
    /** Види цілей ефіру й підписи. */
    public const GOALS = [
        'likes' => 'Вподобання',
        'gifts' => 'Подарунки',
        'viewers' => 'Глядачі разом',
        'minutes' => 'Хвилини ефіру',
        'subscribers' => 'Нові підписники',
        'chat' => 'Повідомлення в чаті',
    ];

    public function __construct(private readonly FriendshipService $friendships) {}

    private function plugin(string $key): bool
    {
        return app(Plugins::class)->on($key);
    }

    private function hostOnly(Livecast $livecast, User $actor): void
    {
        abort_unless($livecast->host_id === $actor->id || $actor->isStaff(), 403, 'Лише ведучий.');
    }

    /**
     * Подія в чаті ефіру (рейд, «Ставка», гість).
     *
     * @param  array<string, mixed>  $meta
     */
    private function event(Livecast $livecast, User $actor, string $body, array $meta = []): void
    {
        LivecastMessage::query()->create([
            'livecast_id' => $livecast->id,
            'user_id' => $actor->id,
            'kind' => LivecastMessage::EVENT,
            'gift_key' => null,
            'meta' => $meta ?: null,
            'body' => mb_substr($body, 0, 280),
        ]);
    }

    // ---- Цілі ефіру ----

    /**
     * @param  list<array{kind?: mixed, target?: mixed}>  $goals
     */
    public function setGoals(Livecast $livecast, User $actor, array $goals): Livecast
    {
        $this->hostOnly($livecast, $actor);
        $clean = [];
        foreach ($goals as $goal) {
            $kind = (string) ($goal['kind'] ?? '');
            $target = (int) ($goal['target'] ?? 0);
            if (! array_key_exists($kind, self::GOALS) || $target < 1 || isset($clean[$kind])) {
                continue;
            }
            $clean[$kind] = ['kind' => $kind, 'target' => min($target, 1_000_000)];
        }
        $livecast->update(['goals' => array_slice(array_values($clean), 0, 3) ?: null]);

        return $livecast->fresh() ?? $livecast;
    }

    /** Скільки зараз набрано за кожним видом цілі. */
    private function goalValue(Livecast $livecast, string $kind): int
    {
        $started = $livecast->started_at;

        return match ($kind) {
            'likes' => (int) $livecast->likes_count,
            'gifts' => LivecastMessage::query()->where('livecast_id', $livecast->id)->where('kind', LivecastMessage::GIFT)->count(),
            'chat' => LivecastMessage::query()->where('livecast_id', $livecast->id)->where('kind', LivecastMessage::CHAT)->count(),
            'viewers' => (int) $livecast->peak_viewers,
            'minutes' => $started === null ? 0 : (int) floor($started->diffInSeconds($livecast->ended_at ?? now()) / 60),
            'subscribers' => $started === null ? 0 : DB::table('author_subscriptions')
                ->where('author_id', $livecast->host_id)->where('created_at', '>=', $started)
                ->when($livecast->ended_at, fn ($q, $end) => $q->where('created_at', '<=', $end))->count(),
            default => 0,
        };
    }

    /**
     * Чат ефіру для віджета студії: останні повідомлення, подарунки й донати (без подій ефіру).
     *
     * @return list<array{id: int, kind: string, name: string, body: string}>
     */
    public function widgetChat(Livecast $livecast, int $after = 0): array
    {
        $rows = LivecastMessage::query()
            ->with('user')
            ->where('livecast_id', $livecast->id)
            ->whereIn('kind', [LivecastMessage::CHAT, LivecastMessage::GIFT, LivecastMessage::DONATION])
            ->where('id', '>', $after)
            ->latest('id')
            ->limit(30)
            ->get()
            ->reverse()
            ->map(fn (LivecastMessage $m) => [
                'id' => $m->id,
                'kind' => $m->kind,
                'name' => (string) ($m->user->name ?? $m->user->username ?? 'Глядач'),
                'body' => mb_substr($m->body, 0, 280),
            ])
            ->values()
            ->all();

        return array_values($rows);
    }

    /**
     * Нові платні підписники автора за цей ефір (для віджета-сповіщення).
     *
     * @return list<array{id: int, name: string, tier: string|null}>
     */
    public function widgetSubscribers(Livecast $livecast): array
    {
        if ($livecast->started_at === null) {
            return [];
        }

        $rows = DB::table('author_subscriptions as s')
            ->join('users as u', 'u.id', '=', 's.user_id')
            ->leftJoin('author_tiers as t', 't.id', '=', 's.tier_id')
            ->where('s.author_id', $livecast->host_id)
            ->where('s.created_at', '>=', $livecast->started_at)
            ->when($livecast->ended_at, fn ($q, $end) => $q->where('s.created_at', '<=', $end))
            ->orderByDesc('s.id')
            ->limit(10)
            ->get(['s.id', 'u.name', 'u.username', 't.name as tier'])
            ->map(fn (object $r) => [
                'id' => (int) $r->id,
                'name' => (string) ($r->name ?: $r->username),
                'tier' => $r->tier === null ? null : (string) $r->tier,
            ])
            ->all();

        return array_values($rows);
    }

    /**
     * «Момент» дня стримера для віджета: найбільше вподобань за добу, інакше за тиждень, інакше останній.
     *
     * @return array{id: int, title: string, thumbnail: string|null, video: string|null, likes: int}|null
     */
    public function widgetMoment(Livecast $livecast): ?array
    {
        $base = fn () => Moment::query()->where('user_id', $livecast->host_id)->where('status', 'ready');
        $moment = $base()->where('created_at', '>=', now()->subDay())->orderByDesc('likes_count')->first()
            ?? $base()->where('created_at', '>=', now()->subWeek())->orderByDesc('likes_count')->first()
            ?? $base()->latest('id')->first();
        if ($moment === null) {
            return null;
        }

        return [
            'id' => $moment->id,
            'title' => $moment->title,
            'thumbnail' => $moment->thumbnail,
            'video' => $moment->provider === 'upload' ? $moment->url : null,
            'likes' => $moment->likes_count,
        ];
    }

    /**
     * @return list<array{kind: string, label: string, target: int, value: int, done: bool}>
     */
    public function goals(Livecast $livecast): array
    {
        $out = [];
        foreach ($livecast->goals ?? [] as $goal) {
            $kind = (string) ($goal['kind'] ?? '');
            if (! array_key_exists($kind, self::GOALS)) {
                continue;
            }
            $value = $this->goalValue($livecast, $kind);
            $target = (int) ($goal['target'] ?? 1);
            $out[] = ['kind' => $kind, 'label' => self::GOALS[$kind], 'target' => $target, 'value' => $value, 'done' => $value >= $target];
        }

        return $out;
    }

    // ---- «Ставка ефіру» ----

    /**
     * @param  list<string>  $options
     */
    public function openPoll(Livecast $livecast, User $actor, string $question, array $options, int $minutes): LivecastPoll
    {
        abort_unless($this->plugin('livecast_poll'), 404);
        $this->hostOnly($livecast, $actor);
        abort_unless($livecast->isLive(), 422, 'Ефір уже завершено.');
        $options = array_values(array_unique(array_filter(array_map(fn ($o) => mb_substr(trim((string) $o), 0, 60), $options), fn ($o) => $o !== '')));
        abort_if(count($options) < 2 || count($options) > 5, 422, 'Від 2 до 5 варіантів.');
        // Нова ставка закриває попередню.
        LivecastPoll::query()->where('livecast_id', $livecast->id)->whereNull('closed_at')->get()
            ->each(fn (LivecastPoll $p) => $this->closePoll($livecast, $actor, $p));

        $poll = LivecastPoll::query()->create([
            'livecast_id' => $livecast->id,
            'question' => mb_substr(trim($question) ?: 'У що граємо далі?', 0, 120),
            'options' => $options,
            'closes_at' => now()->addMinutes(max(1, min(30, $minutes))),
        ]);
        $this->event($livecast, $actor, '🎲 Ставка ефіру: '.$poll->question, ['type' => 'poll', 'poll_id' => $poll->id]);

        return $poll;
    }

    public function vote(Livecast $livecast, User $user, int $option): LivecastPoll
    {
        $poll = $this->currentPoll($livecast);
        abort_if($poll === null || ! $poll->isOpen(), 422, 'Голосування вже закрито.');
        abort_unless($option >= 0 && $option < count($poll->options), 422, 'Немає такого варіанта.');
        DB::table('livecast_poll_votes')->updateOrInsert(
            ['livecast_poll_id' => $poll->id, 'user_id' => $user->id],
            ['option' => $option, 'updated_at' => now(), 'created_at' => now()],
        );

        return $poll;
    }

    public function closePoll(Livecast $livecast, User $actor, ?LivecastPoll $poll = null): void
    {
        $this->hostOnly($livecast, $actor);
        $poll ??= $this->currentPoll($livecast);
        if ($poll === null || $poll->closed_at !== null) {
            return;
        }
        $this->finishPoll($poll, $actor);
    }

    private function finishPoll(LivecastPoll $poll, User $actor): void
    {
        $poll->update(['closed_at' => now()]);
        $winner = $this->pollWinner($poll);
        if ($winner !== null && $poll->livecast instanceof Livecast) {
            $this->event($poll->livecast, $actor, '🏁 Глядачі обрали: '.$winner, ['type' => 'poll_result', 'poll_id' => $poll->id]);
        }
    }

    /** @return array<int, int> варіант → голоси */
    private function pollCounts(LivecastPoll $poll): array
    {
        $counts = array_fill(0, count($poll->options), 0);
        foreach (DB::table('livecast_poll_votes')->where('livecast_poll_id', $poll->id)
            ->groupBy('option')->selectRaw('`option`, COUNT(*) as total')->get() as $row) {
            if (array_key_exists((int) $row->option, $counts)) {
                $counts[(int) $row->option] = (int) $row->total;
            }
        }

        return $counts;
    }

    private function pollWinner(LivecastPoll $poll): ?string
    {
        $counts = $this->pollCounts($poll);
        if (array_sum($counts) === 0) {
            return null;
        }
        arsort($counts);

        return $poll->options[(int) array_key_first($counts)] ?? null;
    }

    /** Остання ставка ефіру; прострочену закриваємо тут же (без окремого планувальника). */
    public function currentPoll(Livecast $livecast): ?LivecastPoll
    {
        $poll = LivecastPoll::query()->where('livecast_id', $livecast->id)->latest('id')->first();
        if ($poll !== null && $poll->closed_at === null && $poll->closes_at !== null && $poll->closes_at->isPast()) {
            $host = $livecast->host;
            if ($host instanceof User) {
                $this->finishPoll($poll, $host);
            }
            $poll->refresh();
        }

        return $poll;
    }

    /** @return array<string, mixed>|null */
    public function pollCard(Livecast $livecast, ?User $viewer): ?array
    {
        if (! $this->plugin('livecast_poll')) {
            return null;
        }
        $poll = $this->currentPoll($livecast);
        // Закриту ставку показуємо ще 2 хвилини — щоб усі побачили результат.
        if ($poll === null || ($poll->closed_at !== null && $poll->closed_at->lt(now()->subMinutes(2)))) {
            return null;
        }
        $counts = $this->pollCounts($poll);
        $mine = $viewer ? DB::table('livecast_poll_votes')->where('livecast_poll_id', $poll->id)->where('user_id', $viewer->id)->value('option') : null;

        return [
            'id' => $poll->id,
            'question' => $poll->question,
            'options' => array_map(fn (string $label, int $i) => ['label' => $label, 'votes' => $counts[$i] ?? 0], $poll->options, array_keys($poll->options)),
            'total' => array_sum($counts),
            'mine' => $mine === null ? null : (int) $mine,
            'open' => $poll->isOpen(),
            'closes_at' => $poll->closes_at?->toIso8601String(),
            'winner' => $poll->isOpen() ? null : $this->pollWinner($poll),
        ];
    }

    // ---- Гість в ефірі ----

    public function requestGuest(Livecast $livecast, User $user, bool $camera, ?string $note): LivecastGuest
    {
        abort_unless($this->plugin('livecast_guests'), 404);
        abort_unless($livecast->isLive(), 422, 'Ефір уже завершено.');
        abort_if($livecast->host_id === $user->id, 422, 'Ви ведучий.');
        $guest = LivecastGuest::query()->firstOrNew(['livecast_id' => $livecast->id, 'user_id' => $user->id]);
        abort_if($guest->exists && $guest->status === LivecastGuest::ON_AIR, 422, 'Ви вже в ефірі.');
        $guest->fill(['status' => LivecastGuest::WAITING, 'camera' => $camera, 'note' => $note !== null ? mb_substr(trim($note), 0, 120) : null])->save();

        return $guest;
    }

    public function cancelGuest(Livecast $livecast, User $user): void
    {
        LivecastGuest::query()->where('livecast_id', $livecast->id)->where('user_id', $user->id)
            ->update(['status' => LivecastGuest::DONE]);
    }

    /** Ведучий кличе гостя в ефір (з черги чи напряму) — у того з’являється мікрофон/камера. */
    public function invite(Livecast $livecast, User $actor, User $guest): LivecastGuest
    {
        abort_unless($this->plugin('livecast_guests'), 404);
        $this->hostOnly($livecast, $actor);
        abort_unless($livecast->isLive(), 422, 'Ефір уже завершено.');
        abort_if($guest->id === $livecast->host_id, 422, 'Це ведучий.');
        $onAir = LivecastGuest::query()->where('livecast_id', $livecast->id)->where('status', LivecastGuest::ON_AIR)->where('user_id', '!=', $guest->id)->count();
        abort_if($onAir >= LivecastGuest::MAX_ON_AIR, 422, 'В ефірі вже '.LivecastGuest::MAX_ON_AIR.' гості.');
        $row = LivecastGuest::query()->firstOrNew(['livecast_id' => $livecast->id, 'user_id' => $guest->id]);
        $row->fill(['status' => LivecastGuest::ON_AIR])->save();
        $this->event($livecast, $actor, '🎙 '.$guest->name.' в ефірі', ['type' => 'guest', 'user_id' => $guest->id]);
        $guest->notify(new LivecastNotice('livecast_guest', 'кличе вас в ефір', '/livecast/'.$livecast->id, $actor->id, $livecast->title));

        return $row;
    }

    public function dropGuest(Livecast $livecast, User $actor, User $guest): void
    {
        abort_unless($livecast->host_id === $actor->id || $actor->isStaff() || $actor->id === $guest->id, 403);
        LivecastGuest::query()->where('livecast_id', $livecast->id)->where('user_id', $guest->id)->update(['status' => LivecastGuest::DONE]);
    }

    public function isGuestOnAir(Livecast $livecast, User $user): ?LivecastGuest
    {
        return LivecastGuest::query()->where('livecast_id', $livecast->id)->where('user_id', $user->id)->where('status', LivecastGuest::ON_AIR)->first();
    }

    /** @return array{queue: list<array<string, mixed>>, on_air: list<array<string, mixed>>, mine: string|null}|null */
    public function guests(Livecast $livecast, ?User $viewer): ?array
    {
        if (! $this->plugin('livecast_guests')) {
            return null;
        }
        $rows = LivecastGuest::query()->with('user')->where('livecast_id', $livecast->id)
            ->whereIn('status', [LivecastGuest::WAITING, LivecastGuest::ON_AIR])->oldest('updated_at')->get();
        $isHost = $viewer !== null && ($viewer->id === $livecast->host_id || $viewer->isStaff());
        $card = fn (LivecastGuest $g) => ['user' => $g->user->toCard(), 'camera' => $g->camera, 'note' => $isHost ? $g->note : null];

        return [
            // Черга видна лише ведучому; в ефірі — усім.
            'queue' => $isHost ? array_values($rows->where('status', LivecastGuest::WAITING)->map($card)->all()) : [],
            'on_air' => array_values($rows->where('status', LivecastGuest::ON_AIR)->map($card)->all()),
            'mine' => $viewer ? $rows->firstWhere('user_id', $viewer->id)?->status : null,
        ];
    }

    // ---- Рейд ----

    /**
     * Куди можна повести глядачів: ефіри друзів першими, далі інші.
     *
     * @return list<array<string, mixed>>
     */
    public function raidTargets(Livecast $livecast, User $host): array
    {
        $friends = array_flip($this->friendships->friendIds($host));
        $live = Livecast::query()->with('host')->where('status', Livecast::LIVE)->where('id', '!=', $livecast->id)
            ->latest('started_at')->limit(30)->get()
            ->sortByDesc(fn (Livecast $l) => isset($friends[$l->host_id]) ? 1 : 0);

        return array_values($live->map(fn (Livecast $l) => [
            'id' => $l->id,
            'title' => $l->title,
            'category' => $l->category,
            'host' => $l->host?->toCard(),
            'friend' => isset($friends[$l->host_id]),
        ])->all());
    }

    /** Завершити ефір і повести глядачів до іншого. Повертає кількість глядачів рейду. */
    public function raid(Livecast $livecast, User $actor, Livecast $target, int $viewers): int
    {
        abort_unless($this->plugin('livecast_raid'), 404);
        $this->hostOnly($livecast, $actor);
        abort_unless($livecast->isLive(), 422, 'Ефір уже завершено.');
        abort_unless($target->isLive() && $target->id !== $livecast->id, 422, 'Цей ефір не йде.');
        $viewers = max(0, $viewers - 1); // без самого ведучого
        $livecast->update(['raid_to_id' => $target->id, 'raid_viewers' => $viewers]);
        app(LiveCastService::class)->end($livecast, $actor);

        $this->event($target, $actor, '🚀 '.$actor->name.' рейдить з '.$viewers.' глядачами!', ['type' => 'raid', 'from' => $livecast->id, 'viewers' => $viewers]);
        $target->host?->notify(new LivecastNotice(
            'livecast_raid',
            'рейдить ваш ефір: '.$viewers.' '.self::plural($viewers, 'глядач', 'глядачі', 'глядачів'),
            '/livecast/'.$target->id,
            $actor->id,
            $livecast->title,
        ));

        return $viewers;
    }

    /**
     * Для глядачів завершеного ефіру: куди пішов рейд (якщо той ефір ще йде).
     *
     * @return array<string, mixed>|null
     */
    public function raidCard(Livecast $livecast): ?array
    {
        if ($livecast->isLive() || $livecast->raid_to_id === null) {
            return null;
        }
        $target = Livecast::query()->with('host')->find($livecast->raid_to_id);
        if (! $target instanceof Livecast || ! $target->isLive()) {
            return null;
        }

        return ['id' => $target->id, 'title' => $target->title, 'host' => $target->host?->toCard(), 'viewers' => (int) $livecast->raid_viewers];
    }

    // ---- Розклад ----

    public function schedule(User $host, string $title, ?string $category, CarbonInterface $startsAt): LivecastSchedule
    {
        abort_unless($this->plugin('livecast_schedule'), 404);
        abort_unless($startsAt->isFuture(), 422, 'Час ефіру — у майбутньому.');
        abort_if($startsAt->gt(now()->addDays(60)), 422, 'Не далі ніж на 60 днів.');
        abort_if(LivecastSchedule::query()->where('host_id', $host->id)->where('starts_at', '>', now())->count() >= 20, 422, 'До 20 запланованих ефірів.');

        return LivecastSchedule::query()->create([
            'host_id' => $host->id,
            'title' => mb_substr(trim($title), 0, 80),
            'category' => $category !== null && trim($category) !== '' ? mb_substr(trim($category), 0, 60) : null,
            // Анонс за годину: якщо до старту вже менше — анонсуємо при найближчій перевірці.
            'starts_at' => $startsAt,
        ]);
    }

    public function unschedule(LivecastSchedule $schedule, User $actor): void
    {
        abort_unless($schedule->host_id === $actor->id || $actor->isStaff(), 403);
        $schedule->delete();
    }

    /** @return list<array<string, mixed>> найближчі ефіри (свої чи всіх) */
    public function upcoming(?User $host = null, int $limit = 20): array
    {
        if (! $this->plugin('livecast_schedule')) {
            return [];
        }

        return array_values(LivecastSchedule::query()->with('host')
            ->where('starts_at', '>', now()->subMinutes(30))->whereNull('livecast_id')
            ->when($host, fn ($q, User $h) => $q->where('host_id', $h->id))
            ->orderBy('starts_at')->limit($limit)->get()
            ->map(fn (LivecastSchedule $s) => [
                'id' => $s->id,
                'title' => $s->title,
                'category' => $s->category,
                'starts_at' => $s->starts_at->toIso8601String(),
                'announced' => $s->announced_at !== null,
                'host' => $s->host->toCard(),
            ])->all());
    }

    /** Автоанонс за годину до старту: допис у стрічці, кросптинг (Discord/Telegram) і друзям. */
    public function announceDue(): int
    {
        if (! $this->plugin('livecast_schedule')) {
            return 0;
        }
        $due = LivecastSchedule::query()->with('host')->whereNull('announced_at')->whereNull('livecast_id')
            ->whereBetween('starts_at', [now(), now()->addHour()])->get();
        foreach ($due as $schedule) {
            $schedule->update(['announced_at' => now()]);
            $host = $schedule->host;
            $at = $schedule->starts_at->copy()->setTimezone('Europe/Kyiv')->format('H:i');
            $text = '🔴 Ефір LiveCast о '.$at.': '.$schedule->title.($schedule->category ? ' · '.$schedule->category : '');
            Post::query()->create([
                'author_id' => $host->id,
                'wall_type' => $host->getMorphClass(),
                'wall_id' => $host->id,
                'body' => $text."\n\nПриходьте дивитися — /livecast",
                'visibility' => Post::VISIBILITY_PUBLIC,
                'comments_enabled' => true,
            ]);
            app(Crossposting::class)->dispatch('user', $host->id, 'streams', [
                'title' => $host->name.': ефір о '.$at,
                'text' => $schedule->title,
                'url' => url('/livecast'),
            ]);
            foreach (User::query()->whereIn('id', $this->friendships->friendIds($host))->get() as $friend) {
                $friend->notify(new LivecastNotice('livecast_soon', 'проведе ефір о '.$at, '/livecast', $host->id, $schedule->title));
            }
        }

        return $due->count();
    }

    /** Ведучий почав ефір — прив’язати найближчий запланований (±2 год), щоб не анонсувати вдруге. */
    public function linkSchedule(Livecast $livecast): void
    {
        LivecastSchedule::query()->where('host_id', $livecast->host_id)->whereNull('livecast_id')
            ->whereBetween('starts_at', [now()->subHours(2), now()->addHours(2)])
            ->orderBy('starts_at')->limit(1)->update(['livecast_id' => $livecast->id]);
    }

    // ---- Підсумок після ефіру ----

    /** @return array<string, mixed> */
    public function summary(Livecast $livecast, User $viewer): array
    {
        $this->hostOnly($livecast, $viewer);
        $messages = LivecastMessage::query()->where('livecast_id', $livecast->id);
        $top = LivecastMessage::query()->with('user')->where('livecast_id', $livecast->id)->where('kind', LivecastMessage::CHAT)
            ->groupBy('user_id')->selectRaw('user_id, COUNT(*) as total')->orderByDesc('total')->limit(3)->get();
        $recording = BroadcastRecording::query()->where('kind', BroadcastRecording::LIVECAST)->where('source_id', $livecast->id)->latest('id')->first();
        $end = $livecast->ended_at ?? now();

        return [
            'duration_minutes' => $livecast->started_at ? (int) floor($livecast->started_at->diffInSeconds($end) / 60) : 0,
            'peak_viewers' => (int) $livecast->peak_viewers,
            'likes' => (int) $livecast->likes_count,
            'chat' => (clone $messages)->where('kind', LivecastMessage::CHAT)->count(),
            'gifts' => (clone $messages)->where('kind', LivecastMessage::GIFT)->count(),
            'chatters' => (clone $messages)->where('kind', LivecastMessage::CHAT)->distinct()->count('user_id'),
            'subscribers' => $this->goalValue($livecast, 'subscribers'),
            'top_chatters' => array_values($top->map(fn (LivecastMessage $m) => ['user' => $m->user?->toCard(), 'messages' => (int) $m->getAttribute('total')])->all()),
            'goals' => $this->goals($livecast),
            'raid' => $livecast->raid_to_id ? ['to' => $livecast->raid_to_id, 'viewers' => (int) $livecast->raid_viewers] : null,
            'recording' => $recording ? ['id' => $recording->id, 'status' => $recording->status, 'url' => '/recordings/'.$recording->id] : null,
            'highlights' => app(Plugins::class)->on('stream_highlights') ? app(StreamHighlights::class)->list($livecast) : null,
            'cover' => $livecast->cover_path ? Storage::disk('public')->url($livecast->cover_path) : null,
        ];
    }

    /** Опублікувати підсумок допис у стрічку (одним натиском після ефіру). */
    public function publishSummary(Livecast $livecast, User $actor): Post
    {
        $this->hostOnly($livecast, $actor);
        abort_if($livecast->isLive(), 422, 'Ефір ще йде.');
        $s = $this->summary($livecast, $actor);
        $lines = [
            '📺 Підсумок ефіру «'.$livecast->title.'»',
            '⏱ '.$s['duration_minutes'].' хв · 👀 до '.$s['peak_viewers'].' глядачів · ❤️ '.$s['likes'].' · 💬 '.$s['chat'],
        ];
        $recording = BroadcastRecording::query()->where('kind', BroadcastRecording::LIVECAST)->where('source_id', $livecast->id)->latest('id')->value('id');
        if ($recording !== null) {
            $lines[] = 'Запис: '.url()->to('/recordings/'.$recording);
        }
        $lines[] = 'Дякую всім, хто був! 🙌';
        $host = $livecast->host ?? $actor;

        return Post::query()->create([
            'author_id' => $host->id,
            'wall_type' => $host->getMorphClass(),
            'wall_id' => $host->id,
            'body' => implode("\n", $lines),
            'visibility' => Post::VISIBILITY_PUBLIC,
            'comments_enabled' => true,
        ]);
    }

    public static function plural(int $n, string $one, string $few, string $many): string
    {
        $mod10 = $n % 10;
        $mod100 = $n % 100;

        return $mod10 === 1 && $mod100 !== 11 ? $one : ($mod10 >= 2 && $mod10 <= 4 && ($mod100 < 10 || $mod100 >= 20) ? $few : $many);
    }
}
