<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Склад клану на матч ліги: основа й заміни, хто підтвердив участь. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('clan_league_lineups', function (Blueprint $table) {
            $table->id();
            $table->foreignId('match_id')->constrained('clan_league_matches')->cascadeOnDelete();
            $table->foreignId('clan_id')->constrained('clans')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('role', 8);
            $table->string('status', 12)->default('invited');
            $table->string('note', 120)->nullable();
            $table->timestamps();
            $table->unique(['match_id', 'clan_id', 'user_id']);
            $table->index(['user_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('clan_league_lineups');
    }
};
