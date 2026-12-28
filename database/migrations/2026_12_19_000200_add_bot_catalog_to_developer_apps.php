<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Каталог ботів: розробник сам показує бота в каталозі (опис, категорія); адміністрація може прибрати. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('developer_apps', function (Blueprint $table) {
            $table->boolean('bot_listed')->default(false)->after('bot_builder');
            $table->string('bot_description', 300)->nullable()->after('bot_listed');
            $table->string('bot_category', 20)->nullable()->after('bot_description');
            $table->timestamp('bot_unlisted_at')->nullable()->after('bot_category');
            $table->string('bot_unlisted_reason', 200)->nullable()->after('bot_unlisted_at');
            $table->index(['bot_listed', 'bot_category']);
        });
    }

    public function down(): void
    {
        Schema::table('developer_apps', function (Blueprint $table) {
            $table->dropIndex(['bot_listed', 'bot_category']);
            $table->dropColumn(['bot_listed', 'bot_description', 'bot_category', 'bot_unlisted_at', 'bot_unlisted_reason']);
        });
    }
};
