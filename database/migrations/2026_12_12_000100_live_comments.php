<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Живі коментарі до серії чи фільму: реакція прив’язана до секунди й спливає в наступних глядачів
 * саме на цьому моменті. Для фільму season = episode = 0.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('live_comments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('movie_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('season')->default(0);
            $table->unsignedSmallInteger('episode')->default(0);
            $table->unsignedInteger('at');
            $table->string('body', 200);
            $table->boolean('spoiler')->default(false);
            $table->timestamps();
            $table->index(['movie_id', 'season', 'episode', 'at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('live_comments');
    }
};
