<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;

/**
 * Кадр чернетки звіту (приватний диск).
 *
 * @property int $id
 * @property int $draft_id
 * @property string $path
 * @property string $mime
 * @property int $size
 * @property int|null $width
 * @property int|null $height
 */
#[Fillable(['draft_id', 'path', 'mime', 'size', 'width', 'height'])]
class FamilyReportDraftShot extends Model {}
