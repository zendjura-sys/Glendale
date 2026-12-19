<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('photos', function (Blueprint $table) {
            // Перцептивний хеш (dHash, 64 біти hex) — пошук дублікатів і схожих фото.
            $table->string('phash', 16)->nullable()->after('ai_category');
            // З EXIF оригіналу: коли й де знято. Бачить лише автор (карта спогадів).
            $table->timestamp('taken_at')->nullable()->after('phash');
            $table->decimal('lat', 9, 6)->nullable()->after('taken_at');
            $table->decimal('lng', 9, 6)->nullable()->after('lat');
            $table->index(['user_id', 'phash']);
        });
    }

    public function down(): void
    {
        Schema::table('photos', function (Blueprint $table) {
            $table->dropIndex(['user_id', 'phash']);
            $table->dropColumn(['phash', 'taken_at', 'lat', 'lng']);
        });
    }
};
