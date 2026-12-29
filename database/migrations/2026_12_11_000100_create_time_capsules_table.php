<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Капсула часу: лист собі, другу чи сім’ї, що відкриється в обраний день. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('time_capsules', function (Blueprint $table) {
            $table->id();
            $table->foreignId('author_id')->constrained('users')->cascadeOnDelete();
            // self, user або family.
            $table->string('to_type', 8);
            $table->unsignedBigInteger('to_id')->nullable();
            $table->text('body');
            $table->timestamp('open_at');
            $table->timestamp('delivered_at')->nullable();
            $table->timestamps();
            $table->index(['delivered_at', 'open_at']);
            $table->index(['to_type', 'to_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('time_capsules');
    }
};
