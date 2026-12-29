<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyAsset;
use App\Models\FamilyAssetLog;
use App\Models\FamilyMember;
use App\Models\OAuthClient;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Підключений сервер передає майно сімей: машини, будинки, бізнеси, за ким закріплено і в кого зараз.
 * Сім’ю впізнаємо за slug або тегом серед сімей цього сервера, людей — за user_id з userinfo.
 * Чужі сім’ї й люди поза сім’єю ігноруються. Майно зникає лише тоді, коли сервер прямо його списав (removed).
 */
class FamilyAssetSync
{
    /**
     * @param  array{assets?: list<array<string, mixed>>, removed?: list<array{id: string, family: string}>}  $payload
     * @return array{created: int, updated: int, removed: int, ignored: int}
     */
    public function sync(OAuthClient $client, array $payload): array
    {
        $result = ['created' => 0, 'updated' => 0, 'removed' => 0, 'ignored' => 0];
        $families = Family::query()->where('server_id', $client->gta_server_id)->get(['id', 'slug', 'tag']);
        $find = function (string $key) use ($families): ?Family {
            $key = Str::lower(trim($key));

            return $families->first(fn (Family $f) => Str::lower($f->slug) === $key || ($f->tag !== null && Str::lower($f->tag) === $key));
        };

        DB::transaction(function () use ($payload, $find, &$result) {
            foreach ($payload['assets'] ?? [] as $row) {
                $family = $find((string) $row['family']);
                if ($family === null) {
                    $result['ignored']++;

                    continue;
                }
                $result[$this->upsert($family, $row) ? 'created' : 'updated']++;
            }
            foreach ($payload['removed'] ?? [] as $row) {
                $family = $find((string) $row['family']);
                $gone = $family ? FamilyAsset::query()->where('family_id', $family->id)->where('external_id', (string) $row['id'])->delete() : 0;
                $result[$gone ? 'removed' : 'ignored']++;
            }
        });

        return $result;
    }

    /** @param array<string, mixed> $row */
    private function upsert(Family $family, array $row): bool
    {
        $asset = FamilyAsset::query()->firstOrNew(['family_id' => $family->id, 'external_id' => (string) $row['id']]);
        $isNew = ! $asset->exists;
        if ($isNew && FamilyAsset::query()->where('family_id', $family->id)->count() >= FamilyAsset::MAX) {
            return false;
        }
        $owner = array_key_exists('owner_user_id', $row) ? $this->memberId($family, $row['owner_user_id']) : $asset->owner_member_id;
        $holder = array_key_exists('holder_user_id', $row) ? $this->memberId($family, $row['holder_user_id']) : $asset->holder_member_id;
        $previousHolder = $asset->holder_member_id;

        $asset->forceFill([
            'kind' => array_key_exists((string) ($row['kind'] ?? ''), FamilyAsset::KINDS) ? $row['kind'] : 'other',
            'name' => Str::limit(trim((string) $row['name']), 80, ''),
            'details' => isset($row['details']) ? Str::limit(trim((string) $row['details']), 120, '') : $asset->details,
            'condition' => array_key_exists((string) ($row['condition'] ?? ''), FamilyAsset::CONDITIONS) ? $row['condition'] : ($asset->condition ?? 'good'),
            'owner_member_id' => $owner,
            'holder_member_id' => $holder,
            'taken_at' => $holder === null ? null : ($holder === $previousHolder ? $asset->taken_at : now()),
            'synced_at' => now(),
        ])->save();

        if ($isNew) {
            $this->log($asset, null, 'create', $owner);
        } elseif ($holder !== $previousHolder) {
            $holder !== null
                ? $this->log($asset, $holder, 'take', null, 'На сервері')
                : $this->log($asset, $previousHolder, 'return', null, 'На сервері');
        }

        return $isNew;
    }

    private function memberId(Family $family, mixed $userId): ?int
    {
        if ($userId === null || $userId === '') {
            return null;
        }

        return FamilyMember::query()->where('family_id', $family->id)->where('user_id', (int) $userId)
            ->where('status', FamilyMember::STATUS_ACTIVE)->value('id');
    }

    private function log(FamilyAsset $asset, ?int $member, string $action, ?int $target = null, ?string $note = null): void
    {
        FamilyAssetLog::query()->create(['asset_id' => $asset->id, 'member_id' => $member, 'target_member_id' => $target, 'action' => $action, 'note' => $note, 'created_at' => now()]);
    }
}
