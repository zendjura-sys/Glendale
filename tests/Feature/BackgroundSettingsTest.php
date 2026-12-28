<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\VideoBackground;
use App\Services\Auth\ApiTokens;
use App\Support\Backgrounds;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class BackgroundSettingsTest extends TestCase
{
    use RefreshDatabase;

    /** @return array<string, mixed> */
    private function form(array $extra = []): array
    {
        return [
            'palette' => 'aurora',
            'quiet_enabled' => false,
            'quiet_from' => '23:00',
            'quiet_to' => '08:00',
            'looking_for_group' => false,
            ...$extra,
        ];
    }

    public function test_preset_and_motion_are_saved_and_shared(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->put('/settings/appearance', $this->form([
            'background' => 'night',
            'background_motion' => false,
        ]))->assertRedirect()->assertSessionHasNoErrors();

        $this->assertSame(['preset' => 'night', 'motion' => false, 'video' => null], Backgrounds::for($user->refresh()));
        $this->actingAs($user)->get('/settings/appearance')
            ->assertInertia(fn ($page) => $page->where('auth.user.background.preset', 'night'));

        $this->actingAs($user)->put('/settings/appearance', $this->form(['background' => 'lava']))
            ->assertSessionHasErrors('background');
    }

    public function test_wallpaper_collection_is_for_the_team_until_opened(): void
    {
        $user = User::factory()->create();
        $admin = User::factory()->create(['role' => 'admin']);
        foreach (Backgrounds::COLLECTION as $items) {
            foreach (array_keys($items) as $id) {
                $this->assertLessThanOrEqual(400 * 1024, filesize(public_path("images/wallpapers/{$id}.webp")));
                $this->assertFileExists(public_path("images/wallpapers/{$id}-s.webp"));
            }
        }

        $token = app(ApiTokens::class)->issue($user, 'android');
        $this->assertSame([], Backgrounds::collection($user));
        $this->assertCount(4, Backgrounds::collection($admin));
        $this->withToken($token)->putJson('/api/v1/site/settings/appearance/background', ['background' => 'alps'])->assertUnprocessable();

        $this->actingAs($user)->post('/admin/design/wallpapers', ['open' => true])->assertForbidden();
        $this->actingAs($admin)->get('/admin/design')->assertOk()->assertInertia(fn ($page) => $page->where('wallpapers.open', false)->has('wallpapers.groups', 4));
        $this->actingAs($admin)->post('/admin/design/wallpapers', ['open' => true])->assertRedirect();
        $this->withToken($token)->putJson('/api/v1/site/settings/appearance/background', ['background' => 'alps'])
            ->assertOk()->assertJsonPath('background.preset', 'alps')->assertJsonPath('background.wallpaper', asset('images/wallpapers/alps.webp'));
        // Сайт лишається зі своєю сценою, а закриття колекції не відбирає вже обраний фон.
        $this->assertSame('aurora', Backgrounds::for($user->refresh())['preset']);
        $this->actingAs($admin)->post('/admin/design/wallpapers', ['open' => false]);
        $this->assertSame('alps', Backgrounds::for($user->refresh(), true)['preset']);
        $this->actingAs($user)->put('/settings/appearance', $this->form(['background' => 'alps']))->assertSessionHasErrors('background');
    }

    private function video(): VideoBackground
    {
        $video = VideoBackground::create(['title' => 'Неон', 'mobile_path' => 'backgrounds/videos/m.mp4', 'desktop_path' => 'backgrounds/videos/d.mp4', 'poster_path' => 'backgrounds/videos/p.webp']);
        Backgrounds::forgetVideos();

        return $video;
    }

    public function test_video_background_needs_gameconplus(): void
    {
        $user = User::factory()->create();
        $video = $this->video();

        $this->actingAs($user)->put('/settings/appearance', $this->form(['background_video' => $video->id]))
            ->assertSessionHasErrors('background_video');
        $this->assertNull($user->refresh()->pref('background_video'));

        $user->forceFill(['plus_until' => now()->addMonth()])->save();
        $this->actingAs($user)->put('/settings/appearance', $this->form(['background_video' => $video->id]))
            ->assertSessionHasNoErrors();
        $this->assertSame($video->id, Backgrounds::for($user->refresh())['video']['id'] ?? null);

        // Посилання YouTube і неіснуючі відеофони більше не приймаються.
        $this->actingAs($user)->put('/settings/appearance', $this->form(['background_video' => 'https://youtu.be/dQw4w9WgXcQ']))
            ->assertSessionHasErrors('background_video');
        $this->actingAs($user)->put('/settings/appearance', $this->form(['background_video' => 999]))
            ->assertSessionHasErrors('background_video');

        // Підписка скінчилася: відео не показується, але прибрати його можна.
        $user->forceFill(['plus_until' => now()->subDay()])->save();
        $this->assertNull(Backgrounds::for($user->refresh())['video']);
        $this->actingAs($user)->put('/settings/appearance', $this->form(['background_video' => null]))
            ->assertSessionHasNoErrors();
        $this->assertNull($user->refresh()->pref('background_video'));
    }

    public function test_old_youtube_choice_is_ignored(): void
    {
        $user = User::factory()->create(['plus_until' => now()->addMonth()]);
        $user->mergePref(['background_video' => 'dQw4w9WgXcQ']);
        $this->assertNull(Backgrounds::for($user->refresh())['video']);
    }

    public function test_plus_members_video_background_is_shown_on_their_profile(): void
    {
        $video = $this->video();
        $owner = User::factory()->create(['plus_until' => now()->addMonth()]);
        $owner->mergePref(['background_video' => $video->id]);
        $guest = User::factory()->create();

        $this->actingAs($guest)->get('/'.$owner->username)
            ->assertInertia(fn ($page) => $page->where('profile.background_video.id', $video->id)->where('profile.background_video.title', 'Неон'));

        $owner->forceFill(['plus_until' => null])->save();
        $this->actingAs($guest)->get('/'.$owner->username)
            ->assertInertia(fn ($page) => $page->where('profile.background_video', null));
    }

    public function test_web_photo_is_private_and_does_not_change_app_scene(): void
    {
        Storage::fake('local');
        $user = User::factory()->create();
        $user->mergePref(['background' => 'ocean', 'background_motion' => false]);
        $this->actingAs($user)->post('/settings/appearance', $this->form([
            '_method' => 'put',
            'background' => 'night',
            'background_motion' => true,
            'background_photo' => UploadedFile::fake()->image('photo.jpg', 120, 90),
        ]))->assertSessionHasNoErrors()->assertRedirect();

        $web = Backgrounds::for($user->refresh());
        $path = $user->pref('web_wallpaper');
        Storage::disk('local')->assertExists($path);
        $this->assertSame(['preset' => 'ocean', 'motion' => false, 'video' => null], Backgrounds::for($user, true));
        $this->get($web['photo'])->assertOk();
        $this->actingAs(User::factory()->create())->get($web['photo'])->assertNotFound();
        $this->actingAs($user)->put('/settings/appearance', $this->form(['remove_background_photo' => true]))->assertSessionHasNoErrors();
        Storage::disk('local')->assertMissing($path);
        $this->assertArrayNotHasKey('photo', Backgrounds::for($user->refresh()));
    }

    public function test_app_scene_does_not_change_web_preferences(): void
    {
        $user = User::factory()->create();
        $user->mergePref(['background' => 'night']);
        Backgrounds::save($user, ['background' => 'mesh', 'background_motion' => false], true);
        $this->assertSame(['preset' => 'night', 'motion' => true, 'video' => null], Backgrounds::for($user->refresh()));
        $this->assertSame('mesh', Backgrounds::for($user, true)['preset']);
    }
}
