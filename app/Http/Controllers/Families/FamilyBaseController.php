<?php

namespace App\Http\Controllers\Families;

use App\Http\Controllers\Controller;
use App\Models\Family;
use App\Models\FamilyAsset;
use App\Models\FamilyCashout;
use App\Models\FamilyCharterVersion;
use App\Models\FamilyEvent;
use App\Models\FamilyItem;
use App\Models\FamilyItemLog;
use App\Models\FamilyMapMark;
use App\Models\FamilyMember;
use App\Models\FamilyPoll;
use App\Models\FamilyPunishment;
use App\Models\FamilyRelation;
use App\Models\FamilyReport;
use App\Models\FamilyShift;
use App\Models\FamilyWikiPage;
use App\Services\Families\FamilyGate;
use App\Services\Families\FamilyPromotions;
use App\Services\Families\FamilyRallies;
use App\Services\Families\FamilyTasks;
use App\Support\Money;
use App\Support\Plugins\Plugins;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Inertia\Inertia;
use Inertia\Response;

abstract class FamilyBaseController extends Controller
{
    public function __construct(protected readonly FamilyGate $gate) {}

    /**
     * Активний учасник сім’ї (інакше 403). Для змін — перевіряє, що сім’ю не призупинено.
     */
    protected function member(Request $request, Family $family, ?string $permission = null, bool $write = false): FamilyMember
    {
        $member = $this->gate->member($family, $request->user());
        abort_unless($member !== null, 403, 'Розділ доступний лише учасникам сім’ї.');

        if ($write) {
            abort_if($family->isSuspended(), 423, 'Сім’ю призупинено платформою — зміни недоступні.');
        }
        if ($permission) {
            $this->gate->authorize($member, $family, $permission);
        }

        return $member;
    }

    /**
     * @param  array<string, mixed>  $props
     */
    protected function page(Family $family, FamilyMember $member, string $component, string $section, array $props = []): Response
    {
        $family->loadMissing('server');
        $can = $this->gate->abilities($member, $family);

        return Inertia::render($component, [
            'family' => [
                ...$family->toCard(),
                'description' => $family->description,
                'status_reason' => $family->status_reason,
                'treasury' => $family->treasury,
                'conversation_id' => $family->conversation_id,
                'owner_id' => $family->owner_id,
                'rank_titles' => $family->rankTitles(),
                'shifts_enabled' => $family->sectionEnabled('shifts'),
                'assets_enabled' => $family->assetsEnabled(),
                'sections' => [...$family->sections(), 'map' => app(Plugins::class)->on('family_map'), 'promotions' => app(Plugins::class)->on('family_promotions'), 'tasks' => app(Plugins::class)->on('family_tasks'), 'rally' => FamilyRallies::on()],
            ],
            'me' => [...$member->toCard($family), 'balance' => $member->balance],
            'can' => $can,
            'section' => $section,
            'badges' => fn () => $this->badges($family, $member, $can),
            'pulse' => fn () => $this->pulse($family, $member),
            ...$props,
        ]);
    }

    /**
     * @param  array<string, bool>  $can
     * @return array<string, int>
     */
    protected function badges(Family $family, FamilyMember $member, array $can): array
    {
        $types = collect(array_keys(FamilyReport::TYPES))->filter(fn ($t) => $can['reports.'.$t] ?? false)->values()->all();

        return [
            'queue' => ($types ? FamilyReport::query()->where('family_id', $family->id)->where('status', FamilyReport::STATUS_PENDING)->whereIn('type', $types)->count() : 0)
                + ($can['treasury.manage'] ? FamilyCashout::query()->where('family_id', $family->id)->where('status', FamilyCashout::STATUS_PENDING)->count() : 0),
            'applications' => $can['members.manage'] ? FamilyMember::query()->where('family_id', $family->id)->where('status', FamilyMember::STATUS_PENDING)->count() : 0,
            'alerts' => $can['warehouse.manage'] ? FamilyItemLog::query()->where('family_id', $family->id)->where('is_suspicious', true)->where('created_at', '>=', now()->subDay())->count() : 0,
            'my_pending' => FamilyReport::query()->where('beneficiary_id', $member->id)->where('status', FamilyReport::STATUS_PENDING)->count(),
        ];
    }

    /**
     * Живі дані для карток розділів: що зараз у кожному розділі (лічильники й найближче).
     *
     * @return array<string, mixed>
     */
    protected function pulse(Family $family, FamilyMember $member): array
    {
        return Cache::remember("family:{$family->id}:pulse:{$member->id}", 60, function () use ($family, $member) {
            $event = FamilyEvent::query()->where('family_id', $family->id)
                ->where('status', FamilyEvent::STATUS_PLANNED)->where('starts_at', '>=', now())
                ->orderBy('starts_at')->first(['title', 'starts_at']);
            $shift = FamilyShift::query()->where('family_id', $family->id)
                ->where('member_id', $member->id)->where('ends_at', '>=', now())
                ->orderBy('starts_at')->first(['title', 'starts_at']);
            $relations = FamilyRelation::query()->where('status', FamilyRelation::ACTIVE)
                ->where(fn ($q) => $q->where('family_id', $family->id)->orWhere('other_family_id', $family->id))
                ->get(['type'])->countBy('type');

            $tasks = app(FamilyTasks::class)->counts($family, $member);

            return [
                'event' => $event ? ['title' => $event->title, 'starts_at' => $event->starts_at->toIso8601String()] : null,
                'shift' => $shift ? ['title' => $shift->title, 'starts_at' => $shift->starts_at->toIso8601String()] : null,
                'swaps' => FamilyShift::query()->where('family_id', $family->id)->whereNotNull('swap_requested_at')->where('starts_at', '>=', now())->count(),
                'low_stock' => FamilyItem::query()->where('family_id', $family->id)->where('is_archived', false)
                    ->whereNotNull('min_stock')->whereColumn('quantity', '<', 'min_stock')->count(),
                'assets_mine' => FamilyAsset::query()->where('family_id', $family->id)->where('holder_member_id', $member->id)->count(),
                'warns' => FamilyPunishment::query()->where('family_id', $family->id)->where('member_id', $member->id)
                    ->whereNull('revoked_at')->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))->count(),
                'promotions' => count(app(FamilyPromotions::class)->ready($family, $member)),
                'tasks' => $tasks['mine'],
                'tasks_free' => $tasks['free'],
                'map_marks' => FamilyMapMark::query()->whereNull('removed_at')->whereHas('map', fn ($q) => $q->where('family_id', $family->id))->count(),
                'polls' => FamilyPoll::query()->where('family_id', $family->id)->whereNull('closed_at')->where('ends_at', '>', now())->count(),
                'wiki' => FamilyWikiPage::query()->where('family_id', $family->id)->count(),
                'charter' => FamilyCharterVersion::query()->where('family_id', $family->id)->count(),
                'alliances' => (int) ($relations[FamilyRelation::ALLIANCE] ?? 0),
                'wars' => (int) ($relations[FamilyRelation::WAR] ?? 0),
            ];
        });
    }

    /**
     * @return list<array{id: int, display: string, rank: int}>
     */
    protected function roster(Family $family): array
    {
        $roster = FamilyMember::query()
            ->where('family_id', $family->id)
            ->where('status', FamilyMember::STATUS_ACTIVE)
            ->orderByDesc('rank')
            ->orderBy('rp_nickname')
            ->get(['id', 'rp_nickname', 'static_id', 'rank'])
            ->map(fn (FamilyMember $m) => ['id' => $m->id, 'display' => $m->displayName(), 'rank' => $m->rank])
            ->all();

        return array_values($roster);
    }

    protected function money(mixed $value): int
    {
        return Money::toMinor(is_int($value) || is_float($value) || is_string($value) ? $value : 0);
    }

    /**
     * @return array<string, mixed>
     */
    public static function nicknameRules(): array
    {
        return [
            'rp_nickname' => ['required', 'string', 'max:40', 'regex:'.FamilyMember::NICKNAME_PATTERN],
            'static_id' => ['required', 'string', 'regex:/^\d{1,10}$/'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function nicknameMessages(): array
    {
        return [
            'rp_nickname.regex' => 'Нік — у форматі Ім’я_Прізвище латиницею, наприклад Marco_Scaletta.',
            'static_id.regex' => 'Static ID — лише цифри (до 10).',
        ];
    }
}
