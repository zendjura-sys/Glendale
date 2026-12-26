<?php

namespace Tests\Feature;

use App\Http\Middleware\HandleInertiaRequests;
use App\Models\Photo;
use App\Models\PhotoAlbum;
use App\Models\Post;
use App\Models\PostAttachment;
use App\Models\User;
use App\Services\Media\ImageTint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Колірна пляма фото (T21). */
class ImageTintTest extends TestCase
{
    use RefreshDatabase;

    private function picture(bool $transparent = false): string
    {
        $image = imagecreatetruecolor(400, 400);
        imagealphablending($image, false);
        imagesavealpha($image, true);
        foreach ([[0, 0, 0xFF0000], [200, 0, 0x00FF00], [0, 200, 0x0000FF], [200, 200, 0xFFFFFF]] as [$x, $y, $color]) {
            imagefilledrectangle($image, $x, $y, $x + 199, $y + 199, $transparent && $color === 0xFFFFFF ? 0x7F000000 : $color);
        }
        ob_start();
        imagepng($image);

        return (string) ob_get_clean();
    }

    public function test_four_quarters_in_eight_characters(): void
    {
        Storage::fake('public');
        Storage::disk('public')->put('a.png', $this->picture());
        Storage::disk('public')->put('b.png', $this->picture(transparent: true));
        Storage::disk('public')->put('c.png', 'не картинка');

        $tint = app(ImageTint::class);
        $this->assertSame('8ADwAP__', $tint->fromFile('a.png'));
        $this->assertSame(ImageTint::NONE, $tint->fromFile('b.png'));
        $this->assertSame(ImageTint::NONE, $tint->fromFile('c.png'));
        $this->assertSame(ImageTint::NONE, $tint->fromFile('немає.png'));
    }

    public function test_a_new_post_photo_has_a_tint_and_the_feed_barely_grows(): void
    {
        Storage::fake('public');
        $me = User::factory()->create();
        $files = array_map(fn (int $n) => UploadedFile::fake()->createWithContent("{$n}.png", $this->picture()), range(1, 4));
        $this->actingAs($me)->post('/posts', ['body' => 'Фото з вечора', 'visibility' => 'public', 'images' => $files])->assertSessionHasNoErrors();
        $this->assertSame(8, strlen((string) PostAttachment::query()->firstOrFail()->tint));

        $with = $this->actingAs($me)->get('/posts/'.Post::query()->sole()->id, ['X-Inertia' => 'true', 'X-Inertia-Version' => (string) app(HandleInertiaRequests::class)->version(request())])->assertOk()->getContent();
        PostAttachment::query()->update(['tint' => null]);
        $without = $this->actingAs($me)->get('/posts/'.Post::query()->sole()->id, ['X-Inertia' => 'true', 'X-Inertia-Version' => (string) app(HandleInertiaRequests::class)->version(request())])->assertOk()->getContent();
        $this->assertStringContainsString('"tint"', (string) $with);
        $this->assertStringNotContainsString('"tint"', (string) $without);
        $this->assertLessThanOrEqual(strlen((string) $without) * 1.03, strlen((string) $with));
    }

    public function test_a_sensitive_photo_never_gives_its_colours(): void
    {
        $me = User::factory()->create();
        $album = PhotoAlbum::query()->forceCreate(['owner_type' => $me->getMorphClass(), 'owner_id' => $me->id, 'title' => 'Літо', 'privacy' => 'public']);
        $photo = Photo::query()->forceCreate(['album_id' => $album->id, 'user_id' => $me->id, 'path' => 'photos/a.webp', 'tint' => '8ADwAP__']);
        $this->assertSame('8ADwAP__', $photo->refresh()->toThumb()['tint'] ?? null);
        $photo->forceFill(['is_sensitive' => true])->save();
        $this->assertArrayNotHasKey('tint', $photo->toThumb());
        $photo->forceFill(['is_sensitive' => false, 'tint' => ImageTint::NONE])->save();
        $this->assertArrayNotHasKey('tint', $photo->toThumb());
    }

    public function test_old_photos_are_done_in_portions_and_only_once(): void
    {
        Storage::fake('public');
        Storage::disk('public')->put('photos/a.png', $this->picture());
        $me = User::factory()->create();
        $album = PhotoAlbum::query()->forceCreate(['owner_type' => $me->getMorphClass(), 'owner_id' => $me->id, 'title' => 'Літо', 'privacy' => 'public']);
        foreach (['photos/a.png', 'photos/a.png', 'photos/gone.png'] as $path) {
            Photo::query()->forceCreate(['album_id' => $album->id, 'user_id' => $me->id, 'path' => $path]);
        }
        $this->artisan('images:tints', ['--limit' => 2])->assertSuccessful();
        $this->assertSame(1, Photo::query()->whereNull('tint')->count());
        $this->artisan('images:tints')->assertSuccessful();
        $this->assertSame(2, Photo::query()->where('tint', '8ADwAP__')->count());
        $this->assertSame(0, app(ImageTint::class)->backfill(10));
    }
}
