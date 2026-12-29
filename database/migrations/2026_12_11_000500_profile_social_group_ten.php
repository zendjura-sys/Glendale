<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Група 10 «Профіль і соціальне»: голосовий статус, анонімні питання, картки гравців, спільні добірки. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('voice_status_path')->nullable();
            $table->unsignedTinyInteger('voice_status_seconds')->nullable();
        });

        Schema::create('profile_questions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            // Хто питав — бачить лише сервер (для антиспаму й блокувань), не власник.
            $table->foreignId('asker_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('body', 300);
            $table->string('answer', 1000)->nullable();
            $table->string('status', 12)->default('pending');
            $table->foreignId('post_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('answered_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'status', 'created_at']);
        });

        Schema::create('player_cards', function (Blueprint $table) {
            $table->id();
            $table->foreignId('owner_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('subject_id')->constrained('users')->cascadeOnDelete();
            $table->string('season', 7);
            $table->string('rarity', 8);
            $table->unsignedSmallInteger('count')->default(1);
            $table->timestamps();
            $table->unique(['owner_id', 'subject_id', 'season']);
            $table->index(['owner_id', 'season']);
        });

        Schema::create('player_card_trades', function (Blueprint $table) {
            $table->id();
            $table->foreignId('from_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('to_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('give_card_id')->constrained('player_cards')->cascadeOnDelete();
            $table->foreignId('want_card_id')->constrained('player_cards')->cascadeOnDelete();
            $table->string('status', 12)->default('pending');
            $table->timestamps();
            $table->index(['to_id', 'status']);
        });

        Schema::create('shared_collections', function (Blueprint $table) {
            $table->id();
            // party (паті-пост), clan, family — чия дошка закладок.
            $table->string('scope', 12);
            $table->unsignedBigInteger('scope_id');
            $table->string('title', 80);
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['scope', 'scope_id']);
        });

        Schema::create('shared_collection_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('shared_collection_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('kind', 12);
            $table->string('topic', 40)->nullable();
            $table->string('title', 160);
            $table->string('url', 500)->nullable();
            $table->foreignId('post_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamps();
            $table->index(['shared_collection_id', 'topic']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('shared_collection_items');
        Schema::dropIfExists('shared_collections');
        Schema::dropIfExists('player_card_trades');
        Schema::dropIfExists('player_cards');
        Schema::dropIfExists('profile_questions');
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['voice_status_path', 'voice_status_seconds']);
        });
    }
};
