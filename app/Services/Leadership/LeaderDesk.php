<?php

namespace App\Services\Leadership;

use App\Models\Clan;
use App\Models\ClanContribution;
use App\Models\ClanEvent;
use App\Models\ClanMember;
use App\Models\Community;
use App\Models\CommunityEvent;
use App\Models\CommunityLog;
use App\Models\CommunityMember;
use App\Models\Family;
use App\Models\FamilyCashout;
use App\Models\FamilyEvent;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Models\User;
use App\Notifications\ComeBackNudge;
use App\Services\Clans\ClanService;
use App\Services\CommunityService;
use App\Services\Families\FamilyGate;
use App\Services\Families\FamilyService;
use App\Services\Families\FamilyTasks;
use App\Support\Plugins\Plugins;
use Illuminate\Validation\ValidationException;

/**
 * Панель лідера: усі свої сім’ї, клани й спільноти на одному екрані — заявки, що перевірити,
 * найближчі події й хто давно не заходив. Кожен бачить лише те, на що має право.
 */
class LeaderDesk
{
    private const LIMIT = 8;

    public function __construct(
        private readonly Groups $groups,
        private readonly Leadership $leadership,
        private readonly FamilyGate $gate,
        private readonly FamilyService $families,
        private readonly ClanService $clans,
        private readonly CommunityService $communities,
        private readonly Absences $absences,
    ) {}

    /** @return list<array<string, mixed>> */
    public function board(User $user): array
    {
        $rows = [];
        foreach ($this->managed($user) as $group) {
            $rows[] = $this->card($group, $user);
        }
        // Спершу там, де на лідера чекають.
        usort($rows, fn (array $a, array $b) => $b['waiting'] <=> $a['waiting']);

        return $rows;
    }

    /**
     * Живий блок лобі: де на лідера чекають.
     *
     * @return list<array{name: string, image: string|null, waiting: int}>
     */
    public function waiting(User $user): array
    {
        $rows = [];
        foreach ($this->managed($user) as $group) {
            $count = count($this->pendingIds($group)) + array_sum(array_column($this->queue($group, $user), 'count'));
            if ($count > 0) {
                $rows[] = ['name' => Groups::name($group), 'image' => $this->image($group), 'waiting' => $count];
            }
        }
        usort($rows, fn (array $a, array $b) => $b['waiting'] <=> $a['waiting']);

        return array_slice($rows, 0, 4);
    }

    private function image(Family|Clan|Community $group): ?string
    {
        return $group instanceof Community ? $group->avatar_url : $group->logo_url;
    }

    /** @return list<Family|Clan|Community> */
    private function managed(User $user): array
    {
        $found = [];
        if ($this->groups->on(Groups::FAMILY)) {
            $found = [...$found, ...Family::query()->whereIn('id', FamilyMember::query()->where('user_id', $user->id)->where('status', FamilyMember::STATUS_ACTIVE)->select('family_id'))->get()->all()];
        }
        if ($this->groups->on(Groups::CLAN)) {
            $found = [...$found, ...Clan::query()->whereIn('id', ClanMember::query()->where('user_id', $user->id)->where('status', ClanMember::STATUS_ACTIVE)->select('clan_id'))->get()->all()];
        }
        if ($this->groups->on(Groups::COMMUNITY)) {
            $found = [...$found, ...Community::query()->whereIn('id', $this->communities->managedIds($user))->get()->all()];
        }

        return array_values(array_slice(array_filter($found, fn (Family|Clan|Community $g) => $this->groups->canManage($g, $user)), 0, 30));
    }

    /** @return array<string, mixed> */
    private function card(Family|Clan|Community $group, User $user): array
    {
        $requests = $this->requests($group);
        $queue = $this->queue($group, $user);
        $resting = $this->absences->awayIds($group);
        $away = $this->groups->people($group)
            ->filter(fn (array $p) => $p['user']->id !== $user->id && ! in_array($p['user']->id, $resting, true) && ComeBackNudge::away($p['user'], $user))
            ->sortBy(fn (array $p) => $p['user']->last_seen_at?->getTimestamp() ?? 0)->values();
        $blacklist = app(Plugins::class)->on('family_blacklist') && $group->owner_id === $user->id;

        return [
            'kind' => Groups::kind($group),
            'id' => $group->id,
            'name' => Groups::name($group),
            'href' => Groups::url($group),
            'members_href' => Groups::url($group).($group instanceof Clan ? '?tab=members' : '/members'),
            'image' => $this->image($group),
            'members_count' => $group->members_count,
            'is_leader' => $group->owner_id === $user->id,
            'leadership' => $this->leadership->state($group, $user),
            'requests' => $requests['items'],
            'requests_total' => $requests['total'],
            'queue' => $queue,
            'events' => $this->events($group),
            'away' => $away->take(self::LIMIT)->map(fn (array $p) => [
                'user' => $p['user']->toCard(),
                'days' => $p['user']->last_seen_at === null ? null : (int) $p['user']->last_seen_at->diffInDays(now()),
            ])->all(),
            'away_total' => $away->count(),
            'blocked' => $blacklist ? $this->groups->blockedPeople($group)->map(fn (User $u) => $u->toCard())->all() : null,
            'waiting' => $requests['total'] + array_sum(array_column($queue, 'count')),
        ];
    }

    /** @return array{items: list<array<string, mixed>>, total: int} */
    private function requests(Family|Clan|Community $group): array
    {
        if ($group instanceof Family) {
            $query = FamilyMember::query()->where('family_id', $group->id)->where('status', FamilyMember::STATUS_PENDING);
            $questions = $group->applicationQuestions();
            $total = (clone $query)->count();
            $items = $query->with('user')->orderBy('updated_at')->limit(self::LIMIT)->get()
                ->map(fn (FamilyMember $m) => $this->request($m->user, $m->displayName(), $m->application_note, $m->updated_at->toIso8601String(),
                    array_map(fn (array $q) => ['question' => $q['text'], 'answer' => $m->answers[$q['id']] ?? null], $questions)))->all();
        } elseif ($group instanceof Clan) {
            $query = ClanMember::query()->where('clan_id', $group->id)->where('status', ClanMember::STATUS_PENDING);
            $questions = array_values($group->questions ?? []);
            $total = (clone $query)->count();
            $items = $query->with('user')->orderBy('id')->limit(self::LIMIT)->get()
                ->map(fn (ClanMember $m) => $this->request($m->user, $m->nickname, $m->note, $m->created_at->toIso8601String(),
                    array_map(fn (string $q, int $i) => ['question' => $q, 'answer' => ((array) $m->answers)[$i] ?? null], $questions, array_keys($questions))))->all();
        } else {
            $query = CommunityMember::query()->where('community_id', $group->id)->where('status', CommunityMember::STATUS_PENDING);
            $total = (clone $query)->count();
            $items = $query->with('user')->orderBy('id')->limit(self::LIMIT)->get()
                ->map(fn (CommunityMember $m) => $this->request($m->user, null, null, $m->created_at?->toIso8601String(), array_values((array) $m->answers)))->all();
        }

        return ['total' => $total, 'items' => array_values(array_filter($items))];
    }

    /**
     * @param  list<mixed>  $answers
     * @return array<string, mixed>|null
     */
    private function request(?User $user, ?string $nickname, ?string $note, ?string $at, array $answers): ?array
    {
        return $user === null ? null : [
            'user' => $user->toCard(), 'nickname' => $nickname, 'note' => $note, 'at' => $at,
            'answers' => array_values(array_filter($answers, fn (mixed $a) => is_array($a) && filled($a['answer'] ?? null))),
        ];
    }

    /** @return list<array{key: string, count: int, href: string}> */
    private function queue(Family|Clan|Community $group, User $user): array
    {
        $rows = [];
        if ($group instanceof Family) {
            $can = $this->gate->abilities($this->gate->member($group, $user), $group);
            $types = array_values(array_filter(array_keys(FamilyReport::TYPES), fn (string $t) => $can['reports.'.$t] ?? false));
            if ($types !== []) {
                $rows[] = ['key' => 'reports', 'href' => '/f/'.$group->slug.'/queue', 'count' => FamilyReport::query()->where('family_id', $group->id)->where('status', FamilyReport::STATUS_PENDING)->whereIn('type', $types)->count()];
            }
            if ($can['tasks.manage'] && ($late = app(FamilyTasks::class)->overdue($group)) > 0) {
                $rows[] = ['key' => 'tasks', 'href' => '/f/'.$group->slug.'/tasks', 'count' => $late];
            }
            if ($can['treasury.manage']) {
                $rows[] = ['key' => 'cashouts', 'href' => '/f/'.$group->slug.'/queue', 'count' => FamilyCashout::query()->where('family_id', $group->id)->where('status', FamilyCashout::STATUS_PENDING)->count()];
            }
        } elseif ($group instanceof Clan) {
            if ($group->hasFeature('treasury') && $this->clans->can($this->clans->member($group, $user), $group, 'treasury.manage')) {
                $rows[] = ['key' => 'contributions', 'href' => '/clans/'.$group->slug.'?tab=treasury', 'count' => ClanContribution::query()->where('clan_id', $group->id)->where('status', ClanContribution::STATUS_PENDING)->count()];
            }
        } elseif ($group->membershipFor($user)?->isManager()) {
            $rows[] = ['key' => 'posts', 'href' => '/c/'.$group->slug.'?queue=1', 'count' => $group->posts()->where('is_pending', true)->where('is_draft', false)->count()];
        }

        return $rows;
    }

    /** @return list<array{id: int, title: string, starts_at: string, href: string}> */
    private function events(Family|Clan|Community $group): array
    {
        $rows = match (true) {
            $group instanceof Family => FamilyEvent::query()->where('family_id', $group->id)->where('status', FamilyEvent::STATUS_PLANNED),
            $group instanceof Clan => ClanEvent::query()->where('clan_id', $group->id),
            default => CommunityEvent::query()->where('community_id', $group->id),
        };
        $href = Groups::url($group).($group instanceof Clan ? '?tab=events' : '/events');

        return array_values($rows->where('starts_at', '>=', now())->orderBy('starts_at')->limit(3)->get(['id', 'title', 'starts_at'])
            ->map(fn (FamilyEvent|ClanEvent|CommunityEvent $e) => ['id' => $e->id, 'title' => $e->title, 'starts_at' => $e->starts_at->toIso8601String(), 'href' => $href])->all());
    }

    public function answer(Family|Clan|Community $group, User $actor, User $target, bool $accept): void
    {
        if ($group instanceof Family) {
            $me = $this->gate->member($group, $actor);
            $row = FamilyMember::query()->where('family_id', $group->id)->where('user_id', $target->id)->where('status', FamilyMember::STATUS_PENDING)->firstOrFail();
            abort_if($me === null, 403);
            $accept ? $this->families->accept($group, $me, $row) : $this->families->decline($group, $me, $row, null);
        } elseif ($group instanceof Clan) {
            $me = $this->clans->member($group, $actor);
            $row = ClanMember::query()->where('clan_id', $group->id)->where('user_id', $target->id)->where('status', ClanMember::STATUS_PENDING)->firstOrFail();
            abort_if($me === null, 403);
            $accept ? $this->clans->accept($group, $me, $row) : $this->clans->decline($group, $me, $row);
        } else {
            $row = CommunityMember::query()->where('community_id', $group->id)->where('user_id', $target->id)->where('status', CommunityMember::STATUS_PENDING)->firstOrFail();
            $accept ? $this->communities->approve($group, $target) : $row->delete();
            CommunityLog::record($group, $actor, $accept ? 'member.approve' : 'member.decline', $target);
        }
    }

    public function nudge(Family|Clan|Community $group, User $actor, User $target): void
    {
        abort_unless($this->groups->isMember($group, $target), 404);
        abort_if($group instanceof Clan && ! $group->setting('nudge'), 404, 'Нагадування вимкнено в налаштуваннях клану.');
        $this->absences->assertHere($group, $target);
        if (! ComeBackNudge::allowed($target, Groups::kind($group).'.'.$group->id, $actor)) {
            throw ValidationException::withMessages(['member' => 'Нагадати можна тому, хто не заходив 2 тижні, і не частіше разу на 3 дні.']);
        }
        $target->notify(new ComeBackNudge($actor, $group instanceof Clan ? $group->display_name : Groups::name($group), Groups::url($group)));
    }

    public function block(Family|Clan|Community $group, User $actor, User $target): void
    {
        if ($target->id === $actor->id) {
            throw ValidationException::withMessages(['username' => 'Себе до чорного списку не внести.']);
        }
        if ($this->groups->isMember($group, $target)) {
            throw ValidationException::withMessages(['username' => 'Ця людина в складі. Спершу виключіть її.']);
        }
        $this->groups->block($group, $target, $actor);
        // Заявка, яка ще чекає, відхиляється разом із внесенням до списку.
        if (collect($this->pendingIds($group))->contains($target->id)) {
            $this->answer($group, $actor, $target, false);
        }
        $this->note($group, $actor, $target, 'block');
    }

    /** @return list<int> */
    private function pendingIds(Family|Clan|Community $group): array
    {
        $query = match (true) {
            $group instanceof Family => FamilyMember::query()->where('family_id', $group->id)->where('status', FamilyMember::STATUS_PENDING),
            $group instanceof Clan => ClanMember::query()->where('clan_id', $group->id)->where('status', ClanMember::STATUS_PENDING),
            default => CommunityMember::query()->where('community_id', $group->id)->where('status', CommunityMember::STATUS_PENDING),
        };

        return array_values($query->whereNotNull('user_id')->pluck('user_id')->map(fn (mixed $id) => (int) $id)->all());
    }

    public function unblock(Family|Clan|Community $group, User $actor, User $target): void
    {
        $this->groups->unblock($group, $target);
        $this->note($group, $actor, $target, 'unblock');
    }

    private function note(Family|Clan|Community $group, User $actor, User $target, string $action): void
    {
        if ($group instanceof Clan) {
            $this->clans->log($group, $actor, $action, $target->name.($action === 'block' ? ' — у чорному списку' : ' — прибрано з чорного списку'));
        } elseif ($group instanceof Community) {
            CommunityLog::record($group, $actor, 'member.'.$action, $target);
        }
    }
}
