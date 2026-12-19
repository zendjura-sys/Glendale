<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        foreach (['articles', 'posts'] as $table) {
            Schema::table($table, function (Blueprint $blueprint) {
                $blueprint->string('carousel_poster_path')->nullable();
            });
        }
    }

    public function down(): void
    {
        foreach (['articles', 'posts'] as $table) {
            Schema::table($table, fn (Blueprint $blueprint) => $blueprint->dropColumn('carousel_poster_path'));
        }
    }
};
