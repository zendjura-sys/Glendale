<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Вебхуки застосунків розробників: адреса, секрет підпису, події; ліміт запитів від адміна;
 * журнал доставок (останні виклики з кодом відповіді).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('developer_apps', function (Blueprint $table) {
            $table->string('webhook_url', 500)->nullable();
            $table->text('webhook_secret')->nullable();
            $table->json('webhook_events')->nullable();
            $table->unsignedInteger('rate_limit')->nullable();
        });

        Schema::create('developer_webhook_deliveries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('developer_app_id')->constrained('developer_apps')->cascadeOnDelete();
            $table->string('event', 60);
            $table->json('payload');
            $table->string('status', 16)->default('pending');
            $table->unsignedSmallInteger('response_code')->nullable();
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->string('error', 300)->nullable();
            $table->timestamps();
            $table->index(['developer_app_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('developer_webhook_deliveries');
        Schema::table('developer_apps', function (Blueprint $table) {
            $table->dropColumn(['webhook_url', 'webhook_secret', 'webhook_events', 'rate_limit']);
        });
    }
};
