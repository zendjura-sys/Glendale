<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Група 9 «Голос і чати»: живі субтитри з перекладом, звукова панель, музика й караоке в кімнаті,
 * запис подкасту з кімнати, «тиха кімната», серії спілкування, емодзі й стікери сімей, кланів і серверів.
 */
return new class extends Migration
{
    public function up(): void
    {
        // Субтитри голосових кімнат, дзвінків та ефірів (ключ: room-1, call-2, show-3, livecast-4).
        Schema::create('voice_captions', function (Blueprint $table) {
            $table->id();
            $table->string('room_key', 40);
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('text', 600);
            $table->string('lang', 8)->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['room_key', 'id']);
        });

        // Події кімнати для всіх присутніх: звук панелі, увімкнені субтитри, музика.
        Schema::create('voice_room_events', function (Blueprint $table) {
            $table->id();
            $table->string('room_key', 40);
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('kind', 16);
            $table->json('payload')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['room_key', 'id']);
        });

        // Свої звуки панелі: людини або сім’ї / клану / сервера / спільноти.
        Schema::create('voice_sounds', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('owner_type', 16)->nullable();
            $table->unsignedBigInteger('owner_id')->nullable();
            $table->string('name', 40);
            $table->string('emoji', 16)->nullable();
            $table->string('path');
            $table->timestamps();
            $table->index(['owner_type', 'owner_id']);
        });

        // Серія спілкування з другом: дні поспіль, коли писали обоє.
        Schema::create('chat_streaks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('conversation_id')->unique()->constrained()->cascadeOnDelete();
            $table->unsignedInteger('count')->default(0);
            $table->unsignedInteger('best')->default(0);
            $table->date('last_day')->nullable();
            $table->date('day')->nullable();
            $table->json('day_users')->nullable();
            $table->date('reminded_on')->nullable();
            $table->timestamps();
        });

        Schema::table('voice_rooms', function (Blueprint $table) {
            $table->boolean('is_quiet')->default(false)->after('is_stage');
            $table->foreignId('listen_party_id')->nullable()->after('is_quiet')->constrained('listen_parties')->nullOnDelete();
        });

        Schema::table('sticker_packs', function (Blueprint $table) {
            $table->string('owner_type', 16)->nullable()->after('community_id');
            $table->unsignedBigInteger('owner_id')->nullable()->after('owner_type');
            $table->index(['owner_type', 'owner_id']);
        });

        Schema::table('stickers', function (Blueprint $table) {
            $table->string('shortcode', 32)->nullable()->after('emoji');
        });

        Schema::table('broadcast_recordings', function (Blueprint $table) {
            $table->string('identity', 40)->nullable()->after('source_id');
            $table->foreignId('podcast_episode_id')->nullable()->after('identity')->constrained()->nullOnDelete();
            $table->json('captions')->nullable()->after('error');
        });
    }

    public function down(): void
    {
        Schema::table('broadcast_recordings', function (Blueprint $table) {
            $table->dropConstrainedForeignId('podcast_episode_id');
            $table->dropColumn(['identity', 'captions']);
        });
        Schema::table('stickers', fn (Blueprint $table) => $table->dropColumn('shortcode'));
        Schema::table('sticker_packs', function (Blueprint $table) {
            $table->dropIndex(['owner_type', 'owner_id']);
            $table->dropColumn(['owner_type', 'owner_id']);
        });
        Schema::table('voice_rooms', function (Blueprint $table) {
            $table->dropConstrainedForeignId('listen_party_id');
            $table->dropColumn('is_quiet');
        });
        Schema::dropIfExists('chat_streaks');
        Schema::dropIfExists('voice_sounds');
        Schema::dropIfExists('voice_room_events');
        Schema::dropIfExists('voice_captions');
    }
};
