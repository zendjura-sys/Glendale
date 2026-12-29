<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Випробувальний термін новачка: до якого часу й чи вже нагадали лідеру про рішення.
        Schema::table('family_members', function (Blueprint $table) {
            $table->timestamp('probation_until')->nullable();
            $table->timestamp('probation_noticed_at')->nullable();
            $table->index('probation_until');
        });

        // Щоденні завдання сім’ї: набір і ціль закріплюються на день, серія рахується з виконаних.
        Schema::create('family_daily_tasks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('family_id')->constrained('families')->cascadeOnDelete();
            $table->date('day');
            $table->string('task', 24);
            $table->unsignedSmallInteger('target');
            $table->timestamp('completed_at')->nullable();
            $table->unique(['family_id', 'day', 'task']);
        });

        // Скріми: пропозиція, відповідь суперника, рахунок і його підтвердження. Старі матчі вважаються прийнятими.
        Schema::table('clan_matches', function (Blueprint $table) {
            $table->string('status', 16)->default('accepted');
            $table->unsignedBigInteger('proposed_by_clan_id')->nullable();
            $table->unsignedBigInteger('reported_by_clan_id')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reported_at')->nullable();
            $table->timestamp('reminded_at')->nullable();
            $table->index(['status', 'starts_at']);
        });

        // Зал слави: знімок десятки сімей у кінці місяця.
        Schema::create('hall_of_fame', function (Blueprint $table) {
            $table->id();
            $table->string('kind', 16);
            $table->string('period', 7);
            $table->json('rows');
            $table->timestamp('created_at')->nullable();
            $table->unique(['kind', 'period']);
        });

        // Плейлист, відкритий для сім’ї, клану чи групового чату.
        Schema::create('playlist_shares', function (Blueprint $table) {
            $table->id();
            $table->foreignId('playlist_id')->constrained()->cascadeOnDelete();
            $table->string('scope', 8);
            $table->unsignedBigInteger('scope_id');
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->unique(['playlist_id', 'scope', 'scope_id']);
            $table->index(['scope', 'scope_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('playlist_shares');
        Schema::dropIfExists('hall_of_fame');
        Schema::table('clan_matches', function (Blueprint $table) {
            $table->dropIndex(['status', 'starts_at']);
            $table->dropConstrainedForeignId('created_by');
            $table->dropColumn(['status', 'proposed_by_clan_id', 'reported_by_clan_id', 'reported_at', 'reminded_at']);
        });
        Schema::dropIfExists('family_daily_tasks');
        Schema::table('family_members', function (Blueprint $table) {
            $table->dropIndex(['probation_until']);
            $table->dropColumn(['probation_until', 'probation_noticed_at']);
        });
    }
};
