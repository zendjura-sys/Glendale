<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Каталог колекційних карток таблицею: раніше він лежав у кеші одним шматком на десятки мегабайтів. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('card_catalog', function (Blueprint $table) {
            $table->id();
            $table->string('card_key', 24)->unique();
            $table->string('kind', 8);
            $table->string('name');
            $table->string('cover', 1000)->nullable();
            // Ранг числом: 0 — N … 15 — U (порядок CardCollection::RARITIES).
            $table->unsignedTinyInteger('level')->index();
            $table->unsignedInteger('position')->index();
            $table->unsignedBigInteger('movie_id')->nullable()->index();
            $table->unsignedBigInteger('game_id')->nullable()->index();
            $table->string('set_name')->index();
            $table->string('theme', 40)->nullable()->index();
            $table->string('href')->nullable();
            // Позначка останньої збірки: рядки зі старою прибираються.
            $table->string('batch', 12)->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('card_catalog');
    }
};
