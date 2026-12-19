<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Група 8B: ШІ-таймкоди й обкладинка ефіру, автомітки в записі, вертикальна версія «Моменту» (9:16)
 * і «Кліп тижня» в кожній грі — голоси глядачів і переможці за іграми.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('livecasts', function (Blueprint $table) {
            $table->json('highlights')->nullable();
            $table->string('cover_path')->nullable();
        });
        Schema::table('broadcast_recording_marks', function (Blueprint $table) {
            $table->boolean('auto')->default(false);
        });
        Schema::table('moments', function (Blueprint $table) {
            $table->string('vertical_path')->nullable();
            $table->string('vertical_status', 16)->nullable();
        });
        Schema::create('moment_votes', function (Blueprint $table) {
            $table->id();
            $table->date('week');
            $table->foreignId('game_id')->constrained()->cascadeOnDelete();
            $table->foreignId('moment_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamps();
            $table->unique(['week', 'game_id', 'user_id']);
            $table->index(['week', 'moment_id']);
        });
        Schema::create('moment_weekly_games', function (Blueprint $table) {
            $table->date('week');
            $table->foreignId('game_id')->constrained()->cascadeOnDelete();
            $table->foreignId('moment_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->unsignedInteger('votes');
            $table->timestamp('created_at')->nullable();
            $table->primary(['week', 'game_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('moment_weekly_games');
        Schema::dropIfExists('moment_votes');
        Schema::table('moments', fn (Blueprint $table) => $table->dropColumn(['vertical_path', 'vertical_status']));
        Schema::table('broadcast_recording_marks', fn (Blueprint $table) => $table->dropColumn('auto'));
        Schema::table('livecasts', fn (Blueprint $table) => $table->dropColumn(['highlights', 'cover_path']));
    }
};
