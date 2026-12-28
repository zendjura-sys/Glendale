<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Матч Faceit, з якого підтягується результат матчу турніру чи ліги кланів. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournament_matches', function (Blueprint $table) {
            $table->string('faceit_match_id', 64)->nullable()->index();
        });
        Schema::table('clan_league_matches', function (Blueprint $table) {
            $table->string('faceit_match_id', 64)->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('tournament_matches', fn (Blueprint $table) => $table->dropColumn('faceit_match_id'));
        Schema::table('clan_league_matches', fn (Blueprint $table) => $table->dropColumn('faceit_match_id'));
    }
};
