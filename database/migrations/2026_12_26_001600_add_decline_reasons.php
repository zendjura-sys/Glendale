<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Причина відмови в заявці, коли можна пробувати знову, і готові відповіді сім’ї чи клану. */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['family_members', 'clan_members'] as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->string('decline_reason', 300)->nullable();
                $table->timestamp('declined_at')->nullable();
                $table->timestamp('retry_at')->nullable();
            });
        }
        foreach (['families', 'clans'] as $name) {
            Schema::table($name, fn (Blueprint $table) => $table->json('decline_replies')->nullable());
        }
    }

    public function down(): void
    {
        foreach (['family_members', 'clan_members'] as $name) {
            Schema::table($name, fn (Blueprint $table) => $table->dropColumn(['decline_reason', 'declined_at', 'retry_at']));
        }
        foreach (['families', 'clans'] as $name) {
            Schema::table($name, fn (Blueprint $table) => $table->dropColumn('decline_replies'));
        }
    }
};
