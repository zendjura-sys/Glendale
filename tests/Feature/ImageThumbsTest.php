<?php

namespace Tests\Feature;

use App\Services\ImageStorage;
use App\Services\Media\ImageThumbs;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ImageThumbsTest extends TestCase
{
    use RefreshDatabase;

    public function test_upload_gets_light_copies_and_deleting_removes_them(): void
    {
        Storage::fake('public');
        $path = app(ImageStorage::class)->store(UploadedFile::fake()->image('a.jpg', 1800, 900), 'posts')['path'];

        foreach (ImageThumbs::WIDTHS as $width) {
            $copy = ImageThumbs::path($path, $width);
            Storage::disk('public')->assertExists($copy);
            $this->assertSame($width, getimagesize(Storage::disk('public')->path($copy))[0] ?? null);
        }

        app(ImageStorage::class)->delete($path);
        Storage::disk('public')->assertMissing(ImageThumbs::path($path, 640));
    }

    public function test_command_fills_old_images_and_prunes_orphans(): void
    {
        Storage::fake('public');
        $disk = Storage::disk('public');
        $disk->put('avatars/old.png', (string) UploadedFile::fake()->image('old.png', 300, 300)->getContent());
        $disk->put('moments/clip.jpg', (string) UploadedFile::fake()->image('c.jpg', 300, 300)->getContent());
        $disk->put('posts/broken.jpg', 'не картинка');
        $disk->put('thumb/160/posts/gone.webp.avif', 'x');

        $this->artisan('images:thumbs')->assertSuccessful();

        $disk->assertExists(ImageThumbs::path('avatars/old.png', 160));
        $disk->assertMissing(ImageThumbs::path('moments/clip.jpg', 160));
        $disk->assertMissing(ImageThumbs::path('posts/broken.jpg', 160));
        $disk->assertMissing('thumb/160/posts/gone.webp.avif');
        $disk->assertExists('posts/broken.jpg');
    }
}
