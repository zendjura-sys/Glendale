<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Голосування в сім’ї: рішення й вибори з кворумом, таємні чи відкриті. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('family_polls', function (Blueprint $table) {
            $table->id();
            $table->foreignId('family_id')->constrained()->cascadeOnDelete();
            $table->foreignId('author_member_id')->nullable()->constrained('family_members')->nullOnDelete();
            $table->string('kind', 16)->default('decision');
            $table->string('question', 200);
            $table->json('options');
            $table->boolean('secret')->default(false);
            $table->unsignedTinyInteger('quorum')->default(50);
            $table->unsignedTinyInteger('min_rank')->default(1);
            $table->timestamp('ends_at');
            $table->timestamp('closed_at')->nullable();
            $table->json('result')->nullable();
            $table->timestamps();
            $table->index(['family_id', 'closed_at']);
        });

        Schema::create('family_poll_votes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('poll_id')->constrained('family_polls')->cascadeOnDelete();
            $table->foreignId('member_id')->constrained('family_members')->cascadeOnDelete();
            $table->unsignedTinyInteger('option');
            $table->timestamp('created_at')->nullable();
            $table->unique(['poll_id', 'member_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('family_poll_votes');
        Schema::dropIfExists('family_polls');
    }
};
