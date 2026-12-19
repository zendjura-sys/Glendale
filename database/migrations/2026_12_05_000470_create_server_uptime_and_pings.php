<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('gta_servers', function (Blueprint $table) {
            $table->boolean('is_up')->nullable();
            $table->timestamp('up_changed_at')->nullable();
            $table->unsignedInteger('players_queue')->nullable();
        });

        // Падіння й піднімання сервера: історія аптайму.
        Schema::create('server_uptime_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gta_server_id')->constrained('gta_servers')->cascadeOnDelete();
            $table->boolean('up');
            $table->string('source', 16);
            $table->timestamp('at');
            $table->index(['gta_server_id', 'at']);
        });

        // Пінг гравців до сервера, виміряний ПК-програмою (один запис на людину за годину).
        Schema::create('server_pings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gta_server_id')->constrained('gta_servers')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('ping_ms');
            $table->unsignedTinyInteger('loss_pct')->default(0);
            $table->string('hour', 13);
            $table->timestamps();
            $table->unique(['gta_server_id', 'user_id', 'hour']);
            $table->index(['gta_server_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('server_pings');
        Schema::dropIfExists('server_uptime_events');
        Schema::table('gta_servers', function (Blueprint $table) {
            $table->dropColumn(['is_up', 'up_changed_at', 'players_queue']);
        });
    }
};
