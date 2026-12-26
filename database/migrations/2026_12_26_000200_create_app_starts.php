<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Скільки застосунок відкривається в людей: 1 з 10 запусків, без акаунта, IP і моделі телефона. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('app_starts', function (Blueprint $table) {
            $table->id();
            $table->string('platform', 8);
            $table->string('version', 24);
            $table->string('device', 4);
            $table->unsignedInteger('first_ms');
            $table->unsignedInteger('fresh_ms')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['created_at', 'platform']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('app_starts');
    }
};
