<?php

namespace Tests\Feature;

use App\Jobs\DropOldWallpaper;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class SettingsDefaultsTest extends TestCase
{
    use RefreshDatabase;

    /** @return list<string> */
    private function labels(User $user, string $section): array
    {
        return array_column($this->actingAs($user)->getJson("/settings/defaults/{$section}")->assertOk()->json('changes'), 'label');
    }

    public function test_untouched_sections_have_nothing_to_reset(): void
    {
        $user = User::factory()->create();
        foreach (['appearance', 'navigation', 'notifications', 'feed', 'pc'] as $section) {
            $this->assertSame([], $this->labels($user, $section), $section);
        }
        // «Як було» в редакторі панелі зберігає типовий набір явно.
        $user->forceFill(['nav_tabs' => ['feed', 'messages', 'friends', 'events']])->save();
        $this->assertSame([], $this->labels($user, 'navigation'));
        $this->actingAs($user)->getJson('/settings/defaults/privacy')->assertNotFound();
    }

    public function test_reset_shows_the_change_touches_one_section_and_can_be_undone(): void
    {
        $user = User::factory()->create(['email_social' => false]);
        $before = [
            'theme' => 'light', 'accent' => '#ff0000', 'show_visitors' => true, 'languages' => ['uk'],
            'streamer_mode' => true, 'mute_words' => ['спойлер'], 'news_email' => true,
            'notify' => ['likes' => false, 'email' => false], 'notify_sections' => ['clans' => false],
            'quiet_enabled' => true, 'quiet_from' => '22:00', 'hide_spoilers' => true, 'menu_order' => ['games', 'feed'],
        ];
        $user->forceFill(['preferences' => $before, 'nav_tabs' => ['games', 'feed']])->save();

        $this->actingAs($user)->getJson('/settings/defaults/appearance')->assertOk()
            ->assertJsonPath('changes.0', ['label' => 'Тема', 'from' => 'Світла', 'to' => 'Як на пристрої']);
        $this->postJson('/settings/defaults/appearance')->assertOk();
        $prefs = $user->refresh()->preferences;
        $this->assertArrayNotHasKey('theme', $prefs);
        $this->assertArrayNotHasKey('accent', $prefs);
        $this->assertSame(['games', 'feed'], $user->nav_tabs);
        $same = array_diff_key($before, ['theme' => 1, 'accent' => 1]);
        $this->assertEquals($same, array_intersect_key($prefs, $same));
        $this->assertSame([], $this->labels($user, 'appearance'));

        $this->postJson('/settings/defaults/appearance/undo')->assertOk();
        $this->assertEquals($before, $user->refresh()->preferences);
        // Вдруге скасовувати вже нічого.
        $this->postJson('/settings/defaults/appearance/undo')->assertStatus(410);

        $this->assertSame(['Вподобання', 'Клани', 'Не турбувати вночі', 'Тихі години'], $this->labels($user, 'notifications'));
        $this->postJson('/settings/defaults/notifications')->assertOk();
        $prefs = $user->refresh()->preferences;
        // Листи — окрема згода, її не вмикаємо.
        $this->assertSame(['email' => false], $prefs['notify']);
        $this->assertFalse($user->email_social);
        $this->assertTrue($prefs['news_email']);
        $this->assertTrue($prefs['hide_spoilers']);

        $this->postJson('/settings/defaults/navigation')->assertOk();
        $this->assertNull($user->refresh()->nav_tabs);
        $this->postJson('/settings/defaults/navigation/undo')->assertOk();
        $this->assertSame(['games', 'feed'], $user->refresh()->nav_tabs);
        $this->assertSame(['games', 'feed'], $user->pref('menu_order'));

        $this->postJson('/settings/defaults/feed')->assertOk();
        $this->assertNull($user->refresh()->pref('hide_spoilers'));
        $this->assertSame(['спойлер'], $user->pref('mute_words'));
    }

    public function test_own_background_photo_survives_until_undo_expires(): void
    {
        Queue::fake();
        Storage::fake('local');
        $user = User::factory()->create();
        $path = "wallpapers/{$user->id}/mine.webp";
        Storage::disk('local')->put($path, 'x');
        $user->mergePref(['web_wallpaper' => $path]);

        $this->assertSame(['Своє фото на фоні'], $this->labels($user, 'appearance'));
        $this->postJson('/settings/defaults/appearance')->assertOk();
        $job = null;
        Queue::assertPushed(DropOldWallpaper::class, function (DropOldWallpaper $pushed) use (&$job) {
            $job = $pushed;

            return true;
        });
        app()->call([$job, 'handle']);
        Storage::disk('local')->assertExists($path);

        $this->postJson('/settings/defaults/appearance/undo')->assertOk();
        $this->assertSame($path, $user->refresh()->pref('web_wallpaper'));
        app()->call([$job, 'handle']);
        Storage::disk('local')->assertExists($path);

        $this->postJson('/settings/defaults/appearance')->assertOk();
        Cache::flush();
        app()->call([$job, 'handle']);
        Storage::disk('local')->assertMissing($path);
    }

    public function test_app_and_site_keep_their_own_backgrounds(): void
    {
        $user = User::factory()->create();
        $user->mergePref(['background' => 'ocean', 'app_background' => ['background' => 'night'], 'skin' => 'hero']);
        $app = $this->withToken(app(ApiTokens::class)->issue($user, 'Pixel'));

        $this->assertSame(['Фон'], array_column($app->getJson('/api/v1/site/settings/defaults/appearance')->assertOk()->json('changes'), 'label'));
        $app->postJson('/api/v1/site/settings/defaults/appearance')->assertOk();
        $user->refresh();
        $this->assertSame('ocean', $user->pref('background'));
        $this->assertSame('hero', $user->pref('skin'));
        $app->postJson('/api/v1/site/settings/defaults/appearance/undo')->assertOk();
        $this->assertSame(['background' => 'night'], $user->refresh()->pref('app_background'));
    }
}
