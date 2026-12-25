<?php

namespace App\Services\Servers;

use App\Models\Follow;
use App\Models\GtaServer;
use App\Models\PlayedPlace;
use App\Models\RpCharacter;
use App\Models\ServerBugReport;
use App\Models\ServerChronicleEntry;
use App\Models\ServerPetition;
use App\Models\ServerQuest;
use App\Models\ServerReview;
use App\Models\ServerSeekPost;
use App\Models\ServerWhitelistApp;
use App\Models\User;
use App\Notifications\ServerCommunityNotice;
use App\Support\Plugins\Plugins;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Спільнота RP-сервера навколо власника: петиції з голосами й офіційною відповіддю,
 * баг-репорти з чергою статусів, хроніка (правки гравців — через модерацію),
 * оцінка адміністрації по місяцях і середні оцінки відгуків за категоріями.
 */
class ServerCommunity
{
    public const CATEGORIES = ['admin' => 'Адміністрація', 'economy' => 'Економіка', 'optimization' => 'Оптимізація'];

    public function manages(GtaServer $server, ?User $user): bool
    {
        return $user !== null && ($server->owner_id === $user->id || $user->isStaff());
    }

    public function played(GtaServer $server, User $user): bool
    {
        return PlayedPlace::query()->where('user_id', $user->id)->where('kind', PlayedPlace::SERVER)->where('subject_id', $server->id)->exists();
    }

    /**
     * Усе для вкладок спільноти на сторінці сервера (сайт, застосунок, ПК — один формат).
     *
     * @return array<string, mixed>
     */
    public function hub(GtaServer $server, User $viewer): array
    {
        $plugins = app(Plugins::class);
        $manage = $this->manages($server, $viewer);

        return [
            'can_manage' => $manage,
            'has_owner' => $server->owner_id !== null,
            'played' => $this->played($server, $viewer),
            'petitions' => $plugins->on('server_petitions') ? $this->petitions($server, $viewer) : null,
            'bugs' => $plugins->on('server_bugs') ? $this->bugs($server, $viewer, $manage) : null,
            'chronicle' => $plugins->on('server_chronicle') ? $this->chronicle($server, $viewer, $manage) : null,
            'admin_rating' => $plugins->on('server_admin_rating') ? $this->adminRating($server, $viewer) : null,
            'categories' => $this->categories($server),
            'whitelist' => $plugins->on('server_whitelist') && ($server->whitelist_open || $manage) ? app(ServerWhitelist::class)->forPlayer($server, $viewer) : null,
            'quests' => $plugins->on('server_quests') ? app(ServerQuests::class)->forPlayer($server, $viewer) : null,
            'backstory' => $plugins->on('server_backstory'),
            'uptime' => $plugins->on('server_uptime') ? app(ServerUptime::class)->history($server) : null,
            'ping' => $plugins->on('server_ping') ? [...app(ServerPings::class)->summary($server, $viewer), 'daily' => $manage ? app(ServerPings::class)->daily($server) : null, 'connect' => $server->connect, 'multiplayer' => $server->multiplayer] : null,
            'card' => $plugins->on('server_card') ? ['json' => url('/api/servers/'.$server->slug.'/card'), 'embed' => url('/servers/'.$server->slug.'/card')] : null,
            'characters' => RpCharacter::query()->where('user_id', $viewer->id)->where('gta_server_id', $server->id)->orderByDesc('is_main')->get(['id', 'name'])
                ->map(fn (RpCharacter $c) => ['id' => $c->id, 'name' => $c->name])->values()->all(),
        ];
    }

    // ───────────── Петиції ─────────────

    public function petition(GtaServer $server, User $user, string $title, string $body): ServerPetition
    {
        app(Plugins::class)->ensure('server_petitions');
        $this->expect(ServerPetition::query()->where('gta_server_id', $server->id)->where('user_id', $user->id)->where('created_at', '>', now()->subDay())->count() < 3, 'Не більше трьох петицій на добу.');
        $petition = DB::transaction(function () use ($server, $user, $title, $body) {
            $p = ServerPetition::query()->create(['gta_server_id' => $server->id, 'user_id' => $user->id, 'title' => trim($title), 'body' => trim($body), 'votes_count' => 1]);
            DB::table('server_petition_votes')->insert(['petition_id' => $p->id, 'user_id' => $user->id, 'created_at' => now()]);

            return $p;
        });
        $this->notifyOwner($server, "Нова петиція: «{$petition->title}»", $user->id);

        return $petition;
    }

    /** Голос «за» (повторний — знімає голос). */
    public function vote(ServerPetition $petition, User $user): bool
    {
        $this->expect($petition->status === 'open', 'Голосування закрито — власник уже відповів.');

        return DB::transaction(function () use ($petition, $user) {
            $deleted = DB::table('server_petition_votes')->where('petition_id', $petition->id)->where('user_id', $user->id)->delete();
            if ($deleted === 0) {
                DB::table('server_petition_votes')->insertOrIgnore(['petition_id' => $petition->id, 'user_id' => $user->id, 'created_at' => now()]);
            }
            $petition->update(['votes_count' => DB::table('server_petition_votes')->where('petition_id', $petition->id)->count()]);

            return $deleted === 0;
        });
    }

    /** Офіційна відповідь власника: автор і всі, хто голосував, отримують сповіщення. */
    public function answer(ServerPetition $petition, User $owner, string $status, string $answer): void
    {
        abort_unless($this->manages($petition->server, $owner), 403, 'Відповідає власник сервера.');
        $petition->update(['status' => $status, 'answer' => trim($answer), 'answered_by' => $owner->id, 'answered_at' => now()]);
        $ids = DB::table('server_petition_votes')->where('petition_id', $petition->id)->pluck('user_id')->push($petition->user_id)->unique()->reject(fn ($id) => (int) $id === $owner->id);
        $label = ServerPetition::STATUSES[$status] ?? '';
        Notification::send(User::query()->whereIn('id', $ids)->get(), new ServerCommunityNotice(
            "Власник {$petition->server->name} відповів на петицію «{$petition->title}» — {$label}.",
            Str::limit($petition->answer ?? '', 120),
            $this->url($petition->server, 'petitions'),
            $owner->id,
        ));
        Log::info('servers.petition.answer', ['server' => $petition->gta_server_id, 'petition' => $petition->id, 'by' => $owner->id, 'status' => $status]);
    }

    /** @return array<string, mixed> */
    private function petitions(GtaServer $server, User $viewer): array
    {
        $rows = ServerPetition::query()->with('user')->where('gta_server_id', $server->id)
            ->orderByRaw("case when status = 'open' then 0 else 1 end")->orderByDesc('votes_count')->latest('id')->limit(30)->get();
        $mine = DB::table('server_petition_votes')->whereIn('petition_id', $rows->pluck('id'))->where('user_id', $viewer->id)->pluck('petition_id')->all();

        return [
            'statuses' => ServerPetition::STATUSES,
            'items' => array_values($rows->map(fn (ServerPetition $p) => [
                'id' => $p->id,
                'title' => $p->title,
                'body' => $p->body,
                'status' => $p->status,
                'votes' => $p->votes_count,
                'voted' => in_array($p->id, $mine, true),
                'answer' => $p->answer,
                'answered_at' => $p->answered_at?->toIso8601String(),
                'author' => ['name' => $p->user->name, 'username' => $p->user->username],
                'created_at' => $p->created_at->toIso8601String(),
            ])->all()),
        ];
    }

    // ───────────── Баг-репорти ─────────────

    public function bug(GtaServer $server, User $user, string $title, string $body, ?string $coords, ?UploadedFile $image): ServerBugReport
    {
        app(Plugins::class)->ensure('server_bugs');
        $this->expect(ServerBugReport::query()->where('gta_server_id', $server->id)->where('user_id', $user->id)->where('created_at', '>', now()->subHour())->count() < 5, 'Забагато звітів за годину — зачекайте трохи.');
        $report = ServerBugReport::query()->create([
            'gta_server_id' => $server->id, 'user_id' => $user->id, 'title' => trim($title), 'body' => trim($body),
            'coords' => $coords !== null && trim($coords) !== '' ? trim($coords) : null,
            'image_path' => $image?->store('server-bugs', 'public') ?: null,
        ]);
        $this->notifyOwner($server, "Баг-репорт: «{$report->title}»", $user->id, 'bugs');

        return $report;
    }

    /** Власник змінює статус — гравець дізнається. */
    public function decideBug(ServerBugReport $report, User $owner, string $status, ?string $note): void
    {
        abort_unless($this->manages($report->server, $owner), 403, 'Статус змінює власник сервера.');
        $report->update(['status' => $status, 'owner_note' => $note !== null && trim($note) !== '' ? trim($note) : null, 'decided_at' => now()]);
        if ($report->user_id !== $owner->id) {
            $report->user->notify(new ServerCommunityNotice(
                "Ваш баг-репорт «{$report->title}» на {$report->server->name}: ".mb_strtolower(ServerBugReport::STATUSES[$status] ?? $status).'.',
                (string) $report->owner_note,
                $this->url($report->server, 'bugs'),
                $owner->id,
            ));
        }
        Log::info('servers.bug.status', ['server' => $report->gta_server_id, 'bug' => $report->id, 'by' => $owner->id, 'status' => $status]);
    }

    /** @return array<string, mixed> */
    private function bugs(GtaServer $server, User $viewer, bool $manage): array
    {
        $query = ServerBugReport::query()->with('user')->where('gta_server_id', $server->id);
        if (! $manage) {
            $query->where('user_id', $viewer->id);
        }
        $rows = $query->orderByRaw("case status when 'new' then 0 when 'accepted' then 1 else 2 end")->latest('id')->limit(40)->get();
        $counts = ServerBugReport::query()->where('gta_server_id', $server->id)->selectRaw('status, count(*) as c')->groupBy('status')->pluck('c', 'status');

        return [
            'statuses' => ServerBugReport::STATUSES,
            'counts' => ['new' => (int) ($counts['new'] ?? 0), 'accepted' => (int) ($counts['accepted'] ?? 0), 'fixed' => (int) ($counts['fixed'] ?? 0)],
            'items' => array_values($rows->map(fn (ServerBugReport $b) => [
                'id' => $b->id,
                'title' => $b->title,
                'body' => $b->body,
                'coords' => $b->coords,
                'image_url' => $b->image_path ? Storage::disk('public')->url($b->image_path) : null,
                'status' => $b->status,
                'owner_note' => $b->owner_note,
                'author' => ['name' => $b->user->name, 'username' => $b->user->username],
                'mine' => $b->user_id === $viewer->id,
                'created_at' => $b->created_at->toIso8601String(),
            ])->all()),
        ];
    }

    // ───────────── Хроніка ─────────────

    /**
     * Запис власника чи модератора — одразу в хроніці; учасника — на перевірку.
     * Сезон фіксує топ-3 сімей сервера за місяць.
     */
    public function chronicleAdd(GtaServer $server, User $user, string $kind, string $title, ?string $body, string $date): ServerChronicleEntry
    {
        app(Plugins::class)->ensure('server_chronicle');
        $manage = $this->manages($server, $user);
        $meta = null;
        if ($kind === 'season') {
            $meta = ['top' => array_map(fn (array $r) => ['name' => $r['name'], 'slug' => $r['slug'], 'points' => $r['points']],
                array_slice(app(ServerFamilyRanking::class)->rows($server, 'month'), 0, 3))];
        }
        $entry = ServerChronicleEntry::query()->create([
            'gta_server_id' => $server->id, 'user_id' => $user->id, 'kind' => $kind, 'title' => trim($title),
            'body' => $body !== null && trim($body) !== '' ? trim($body) : null, 'happened_on' => $date, 'meta' => $meta,
            'status' => $manage ? 'approved' : 'pending', 'decided_by' => $manage ? $user->id : null,
        ]);
        if (! $manage) {
            $this->notifyOwner($server, "Пропозиція в хроніку: «{$entry->title}»", $user->id, 'chronicle');
        }

        return $entry;
    }

    public function chronicleDecide(GtaServer $server, ServerChronicleEntry $entry, User $owner, bool $approve): void
    {
        abort_unless($this->manages($server, $owner), 403, 'Хроніку модерує власник сервера.');
        $entry->update(['status' => $approve ? 'approved' : 'rejected', 'decided_by' => $owner->id]);
        if ($entry->user_id !== null && $entry->user_id !== $owner->id) {
            User::query()->find($entry->user_id)?->notify(new ServerCommunityNotice(
                $approve ? "Ваш запис «{$entry->title}» додано в хроніку {$server->name}." : "Запис «{$entry->title}» не додано в хроніку {$server->name}.",
                $server->name,
                $this->url($server, 'chronicle'),
                $owner->id,
            ));
        }
        Log::info('servers.chronicle.decide', ['server' => $server->id, 'entry' => $entry->id, 'by' => $owner->id, 'approve' => $approve]);
    }

    /** @return array<string, mixed> */
    private function chronicle(GtaServer $server, User $viewer, bool $manage): array
    {
        $rows = ServerChronicleEntry::query()->with('user')->where('gta_server_id', $server->id)
            ->where(fn ($q) => $manage ? $q->whereIn('status', ['approved', 'pending']) : $q->where('status', 'approved')->orWhere(fn ($q) => $q->where('status', 'pending')->where('user_id', $viewer->id)))
            ->orderByDesc('happened_on')->orderByDesc('id')->limit(60)->get();

        return [
            'kinds' => ServerChronicleEntry::KINDS,
            'items' => array_values($rows->map(fn (ServerChronicleEntry $e) => [
                'id' => $e->id,
                'kind' => $e->kind,
                'title' => $e->title,
                'body' => $e->body,
                'happened_on' => $e->happened_on->toDateString(),
                'top' => $e->meta['top'] ?? [],
                'status' => $e->status,
                'author' => $e->user?->name,
            ])->all()),
        ];
    }

    // ───────────── Оцінка адміністрації ─────────────

    public function rateAdmin(GtaServer $server, User $user, int $score, ?string $comment): void
    {
        app(Plugins::class)->ensure('server_admin_rating');
        abort_unless($this->played($server, $user), 403, 'Оцінити адміністрацію можуть ті, хто поставив «граю тут».');
        abort_if($server->owner_id === $user->id, 403, 'Власник не оцінює свою адміністрацію.');
        DB::table('server_admin_ratings')->upsert([[
            'gta_server_id' => $server->id, 'user_id' => $user->id, 'month' => now()->format('Y-m'), 'score' => $score,
            'comment' => $comment !== null && trim($comment) !== '' ? Str::limit(trim($comment), 300, '') : null,
            'created_at' => now(), 'updated_at' => now(),
        ]], ['gta_server_id', 'user_id', 'month'], ['score', 'comment', 'updated_at']);
    }

    /** @return array<string, mixed> */
    private function adminRating(GtaServer $server, User $viewer): array
    {
        $from = now()->startOfMonth()->subMonths(5)->format('Y-m');
        $rows = DB::table('server_admin_ratings')->where('gta_server_id', $server->id)->where('month', '>=', $from)
            ->groupBy('month')->selectRaw('month, avg(score) as avg, count(*) as votes')->pluck('avg', 'month');
        $votes = DB::table('server_admin_ratings')->where('gta_server_id', $server->id)->where('month', '>=', $from)
            ->groupBy('month')->selectRaw('month, count(*) as votes')->pluck('votes', 'month');
        $months = [];
        for ($i = 5; $i >= 0; $i--) {
            $m = now()->startOfMonth()->subMonths($i)->format('Y-m');
            $months[] = ['month' => $m, 'avg' => isset($rows[$m]) ? round((float) $rows[$m], 1) : null, 'votes' => (int) ($votes[$m] ?? 0)];
        }
        $mine = DB::table('server_admin_ratings')->where('gta_server_id', $server->id)->where('user_id', $viewer->id)->where('month', now()->format('Y-m'))->first();
        $comments = DB::table('server_admin_ratings')->join('users', 'users.id', '=', 'server_admin_ratings.user_id')
            ->where('gta_server_id', $server->id)->whereNotNull('comment')->latest('server_admin_ratings.updated_at')->limit(5)
            ->get(['users.name', 'server_admin_ratings.score', 'server_admin_ratings.comment', 'server_admin_ratings.month']);

        return [
            'months' => $months,
            'mine' => $mine === null ? null : ['score' => (int) $mine->score, 'comment' => $mine->comment],
            'can_rate' => $this->played($server, $viewer) && $server->owner_id !== $viewer->id,
            'comments' => array_values($comments->map(fn ($c) => ['name' => (string) $c->name, 'score' => (int) $c->score, 'comment' => (string) $c->comment, 'month' => (string) $c->month])->all()),
        ];
    }

    // ───────────── Відгуки за категоріями ─────────────

    /** @return array{items: array<string, array{label: string, avg: float|null}>, count: int} */
    public function categories(GtaServer $server): array
    {
        $row = ServerReview::query()->where('gta_server_id', $server->id)
            ->selectRaw('avg(rating_admin) as admin, avg(rating_economy) as economy, avg(rating_optimization) as optimization, count(rating_admin) as c')->first();
        $items = [];
        foreach (self::CATEGORIES as $key => $label) {
            $v = $row?->getAttribute($key);
            $items[$key] = ['label' => $label, 'avg' => $v === null ? null : round((float) $v, 1)];
        }

        return ['items' => $items, 'count' => (int) ($row?->getAttribute('c') ?? 0)];
    }

    /**
     * Живі блоки лобі: власнику — що чекає на сервері; гравцю — свіжа відповідь на його петицію чи баг.
     *
     * @return list<array<string, mixed>>
     */
    public function nowFor(User $user): array
    {
        $plugins = app(Plugins::class);
        $tiles = [];
        foreach (GtaServer::query()->where('owner_id', $user->id)->where('status', GtaServer::STATUS_PUBLISHED)->limit(3)->get() as $server) {
            $bugs = $plugins->on('server_bugs') ? ServerBugReport::query()->where('gta_server_id', $server->id)->where('status', 'new')->count() : 0;
            $petitions = $plugins->on('server_petitions') ? ServerPetition::query()->where('gta_server_id', $server->id)->where('status', 'open')->count() : 0;
            $chronicle = $plugins->on('server_chronicle') ? ServerChronicleEntry::query()->where('gta_server_id', $server->id)->where('status', 'pending')->count() : 0;
            $whitelist = $plugins->on('server_whitelist') ? ServerWhitelistApp::query()->where('gta_server_id', $server->id)->where('status', 'pending')->count() : 0;
            if ($bugs + $petitions + $chronicle + $whitelist > 0) {
                $tiles[] = ['kind' => 'owner', 'server' => ['name' => $server->name, 'slug' => $server->slug], 'bugs' => $bugs, 'petitions' => $petitions, 'chronicle' => $chronicle, 'whitelist' => $whitelist, 'href' => '/servers/'.$server->slug.'/manage'];
            }
        }
        if ($plugins->on('server_seek') && $tiles !== []) {
            $post = ServerSeekPost::query()->where('status', 'open')->where('kind', 'server')->where('created_at', '>', now()->subDays(3))->latest('id')->first();
            if ($post !== null) {
                $tiles[] = ['kind' => 'seek', 'title' => $post->title, 'href' => '/servers/seek'];
            }
        }
        if ($plugins->on('server_petitions')) {
            $answered = ServerPetition::query()->with('server')->where('user_id', $user->id)->whereNotNull('answered_at')->where('answered_at', '>', now()->subDays(2))->latest('answered_at')->first();
            if ($answered !== null) {
                $tiles[] = ['kind' => 'answer', 'title' => $answered->title, 'status' => $answered->status, 'server' => ['name' => $answered->server->name, 'slug' => $answered->server->slug], 'href' => $this->url($answered->server, 'petitions')];
            }
        }

        if ($plugins->on('server_uptime')) {
            $followed = Follow::query()->where('user_id', $user->id)->where('kind', Follow::SERVER)->pluck('subject_id');
            $changed = GtaServer::query()->whereIn('id', $followed)->whereNotNull('is_up')->where('up_changed_at', '>', now()->subHours(3))->latest('up_changed_at')->first();
            if ($changed !== null) {
                $tiles[] = ['kind' => 'uptime', 'up' => (bool) $changed->is_up, 'title' => $changed->name, 'since' => $changed->up_changed_at?->toIso8601String(), 'server' => ['name' => $changed->name, 'slug' => $changed->slug], 'href' => $this->url($changed, 'status')];
            }
        }
        if ($plugins->on('server_whitelist')) {
            $decided = ServerWhitelistApp::query()->with('server')->where('user_id', $user->id)->whereIn('status', ['approved', 'rejected'])->where('decided_at', '>', now()->subDays(2))->latest('decided_at')->first();
            if ($decided !== null) {
                $tiles[] = ['kind' => 'whitelist', 'status' => $decided->status, 'title' => $decided->character_name, 'server' => ['name' => $decided->server->name, 'slug' => $decided->server->slug], 'href' => $this->url($decided->server, 'whitelist')];
            }
        }
        if ($plugins->on('server_quests')) {
            $serverIds = PlayedPlace::query()->where('user_id', $user->id)->where('kind', PlayedPlace::SERVER)->pluck('subject_id');
            $done = DB::table('server_quest_progress')->where('user_id', $user->id)->whereNotNull('completed_at')->pluck('quest_id');
            $quest = ServerQuest::query()->with('server')->whereIn('gta_server_id', $serverIds)->where('active', true)->whereNotIn('id', $done)
                ->where(fn ($q) => $q->whereNull('ends_at')->orWhere('ends_at', '>', now()))->latest('id')->first();
            if ($quest !== null) {
                $progress = (int) DB::table('server_quest_progress')->where('quest_id', $quest->id)->where('user_id', $user->id)->value('progress');
                $tiles[] = ['kind' => 'quest', 'title' => $quest->title, 'progress' => $progress, 'target' => $quest->target, 'xp' => $quest->xp, 'server' => ['name' => $quest->server->name, 'slug' => $quest->server->slug], 'href' => $this->url($quest->server, 'quests')];
            }
        }

        return $tiles;
    }

    public function url(GtaServer $server, string $tab): string
    {
        return '/servers/'.$server->slug.'?tab='.$tab;
    }

    private function notifyOwner(GtaServer $server, string $text, int $actorId, string $tab = 'petitions'): void
    {
        if ($server->owner_id !== null && $server->owner_id !== $actorId) {
            User::query()->find($server->owner_id)?->notify(new ServerCommunityNotice($text, $server->name, $this->url($server, $tab), $actorId));
        }
    }

    private function expect(bool $ok, string $message): void
    {
        if (! $ok) {
            throw ValidationException::withMessages(['server' => $message]);
        }
    }
}
