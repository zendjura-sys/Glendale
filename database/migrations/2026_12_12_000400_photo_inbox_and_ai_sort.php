<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('photo_albums', function (Blueprint $table) {
            // null — звичайний альбом людини; inbox — «Без альбому»; ai — створений ШІ-сортуванням.
            $table->string('kind', 8)->nullable()->after('game_id');
        });
        Schema::table('photos', function (Blueprint $table) {
            $table->string('ai_category', 60)->nullable()->after('game_id');
        });
    }

    public function down(): void
    {
        Schema::table('photos', fn (Blueprint $table) => $table->dropColumn('ai_category'));
        Schema::table('photo_albums', fn (Blueprint $table) => $table->dropColumn('kind'));
    }
};
