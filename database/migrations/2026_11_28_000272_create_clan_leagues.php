<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Ліга кланів: сезони (персонал), заявки кланів, матчі між кланами з рейтингом ELO.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('clan_league_seasons', function (Blueprint $table) {
            $table->id();
            $table->string('title', 80);
            $table->foreignId('game_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('starts_at');
            $table->timestamp('ends_at');
            // open — заявки й матчі; finished — підсумки підбито.
            $table->string('status', 16)->default('open')->index();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('finished_at')->nullable();
            $table->timestamps();
        });

        Schema::create('clan_league_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('season_id')->constrained('clan_league_seasons')->cascadeOnDelete();
            $table->foreignId('clan_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('rating')->default(1000);
            $table->unsignedSmallInteger('played')->default(0);
            $table->unsignedSmallInteger('wins')->default(0);
            $table->unsignedSmallInteger('draws')->default(0);
            $table->unsignedSmallInteger('losses')->default(0);
            $table->unsignedSmallInteger('place')->nullable();
            $table->foreignId('joined_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['season_id', 'clan_id']);
        });

        Schema::create('clan_league_matches', function (Blueprint $table) {
            $table->id();
            $table->foreignId('season_id')->constrained('clan_league_seasons')->cascadeOnDelete();
            $table->foreignId('home_clan_id')->constrained('clans')->cascadeOnDelete();
            $table->foreignId('away_clan_id')->constrained('clans')->cascadeOnDelete();
            // challenged → accepted → reported → confirmed; або declined / disputed → resolved (модератор) / cancelled.
            $table->string('status', 16)->default('challenged')->index();
            $table->timestamp('scheduled_at')->nullable();
            $table->unsignedSmallInteger('home_score')->nullable();
            $table->unsignedSmallInteger('away_score')->nullable();
            $table->foreignId('reported_by_clan_id')->nullable()->constrained('clans')->nullOnDelete();
            $table->foreignId('reported_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('resolved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->smallInteger('home_delta')->nullable();
            $table->smallInteger('away_delta')->nullable();
            $table->string('note', 200)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('confirmed_at')->nullable();
            $table->timestamps();
            $table->index(['season_id', 'home_clan_id']);
            $table->index(['season_id', 'away_clan_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('clan_league_matches');
        Schema::dropIfExists('clan_league_entries');
        Schema::dropIfExists('clan_league_seasons');
    }
};
