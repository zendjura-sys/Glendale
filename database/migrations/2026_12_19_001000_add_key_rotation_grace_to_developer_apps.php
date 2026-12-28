<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('developer_apps', function (Blueprint $table) {
            // Ротація з перехідним періодом: старий хеш ще діє до вказаного часу.
            $table->string('previous_client_secret', 64)->nullable();
            $table->timestamp('previous_client_secret_until')->nullable();
            $table->string('previous_bot_token', 64)->nullable()->index();
            $table->timestamp('previous_bot_token_until')->nullable();
            $table->timestamp('client_secret_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('developer_apps', function (Blueprint $table) {
            $table->dropIndex(['previous_bot_token']);
            $table->dropColumn(['previous_client_secret', 'previous_client_secret_until', 'previous_bot_token', 'previous_bot_token_until', 'client_secret_at']);
        });
    }
};
