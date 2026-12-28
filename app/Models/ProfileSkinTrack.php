<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Storage;

/**
 * Саундтрек скіна профілю (файл на диску public, завантажує адміністратор).
 *
 * @property int $id
 * @property string $skin
 * @property string $path
 * @property string|null $title
 * @property int|null $uploaded_by
 */
class ProfileSkinTrack extends Model
{
    protected $fillable = ['skin', 'path', 'title', 'uploaded_by'];

    public function url(): string
    {
        return Storage::disk('public')->url($this->path);
    }
}
