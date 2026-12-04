<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Models\FamilyAsset;
use App\Models\FamilyCharterVersion;
use App\Models\FamilyEvent;
use App\Models\FamilyItem;
use App\Models\FamilyMember;
use App\Models\FamilyTransaction;
use App\Models\FamilyWikiPage;
use App\Services\Families\FamilyAudit;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Резервна копія сім’ї для лідера: усе, що сім’я налаштувала й накопичила, одним JSON.
 * Без секретів (вебхуки, банка, коди відмітки) — лише дані, які лідер і так бачить на сайті.
 */
class FamilyBackupController extends FamilyBaseController
{
    public const VERSION = 1;

    public function download(Request $request, Family $family, FamilyAudit $audit): StreamedResponse
    {
        $member = $this->member($request, $family);
        abort_unless($member->user_id === $family->owner_id, 403, 'Резервну копію завантажує лише лідер сім’ї.');
        $audit->log($family, 'BACKUP_EXPORT', $member);

        $name = 'gamecon-'.strtolower($family->tag ?: $family->slug).'-'.now()->setTimezone('Europe/Kyiv')->format('Y-m-d').'.json';

        return response()->streamDownload(function () use ($family) {
            echo json_encode($this->snapshot($family), JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR);
        }, $name, ['Content-Type' => 'application/json; charset=utf-8']);
    }

    /**
     * @return array<string, mixed>
     */
    public function snapshot(Family $family): array
    {
        $id = $family->id;

        return [
            'gamecon_backup' => self::VERSION,
            'exported_at' => now()->toIso8601String(),
            'family' => [
                'name' => $family->name,
                'tag' => $family->tag,
                'slug' => $family->slug,
                'description' => $family->description,
                'treasury' => $family->treasury,
                'settings' => $family->settings,
                'rank_titles' => $family->rank_titles,
                'permissions' => $family->permissions,
                'questions' => $family->questions,
                'onboarding' => $family->onboarding,
            ],
            'members' => FamilyMember::query()->where('family_id', $id)->orderBy('id')->get()->map(fn (FamilyMember $m) => [
                'id' => $m->id,
                'nickname' => $m->rp_nickname,
                'static_id' => $m->static_id,
                'rank' => $m->rank,
                'duties' => $m->duties,
                'status' => $m->status,
                'balance' => $m->balance,
                'mentor_id' => $m->mentor_id,
                'joined_at' => $m->joined_at?->toIso8601String(),
                'left_at' => $m->left_at?->toIso8601String(),
            ])->all(),
            'charter_versions' => FamilyCharterVersion::query()->where('family_id', $id)->orderBy('id')->get(['text', 'note', 'created_at'])->toArray(),
            'wiki' => FamilyWikiPage::query()->where('family_id', $id)->orderBy('position')->get(['slug', 'title', 'body', 'position'])->toArray(),
            'events' => FamilyEvent::query()->where('family_id', $id)->orderBy('id')->get(['title', 'type', 'description', 'starts_at', 'points', 'reward', 'status', 'repeat', 'capacity'])->toArray(),
            'warehouse' => FamilyItem::query()->where('family_id', $id)->orderBy('position')->get(['category', 'name', 'unit', 'quantity', 'hourly_quota', 'min_stock', 'is_archived'])->toArray(),
            'assets' => FamilyAsset::query()->where('family_id', $id)->orderBy('id')->get(['kind', 'name', 'details', 'condition', 'owner_member_id', 'holder_member_id', 'note'])->toArray(),
            'transactions' => FamilyTransaction::query()->where('family_id', $id)->orderBy('id')->get(['member_id', 'type', 'amount', 'balance_after', 'treasury_delta', 'treasury_after', 'actor_id', 'comment', 'created_at'])->toArray(),
        ];
    }
}
