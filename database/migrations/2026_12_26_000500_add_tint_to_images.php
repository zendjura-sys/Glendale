<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Колірна пляма фото, яку видно, доки воно вантажиться (T21). */
return new class extends Migration
{
    private const TABLES = ['photos', 'post_attachments', 'message_attachments'];

    public function up(): void
    {
        foreach (self::TABLES as $table) {
            Schema::table($table, fn (Blueprint $t) => $t->string('tint', 8)->nullable());
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $table) {
            Schema::table($table, fn (Blueprint $t) => $t->dropColumn('tint'));
        }
    }
};
