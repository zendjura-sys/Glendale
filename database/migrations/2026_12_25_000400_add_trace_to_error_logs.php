<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('error_logs', function (Blueprint $table) {
            // Шлях до збою (файли й рядки, без аргументів) — для кнопки «Скопіювати для розробника».
            $table->text('trace')->nullable();
            $table->string('release', 20)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('error_logs', fn (Blueprint $table) => $table->dropColumn(['trace', 'release']));
    }
};
