<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Група 8C: спільний ефір LiveCast (2–4 стримери в одній кімнаті, сітка чи фокус, спільний чат)
 * і рестрім з ПК-студії (на які платформи ще йде ефір — глядачам GameCon).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('livecast_cohosts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('livecast_id')->constrained('livecasts')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('status', 12)->default('invited');
            $table->timestamps();
            $table->unique(['livecast_id', 'user_id']);
        });
        Schema::table('livecasts', function (Blueprint $table) {
            $table->string('co_layout', 8)->default('grid');
            $table->unsignedBigInteger('co_focus')->nullable();
            $table->json('restream')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('livecasts', function (Blueprint $table) {
            $table->dropColumn(['co_layout', 'co_focus', 'restream']);
        });
        Schema::dropIfExists('livecast_cohosts');
    }
};
