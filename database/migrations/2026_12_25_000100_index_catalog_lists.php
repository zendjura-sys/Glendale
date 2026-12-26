<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Полиці кіно й ігор без повного перебору таблиці: на 120 тис. фільмів головна кіно відкривалася 2,7 с
 * і першою клала сайт під навантаженням (docs/load-test.md).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('movies', function (Blueprint $table) {
            // Одна оцінка для сортування «за рейтингом»; рахує сама база.
            $table->decimal('score', 3, 1)->virtualAs('coalesce(rating_imdb, rating_tmdb, rating_shikimori, 0)');
        });
        Schema::table('movies', function (Blueprint $table) {
            $table->index(['is_published', 'deleted_at', 'created_at'], 'movies_list_new');
            $table->index(['is_published', 'deleted_at', 'views_count'], 'movies_list_popular');
            $table->index(['is_published', 'deleted_at', 'score'], 'movies_list_score');
            $table->index(['is_published', 'deleted_at', 'year'], 'movies_list_year');
            $table->index(['is_published', 'deleted_at', 'type', 'updated_at'], 'movies_list_type');
            $table->index(['is_published', 'deleted_at', 'is_featured', 'updated_at'], 'movies_list_featured');
        });
        Schema::table('games', function (Blueprint $table) {
            $table->index(['is_published', 'letter'], 'games_published_letter');
        });
    }

    public function down(): void
    {
        Schema::table('games', fn (Blueprint $table) => $table->dropIndex('games_published_letter'));
        Schema::table('movies', function (Blueprint $table) {
            foreach (['new', 'popular', 'score', 'year', 'type', 'featured'] as $list) {
                $table->dropIndex('movies_list_'.$list);
            }
        });
        Schema::table('movies', fn (Blueprint $table) => $table->dropColumn('score'));
    }
};
