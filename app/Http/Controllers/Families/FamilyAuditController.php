<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Models\FamilyAuditLog;
use App\Models\FamilyMember;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class FamilyAuditController extends FamilyBaseController
{
    public function index(Request $request, Family $family): Response
    {
        $member = $this->member($request, $family, 'audit.view');
        $data = $request->validate([
            'action' => ['nullable', Rule::in(array_keys(FamilyAuditLog::ACTIONS))],
            'member' => ['nullable', 'integer'],
        ]);
        $action = $data['action'] ?? null;
        // Журнал за людиною: усе, що вона зробила, і все, що зробили з нею.
        $person = isset($data['member'])
            ? FamilyMember::query()->where('family_id', $family->id)->whereKey((int) $data['member'])->first()
            : null;

        $logs = FamilyAuditLog::query()
            ->with(['actor', 'target', 'actorUser'])
            ->where('family_id', $family->id)
            ->when($action, fn ($q, string $a) => $q->where('action', $a))
            ->when($person, fn ($q, FamilyMember $p) => $q->where(fn ($w) => $w->where('actor_member_id', $p->id)->orWhere('target_member_id', $p->id)))
            ->latest('id')
            ->paginate(40)
            ->withQueryString()
            ->through(fn (FamilyAuditLog $l) => self::entry($l));

        return $this->page($family, $member, 'families/audit', 'audit', [
            'logs' => Inertia::scroll(fn () => $logs),
            'actions' => FamilyAuditLog::ACTIONS,
            'action' => $action,
            'member' => $person?->id,
            'people' => FamilyMember::query()->where('family_id', $family->id)
                ->orderBy('rp_nickname')->get(['id', 'rp_nickname', 'static_id'])
                ->map(fn (FamilyMember $m) => ['id' => $m->id, 'name' => $m->displayName()])->values(),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    public static function entry(FamilyAuditLog $l): array
    {
        return [
            'id' => $l->id,
            'action' => $l->action,
            'action_label' => FamilyAuditLog::ACTIONS[$l->action] ?? $l->action,
            'actor' => ($l->actor === null ? null : $l->actor->displayName().(($l->details['deputy'] ?? false) ? ' · за дорученням' : '')) ?? ($l->actor_user_id && $l->relationLoaded('actorUser') && $l->actorUser ? 'Платформа · '.$l->actorUser->name : ($l->actor_user_id ? null : 'Система')),
            'target' => $l->target?->displayName(),
            'details' => array_diff_key((array) $l->details, ['deputy' => true]) ?: null,
            'created_at' => $l->created_at->toIso8601String(),
        ];
    }
}
