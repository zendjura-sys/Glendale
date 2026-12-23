<?php

namespace App\Http\Controllers\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Models\FamilyReportDraft;
use App\Models\FamilyReportDraftShot;
use App\Models\FamilyReportProof;
use App\Services\Families\ReportDrafts;
use App\Support\Plugins\Plugins;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Чернетки звітів сім’ї: ПК-програма складає сюди кадри з гри, людина доповнює на сайті чи в застосунку.
 * Чужу чернетку не бачить ніхто, навіть лідер: звітом вона стає лише після «Надіслати звіт».
 */
class FamilyReportDraftController extends FamilyBaseController
{
    public function store(Request $request, Family $family, ReportDrafts $drafts): RedirectResponse
    {
        return $this->save($request, $family, $drafts, null);
    }

    public function update(Request $request, Family $family, int $draft, ReportDrafts $drafts): RedirectResponse
    {
        return $this->save($request, $family, $drafts, $draft);
    }

    public function destroy(Request $request, Family $family, int $draft, ReportDrafts $drafts): RedirectResponse
    {
        $member = $this->drafter($request, $family);
        $drafts->delete(self::own($family, $member, $draft));
        Inertia::flash('toast', ['type' => 'success', 'message' => 'Чернетку видалено.']);

        return back();
    }

    public function shot(Request $request, Family $family, int $draft, int $shot): StreamedResponse
    {
        app(Plugins::class)->ensure('family_report_drafts');
        $file = $this->ownShot(self::own($family, $this->member($request, $family), $draft), $shot);

        return Storage::disk(FamilyReportProof::DISK)->response($file->path, null, ['Cache-Control' => 'private, max-age=3600']);
    }

    public function destroyShot(Request $request, Family $family, int $draft, int $shot, ReportDrafts $drafts): RedirectResponse
    {
        $own = self::own($family, $this->drafter($request, $family), $draft);
        $drafts->deleteShot($own, $this->ownShot($own, $shot));

        return back();
    }

    /** Чернетка саме цієї людини в цій сім’ї, інакше 404. */
    public static function own(Family $family, FamilyMember $member, int $draft): FamilyReportDraft
    {
        return FamilyReportDraft::query()->with('shots')
            ->where('family_id', $family->id)->where('member_id', $member->id)
            ->findOrFail($draft);
    }

    private function save(Request $request, Family $family, ReportDrafts $drafts, ?int $id): RedirectResponse
    {
        $member = $this->drafter($request, $family);
        $draft = $id === null ? null : self::own($family, $member, $id);
        // Чернетка може бути неповною, тож обов’язкові поля звіту перевіряємо лише під час подання.
        $data = $request->validate([
            'type' => [$draft ? 'sometimes' : 'required', Rule::in(array_keys(FamilyReport::TYPES))],
            'for' => ['nullable', Rule::in(['self', 'friend'])],
            'beneficiary_id' => ['nullable', 'integer'],
            'event_date' => ['nullable', 'date_format:Y-m-d'],
            'wins' => ['nullable', 'integer', 'min:0', 'max:40'],
            'losses' => ['nullable', 'integer', 'min:0', 'max:40'],
            'hours' => ['nullable', 'array', 'max:13'],
            'hours.*' => ['integer', Rule::in(FamilyReport::HOURS)],
            'tier' => ['nullable', Rule::in(array_keys(FamilyReport::TIERS))],
            'count' => ['nullable', 'integer', 'min:1', 'max:10'],
            'amount' => ['nullable', 'numeric', 'min:0', 'max:100000000'],
            'description' => ['nullable', 'string', 'max:2000'],
            'game' => ['nullable', 'string', 'max:160'],
            'proofs' => ['nullable', 'array', 'max:10'],
            'proofs.*' => ['file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:10240'],
        ], [
            'proofs.*.image' => 'Доказом має бути зображення (скріншот).',
            'proofs.*.mimes' => 'Скріншот має бути JPG, PNG або WebP.',
            'proofs.*.max' => 'Скріншот завеликий, можна до 10 МБ.',
        ]);
        $drafts->save($family, $member, $data, array_values($request->file('proofs', [])), $draft, $request->header('X-GameCon-Device') === 'pc' ? 'pc' : 'site');
        Inertia::flash('toast', ['type' => 'success', 'message' => $draft ? 'Чернетку оновлено.' : 'Чернетку збережено. Звіт ще не надіслано.']);

        return back();
    }

    private function drafter(Request $request, Family $family): FamilyMember
    {
        app(Plugins::class)->ensure('family_report_drafts');

        return $this->member($request, $family, write: true);
    }

    private function ownShot(FamilyReportDraft $draft, int $shot): FamilyReportDraftShot
    {
        return $draft->shots()->findOrFail($shot);
    }
}
