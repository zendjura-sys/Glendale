<?php

namespace Tests\Feature;

use App\Models\Translation;
use App\Support\I18n\Translations;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TranslationRenamesTest extends TestCase
{
    use RefreshDatabase;

    public function test_translations_follow_renamed_texts(): void
    {
        foreach ([['Лайки', 'Likes', false], ['Вподобайки', 'Hearts', true]] as [$source, $value, $manual]) {
            Translation::query()->create(['locale' => 'en', 'hash' => Translation::hashOf($source), 'source' => $source, 'value' => $value, 'is_manual' => $manual]);
        }

        (require database_path('migrations/2026_12_26_001400_rename_translation_sources.php'))->up();

        $this->assertSame('Hearts', app(Translations::class)->dictionary('en')['Вподобання'] ?? null);
        $this->assertDatabaseHas('translations', ['source' => 'Лайки', 'value' => 'Likes']);
    }

    public function test_every_renamed_text_is_in_the_catalog(): void
    {
        $catalog = app(Translations::class)->catalog();
        foreach (glob(lang_path('renames/*.json')) ?: [] as $file) {
            $renames = json_decode((string) file_get_contents($file), true);
            $this->assertSame([], array_values(array_diff($renames, $catalog)), basename($file));
        }
    }
}
