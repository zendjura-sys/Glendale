<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Models\FamilyAsset;
use App\Models\FamilyAssetLog;
use App\Models\FamilyMember;
use App\Services\Families\FamilyAudit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Сім’я → Майно: машини, будинки, бізнеси. Будь-хто з учасників бере вільне майно й повертає своє;
 * керівництво (assets.manage) додає, закріплює за людиною, міняє стан і списує. Усе — в історії майна.
 * Розділ є лише в сім’ях на підключеному до GameCon сервері: майно з сервера приходить само
 * (POST /api/oauth/server/assets), його назву й тип міняє тільки сервер.
 */
class FamilyAssetController extends FamilyBaseController
{
    protected function member(Request $request, Family $family, ?string $permission = null, bool $write = false): FamilyMember
    {
        abort_unless($family->assetsEnabled(), 404);

        return parent::member($request, $family, $permission, $write);
    }

    public function index(Request $request, Family $family): Response|JsonResponse
    {
        $member = $this->member($request, $family);
        $assets = FamilyAsset::query()->with(['owner', 'holder'])->where('family_id', $family->id)->orderBy('kind')->orderBy('name')->get();
        $logs = FamilyAssetLog::query()->with(['member', 'target'])->whereIn('asset_id', $assets->pluck('id'))->latest('id')->limit(300)->get()->groupBy('asset_id');
        $can = $this->gate->abilities($member, $family);

        return $this->page($family, $member, 'families/assets', 'assets', [
            'assets' => $assets->map(fn (FamilyAsset $a) => [
                'id' => $a->id,
                'kind' => $a->kind,
                'name' => $a->name,
                'details' => $a->details,
                'condition' => $a->condition,
                'note' => $a->note,
                'from_server' => $a->external_id !== null,
                'owner' => $a->owner ? ['id' => $a->owner->id, 'name' => $a->owner->displayName()] : null,
                'holder' => $a->holder ? ['id' => $a->holder->id, 'name' => $a->holder->displayName()] : null,
                'taken_at' => $a->taken_at?->toIso8601String(),
                'can_take' => $a->holder_member_id === null && ($a->owner_member_id === null || $a->owner_member_id === $member->id),
                'can_return' => $a->holder_member_id === $member->id || ($a->holder_member_id !== null && ($can['assets.manage'] ?? false)),
                'history' => ($logs[$a->id] ?? collect())->take(10)->map(fn (FamilyAssetLog $l) => [
                    'action' => $l->action,
                    'label' => FamilyAssetLog::ACTIONS[$l->action] ?? $l->action,
                    'who' => $l->member?->displayName() ?? ($a->external_id !== null ? 'Сервер' : null),
                    'target' => $l->target?->displayName(),
                    'note' => $l->note,
                    'at' => $l->created_at?->toIso8601String(),
                ])->values(),
            ])->values(),
            'kinds' => FamilyAsset::KINDS,
            'conditions' => FamilyAsset::CONDITIONS,
            'members' => ($can['assets.manage'] ?? false)
                ? $family->activeMembers()->orderByDesc('rank')->get()->map(fn (FamilyMember $m) => ['id' => $m->id, 'name' => $m->displayName()])->values()
                : [],
        ]);
    }

    public function store(Request $request, Family $family, FamilyAudit $audit): RedirectResponse
    {
        $member = $this->member($request, $family, 'assets.manage', write: true);
        $data = $this->validated($request);
        if (FamilyAsset::query()->where('family_id', $family->id)->count() >= FamilyAsset::MAX) {
            throw ValidationException::withMessages(['name' => 'Забагато майна — спишіть непотрібне.']);
        }
        $asset = FamilyAsset::query()->create(['family_id' => $family->id, ...$data, 'owner_member_id' => $this->ownerId($family, $data['owner_member_id'] ?? null)]);
        $this->log($asset, $member, 'create', $asset->owner_member_id);
        $audit->log($family, 'ASSET_CREATE', $member, null, ['asset' => $asset->name]);
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Майно додано.']);

        return back();
    }

    public function update(Request $request, Family $family, FamilyAsset $asset, FamilyAudit $audit): RedirectResponse
    {
        $member = $this->member($request, $family, 'assets.manage', write: true);
        abort_unless($asset->family_id === $family->id, 404);
        $data = $this->validated($request);
        if ($asset->external_id !== null) {
            $data = [...$data, 'kind' => $asset->kind, 'name' => $asset->name, 'details' => $asset->details];
        }
        $owner = $this->ownerId($family, $data['owner_member_id'] ?? null);
        DB::transaction(function () use ($asset, $data, $owner, $member, $family, $audit) {
            if ($asset->condition !== $data['condition']) {
                $this->log($asset, $member, 'condition', null, FamilyAsset::CONDITIONS[$data['condition']]);
            }
            if ($asset->owner_member_id !== $owner) {
                $this->log($asset, $member, $owner ? 'assign' : 'unassign', $owner ?? $asset->owner_member_id);
                $audit->log($family, 'ASSET_ASSIGN', $member, $owner ? FamilyMember::query()->find($owner) : null, ['asset' => $asset->name]);
            }
            if ($asset->name !== $data['name'] || $asset->details !== ($data['details'] ?? null)) {
                $this->log($asset, $member, 'update');
            }
            $asset->forceFill([...$data, 'owner_member_id' => $owner])->save();
        });

        return back();
    }

    public function take(Request $request, Family $family, FamilyAsset $asset): RedirectResponse
    {
        $member = $this->member($request, $family, write: true);
        abort_unless($asset->family_id === $family->id, 404);
        DB::transaction(function () use ($asset, $member) {
            $locked = FamilyAsset::query()->lockForUpdate()->findOrFail($asset->id);
            if ($locked->holder_member_id !== null) {
                throw ValidationException::withMessages(['asset' => 'Це майно вже хтось узяв.']);
            }
            if ($locked->owner_member_id !== null && $locked->owner_member_id !== $member->id) {
                throw ValidationException::withMessages(['asset' => 'Майно закріплене за іншим учасником.']);
            }
            $locked->forceFill(['holder_member_id' => $member->id, 'taken_at' => now()])->save();
            $this->log($locked, $member, 'take');
        });

        return back();
    }

    public function release(Request $request, Family $family, FamilyAsset $asset): RedirectResponse
    {
        $member = $this->member($request, $family, write: true);
        abort_unless($asset->family_id === $family->id, 404);
        $manager = $this->gate->can($member, $family, 'assets.manage');
        abort_unless($asset->holder_member_id !== null && ($asset->holder_member_id === $member->id || $manager), 403, 'Повернути може той, хто взяв, або керівництво.');
        $note = $request->validate(['note' => ['nullable', 'string', 'max:200']])['note'] ?? null;
        $holder = $asset->holder_member_id;
        $asset->forceFill(['holder_member_id' => null, 'taken_at' => null])->save();
        $this->log($asset, $member, 'return', $holder !== $member->id ? $holder : null, $note);

        return back();
    }

    public function destroy(Request $request, Family $family, FamilyAsset $asset, FamilyAudit $audit): RedirectResponse
    {
        $member = $this->member($request, $family, 'assets.manage', write: true);
        abort_unless($asset->family_id === $family->id, 404);
        if ($asset->external_id !== null) {
            throw ValidationException::withMessages(['asset' => 'Майно з сервера списується на самому сервері.']);
        }
        $audit->log($family, 'ASSET_DELETE', $member, null, ['asset' => $asset->name, 'kind' => $asset->kind]);
        $asset->delete();

        return back();
    }

    /**
     * @return array{kind: string, name: string, details?: string|null, condition: string, note?: string|null, owner_member_id?: int|null}
     */
    private function validated(Request $request): array
    {
        /** @var array{kind: string, name: string, details?: string|null, condition: string, note?: string|null, owner_member_id?: int|null} */
        return $request->validate([
            'kind' => ['required', Rule::in(array_keys(FamilyAsset::KINDS))],
            'name' => ['required', 'string', 'max:80'],
            'details' => ['nullable', 'string', 'max:120'],
            'condition' => ['required', Rule::in(array_keys(FamilyAsset::CONDITIONS))],
            'note' => ['nullable', 'string', 'max:300'],
            'owner_member_id' => ['nullable', 'integer'],
        ]);
    }

    private function ownerId(Family $family, mixed $id): ?int
    {
        if ($id === null || $id === '') {
            return null;
        }

        return $family->activeMembers()->whereKey((int) $id)->value('id');
    }

    private function log(FamilyAsset $asset, FamilyMember $member, string $action, ?int $target = null, ?string $note = null): void
    {
        FamilyAssetLog::query()->create(['asset_id' => $asset->id, 'member_id' => $member->id, 'target_member_id' => $target, 'action' => $action, 'note' => $note, 'created_at' => now()]);
    }
}
