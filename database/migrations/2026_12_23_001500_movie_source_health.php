<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Стан плеєрів: коли перевіряли, скільки разів поспіль не відкрився, хто з глядачів поскаржився. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('movie_sources', function (Blueprint $table) {
            $table->timestamp('checked_at')->nullable()->index();
            $table->unsignedSmallInteger('fail_count')->default(0);
            $table->timestamp('failed_since')->nullable()->index();
        });
        Schema::create('movie_source_reports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('movie_source_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamp('created_at')->index();
            $table->unique(['movie_source_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('movie_source_reports');
        Schema::table('movie_sources', function (Blueprint $table) {
            $table->dropIndex(['checked_at']);
            $table->dropIndex(['failed_since']);
            $table->dropColumn(['checked_at', 'fail_count', 'failed_since']);
        });
    }
};
