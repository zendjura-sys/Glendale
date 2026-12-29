<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Статистика бота по днях: лічильники встановлень, команд, кнопок, повідомлень, автовідповідей і доставки подій.
 * Один рядок на (бот, день, показник, ключ) — ключ для розбивки, наприклад назва команди.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bot_daily_stats', function (Blueprint $table) {
            $table->id();
            $table->foreignId('developer_app_id')->constrained()->cascadeOnDelete();
            $table->date('day');
            $table->string('metric', 24);
            $table->string('key', 32)->default('');
            $table->unsignedInteger('hits')->default(0);
            $table->unique(['developer_app_id', 'day', 'metric', 'key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bot_daily_stats');
    }
};
