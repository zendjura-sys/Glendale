<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Керівник вимикає звуки входу в кімнаті для всіх. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('voice_rooms', function (Blueprint $table) {
            $table->boolean('join_sounds_off')->default(false)->after('is_quiet');
        });
    }

    public function down(): void
    {
        Schema::table('voice_rooms', function (Blueprint $table) {
            $table->dropColumn('join_sounds_off');
        });
    }
};
