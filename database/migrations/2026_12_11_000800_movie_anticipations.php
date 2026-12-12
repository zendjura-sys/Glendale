<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** «Чекаю»: фільм, серіал чи новий сезон — нагадування в день виходу й скільки друзів теж чекають. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('movie_anticipations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('movie_id')->constrained()->cascadeOnDelete();
            $table->string('label', 60)->nullable();
            $table->date('release_on')->nullable();
            $table->timestamp('notified_at')->nullable();
            $table->timestamps();
            $table->unique(['user_id', 'movie_id']);
            $table->index(['release_on', 'notified_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('movie_anticipations');
    }
};
