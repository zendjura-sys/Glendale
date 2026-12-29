<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Файлообмінник спільноти: самі файли, хто додає й завантажує, у кого доступ забрали. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('community_files', function (Blueprint $table) {
            $table->id();
            $table->foreignId('community_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('title', 120);
            $table->text('description')->nullable();
            $table->string('version', 30)->nullable();
            $table->string('path');
            $table->string('name', 180);
            $table->unsignedBigInteger('size');
            $table->unsignedInteger('downloads')->default(0);
            // Керівник закрив файл: лишається в списку керівників і автора, але не завантажується.
            $table->boolean('is_closed')->default(false);
            $table->timestamps();
            $table->index(['community_id', 'updated_at']);
        });
        Schema::table('communities', function (Blueprint $table) {
            $table->boolean('files_on')->default(false);
            $table->string('files_upload', 10)->default('members');
            $table->string('files_view', 10)->default('members');
        });
        Schema::create('community_file_blocks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('community_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->unique(['community_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('community_file_blocks');
        Schema::table('communities', function (Blueprint $table) {
            $table->dropColumn(['files_on', 'files_upload', 'files_view']);
        });
        Schema::dropIfExists('community_files');
    }
};
