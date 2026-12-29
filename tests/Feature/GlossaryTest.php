<?php

namespace Tests\Feature;

use App\Models\Translation;
use App\Support\I18n\Translations;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** Короткі слова — з перевіреного словника, а не з машинного перекладу; виправлене адміном головніше. */
class GlossaryTest extends TestCase
{
    use RefreshDatabase;

    private function row(string $source, string $value, bool $manual = false): void
    {
        Translation::query()->create(['locale' => 'en', 'hash' => Translation::hashOf($source), 'source' => $source, 'value' => $value, 'is_manual' => $manual]);
    }

    public function test_glossary_beats_the_machine_and_the_admin_beats_the_glossary(): void
    {
        $this->row('Стрічка', 'Tape');
        $this->row('Турніри', 'Cups', manual: true);
        $this->row('Реклама на GameCon', 'Ads on GameCaon');
        $t = app(Translations::class);
        $t->touch('en');
        $this->assertSame('Feed', $t->line('Стрічка', 'en'));
        $this->assertSame('Cups', $t->line('Турніри', 'en'));
        $this->assertSame('Ads on GameCon', $t->line('Реклама на GameCon', 'en'));
        // Мова без жодного перекладу лишається як була.
        $this->assertSame('Стрічка', $t->line('Стрічка', 'de'));
    }

    public function test_every_glossary_key_is_used_and_keeps_its_placeholders(): void
    {
        $keys = array_flip(app(Translations::class)->catalog());
        $marks = function (string $s): array {
            preg_match_all('/\{\w+\}/', $s, $m);
            sort($m[0]);

            return $m[0];
        };
        foreach (json_decode((string) file_get_contents(lang_path('glossary.json')), true) as $source => $row) {
            $this->assertArrayHasKey($source, $keys, "«{$source}» більше немає в коді");
            foreach ($row as $locale => $value) {
                $this->assertSame($marks($source), $marks($value), "{$locale}: {$source}");
            }
        }
    }
}
