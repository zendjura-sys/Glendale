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
use App\Services\Families\FamilyCharter;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Symfony\Component\HttpFoundation\StreamedResponse;
use Throwable;

/**
 * Резервна копія сім’ї для лідера: усе, що сім’я налаштувала й накопичила, одним JSON.
 * Без секретів (вебхуки, банка, коди відмітки) — лише дані, які лідер і так бачить на сайті.
 *
 * Відновлення лише додає й повертає налаштування: ранги, права, анкету, онбординг, статут (новою версією),
 * сторінки вікі, позиції складу й заплановані події, яких зараз немає. Склад людей, баланси, банк і майно
 * з файлу не беруться — гроші й членство живуть лише на сервері, а майно приходить із гри.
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

    public function restore(Request $request, Family $family, FamilyAudit $audit, FamilyCharter $charter): RedirectResponse
    {
        $member = $this->member($request, $family);
        abort_unless($member->user_id === $family->owner_id, 403, 'Відновлює з копії лише лідер сім’ї.');
        $request->validate(['backup' => ['required', 'file', 'max:5120']]);
        try {
            $data = json_decode((string) file_get_contents((string) $request->file('backup')?->getRealPath()), true, 32, JSON_THROW_ON_ERROR);
        } catch (Throwable) {
            $data = null;
        }
        if (! is_array($data) || ($data['gamecon_backup'] ?? null) !== self::VERSION || ! is_array($data['family'] ?? null)) {
            throw ValidationException::withMessages(['backup' => 'Це не резервна копія сім’ї GameCon.']);
        }

        $done = DB::transaction(fn () => $this->apply($family, $member, $data, $charter, $request));
        $audit->log($family, 'BACKUP_RESTORE', $member, null, $done);
        $parts = array_filter([
            $done['settings'] ? 'налаштування' : null,
            $done['charter'] ? 'статут' : null,
            $done['wiki'] ? "вікі: {$done['wiki']}" : null,
            $done['warehouse'] ? "склад: {$done['warehouse']}" : null,
            $done['events'] ? "події: {$done['events']}" : null,
        ]);
        Inertia::flash('toast', ['type' => 'success', 'message' => $parts === [] ? 'З копії нічого нового — усе вже на місці.' : 'Відновлено: '.implode(', ', $parts).'.']);

        return back();
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array{settings: bool, charter: bool, wiki: int, warehouse: int, events: int}
     */
    private function apply(Family $family, FamilyMember $member, array $data, FamilyCharter $charter, Request $request): array
    {
        /** @var array<string, mixed> $source */
        $source = $data['family'];
        $changed = false;
        // Налаштування — лише відомі ключі й того самого типу, щоб чужий файл не зламав сторінки.
        foreach (['settings', 'rank_titles', 'permissions', 'questions', 'onboarding'] as $field) {
            $current = (array) ($family->{$field} ?? []);
            $incoming = $source[$field] ?? null;
            if (! is_array($incoming)) {
                continue;
            }
            $merged = $current;
            foreach ($incoming as $key => $value) {
                if (in_array($key, ['charter', 'charter_quiz', 'charter_pass'], true)) {
                    continue;
                }
                if ($current === [] && in_array($field, ['questions', 'onboarding'], true)) {
                    $merged[$key] = $value;
                } elseif (array_key_exists($key, $current) && gettype($current[$key]) === gettype($value)) {
                    $merged[$key] = $value;
                }
            }
            if ($merged !== $current) {
                $family->forceFill([$field => $merged]);
                $changed = true;
            }
        }
        if ($changed) {
            $family->save();
        }

        $text = null;
        foreach (array_reverse((array) ($data['charter_versions'] ?? [])) as $version) {
            if (is_array($version) && is_string($version['text'] ?? null) && trim($version['text']) !== '') {
                $text = $version['text'];
                break;
            }
        }
        $text ??= is_string($source['settings']['charter'] ?? null) ? $source['settings']['charter'] : null;
        $charterChanged = $text !== null && trim($text) !== ($charter->text($family) ?? '');
        if ($charterChanged) {
            $charter->save($family, $text, $charter->quiz($family), $charter->passPercent($family), $request->user());
        }

        $wiki = 0;
        $slugs = FamilyWikiPage::query()->where('family_id', $family->id)->pluck('slug')->all();
        $position = (int) FamilyWikiPage::query()->where('family_id', $family->id)->max('position');
        foreach (array_slice((array) ($data['wiki'] ?? []), 0, 200) as $page) {
            if (! is_array($page) || ! is_string($page['slug'] ?? null) || ! is_string($page['title'] ?? null) || in_array($page['slug'], $slugs, true)) {
                continue;
            }
            FamilyWikiPage::query()->create(['family_id' => $family->id, 'slug' => mb_substr($page['slug'], 0, 80), 'title' => mb_substr($page['title'], 0, 120),
                'body' => mb_substr((string) ($page['body'] ?? ''), 0, 50000), 'position' => ++$position, 'updated_by' => $request->user()?->id]);
            $slugs[] = $page['slug'];
            $wiki++;
        }

        $warehouse = 0;
        $names = FamilyItem::query()->where('family_id', $family->id)->pluck('name')->map(fn ($n) => mb_strtolower((string) $n))->all();
        $position = (int) FamilyItem::query()->where('family_id', $family->id)->max('position');
        foreach (array_slice((array) ($data['warehouse'] ?? []), 0, 500) as $item) {
            if (! is_array($item) || ! is_string($item['name'] ?? null) || in_array(mb_strtolower($item['name']), $names, true)) {
                continue;
            }
            FamilyItem::query()->create(['family_id' => $family->id, 'category' => isset(FamilyItem::CATEGORIES[$item['category'] ?? '']) ? $item['category'] : 'other', 'name' => mb_substr($item['name'], 0, 120),
                'unit' => mb_substr((string) ($item['unit'] ?? 'шт'), 0, 12) ?: 'шт', 'quantity' => max(0, (int) ($item['quantity'] ?? 0)),
                'hourly_quota' => isset($item['hourly_quota']) ? max(0, (int) $item['hourly_quota']) : null, 'min_stock' => isset($item['min_stock']) ? max(0, (int) $item['min_stock']) : null,
                'position' => ++$position, 'is_archived' => (bool) ($item['is_archived'] ?? false)]);
            $names[] = mb_strtolower($item['name']);
            $warehouse++;
        }

        $events = 0;
        foreach (array_slice((array) ($data['events'] ?? []), 0, 200) as $event) {
            if (! is_array($event) || ! is_string($event['title'] ?? null) || ($event['status'] ?? null) !== FamilyEvent::STATUS_PLANNED) {
                continue;
            }
            try {
                $at = Carbon::parse((string) ($event['starts_at'] ?? ''));
            } catch (Throwable) {
                continue;
            }
            if ($at->isPast() || FamilyEvent::query()->where('family_id', $family->id)->where('title', $event['title'])->where('starts_at', $at)->exists()) {
                continue;
            }
            FamilyEvent::query()->create(['family_id' => $family->id, 'created_by' => $member->id, 'title' => mb_substr($event['title'], 0, 120),
                'type' => isset(FamilyEvent::TYPES[$event['type'] ?? '']) ? $event['type'] : 'meeting', 'description' => mb_substr((string) ($event['description'] ?? ''), 0, 5000) ?: null,
                'starts_at' => $at, 'points' => max(0, (int) ($event['points'] ?? 0)), 'reward' => max(0, (int) ($event['reward'] ?? 0)),
                'status' => FamilyEvent::STATUS_PLANNED, 'repeat' => is_string($event['repeat'] ?? null) ? mb_substr($event['repeat'], 0, 16) : null,
                'capacity' => isset($event['capacity']) ? max(0, (int) $event['capacity']) : null]);
            $events++;
        }

        return ['settings' => $changed, 'charter' => $charterChanged, 'wiki' => $wiki, 'warehouse' => $warehouse, 'events' => $events];
    }
}
