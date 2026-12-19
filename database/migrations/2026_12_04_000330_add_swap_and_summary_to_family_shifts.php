<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Зміни: обмін («шукаю заміну» → хтось пропонує підмінити → керівництво підтверджує),
 * друге нагадування за 10 хвилин і підсумок бригадиру після зміни.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('family_shifts', function (Blueprint $table) {
            $table->timestamp('swap_requested_at')->nullable();
            $table->string('swap_note', 200)->nullable();
            $table->foreignId('swap_member_id')->nullable()->constrained('family_members')->nullOnDelete();
            $table->timestamp('reminded_soon_at')->nullable();
            $table->timestamp('summarized_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('family_shifts', function (Blueprint $table) {
            $table->dropConstrainedForeignId('swap_member_id');
            $table->dropColumn(['swap_requested_at', 'swap_note', 'reminded_soon_at', 'summarized_at']);
        });
    }
};
