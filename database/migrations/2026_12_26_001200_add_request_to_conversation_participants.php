<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Запит на листування: pending — чекає рішення, hidden — людина його прибрала, null — звичайна бесіда. */
    public function up(): void
    {
        Schema::table('conversation_participants', function (Blueprint $table) {
            $table->string('request', 10)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('conversation_participants', fn (Blueprint $table) => $table->dropColumn('request'));
    }
};
