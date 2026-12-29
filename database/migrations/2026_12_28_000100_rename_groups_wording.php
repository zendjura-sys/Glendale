<?php

use App\Models\Translation;
use App\Support\I18n\Locales;
use App\Support\I18n\Translations;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Вичитка розділів сімей, кланів і спільнот: одна назва для однієї речі, без жаргону, однаковий апостроф. Український
 * текст — ключ перекладу, тож переносимо готові переклади (й виправлені адміном) на новий ключ. Старі рядки лишаються.
 */
return new class extends Migration
{
    public function up(): void
    {
        /** @var array<string, string> $renames */
        $renames = json_decode((string) file_get_contents(lang_path('renames/2026-12-28.json')), true, flags: JSON_THROW_ON_ERROR);
        foreach (array_chunk($renames, 100, true) as $chunk) {
            $byHash = [];
            foreach ($chunk as $old => $new) {
                $byHash[Translation::hashOf((string) $old)] = $new;
            }
            // Виправлене вручну — першим: із двох старих назв однієї речі лишається воно.
            $rows = DB::table('translations')->whereIn('hash', array_keys($byHash))->orderByDesc('is_manual')->orderBy('id')->get();
            $copies = $rows->map(fn (stdClass $row): array => [
                'locale' => $row->locale,
                'hash' => Translation::hashOf($byHash[$row->hash]),
                'source' => $byHash[$row->hash],
                'value' => $row->value,
                'is_manual' => $row->is_manual,
                'created_at' => now(),
                'updated_at' => now(),
            ])->all();
            DB::table('translations')->insertOrIgnore($copies);
        }
        foreach (DB::table('translations')->distinct()->pluck('locale') as $locale) {
            if ($locale !== Locales::SOURCE) {
                app(Translations::class)->touch((string) $locale);
            }
        }
    }
};
