<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Історія версій статуту сім’ї: хто й коли змінив текст, щоб бачити різницю й відкотити. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('family_charter_versions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('family_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->text('text')->nullable();
            $table->string('note', 120)->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['family_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('family_charter_versions');
    }
};
