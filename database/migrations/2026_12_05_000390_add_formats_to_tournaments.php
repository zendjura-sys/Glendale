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
        // Повторний запуск безпечний: на MariaDB зміни структури не відкочуються, тож після збою
        // частина колонок могла вже з’явитися.
        if (! Schema::hasColumn('tournaments', 'format')) {
            Schema::table('tournaments', function (Blueprint $table) {
                $table->string('format', 8)->default('single')->after('kind');
            });
        }

        $columns = [
            // upper — основна сітка (і плей-оф); lower — нижня сітка; final — гранд-фінал; swiss; group.
            'stage' => fn (Blueprint $t) => $t->string('stage', 6)->default('upper')->after('tournament_id'),
            'group_no' => fn (Blueprint $t) => $t->unsignedTinyInteger('group_no')->nullable()->after('stage'),
            'next_match_id' => fn (Blueprint $t) => $t->unsignedBigInteger('next_match_id')->nullable(),
            'next_side' => fn (Blueprint $t) => $t->char('next_side', 1)->nullable(),
            'loser_match_id' => fn (Blueprint $t) => $t->unsignedBigInteger('loser_match_id')->nullable(),
            'loser_side' => fn (Blueprint $t) => $t->char('loser_side', 1)->nullable(),
            'done' => fn (Blueprint $t) => $t->boolean('done')->default(false),
        ];
        foreach ($columns as $name => $add) {
            if (! Schema::hasColumn('tournament_matches', $name)) {
                Schema::table('tournament_matches', fn (Blueprint $table) => $add($table));
            }
        }

        // Спершу новий унікальний індекс, потім прибираємо старий: на MariaDB/MySQL старий тримає
        // зовнішній ключ tournament_id, і без заміни його не видалити (помилка 1553).
        if (! Schema::hasIndex('tournament_matches', ['tournament_id', 'stage', 'round', 'slot'], 'unique')) {
            Schema::table('tournament_matches', function (Blueprint $table) {
                $table->unique(['tournament_id', 'stage', 'round', 'slot']);
            });
        }
        if (Schema::hasIndex('tournament_matches', ['tournament_id', 'round', 'slot'], 'unique')) {
            Schema::table('tournament_matches', function (Blueprint $table) {
                $table->dropUnique(['tournament_id', 'round', 'slot']);
            });
        }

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
            $table->unique(['tournament_id', 'round', 'slot']);
        });
        Schema::table('tournament_matches', function (Blueprint $table) {
            $table->dropUnique(['tournament_id', 'stage', 'round', 'slot']);
            $table->dropColumn(['stage', 'group_no', 'next_match_id', 'next_side', 'loser_match_id', 'loser_side', 'done']);
        });
        Schema::table('tournaments', fn (Blueprint $table) => $table->dropColumn('format'));
    }
};
