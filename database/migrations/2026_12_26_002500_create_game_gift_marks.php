<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // «Подарую я»: одна гра зі списку — один дарувальник. Прибрали гру зі списку — позначка зникає разом із нею.
        Schema::create('game_gift_marks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('game_wishlist_id')->unique()->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamp('created_at')->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('game_gift_marks');
    }
};
