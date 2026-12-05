<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Ігрова роль учасника кіберкоманди (Entry, AWP, Carry, Mid…) — для статистики за ролями. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('clan_members', function (Blueprint $table) {
            $table->string('game_role', 24)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('clan_members', fn (Blueprint $table) => $table->dropColumn('game_role'));
    }
};
