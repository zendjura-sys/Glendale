<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('server_schedules', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gta_server_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 10);
            $table->string('repeats', 10)->default('once');
            $table->string('note', 140)->nullable();
            // Пояс власника: «щодня о 6:00» лишається шостою й після переведення годинників.
            $table->string('timezone', 40);
            $table->timestamp('next_at')->nullable();
            $table->timestamp('reminded_for')->nullable();
            $table->timestamps();
            $table->index(['next_at', 'kind']);
        });
        Schema::create('server_wipe_alerts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gta_server_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->unique(['gta_server_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('server_wipe_alerts');
        Schema::dropIfExists('server_schedules');
    }
};
