<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Партнерські програми (верифікація людини з привілеями) і платний пакет «Клан+».
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('partner_grants', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('program', 32);
            $table->string('status', 16)->default('pending');
            $table->text('note')->nullable();
            $table->string('link', 500)->nullable();
            $table->timestamp('until')->nullable();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('review_note', 500)->nullable();
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'status']);
            $table->index(['status', 'created_at']);
        });
        Schema::table('clans', function (Blueprint $table) {
            $table->timestamp('plus_until')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('clans', fn (Blueprint $table) => $table->dropColumn('plus_until'));
        Schema::dropIfExists('partner_grants');
    }
};
