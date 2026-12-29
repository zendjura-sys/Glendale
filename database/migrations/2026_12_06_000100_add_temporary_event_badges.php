<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Тимчасові бейджі сезонних подій: косметика з `expires_at` лишається в інвентарі (дані не видаляємо),
 * але після цієї дати її не можна вдягнути, а вдягнуту знімаємо. Подія задає, скільки днів
 * після кінця бейдж ще діє (`badge_days`), а календарні свята — свій ключ (`calendar_key`).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_cosmetics', function (Blueprint $table) {
            $table->timestamp('expires_at')->nullable()->index();
        });
        Schema::table('site_events', function (Blueprint $table) {
            $table->unsignedSmallInteger('badge_days')->nullable();
            $table->string('calendar_key', 40)->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('user_cosmetics', function (Blueprint $table) {
            $table->dropColumn('expires_at');
        });
        Schema::table('site_events', function (Blueprint $table) {
            $table->dropColumn(['badge_days', 'calendar_key']);
        });
    }
};
