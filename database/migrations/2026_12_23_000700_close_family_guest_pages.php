<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Сторінки сімей для гостей і пошуковиків тепер закриті, доки лідер сам їх не відкриє. Досі «відкрито» було
 * типовим значенням і потрапляло в налаштування з будь-яким збереженням, тож воно не є вибором лідера.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('families')->where('settings->public->page', true)->select(['id', 'settings'])
            ->chunkById(200, function ($families) {
                foreach ($families as $family) {
                    $settings = json_decode((string) $family->settings, true);
                    if (! is_array($settings)) {
                        continue;
                    }
                    $settings['public']['page'] = false;
                    DB::table('families')->where('id', $family->id)->update(['settings' => json_encode($settings, JSON_UNESCAPED_UNICODE)]);
                }
            });
    }

    public function down(): void
    {
        // Назад не відкриваємо: сторінку відкриває лише лідер.
    }
};
