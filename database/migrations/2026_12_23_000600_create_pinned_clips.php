<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Вітрина улюблених кліпів у профілі й «хто бачить» для кожного «Моменту».
 * Видалений кліп зникає з вітрини разом із записом (cascadeOnDelete).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('moments', function (Blueprint $table) {
            $table->string('visibility', 10)->default('all');
        });

        Schema::create('pinned_clips', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('moment_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('position')->default(0);
            $table->timestamps();
            $table->unique(['user_id', 'moment_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pinned_clips');
        Schema::table('moments', fn (Blueprint $table) => $table->dropColumn('visibility'));
    }
};
