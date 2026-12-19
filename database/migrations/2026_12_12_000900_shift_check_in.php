<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Зміна з годинника чи телефона: «почав / закінчив» і нагадування за 10 хв до кінця. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('family_shifts', function (Blueprint $table) {
            $table->timestamp('checked_in_at')->nullable();
            $table->timestamp('checked_out_at')->nullable();
            $table->timestamp('reminded_end_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('family_shifts', function (Blueprint $table) {
            $table->dropColumn(['checked_in_at', 'checked_out_at', 'reminded_end_at']);
        });
    }
};
