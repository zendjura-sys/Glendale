<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Час у грі, який порахувала ПК-програма.
        Schema::table('pc_games', fn (Blueprint $table) => $table->unsignedInteger('minutes')->default(0)->after('last_played_at'));
    }

    public function down(): void
    {
        Schema::table('pc_games', fn (Blueprint $table) => $table->dropColumn('minutes'));
    }
};
