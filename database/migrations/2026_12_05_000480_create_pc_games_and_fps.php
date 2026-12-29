<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Ігри, встановлені на ПК людини (Steam, Epic, Battle.net, Riot), — з ПК-програми.
        Schema::create('pc_games', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('launcher', 16);
            $table->string('key', 120);
            $table->string('title', 160);
            $table->foreignId('game_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('last_played_at')->nullable();
            $table->timestamps();
            $table->unique(['user_id', 'launcher', 'key']);
            $table->index('game_id');
        });

        // Середній FPS у грі з ПК-програми разом із залізом (для «Чи потягне мій ПК»). Один запис на людину, гру й день.
        Schema::create('pc_fps_reports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('game_id')->nullable()->constrained()->nullOnDelete();
            $table->string('title', 160);
            $table->string('cpu', 80)->nullable();
            $table->string('gpu', 80)->nullable();
            $table->unsignedInteger('cpu_score')->nullable();
            $table->unsignedInteger('gpu_score')->nullable();
            $table->unsignedSmallInteger('ram')->nullable();
            $table->unsignedSmallInteger('avg_fps');
            $table->unsignedSmallInteger('low_fps')->nullable();
            $table->unsignedSmallInteger('minutes');
            $table->date('day');
            $table->timestamps();
            $table->unique(['user_id', 'title', 'day']);
            $table->index(['game_id', 'gpu_score']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pc_fps_reports');
        Schema::dropIfExists('pc_games');
    }
};
