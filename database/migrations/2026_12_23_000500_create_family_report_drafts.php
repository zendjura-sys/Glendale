<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Чернетки звітів сім’ї лежать окремо від family_reports: норми, рейтинг, ліміти й перевірка схожих
 * скріншотів рахують лише подані звіти, тож чернетка не може випадково туди потрапити.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('family_report_drafts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('family_id')->constrained()->cascadeOnDelete();
            $table->foreignId('member_id')->constrained('family_members')->cascadeOnDelete();
            $table->string('type', 16);
            $table->date('event_date');
            // Решта полів форми: за кого, перемоги, години, рівень, сума.
            $table->json('data')->nullable();
            $table->string('description', 2000)->nullable();
            $table->string('game', 160)->nullable();
            $table->string('source', 8)->default('site');
            $table->timestamps();
            $table->index(['family_id', 'member_id', 'id']);
        });

        Schema::create('family_report_draft_shots', function (Blueprint $table) {
            $table->id();
            $table->foreignId('draft_id')->constrained('family_report_drafts')->cascadeOnDelete();
            $table->string('path');
            $table->string('mime', 32);
            $table->unsignedInteger('size');
            $table->unsignedInteger('width')->nullable();
            $table->unsignedInteger('height')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('family_report_draft_shots');
        Schema::dropIfExists('family_report_drafts');
    }
};
