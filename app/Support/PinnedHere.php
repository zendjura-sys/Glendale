<?php

namespace App\Support;

use Illuminate\Contracts\Database\Query\Expression;
use Illuminate\Database\Grammar;

/** Стовпець pinned_here: запис закріплено саме на сторінці цієї людини, а не на сторінці автора спільного поста. */
final class PinnedHere implements Expression
{
    public function __construct(private readonly int $userId) {}

    public function getValue(Grammar $grammar): string
    {
        return "(case when is_pinned = 1 and (coauthor_id is null or coauthor_id <> {$this->userId}) then 1 else 0 end) as pinned_here";
    }
}
