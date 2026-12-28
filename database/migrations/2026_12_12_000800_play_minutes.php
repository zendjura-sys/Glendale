<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Баланс гри й життя: хвилини в грі за днями й іграми (з автоматичного статусу «Граю в…»). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('play_minutes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->date('day');
            $table->string('label', 160);
            $table->unsignedInteger('minutes')->default(0);
            $table->unique(['user_id', 'day', 'label']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('play_minutes');
    }
};
