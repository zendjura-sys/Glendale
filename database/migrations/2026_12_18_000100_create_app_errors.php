<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Помилки й падіння застосунків (Android, ПК, годинник) — без акаунта людини: однакові помилки
 * однієї версії зводяться в один рядок з лічильником.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('app_errors', function (Blueprint $table) {
            $table->id();
            $table->char('fingerprint', 40);
            $table->string('platform', 12);
            $table->string('app_version', 24);
            $table->string('kind', 10);
            $table->string('message', 500);
            $table->text('stack')->nullable();
            $table->string('route', 120)->nullable();
            $table->string('os', 60)->nullable();
            $table->string('device', 80)->nullable();
            $table->unsignedInteger('count')->default(1);
            $table->timestamp('first_seen_at')->useCurrent();
            $table->timestamp('last_seen_at')->useCurrent();
            $table->timestamp('resolved_at')->nullable();
            $table->unique(['fingerprint', 'platform', 'app_version']);
            $table->index('last_seen_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('app_errors');
    }
};
