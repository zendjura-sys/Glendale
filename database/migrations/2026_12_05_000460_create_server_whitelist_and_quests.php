<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Заявки у вайтлист RP-сервера (анкета власника) і квести від власників з XP GameCon та нагородою на сервері. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('gta_servers', function (Blueprint $table) {
            $table->boolean('whitelist_open')->default(false);
            $table->json('whitelist_questions')->nullable();
        });
        Schema::create('server_whitelist_apps', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gta_server_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('character_name', 60);
            $table->json('answers');
            $table->string('status', 16)->default('pending'); // pending / approved / rejected
            $table->string('note', 300)->nullable();
            $table->foreignId('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('decided_at')->nullable();
            $table->timestamps();
            $table->unique(['gta_server_id', 'user_id']);
            $table->index(['gta_server_id', 'status']);
        });
        Schema::create('server_quests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gta_server_id')->constrained()->cascadeOnDelete();
            $table->string('title', 120);
            $table->string('description', 500)->nullable();
            $table->string('kind', 16); // streak / code / server
            $table->unsignedSmallInteger('target')->default(1);
            $table->string('code_hash')->nullable();
            $table->unsignedSmallInteger('xp')->default(20);
            $table->string('reward', 120)->nullable();
            $table->boolean('active')->default(true);
            $table->timestamp('ends_at')->nullable();
            $table->timestamps();
            $table->index(['gta_server_id', 'active']);
        });
        Schema::create('server_quest_progress', function (Blueprint $table) {
            $table->id();
            $table->foreignId('quest_id')->constrained('server_quests')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('progress')->default(0);
            $table->date('last_day')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->unsignedSmallInteger('xp')->default(0);
            $table->timestamp('rewarded_at')->nullable();
            $table->timestamps();
            $table->unique(['quest_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('server_quest_progress');
        Schema::dropIfExists('server_quests');
        Schema::dropIfExists('server_whitelist_apps');
        Schema::table('gta_servers', fn (Blueprint $table) => $table->dropColumn(['whitelist_open', 'whitelist_questions']));
    }
};
