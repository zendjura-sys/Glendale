<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Турніри без збоїв: підтвердження участі, неявки, суперечки й передача призу. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->timestamp('reminded_at')->nullable();
            $table->timestamp('prize_given_at')->nullable();
        });
        Schema::table('tournament_entries', function (Blueprint $table) {
            $table->timestamp('checked_in_at')->nullable();
        });
        Schema::table('tournament_matches', function (Blueprint $table) {
            // Хто не з'явився: a, b або both.
            $table->string('absent', 4)->nullable();
            $table->foreignId('disputed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('dispute_reason', 500)->nullable();
            $table->timestamp('disputed_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tournament_matches', function (Blueprint $table) {
            $table->dropConstrainedForeignId('disputed_by');
            $table->dropColumn(['absent', 'dispute_reason', 'disputed_at']);
        });
        Schema::table('tournament_entries', fn (Blueprint $table) => $table->dropColumn('checked_in_at'));
        Schema::table('tournaments', fn (Blueprint $table) => $table->dropColumn(['reminded_at', 'prize_given_at']));
    }
};
