<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Спільнота RP-сервера: петиції власнику, баг-репорти, хроніка, оцінка адміністрації по місяцях,
 * відгуки за категоріями й дошка «Шукаємо сервер / бізнес».
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('server_petitions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gta_server_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('title', 120);
            $table->string('body', 1000);
            $table->string('status', 16)->default('open'); // open / accepted / rejected / answered
            $table->text('answer')->nullable();
            $table->foreignId('answered_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('answered_at')->nullable();
            $table->unsignedInteger('votes_count')->default(0);
            $table->timestamps();
            $table->index(['gta_server_id', 'status']);
        });
        Schema::create('server_petition_votes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('petition_id')->constrained('server_petitions')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->unique(['petition_id', 'user_id']);
        });
        Schema::create('server_bug_reports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gta_server_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('title', 120);
            $table->string('body', 1000);
            $table->string('coords', 80)->nullable();
            $table->string('image_path')->nullable();
            $table->string('status', 16)->default('new'); // new / accepted / fixed / rejected
            $table->string('owner_note', 300)->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->timestamps();
            $table->index(['gta_server_id', 'status']);
        });
        Schema::create('server_chronicle', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gta_server_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('kind', 16); // opening / wipe / event / season / update
            $table->string('title', 120);
            $table->string('body', 1000)->nullable();
            $table->date('happened_on');
            $table->json('meta')->nullable();
            $table->string('status', 16)->default('pending'); // pending / approved / rejected
            $table->foreignId('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['gta_server_id', 'status', 'happened_on']);
        });
        Schema::create('server_admin_ratings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gta_server_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->char('month', 7);
            $table->unsignedTinyInteger('score');
            $table->string('comment', 300)->nullable();
            $table->timestamps();
            $table->unique(['gta_server_id', 'user_id', 'month']);
        });
        Schema::table('server_reviews', function (Blueprint $table) {
            $table->unsignedTinyInteger('rating_admin')->nullable();
            $table->unsignedTinyInteger('rating_economy')->nullable();
            $table->unsignedTinyInteger('rating_optimization')->nullable();
        });
        Schema::create('server_seek_posts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('owner_type', 16); // family / clan
            $table->unsignedBigInteger('owner_id');
            $table->string('kind', 16); // server / business
            $table->string('title', 120);
            $table->string('body', 1000);
            $table->string('platform', 16)->nullable();
            $table->string('status', 16)->default('open');
            $table->timestamps();
            $table->index(['status', 'kind']);
        });
        Schema::create('server_seek_replies', function (Blueprint $table) {
            $table->id();
            $table->foreignId('post_id')->constrained('server_seek_posts')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('gta_server_id')->nullable()->constrained()->nullOnDelete();
            $table->string('body', 500);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('server_seek_replies');
        Schema::dropIfExists('server_seek_posts');
        Schema::table('server_reviews', fn (Blueprint $table) => $table->dropColumn(['rating_admin', 'rating_economy', 'rating_optimization']));
        Schema::dropIfExists('server_admin_ratings');
        Schema::dropIfExists('server_chronicle');
        Schema::dropIfExists('server_bug_reports');
        Schema::dropIfExists('server_petition_votes');
        Schema::dropIfExists('server_petitions');
    }
};
