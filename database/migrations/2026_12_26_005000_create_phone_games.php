<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Ігри телефона, які людина сама дозволила показувати друзям. Лише пакет гри, без решти програм.
        Schema::create('phone_games', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('package', 160);
            $table->unique(['user_id', 'package']);
            $table->index('package');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('phone_games');
    }
};
