<?php

namespace Tests\Feature;

use App\Models\Moment;
use App\Models\User;
use App\Services\FriendshipService;
use App\Services\Moments\MomentFiles;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Tests\TestCase;

/** Файл прихованого кліпу не відкривається за прямим посиланням. */
class HiddenClipFilesTest extends TestCase
{
    use RefreshDatabase;

    private User $author;

    private Moment $clip;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
        $this->author = User::factory()->create();
        foreach (['moments/7-a.mp4' => 'відео', 'moments/vertical/7-b.mp4' => 'вертикальне', 'moments/7-poster.jpg' => 'кадр'] as $path => $body) {
            Storage::disk('public')->put($path, $body);
        }
        $this->clip = Moment::query()->create([
            'user_id' => $this->author->id, 'provider' => 'upload', 'external_id' => (string) Str::uuid(), 'title' => 'Клатч', 'status' => 'ready',
            'url' => Storage::disk('public')->url('moments/7-a.mp4'), 'video_path' => 'moments/7-a.mp4',
            'thumbnail' => 'https://gamecon.online/storage/moments/7-poster.jpg',
            'vertical_path' => 'moments/vertical/7-b.mp4', 'vertical_status' => 'ready',
        ]);
    }

    private function hide(string $visibility): void
    {
        $this->actingAs($this->author)->patchJson("/moments/{$this->clip->id}/visibility", ['visibility' => $visibility])->assertOk();
        $this->clip->refresh();
    }

    private function link(User $viewer, string $kind = 'video'): string
    {
        $this->actingAs($viewer);

        return (string) app(MomentFiles::class)->url($this->clip, $kind);
    }

    public function test_hidden_files_leave_the_public_disk_and_come_back(): void
    {
        $this->hide('me');
        $this->assertSame([], Storage::disk('public')->allFiles());
        $this->assertCount(3, Storage::disk('local')->allFiles());

        $card = $this->get('/moments')->inertiaProps('moments')[0];
        foreach (['video', 'url', 'thumbnail', 'vertical'] as $key) {
            $this->assertStringContainsString("/moments/{$this->clip->id}/file/", (string) $card[$key], $key);
        }
        $this->assertSame('відео', $this->get($card['video'])->assertOk()->streamedContent());
        $this->assertSame('кадр', $this->get($card['thumbnail'])->assertOk()->streamedContent());

        $this->hide('all');
        $this->assertCount(3, Storage::disk('public')->allFiles());
        $this->assertSame([], Storage::disk('local')->allFiles());
        $this->assertStringContainsString('/storage/moments/7-a.mp4', $this->clip->url);
    }

    public function test_link_is_signed_personal_and_stops_working(): void
    {
        $friend = User::factory()->create();
        $stranger = User::factory()->create();
        $friends = app(FriendshipService::class);
        $friends->request($friend, $this->author);
        $friends->accept($this->author, $friend);
        $this->hide('friends');

        $link = $this->link($friend);
        // Плеєр застосунку відкриває відео без cookie; перемотка працює.
        auth()->logout();
        $this->get($link)->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $this->get($link, ['Range' => 'bytes=0-1'])->assertStatus(206);
        $this->get("/moments/{$this->clip->id}/file/video?u={$friend->id}")->assertForbidden();
        $this->get(str_replace("u={$friend->id}", "u={$stranger->id}", $link))->assertForbidden();
        $this->get($this->link($stranger))->assertNotFound();

        // Кліп став особистим: старе посилання друга вже не діє.
        $this->hide('me');
        auth()->logout();
        $this->get($link)->assertNotFound();
        $mine = $this->link($this->author);
        $this->get($mine)->assertOk();
        $this->travel(7)->hours();
        $this->get($mine)->assertForbidden();
    }

    public function test_guard_moves_old_hidden_files_and_delete_removes_them(): void
    {
        $this->clip->forceFill(['visibility' => 'me'])->save();
        $this->artisan('moments:guard')->assertSuccessful();
        $this->assertSame([], Storage::disk('public')->allFiles());
        $this->artisan('moments:guard')->expectsOutputToContain('Перенесено файлів: 0');

        $this->actingAs($this->author)->delete("/moments/{$this->clip->id}");
        $this->assertSame([], Storage::disk('local')->allFiles());
    }
}
