<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Записи ефірів (VOD) LiveCast і GameCast: LiveKit Egress пише файл у S3-сховище,
 * вебхук egress_ended позначає запис готовим. Мітки — таймкоди від ведучого й глядачів.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('broadcast_recordings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 16); // livecast | show
            $table->unsignedBigInteger('source_id');
            $table->string('title', 120);
            $table->boolean('audio_only')->default(false);
            $table->string('egress_id', 64)->nullable()->unique();
            $table->string('status', 16)->default('pending'); // pending | recording | ready | failed
            $table->string('file_key')->nullable();
            $table->unsignedInteger('duration')->nullable();
            $table->unsignedBigInteger('size')->nullable();
            $table->string('error', 255)->nullable();
            $table->unsignedInteger('views')->default(0);
            $table->timestamp('started_at')->nullable();
            $table->timestamp('ended_at')->nullable();
            $table->timestamps();
            $table->index(['kind', 'source_id']);
            $table->index(['user_id', 'status']);
            $table->index(['status', 'created_at']);
        });

        Schema::create('broadcast_recording_marks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('broadcast_recording_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('at');
            $table->string('label', 80);
            $table->timestamps();
            $table->index(['broadcast_recording_id', 'at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('broadcast_recording_marks');
        Schema::dropIfExists('broadcast_recordings');
    }
};
