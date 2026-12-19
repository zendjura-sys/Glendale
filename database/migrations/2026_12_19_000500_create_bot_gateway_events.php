<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Шлюз реального часу для ботів (як Gateway у Discord): бот тримає WebSocket і отримує події без публічної адреси.
 * Події зберігаються добу з наскрізним номером — щоб після обриву зв’язку бот дочитав пропущене (RESUME).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bot_gateway_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('developer_app_id')->constrained()->cascadeOnDelete();
            $table->string('event', 40);
            $table->json('payload');
            $table->timestamp('created_at')->useCurrent();
            $table->index(['developer_app_id', 'id']);
            $table->index('created_at');
        });
        Schema::table('developer_apps', function (Blueprint $table) {
            // Коли бот востаннє підключався до шлюзу; події шлюзу пишемо, лише якщо бот ним користується.
            $table->timestamp('bot_gateway_at')->nullable()->after('bot_builder');
        });
    }

    public function down(): void
    {
        Schema::table('developer_apps', function (Blueprint $table) {
            $table->dropColumn('bot_gateway_at');
        });
        Schema::dropIfExists('bot_gateway_events');
    }
};
