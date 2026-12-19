<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Кіновечір: ведучий пропонує 2–5 фільмів і кличе друзів, ті голосують, а в призначений час
 * переможець відкривається спільним переглядом (кімната WatchParty із синхронною паузою й голосом).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('movie_nights', function (Blueprint $table) {
            $table->id();
            $table->foreignId('host_id')->constrained('users')->cascadeOnDelete();
            $table->string('title', 80);
            $table->dateTime('starts_at');
            $table->string('status', 16)->default('voting');
            $table->foreignId('winner_movie_id')->nullable()->constrained('movies')->nullOnDelete();
            $table->string('party_code', 16)->nullable();
            $table->timestamp('reminded_at')->nullable();
            $table->timestamps();
            $table->index(['status', 'starts_at']);
        });
        Schema::create('movie_night_options', function (Blueprint $table) {
            $table->id();
            $table->foreignId('movie_night_id')->constrained()->cascadeOnDelete();
            $table->foreignId('movie_id')->constrained()->cascadeOnDelete();
            $table->unique(['movie_night_id', 'movie_id']);
        });
        Schema::create('movie_night_guests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('movie_night_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('movie_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
            $table->unique(['movie_night_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('movie_night_guests');
        Schema::dropIfExists('movie_night_options');
        Schema::dropIfExists('movie_nights');
    }
};
