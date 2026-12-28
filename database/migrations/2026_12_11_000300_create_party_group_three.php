<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Група 3 «Паті й гра з друзями»: «Хочу грати зараз», години для гри, тренування, тактична дошка,
 * виклики, «Хто поруч», ID у мобільних іграх, репутація тімейта, паті-пас, повтор і підсумок паті.
 */
return new class extends Migration
{
    public function up(): void
    {
        // «Хочу грати зараз»: черга підбору на кілька хвилин.
        Schema::create('play_now_queue', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->foreignId('game_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('size')->default(2);
            $table->foreignId('party_post_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('expires_at')->index();
            $table->timestamps();
        });

        // «Коли я вільний»: години для гри по днях тижня (0 — понеділок).
        Schema::create('play_hours', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedTinyInteger('weekday');
            $table->unsignedTinyInteger('hour');
            $table->unique(['user_id', 'weekday', 'hour']);
        });

        Schema::create('party_trainings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('game_id')->nullable()->constrained()->nullOnDelete();
            $table->string('title', 80);
            $table->unsignedTinyInteger('weekday');
            $table->string('time', 5);
            $table->unsignedSmallInteger('streak')->default(0);
            $table->unsignedSmallInteger('best_streak')->default(0);
            $table->date('last_counted_on')->nullable();
            $table->timestamps();
        });
        Schema::create('party_training_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('party_training_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unique(['party_training_id', 'user_id']);
        });
        Schema::create('party_training_checkins', function (Blueprint $table) {
            $table->id();
            $table->foreignId('party_training_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->date('on');
            $table->unique(['party_training_id', 'user_id', 'on']);
        });

        Schema::create('tactic_boards', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('party_post_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('title', 80);
            $table->string('map', 40);
            $table->json('strokes')->nullable();
            $table->boolean('saved')->default(false);
            $table->unsignedInteger('version')->default(0);
            $table->timestamps();
        });

        Schema::create('friend_challenges', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('game_id')->nullable()->constrained()->nullOnDelete();
            $table->string('title', 100);
            $table->string('source', 12)->default('manual');
            $table->timestamp('ends_at')->index();
            $table->foreignId('winner_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('post_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('closed_at')->nullable();
            $table->timestamps();
        });
        Schema::create('friend_challenge_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('friend_challenge_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedInteger('score')->default(0);
            $table->unique(['friend_challenge_id', 'user_id']);
        });

        // «Хто поруч»: лише за згодою, лише місто й район.
        Schema::create('nearby_profiles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('city', 60)->index();
            $table->string('district', 60)->nullable();
            $table->string('server', 60)->nullable();
            $table->boolean('meetups')->default(false);
            $table->timestamps();
        });

        // ID у мобільних іграх і нікнейми платформ (Genshin UID, PUBG Mobile, Discord, Xbox…).
        Schema::create('game_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('platform', 20);
            $table->string('value', 64);
            $table->string('value_key', 64)->index();
            $table->string('note', 60)->nullable();
            $table->timestamps();
            $table->unique(['user_id', 'platform']);
        });

        Schema::create('teammate_reviews', function (Blueprint $table) {
            $table->id();
            $table->foreignId('party_post_id')->constrained()->cascadeOnDelete();
            $table->foreignId('from_user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('to_user_id')->constrained('users')->cascadeOnDelete();
            $table->json('tags');
            $table->timestamps();
            $table->unique(['party_post_id', 'from_user_id', 'to_user_id']);
            $table->index('to_user_id');
        });

        Schema::table('teammate_profiles', function (Blueprint $table) {
            $table->json('roles')->nullable();
            $table->json('ranks')->nullable();
            $table->unsignedSmallInteger('hours_week')->nullable();
            $table->boolean('recruit')->default(false);
        });

        Schema::table('party_posts', function (Blueprint $table) {
            $table->string('pass_code', 16)->nullable()->unique();
            $table->boolean('repeat_weekly')->default(false);
            $table->foreignId('repeat_of_id')->nullable()->constrained('party_posts')->nullOnDelete();
            $table->foreignId('summary_post_id')->nullable()->constrained('posts')->nullOnDelete();
        });

        Schema::table('party_members', function (Blueprint $table) {
            $table->boolean('summary_ok')->default(false);
        });

        Schema::table('game_nights', function (Blueprint $table) {
            $table->foreignId('party_post_id')->nullable()->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('game_nights', fn (Blueprint $table) => $table->dropConstrainedForeignId('party_post_id'));
        Schema::table('party_members', fn (Blueprint $table) => $table->dropColumn('summary_ok'));
        Schema::table('party_posts', function (Blueprint $table) {
            $table->dropConstrainedForeignId('summary_post_id');
            $table->dropConstrainedForeignId('repeat_of_id');
            $table->dropColumn(['pass_code', 'repeat_weekly']);
        });
        Schema::table('teammate_profiles', fn (Blueprint $table) => $table->dropColumn(['roles', 'ranks', 'hours_week', 'recruit']));
        foreach (['teammate_reviews', 'game_accounts', 'nearby_profiles', 'friend_challenge_members', 'friend_challenges', 'tactic_boards', 'party_training_checkins', 'party_training_members', 'party_trainings', 'play_hours', 'play_now_queue'] as $name) {
            Schema::dropIfExists($name);
        }
    }
};
