<?php

namespace Tests\Feature;

use App\Models\Photo;
use App\Models\PhotoAlbum;
use App\Models\User;
use App\Services\Photos\PhotoSignature;
use App\Services\PhotoService;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** T112: нік у кутку нових фото альбому. */
class PhotoSignatureTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
    }

    private function upload(User $user, UploadedFile $file): Photo
    {
        $photos = app(PhotoService::class);
        $album = $photos->createAlbum($user, ['title' => 'Скріни', 'privacy' => PhotoAlbum::PRIVACY_PUBLIC]);

        return $photos->upload($album, $user, [$file])[0];
    }

    /** Суцільне фото одного кольору: будь-яка зміна пікселів — це підпис. */
    private function plain(int $width, int $height, int $shade): UploadedFile
    {
        $image = imagecreatetruecolor($width, $height);
        imagefill($image, 0, 0, (int) imagecolorallocate($image, $shade, $shade, $shade));
        $path = tempnam(sys_get_temp_dir(), 'sign').'.png';
        imagepng($image, $path);

        return new UploadedFile($path, 'shot.png', 'image/png', null, true);
    }

    /** @return array{left: int, right: int, top: int, bottom: int} скільки змінених пікселів у кожній половині */
    private function marks(Photo $photo, int $shade): array
    {
        $image = imagecreatefromstring((string) Storage::disk('public')->get($photo->path));
        $found = ['left' => 0, 'right' => 0, 'top' => 0, 'bottom' => 0];
        for ($x = 0; $x < imagesx($image); $x += 2) {
            for ($y = 0; $y < imagesy($image); $y += 2) {
                if (abs((imagecolorat($image, $x, $y) & 0xFF) - $shade) > 25) {
                    $found[$x < imagesx($image) / 2 ? 'left' : 'right']++;
                    $found[$y < imagesy($image) / 2 ? 'top' : 'bottom']++;
                }
            }
        }

        return $found;
    }

    public function test_signature_is_off_by_default(): void
    {
        $photo = $this->upload(User::factory()->create(), $this->plain(800, 600, 120));

        $this->assertSame(['left' => 0, 'right' => 0, 'top' => 0, 'bottom' => 0], $this->marks($photo, 120));
        $this->assertNull(app(PhotoSignature::class)->clean($photo->path));
    }

    public function test_signature_is_visible_on_light_and_dark_in_the_chosen_corner(): void
    {
        $user = User::factory()->create(['username' => 'signer']);
        $this->actingAs($user)->putJson('/photos/signature', ['on' => true, 'corner' => 'tl', 'bold' => true])
            ->assertOk()->assertJsonPath('signature.text', '@signer');
        $this->actingAs($user)->putJson('/photos/signature', ['on' => true, 'corner' => 'middle', 'bold' => true])->assertUnprocessable();

        foreach ([0, 255] as $shade) {
            $found = $this->marks($this->upload($user->fresh(), $this->plain(600, 1000, $shade)), $shade);
            $this->assertGreaterThan(20, $found['left'], "тло $shade");
            $this->assertSame(0, $found['bottom'], "тло $shade");
            $this->assertSame(0, $found['right'], "тло $shade");
        }
    }

    public function test_long_name_fits_and_small_or_animated_pictures_stay_clean(): void
    {
        $user = User::factory()->create(['username' => 'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWW']);
        $user->mergePref([PhotoSignature::PREF => ['on' => true, 'corner' => 'br', 'bold' => true]]);

        $found = $this->marks($this->upload($user, $this->plain(300, 900, 0)), 0);
        $this->assertGreaterThan(0, $found['right']);
        $this->assertSame(0, $found['top']);
        $this->assertNull(app(PhotoSignature::class)->clean($this->upload($user, $this->plain(120, 120, 0))->path));
        $this->assertNull(app(PhotoSignature::class)->clean($this->upload($user, UploadedFile::fake()->image('a.gif', 500, 500))->path));
    }

    public function test_clean_copy_belongs_to_the_uploader_only(): void
    {
        [$user, $other] = User::factory()->count(2)->create();
        $user->mergePref([PhotoSignature::PREF => ['on' => true, 'corner' => 'br', 'bold' => false]]);
        $photo = $this->upload($user, $this->plain(800, 600, 0));

        $this->actingAs($user)->getJson("/photos/{$photo->id}")->assertJsonPath('photo.clean', true);
        $this->actingAs($other)->getJson("/photos/{$photo->id}")->assertJsonPath('photo.clean', false);
        $this->actingAs($user)->get("/photos/{$photo->id}/clean")->assertOk()->assertDownload("gamecon-{$photo->id}.webp");
        $this->actingAs($other)->get("/photos/{$photo->id}/clean")->assertNotFound();

        $this->actingAs($user)->delete("/albums/{$photo->album_id}");
        $this->assertSame([], Storage::disk('local')->allFiles('photos-clean'));
    }

    public function test_plugin_off_leaves_photos_unsigned(): void
    {
        app(Plugins::class)->set('photo_sign', false);
        $user = User::factory()->create();
        $user->mergePref([PhotoSignature::PREF => ['on' => true, 'corner' => 'br', 'bold' => true]]);

        $this->assertNull(app(PhotoSignature::class)->clean($this->upload($user, $this->plain(800, 600, 0))->path));
        $this->actingAs($user)->putJson('/photos/signature', ['on' => true, 'corner' => 'br', 'bold' => true])->assertStatus(404);
    }
}
