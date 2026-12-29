<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Збої ботів і вебхуків поспіль: рядок є, лише поки щось не працює (Services/Bots/BotHealth). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bot_health', function (Blueprint $table) {
            $table->id();
            $table->foreignId('developer_app_id')->constrained()->cascadeOnDelete();
            $table->string('source', 16);
            $table->unsignedInteger('streak')->default(0);
            $table->timestamp('failing_since')->nullable();
            $table->timestamp('down_at')->nullable();
            $table->string('reason', 200)->nullable();
            $table->unique(['developer_app_id', 'source']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bot_health');
    }
};
