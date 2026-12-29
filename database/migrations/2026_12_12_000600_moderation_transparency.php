<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_strikes', function (Blueprint $table) {
            $table->string('rule', 32)->nullable()->after('reason');
        });
        Schema::table('user_reports', function (Blueprint $table) {
            $table->json('ai_verdict')->nullable()->after('resolution');
        });
    }

    public function down(): void
    {
        Schema::table('user_strikes', fn (Blueprint $table) => $table->dropColumn('rule'));
        Schema::table('user_reports', fn (Blueprint $table) => $table->dropColumn('ai_verdict'));
    }
};
