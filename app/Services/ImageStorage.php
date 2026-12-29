<?php

namespace App\Services;

use App\Jobs\MakeImageThumbs;
use App\Services\Media\ImageThumbs;
use App\Services\Media\ImageTint;
use App\Support\ImageMemory;
use GdImage;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Intervention\Image\Drivers\Gd\Driver;
use Intervention\Image\Encoders\WebpEncoder;
use Intervention\Image\ImageManager;
use Intervention\Image\Interfaces\ImageInterface;
use Intervention\Image\Interfaces\ImageManagerInterface;
use RuntimeException;

class ImageStorage
{
    private ImageManagerInterface $manager;

    public function __construct()
    {
        $this->manager = ImageManager::usingDriver(Driver::class);
    }

    /**
     * Те саме, але поза публічною текою: скріншот чужої бази чи мапа сім’ї не мають відкриватися за посиланням.
     *
     * @return array{path: string, width: int, height: int}
     */
    public function storePrivate(UploadedFile $file, string $directory, int $maxSide = 2560): array
    {
        $saved = $this->store($file, $directory.'-tmp', $maxSide);
        $path = $directory.'/'.Str::random(32).'.'.pathinfo($saved['path'], PATHINFO_EXTENSION);
        Storage::disk('local')->put($path, (string) Storage::disk('public')->get($saved['path']));
        $this->delete($saved['path']);

        return ['path' => $path, 'width' => $saved['width'], 'height' => $saved['height']];
    }

    /**
     * Зберігає зображення у WebP, зменшуючи до $maxSide; GIF лишається як є, щоб не втратити анімацію.
     *
     * @param  array{0: int, 1: int}|null  $cover
     * @param  (callable(ImageInterface): void)|null  $draw  домалювати щось перед збереженням (GIF минає)
     * @return array{path: string, mime: string, width: int, height: int, size: int, tint: string|null}
     */
    public function store(UploadedFile $file, string $directory, int $maxSide = 2560, ?array $cover = null, ?callable $draw = null): array
    {
        $directory = trim($directory, '/').'/'.now()->format('Y/m');
        $disk = Storage::disk('public');

        if ($file->getMimeType() === 'image/gif' && $cover === null) {
            $info = getimagesize($file->getRealPath()) ?: [0, 0];
            $path = $file->storeAs($directory, Str::random(32).'.gif', 'public');
            if ($path === false) {
                throw new RuntimeException('Не вдалося зберегти картинку.');
            }
            $size = $file->getSize();
            if ($size === false) {
                throw new RuntimeException('Не вдалося визначити розмір картинки.');
            }

            return ['path' => $path, 'mime' => 'image/gif', 'width' => $info[0], 'height' => $info[1], 'size' => $size, 'tint' => null];
        }

        if (! ImageMemory::fitsFile((string) $file->getRealPath())) {
            throw ValidationException::withMessages(['image' => 'Фото завелике за розміром. Зменште його — до 50 мегапікселів — і спробуйте ще раз.']);
        }

        $image = $this->manager->decodePath($file->getRealPath());

        if ($cover !== null) {
            $image->cover($cover[0], $cover[1]);
        } else {
            $image->scaleDown($maxSide, $maxSide);
        }

        if ($draw !== null) {
            $draw($image);
        }

        $encoded = $image->encode(new WebpEncoder(quality: 84));
        $path = $directory.'/'.Str::random(32).'.webp';
        $disk->put($path, (string) $encoded);
        if (ImageThumbs::supports($path)) {
            MakeImageThumbs::dispatch($path)->afterCommit();
        }

        return [
            'path' => $path,
            'mime' => 'image/webp',
            'width' => $image->width(),
            'height' => $image->height(),
            'size' => strlen((string) $encoded),
            'tint' => $this->tint($image),
        ];
    }

    /** Анімація й невдача — не привід не зберегти фото: відбиток доробить `images:tints`. */
    private function tint(ImageInterface $image): ?string
    {
        $native = $image->core()->native();

        return $native instanceof GdImage ? app(ImageTint::class)->fromImage($native) : null;
    }

    public function delete(?string $path): void
    {
        if ($path) {
            Storage::disk('public')->delete($path);
            app(ImageThumbs::class)->delete($path);
        }
    }
}
