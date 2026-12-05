<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Формати турнірів: одиночне й подвійне вибування, швейцарка, груповий етап із плей-оф.
 * Матч знає, куди йде переможець (next_*) і переможений (loser_*); done — матч закрито
 * (зіграно або вільний прохід). Старі сітки отримують зв’язки «раунд + 1, слот / 2».
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->string('format', 8)->default('single')->after('kind');
        });

        Schema::table('tournament_matches', function (Blueprint $table) {
            // upper — основна сітка (і плей-оф); lower — нижня сітка; final — гранд-фінал; swiss; group.
            $table->string('stage', 6)->default('upper')->after('tournament_id');
            $table->unsignedTinyInteger('group_no')->nullable()->after('stage');
            $table->unsignedBigInteger('next_match_id')->nullable();
            $table->char('next_side', 1)->nullable();
            $table->unsignedBigInteger('loser_match_id')->nullable();
            $table->char('loser_side', 1)->nullable();
            $table->boolean('done')->default(false);
        });

        Schema::table('tournament_matches', function (Blueprint $table) {
            $table->dropUnique(['tournament_id', 'round', 'slot']);
            $table->unique(['tournament_id', 'stage', 'round', 'slot']);
        });

        $matches = DB::table('tournament_matches')->orderBy('id')->get(['id', 'tournament_id', 'round', 'slot', 'a_entry_id', 'b_entry_id', 'winner_entry_id']);
        $index = [];
        foreach ($matches as $m) {
            $index[$m->tournament_id][$m->round][$m->slot] = $m->id;
        }
        foreach ($matches as $m) {
            $next = $index[$m->tournament_id][$m->round + 1][intdiv($m->slot, 2)] ?? null;
            DB::table('tournament_matches')->where('id', $m->id)->update([
                'next_match_id' => $next,
                'next_side' => $next === null ? null : ($m->slot % 2 === 0 ? 'a' : 'b'),
                'done' => $m->winner_entry_id !== null,
            ]);
        }
    }

    public function down(): void
    {
        Schema::table('tournament_matches', function (Blueprint $table) {
            $table->dropUnique(['tournament_id', 'stage', 'round', 'slot']);
            $table->dropColumn(['stage', 'group_no', 'next_match_id', 'next_side', 'loser_match_id', 'loser_side', 'done']);
            $table->unique(['tournament_id', 'round', 'slot']);
        });
        Schema::table('tournaments', fn (Blueprint $table) => $table->dropColumn('format'));
    }
};
