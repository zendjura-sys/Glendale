<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * Спроба екзамену на ранг сім’ї (App\Services\Families\RankExams).
 *
 * @property int $id
 * @property int $member_id
 * @property int $rank На який ранг
 * @property list<array{q: string, options: list<string>, correct: int}> $questions
 * @property int $pass
 * @property int|null $score
 * @property bool $passed
 * @property Carbon $created_at
 * @property Carbon|null $finished_at
 */
#[Fillable(['member_id', 'rank', 'questions', 'pass', 'score', 'passed', 'created_at', 'finished_at'])]
class FamilyRankExam extends Model
{
    public $timestamps = false;

    protected $hidden = ['questions'];

    protected function casts(): array
    {
        return ['questions' => 'array', 'passed' => 'boolean', 'created_at' => 'datetime', 'finished_at' => 'datetime'];
    }
}
