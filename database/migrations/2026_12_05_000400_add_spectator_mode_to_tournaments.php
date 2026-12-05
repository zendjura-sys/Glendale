<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Режим глядача турніру: коментатор і трансляція, матчі «наживо» з поточним рахунком,
 * «Моменти» турніру, голосування глядачів за MVP і час завершення сітки.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->foreignId('commentator_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('stream_url', 500)->nullable();
            $table->timestamp('finished_at')->nullable();
        });

        Schema::table('tournament_matches', function (Blueprint $table) {
            $table->timestamp('live_at')->nullable();
            $table->string('live_score', 20)->nullable();
        });

        Schema::table('moments', function (Blueprint $table) {
            $table->foreignId('tournament_id')->nullable()->constrained()->nullOnDelete();
            $table->index(['tournament_id', 'created_at']);
        });

        Schema::create('tournament_mvp_votes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tournament_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('tournament_entry_id')->constrained()->cascadeOnDelete();
            $table->timestamps();
            $table->unique(['tournament_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tournament_mvp_votes');
        Schema::table('moments', function (Blueprint $table) {
            $table->dropIndex(['tournament_id', 'created_at']);
            $table->dropConstrainedForeignId('tournament_id');
        });
        Schema::table('tournament_matches', fn (Blueprint $table) => $table->dropColumn(['live_at', 'live_score']));
        Schema::table('tournaments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('commentator_id');
            $table->dropColumn(['stream_url', 'finished_at']);
        });
    }
};
