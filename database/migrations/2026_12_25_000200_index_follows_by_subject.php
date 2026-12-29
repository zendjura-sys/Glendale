<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Хто ще стежить за цією грою чи сервером — для порад «Можливо, ви знайомі». */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('follows', function (Blueprint $table) {
            $table->index(['kind', 'subject_id'], 'follows_kind_subject_index');
        });
    }

    public function down(): void
    {
        Schema::table('follows', function (Blueprint $table) {
            $table->dropIndex('follows_kind_subject_index');
        });
    }
};
