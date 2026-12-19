<?php

namespace App\Services\Servers;

use App\Models\GtaServer;
use App\Models\OAuthClient;
use App\Models\ServerPlayer;
use App\Models\ServerQuest;
use App\Models\User;
use App\Notifications\ServerCommunityNotice;
use App\Support\Plugins\Plugins;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Квести від власника сервера. Три види:
 *  - streak — «N днів поспіль у грі», рахується з онлайну, який сервер шле через OAuth sync;
 *  - code — «знайди пасхалку»: гравець вводить код, знайдений у грі;
 *  - server — виконання підтверджує сам сервер через OAuth API.
 * Виконаний квест дає XP GameCon (Achievements) і, якщо власник вказав, нагороду на сервері —
 * сервер забирає чергу нагород через API і підтверджує видачу.
 */
class ServerQuests
{
    public const MAX_ACTIVE = 12;

    public const MAX_XP = 100;

    public function __construct(private readonly ServerCommunity $community) {}

    /**
     * @param  array{title: string, description?: string|null, kind: string, target?: int|null, code?: string|null, xp?: int|null, reward?: string|null, ends_at?: string|null}  $data
     */
    public function create(GtaServer $server, User $owner, array $data): ServerQuest
    {
        app(Plugins::class)->ensure('server_quests');
        $this->expect($this->community->manages($server, $owner), 'Квести створює власник сервера.');
        $this->expect(ServerQuest::query()->where('gta_server_id', $server->id)->where('active', true)->count() < self::MAX_ACTIVE, 'Не більше '.self::MAX_ACTIVE.' активних квестів.');
        $kind = $data['kind'];
        $code = $kind === 'code' ? $this->normalize((string) ($data['code'] ?? '')) : '';
        $this->expect($kind !== 'code' || mb_strlen($code) >= 4, 'Код пасхалки — щонайменше 4 символи.');

        return ServerQuest::query()->create([
            'gta_server_id' => $server->id,
            'title' => Str::limit(trim($data['title']), 120, ''),
            'description' => isset($data['description']) ? Str::limit(trim($data['description']), 600, '') : null,
            'kind' => $kind,
            'target' => $kind === 'code' ? 1 : max(1, min(60, (int) ($data['target'] ?? 1))),
            'code_hash' => $code !== '' ? hash('sha256', $code) : null,
            'xp' => max(5, min(self::MAX_XP, (int) ($data['xp'] ?? 20))),
            'reward' => isset($data['reward']) && trim($data['reward']) !== '' ? Str::limit(trim($data['reward']), 120, '') : null,
            'active' => true,
            'ends_at' => isset($data['ends_at']) ? Carbon::parse($data['ends_at'])->endOfDay() : null,
        ]);
    }

    public function toggle(ServerQuest $quest, User $owner, bool $active): void
    {
        $this->expect($this->community->manages($quest->server, $owner), 'Квести змінює власник сервера.');
        $quest->forceFill(['active' => $active])->save();
    }

    /** Гравець вводить код пасхалки. */
    public function enterCode(ServerQuest $quest, User $user, string $code): bool
    {
        app(Plugins::class)->ensure('server_quests');
        $this->expect($quest->kind === 'code' && $quest->isLive(), 'Квест недоступний.');
        $this->expect($this->community->played($quest->server, $user), 'Спершу позначте, що граєте на цьому сервері.');
        $key = 'server-quest-code:'.$user->id;
        $this->expect(! RateLimiter::tooManyAttempts($key, 10), 'Забагато спроб — спробуйте за годину.');
        RateLimiter::hit($key, 3600);
        if ($quest->code_hash === null || ! hash_equals($quest->code_hash, hash('sha256', $this->normalize($code)))) {
            return false;
        }
        $this->advance($quest, $user->id, 1);

        return true;
    }

    /**
     * Сервер прислав онлайн: «днів поспіль» +1 раз на добу для кожного гравця в грі.
     *
     * @param  list<int>  $userIds
     */
    public function tick(GtaServer $server, array $userIds): int
    {
        if ($userIds === [] || ! app(Plugins::class)->on('server_quests')) {
            return 0;
        }
        $today = Carbon::today();
        $done = 0;
        foreach (ServerQuest::query()->where('gta_server_id', $server->id)->where('kind', 'streak')->where('active', true)->get() as $quest) {
            if (! $quest->isLive()) {
                continue;
            }
            $rows = DB::table('server_quest_progress')->where('quest_id', $quest->id)->whereIn('user_id', $userIds)->get()->keyBy('user_id');
            foreach ($userIds as $userId) {
                $row = $rows->get($userId);
                if ($row !== null && ($row->completed_at !== null || $row->last_day === $today->toDateString())) {
                    continue;
                }
                $streak = $row !== null && $row->last_day === $today->copy()->subDay()->toDateString() ? (int) $row->progress + 1 : 1;
                $this->write($quest, $userId, $streak, $today->toDateString());
                $done++;
            }
        }

        return $done;
    }

    /**
     * Сервер підтверджує прогрес квесту виду «server» (або будь-якого, крім пасхалки) для гравця, що входив через GameCon.
     *
     * @return array{progress: int, target: int, completed: bool}
     */
    public function serverProgress(OAuthClient $client, int $questId, int $userId, ?int $progress): array
    {
        $quest = ServerQuest::query()->where('gta_server_id', $client->gta_server_id)->whereKey($questId)->first();
        $this->expect($quest !== null && $quest->isLive() && $quest->kind !== 'code', 'Квест не знайдено або він не активний.');
        $this->expect(ServerPlayer::query()->where('gta_server_id', $client->gta_server_id)->where('user_id', $userId)->exists(), 'Гравець ще не входив через GameCon на цей сервер.');
        $row = DB::table('server_quest_progress')->where('quest_id', $quest->id)->where('user_id', $userId)->first();
        if ($row?->completed_at === null) {
            $value = $progress !== null ? max(0, min($quest->target, $progress)) : (int) ($row->progress ?? 0) + 1;
            $this->write($quest, $userId, $value, $row->last_day ?? null);
        }
        $row = DB::table('server_quest_progress')->where('quest_id', $quest->id)->where('user_id', $userId)->first();

        return ['progress' => (int) ($row->progress ?? 0), 'target' => $quest->target, 'completed' => $row?->completed_at !== null];
    }

    /**
     * Нагороди, які сервер ще не видав у грі.
     *
     * @return list<array{id: int, quest_id: int, title: string, reward: string, user_id: int, completed_at: string}>
     */
    public function rewards(OAuthClient $client): array
    {
        return array_values(DB::table('server_quest_progress as p')->join('server_quests as q', 'q.id', '=', 'p.quest_id')
            ->where('q.gta_server_id', $client->gta_server_id)->whereNotNull('q.reward')->whereNotNull('p.completed_at')->whereNull('p.rewarded_at')
            ->orderBy('p.completed_at')->limit(200)
            ->get(['p.id', 'p.quest_id', 'q.title', 'q.reward', 'p.user_id', 'p.completed_at'])
            ->map(fn ($r) => ['id' => (int) $r->id, 'quest_id' => (int) $r->quest_id, 'title' => (string) $r->title, 'reward' => (string) $r->reward, 'user_id' => (int) $r->user_id, 'completed_at' => Carbon::parse($r->completed_at)->toIso8601String()])
            ->all());
    }

    public function ack(OAuthClient $client, int $progressId): bool
    {
        $owned = DB::table('server_quest_progress as p')->join('server_quests as q', 'q.id', '=', 'p.quest_id')
            ->where('q.gta_server_id', $client->gta_server_id)->where('p.id', $progressId)->whereNotNull('p.completed_at')->whereNull('p.rewarded_at')->exists();

        return $owned && DB::table('server_quest_progress')->where('id', $progressId)->update(['rewarded_at' => now()]) > 0;
    }

    /** XP GameCon за всі виконані квести серверів (для Achievements). */
    public function totalXp(User $user): int
    {
        return (int) DB::table('server_quest_progress')->where('user_id', $user->id)->whereNotNull('completed_at')->sum('xp');
    }

    /**
     * Вкладка «Квести» на сторінці сервера.
     *
     * @return list<array<string, mixed>>
     */
    public function forPlayer(GtaServer $server, User $viewer): array
    {
        $quests = ServerQuest::query()->where('gta_server_id', $server->id)->where('active', true)->latest('id')->get()->filter->isLive();
        $mine = DB::table('server_quest_progress')->whereIn('quest_id', $quests->pluck('id'))->where('user_id', $viewer->id)->get()->keyBy('quest_id');

        return array_values($quests->map(fn (ServerQuest $q) => [
            ...$this->present($q),
            'progress' => (int) ($mine->get($q->id)->progress ?? 0),
            'completed' => ($mine->get($q->id)->completed_at ?? null) !== null,
            'rewarded' => ($mine->get($q->id)->rewarded_at ?? null) !== null,
        ])->all());
    }

    /**
     * Квести в кабінеті власника — з учасниками й виконаннями.
     *
     * @return list<array<string, mixed>>
     */
    public function forManage(GtaServer $server): array
    {
        $quests = ServerQuest::query()->where('gta_server_id', $server->id)->latest('id')->limit(40)->get();
        $stats = DB::table('server_quest_progress')->whereIn('quest_id', $quests->pluck('id'))->groupBy('quest_id')
            ->selectRaw('quest_id, count(*) as players, sum(case when completed_at is not null then 1 else 0 end) as done, sum(case when completed_at is not null and rewarded_at is null then 1 else 0 end) as unrewarded')
            ->get()->keyBy('quest_id');

        return array_values($quests->map(fn (ServerQuest $q) => [
            ...$this->present($q),
            'active' => $q->active,
            'players' => (int) ($stats->get($q->id)->players ?? 0),
            'done' => (int) ($stats->get($q->id)->done ?? 0),
            'unrewarded' => (int) ($stats->get($q->id)->unrewarded ?? 0),
        ])->all());
    }

    /**
     * @return array<string, mixed>
     */
    private function present(ServerQuest $q): array
    {
        return [
            'id' => $q->id, 'title' => $q->title, 'description' => $q->description, 'kind' => $q->kind, 'target' => $q->target,
            'xp' => $q->xp, 'reward' => $q->reward, 'ends_at' => $q->ends_at?->toIso8601String(),
        ];
    }

    private function advance(ServerQuest $quest, int $userId, int $by): void
    {
        $row = DB::table('server_quest_progress')->where('quest_id', $quest->id)->where('user_id', $userId)->first();
        $this->expect($row?->completed_at === null, 'Цей квест уже виконано.');
        $this->write($quest, $userId, (int) ($row->progress ?? 0) + $by, $row->last_day ?? null);
    }

    private function write(ServerQuest $quest, int $userId, int $progress, ?string $day): void
    {
        $completed = $progress >= $quest->target;
        DB::table('server_quest_progress')->updateOrInsert(
            ['quest_id' => $quest->id, 'user_id' => $userId],
            ['progress' => min($progress, $quest->target), 'last_day' => $day, 'completed_at' => $completed ? now() : null, 'xp' => $completed ? $quest->xp : 0, 'updated_at' => now(), 'created_at' => now()],
        );
        if ($completed) {
            $server = $quest->server;
            User::query()->find($userId)?->notify(new ServerCommunityNotice(
                "Квест «{$quest->title}» виконано: +{$quest->xp} XP",
                $quest->reward !== null ? "Нагорода на {$server->name}: {$quest->reward}" : $server->name,
                $this->community->url($server, 'quests'),
            ));
        }
    }

    private function normalize(string $code): string
    {
        return mb_strtolower(trim($code));
    }

    private function expect(bool $ok, string $message): void
    {
        if (! $ok) {
            throw ValidationException::withMessages(['quest' => $message]);
        }
    }
}
