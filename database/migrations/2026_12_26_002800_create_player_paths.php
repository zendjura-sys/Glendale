<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Періоди людини в сім’ях і кланах. Членство зберігає лише останній раз, тож повернення стирало б попередній. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('player_paths', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 10);
            $table->unsignedBigInteger('group_id');
            // Назва на той час: видалену сім’ю інакше не підписати.
            $table->string('name', 120);
            $table->unsignedSmallInteger('rank')->default(1);
            $table->string('rank_title', 60)->nullable();
            $table->timestamp('joined_at')->nullable();
            $table->timestamp('left_at')->nullable();
            $table->boolean('hidden')->default(false);
            $table->index(['user_id', 'joined_at']);
            $table->index(['kind', 'group_id', 'left_at']);
        });

        $this->fill('family', 'family_members', 'families', 'family_id', true);
        $this->fill('clan', 'clan_members', 'clans', 'clan_id', false);
    }

    public function down(): void
    {
        Schema::dropIfExists('player_paths');
    }

    private function fill(string $kind, string $members, string $groups, string $key, bool $knowsEnd): void
    {
        DB::table($members)->join($groups, "{$groups}.id", '=', "{$members}.{$key}")
            ->whereNotNull("{$members}.joined_at")->whereIn("{$members}.status", ['active', 'left', 'kicked'])
            ->select(["{$members}.id", "{$members}.user_id", "{$members}.{$key} as group_id", "{$groups}.name", "{$members}.rank", "{$members}.status", "{$members}.joined_at", "{$members}.updated_at", ...($knowsEnd ? ["{$members}.left_at"] : [])])
            ->orderBy("{$members}.id")
            ->chunkById(500, function ($rows) use ($kind) {
                DB::table('player_paths')->insert($rows->map(fn (object $row) => [
                    'user_id' => $row->user_id, 'kind' => $kind, 'group_id' => $row->group_id, 'name' => mb_substr((string) $row->name, 0, 120), 'rank' => $row->rank,
                    'joined_at' => $row->joined_at,
                    'left_at' => $row->status === 'active' ? null : ($row->left_at ?? $row->updated_at),
                ])->all());
            }, "{$members}.id", 'id');
    }
};
