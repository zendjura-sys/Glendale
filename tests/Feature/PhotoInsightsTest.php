<?php

namespace Tests\Feature;

use App\Models\Photo;
use App\Models\PhotoAlbum;
use App\Models\User;
use App\Services\Photos\PhotoInsights;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PhotoInsightsTest extends TestCase
{
    use RefreshDatabase;

    private function album(User $owner): PhotoAlbum
    {
        $album = new PhotoAlbum(['title' => 'Мої', 'privacy' => 'private']);
        $album->owner()->associate($owner);
        $album->save();

        return $album;
    }

    /** Градієнт: однакова картинка в двох розмірах дає той самий dHash. */
    private function gradient(string $path, int $w, int $h, bool $flip = false): void
    {
        $img = imagecreatetruecolor($w, $h);
        for ($x = 0; $x < $w; $x++) {
            $v = (int) (255 * ($flip ? $w - $x : $x) / $w);
            imagefilledrectangle($img, $x, 0, $x, $h, imagecolorallocate($img, $v, $v, $v));
        }
        ob_start();
        imagepng($img);
        Storage::disk('public')->put($path, (string) ob_get_clean());
    }

    public function test_duplicates_group_similar_and_pick_largest(): void
    {
        Storage::fake('public');
        $user = User::factory()->create();
        $album = $this->album($user);
        $this->gradient('photos/a.png', 400, 300);
        $this->gradient('photos/b.png', 200, 150);
        $this->gradient('photos/c.png', 400, 300, flip: true);
        $big = $album->photos()->create(['user_id' => $user->id, 'path' => 'photos/a.png', 'width' => 400, 'height' => 300]);
        $small = $album->photos()->create(['user_id' => $user->id, 'path' => 'photos/b.png', 'width' => 200, 'height' => 150]);
        $other = $album->photos()->create(['user_id' => $user->id, 'path' => 'photos/c.png', 'width' => 400, 'height' => 300]);

        $groups = $this->actingAs($user)->getJson('/photos/duplicates')->assertOk()->json('groups');
        $this->assertCount(1, $groups);
        $this->assertSame($big->id, $groups[0]['best']);
        $this->assertEqualsCanonicalizing([$big->id, $small->id], array_column($groups[0]['photos'], 'id'));
        // Нічого не видалено.
        $this->assertSame(3, Photo::query()->count());
        $this->assertNotContains($other->id, array_column($groups[0]['photos'], 'id'));
    }

    public function test_memory_map_only_own_photos_and_hidden_from_thumbs(): void
    {
        $user = User::factory()->create();
        $album = $this->album($user);
        $photo = $album->photos()->create(['user_id' => $user->id, 'path' => 'photos/x.jpg']);
        $photo->forceFill(['lat' => 50.4501, 'lng' => 30.5234, 'taken_at' => now()->subYear()])->save();
        $stranger = User::factory()->create();

        $this->actingAs($user)->getJson('/photos/map')->assertOk()->assertJsonPath('places.0.count', 1)->assertJsonPath('places.0.lat', 50.45);
        $this->actingAs($stranger)->getJson('/photos/map')->assertOk()->assertJsonCount(0, 'places');
        $this->assertArrayNotHasKey('lat', $photo->fresh()->toThumb());
    }

    public function test_hamming_distance(): void
    {
        $this->assertSame(0, PhotoInsights::distance('ffff0000ffff0000', 'ffff0000ffff0000'));
        $this->assertSame(4, PhotoInsights::distance('000000000000000f', '0000000000000000'));
    }
}
