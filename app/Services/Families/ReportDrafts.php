<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyMember;
use App\Models\FamilyReport;
use App\Models\FamilyReportDraft;
use App\Models\FamilyReportDraftShot;
use App\Models\FamilyReportProof;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Чернетки звітів: кадри й поля чекають, доки автор сам не натисне «Надіслати звіт».
 * Перевірки звіту (дедлайн, ліміти, повтор скріншота) робить ReportService під час подання.
 */
class ReportDrafts
{
    public const MAX_PER_MEMBER = 10;

    /** Поля форми, які чернетка просто пам’ятає. */
    private const FIELDS = ['for', 'beneficiary_id', 'wins', 'losses', 'hours', 'tier', 'count', 'amount'];

    public function __construct(private readonly ReportService $reports) {}

    /**
     * Створити чернетку або доповнити свою.
     *
     * @param  array<string, mixed>  $data
     * @param  list<UploadedFile>  $shots
     */
    public function save(Family $family, FamilyMember $member, array $data, array $shots, ?FamilyReportDraft $draft = null, string $source = 'site'): FamilyReportDraft
    {
        if ($draft === null && FamilyReportDraft::query()->where('family_id', $family->id)->where('member_id', $member->id)->count() >= self::MAX_PER_MEMBER) {
            throw ValidationException::withMessages(['draft' => 'Чернеток уже '.self::MAX_PER_MEMBER.'. Надішліть або видаліть зайву.']);
        }
        $max = (int) $family->setting('reports.max_proofs', 6);
        if (($draft?->shots()->count() ?? 0) + count($shots) > $max) {
            throw ValidationException::withMessages(['proofs' => "Не більше {$max} скріншотів в одному звіті."]);
        }

        return DB::transaction(function () use ($family, $member, $data, $shots, $draft, $source) {
            $draft ??= new FamilyReportDraft(['family_id' => $family->id, 'member_id' => $member->id, 'source' => $source]);
            $draft->fill([
                'type' => $data['type'] ?? $draft->type ?? FamilyReport::TYPE_OTHER,
                'event_date' => $data['event_date'] ?? $draft->event_date ?? ReportService::today()->toDateString(),
                'data' => [...($draft->data ?? []), ...array_intersect_key($data, array_flip(self::FIELDS))],
                'description' => array_key_exists('description', $data) ? (trim((string) $data['description']) ?: null) : $draft->description,
                'game' => $data['game'] ?? $draft->game,
            ])->save();
            foreach ($shots as $file) {
                $this->store($draft, $file);
            }

            return $draft;
        });
    }

    /**
     * Подати звіт із чернетки: її кадри плюс додані у формі. Чернетка зникає лише після успіху.
     *
     * @param  array<string, mixed>  $data
     * @param  list<UploadedFile>  $proofs
     */
    public function submit(Family $family, FamilyMember $member, FamilyReportDraft $draft, array $data, array $proofs): FamilyReport
    {
        $disk = Storage::disk(FamilyReportProof::DISK);
        $files = [];
        foreach ($draft->shots as $shot) {
            if ($disk->exists($shot->path)) {
                $files[] = new UploadedFile($disk->path($shot->path), basename($shot->path), $shot->mime, null, true);
            }
        }
        $report = $this->reports->submit($family, $member, $data, [...$files, ...$proofs]);
        $this->delete($draft);

        return $report;
    }

    public function delete(FamilyReportDraft $draft): void
    {
        $paths = $draft->shots()->pluck('path')->all();
        $draft->delete();
        Storage::disk(FamilyReportProof::DISK)->delete($paths);
    }

    public function deleteShot(FamilyReportDraft $draft, FamilyReportDraftShot $shot): void
    {
        $shot->delete();
        Storage::disk(FamilyReportProof::DISK)->delete($shot->path);
        $draft->touch();
    }

    /**
     * Мої чернетки, свіжі першими.
     *
     * @return list<array<string, mixed>>
     */
    public function forMember(Family $family, FamilyMember $member): array
    {
        return array_values(FamilyReportDraft::query()->with('shots')
            ->where('family_id', $family->id)->where('member_id', $member->id)
            ->latest('updated_at')->latest('id')->get()
            ->map(fn (FamilyReportDraft $d) => $this->card($family, $d))->all());
    }

    /**
     * @return array<string, mixed>
     */
    public function card(Family $family, FamilyReportDraft $draft): array
    {
        return [
            'id' => $draft->id,
            'type' => $draft->type,
            'type_label' => FamilyReport::TYPES[$draft->type] ?? $draft->type,
            'event_date' => $draft->event_date->toDateString(),
            'data' => (object) ($draft->data ?? []),
            'description' => $draft->description,
            'game' => $draft->game,
            'source' => $draft->source,
            // Дату події вже не приймуть: форма запропонує іншу, а людина побачить, чому.
            'expired' => now()->gt(ReportService::deadline($family, $draft->event_date->toImmutable()->shiftTimezone(ReportService::TIMEZONE))),
            'updated_at' => $draft->updated_at->toIso8601String(),
            'shots' => $draft->shots->map(fn (FamilyReportDraftShot $s) => [
                'id' => $s->id,
                'url' => "/f/{$family->slug}/reports/drafts/{$draft->id}/shots/{$s->id}",
                'width' => $s->width,
                'height' => $s->height,
            ])->values()->all(),
        ];
    }

    private function store(FamilyReportDraft $draft, UploadedFile $file): void
    {
        $mime = (string) $file->getMimeType();
        $extension = match ($mime) {
            'image/png' => 'png',
            'image/webp' => 'webp',
            default => 'jpg',
        };
        [$width, $height] = @getimagesize((string) $file->getRealPath()) ?: [null, null];
        $draft->shots()->create([
            'path' => $file->storeAs("family-proofs/{$draft->family_id}/drafts", Str::random(40).'.'.$extension, FamilyReportProof::DISK),
            'mime' => $mime,
            'size' => (int) $file->getSize(),
            'width' => $width,
            'height' => $height,
        ]);
    }
}
