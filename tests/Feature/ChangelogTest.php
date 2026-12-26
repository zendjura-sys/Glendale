<?php

namespace Tests\Feature;

use App\Support\AppFiles;
use App\Support\Changelog\Changelog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** «Що нового»: одна історія для сайту, Android і ПК. */
class ChangelogTest extends TestCase
{
    use RefreshDatabase;

    public function test_page_and_window_are_public_and_share_one_history(): void
    {
        $this->get('/changelog')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('changelog')
            ->where('entries.0.id', Changelog::latest())
            ->where('site.news', Changelog::latest()));

        $this->getJson('/changelog/entries?limit=2')->assertOk()
            ->assertJsonCount(2, 'entries')->assertJsonPath('more', true)
            ->assertJsonPath('entries.0.id', Changelog::latest());
        $this->getJson('/changelog/entries?on=telegram')->assertUnprocessable();
    }

    public function test_every_platform_gets_only_its_own_changes(): void
    {
        foreach (Changelog::PLATFORMS as $platform) {
            $entries = $this->getJson('/api/v1/changelog?on='.$platform)->assertOk()->json('entries');
            $this->assertNotEmpty($entries);
            foreach ($entries as $entry) {
                foreach ([...$entry['cards'], ...$entry['more']] as $row) {
                    $this->assertContains($platform, $row['on']);
                }
            }
        }
    }

    /** Правила Google Play: у застосунку не згадуємо оплату на сайті, картки й банки. */
    public function test_app_history_never_mentions_paying_outside_google_play(): void
    {
        $text = mb_strtolower((string) json_encode($this->getJson('/api/v1/changelog?on=android')->json(), JSON_UNESCAPED_UNICODE));
        foreach (['monobank', 'банка', 'visa', 'mastercard', 'apple pay', 'донат', 'donatello', 'diaka'] as $word) {
            $this->assertStringNotContainsString($word, $text);
        }
    }

    public function test_ids_go_from_new_to_old(): void
    {
        $dates = array_column(Changelog::entries(), 'date');
        $sorted = $dates;
        rsort($sorted);
        $this->assertSame($sorted, $dates);
    }

    /** Помітна зміна виходить зі знімком: для сайту, телефона й ПК — свій, легкий і 16:9 (правило в AGENTS.md). */
    public function test_every_card_has_its_own_light_picture_on_each_platform(): void
    {
        foreach ([null, ...Changelog::PLATFORMS] as $platform) {
            foreach (Changelog::entries($platform) as $entry) {
                foreach ($entry['cards'] as $card) {
                    $what = ($platform ?? 'усі').': '.$card['title'];
                    if ($card['image'] === null) {
                        $this->assertLessThan('2026-12-26', $entry['date'], 'Картка без знімка — '.$what);

                        continue;
                    }
                    $file = public_path($card['image']);
                    $this->assertFileExists($file, $what);
                    $this->assertLessThan(80 * 1024, filesize($file), 'Стисніть знімок — '.$what);
                    $size = getimagesize($file);
                    $this->assertIsArray($size, $what);
                    $this->assertEqualsWithDelta(16 / 9, $size[0] / $size[1], 0.02, $what);
                    if ($platform === 'android') {
                        $this->assertStringEndsWith('-android.webp', $card['image'], 'Застосунку — знімок із телефона: '.$what);
                    }
                }
            }
        }
    }

    public function test_download_address_and_real_file_version(): void
    {
        $this->get('/download')->assertRedirect('/app');
        $this->assertSame('1.2612.6.1', AppFiles::version('gamecon_1_2612_6_1.apk'));
        $this->assertSame('1.2612.14', AppFiles::version('GameCon-Setup-1.2612.14.exe'));
        $this->assertNull(AppFiles::version('gamecon.apk'));
    }
}
