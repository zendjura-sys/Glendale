<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Підписка на кіберкоманди: стежити за кланом, нагадування перед матчем і обговорення матчів ліги. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('clan_follows', function (Blueprint $table) {
            $table->id();
            $table->foreignId('clan_id')->constrained('clans')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->timestamps();
            $table->unique(['clan_id', 'user_id']);
            $table->index('user_id');
        });
        Schema::table('clan_league_matches', function (Blueprint $table) {
            $table->timestamp('reminded_at')->nullable();
        });
        Schema::create('clan_league_match_comments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('match_id')->constrained('clan_league_matches')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('body', 500);
            $table->timestamps();
            $table->index(['match_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('clan_league_match_comments');
        Schema::table('clan_league_matches', fn (Blueprint $table) => $table->dropColumn('reminded_at'));
        Schema::dropIfExists('clan_follows');
    }
};
