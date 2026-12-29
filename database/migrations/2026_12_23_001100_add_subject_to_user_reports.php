<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Скарга не лише на людину, а й на її запис, коментар, фото, кліп чи спільноту. Текст зберігаємо: вміст можуть видалити. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_reports', function (Blueprint $table) {
            $table->string('subject_type', 16)->default('user')->after('reporter_id');
            $table->unsignedBigInteger('subject_id')->default(0)->after('subject_type');
            $table->string('excerpt', 300)->nullable()->after('subject_id');
        });
        Schema::table('user_reports', function (Blueprint $table) {
            // Новий індекс — першим: MySQL тримає на ньому зовнішній ключ user_id.
            $table->unique(['user_id', 'reporter_id', 'subject_type', 'subject_id'], 'user_reports_subject_unique');
            $table->index(['reporter_id', 'updated_at']);
        });
        Schema::table('user_reports', fn (Blueprint $table) => $table->dropUnique(['user_id', 'reporter_id']));
    }

    public function down(): void
    {
        Schema::table('user_reports', fn (Blueprint $table) => $table->unique(['user_id', 'reporter_id']));
        Schema::table('user_reports', function (Blueprint $table) {
            $table->dropUnique('user_reports_subject_unique');
            $table->dropColumn(['subject_type', 'subject_id', 'excerpt']);
        });
    }
};
