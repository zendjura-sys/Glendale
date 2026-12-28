<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Прогнози на матчі ліги кланів: хто переможе. Без грошей — лише XP і таблиця прогнозистів сезону. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('clan_league_predictions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('match_id')->constrained('clan_league_matches')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('clan_id')->constrained('clans')->cascadeOnDelete();
            $table->timestamps();
            $table->unique(['match_id', 'user_id']);
            $table->index('user_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('clan_league_predictions');
    }
};
