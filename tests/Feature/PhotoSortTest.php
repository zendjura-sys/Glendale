<?php

namespace Tests\Feature;

use App\Models\Game;
use App\Models\Photo;
use App\Models\PhotoAlbum;
use App\Models\User;
use App\Services\Ai\AiAssistant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PhotoSortTest extends TestCase
{
    use RefreshDatabase;

    private function album(User $owner, string $title): PhotoAlbum
    {
        $album = new PhotoAlbum(['title' => $title, 'privacy' => 'private']);
        $album->owner()->associate($owner);
        $album->save();

        return $album;
    }

    public function test_upload_without_album_then_ai_sort_and_regroup(): void
    {
        Storage::fake('public');
        $this->mock(AiAssistant::class, function ($mock) {
            $mock->shouldReceive('photoCategory')->andReturn('Природа');
        });
        $user = User::factory()->create();

        $this->actingAs($user)->post('/photos/upload', ['photos' => [UploadedFile::fake()->image('a.jpg'), UploadedFile::fake()->image('b.jpg')]], ['Accept' => 'application/json'])
            ->assertOk()->assertJsonPath('count', 2);
        $inbox = PhotoAlbum::query()->where('kind', PhotoAlbum::KIND_INBOX)->firstOrFail();
        $this->assertSame(2, $inbox->fresh()->photos_count);

        // Скриншот гри — в альбом гри; свій альбом — лише пропозиція.
        $game = Game::query()->create(['name' => 'Minecraft', 'slug' => 'minecraft', 'letter' => 'M', 'category' => 'pc', 'is_published' => true]);
        Photo::query()->where('album_id', $inbox->id)->first()->update(['game_id' => $game->id]);
        $own = $this->album($user, 'Відпустка');
        $mine = $own->photos()->create(['user_id' => $user->id, 'path' => 'photos/x.jpg']);

        $result = $this->actingAs($user)->postJson('/photos/sort')->assertOk()->json();
        $this->assertSame(2, $result['moved']);
        $this->assertEqualsCanonicalizing(['Minecraft', 'Природа'], array_column($result['albums'], 'title'));
        $this->assertSame([['photo_id' => $mine->id, 'from' => 'Відпустка', 'to' => 'Природа']], array_map(fn ($s) => array_diff_key($s, ['thumb' => 1]), $result['suggestions']));
        $this->assertSame($own->id, $mine->fresh()->album_id);
        $this->assertSame(0, $inbox->fresh()->photos_count);

        // Повторно — нічого не рухається, альбоми ті самі.
        $this->actingAs($user)->postJson('/photos/sort')->assertJsonPath('moved', 0);

        // Перегрупування: гра знята — фото переходить у категорію ШІ, порожній альбом гри зникає.
        Photo::query()->where('game_id', $game->id)->update(['game_id' => null]);
        $this->actingAs($user)->postJson('/photos/sort')->assertJsonPath('moved', 1)->assertJsonCount(1, 'albums');
        $this->assertFalse(PhotoAlbum::query()->where('title', 'Minecraft')->exists());

        // Людина приймає пропозицію — фото переходить, свій альбом лишається.
        $this->actingAs($user)->postJson('/photos/sort/apply', ['moves' => [['photo_id' => $mine->id, 'to' => 'Природа']]])->assertJsonPath('count', 1);
        $this->assertNotSame($own->id, $mine->fresh()->album_id);
        $this->assertTrue(PhotoAlbum::query()->whereKey($own->id)->exists());
    }

    public function test_cannot_move_someone_elses_photo(): void
    {
        $owner = User::factory()->create();
        $album = $this->album($owner, 'A');
        $photo = $album->photos()->create(['user_id' => $owner->id, 'path' => 'photos/y.jpg']);
        $this->actingAs(User::factory()->create())->postJson('/photos/sort/apply', ['moves' => [['photo_id' => $photo->id, 'to' => 'Природа']]])->assertJsonPath('count', 0);
        $this->assertSame($album->id, $photo->fresh()->album_id);
    }
}
