<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Боти GameCon за моделлю Discord: застосунок розробника стає ботом (ім’я, аватар, ключ підпису),
 * його встановлюють у сім’ю, клан, гільдію, спільноту чи в особисті повідомлення з набором прав.
 * Команди через «/», взаємодії (команди й кнопки) з токеном відповіді на 15 хвилин.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('developer_apps', function (Blueprint $table) {
            $table->boolean('bot_enabled')->default(false)->after('bot_token_at');
            $table->string('bot_name', 40)->nullable()->after('bot_enabled');
            $table->string('bot_avatar_path')->nullable()->after('bot_name');
            // Будь-хто може встановити (інакше — лише автор застосунку).
            $table->boolean('bot_public')->default(true)->after('bot_avatar_path');
            // Куди слати взаємодії (як Interactions Endpoint URL у Discord); без адреси — подією на вебхук.
            $table->string('interactions_url', 500)->nullable()->after('bot_public');
            // Пара Ed25519: публічний ключ показуємо розробнику, приватним підписуємо взаємодії (зашифровано).
            $table->string('bot_public_key', 64)->nullable()->after('interactions_url');
            $table->text('bot_signing_key')->nullable()->after('bot_public_key');
            // Привілейований намір: бачити текст усіх повідомлень (інакше — лише згадки й ЛС).
            $table->boolean('bot_message_content')->default(false)->after('bot_signing_key');
            // Конструктор без коду: команди, кнопки, автовідповіді, привітання, розклад (BotBuilder).
            $table->json('bot_builder')->nullable()->after('bot_message_content');
        });

        Schema::table('conversations', function (Blueprint $table) {
            // Особисті повідомлення з ботом: бесіда людини з ботом цього застосунку.
            $table->foreignId('bot_app_id')->nullable()->after('community_channel_id')->constrained('developer_apps')->nullOnDelete();
        });

        Schema::create('bot_installs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('developer_app_id')->constrained()->cascadeOnDelete();
            // family | clan | community | user (особисті повідомлення)
            $table->string('target_type', 16);
            $table->unsignedBigInteger('target_id');
            $table->foreignId('installed_by')->nullable()->constrained('users')->nullOnDelete();
            // Права як у Discord (бітова маска).
            $table->unsignedBigInteger('permissions')->default(0);
            $table->timestamps();
            $table->unique(['developer_app_id', 'target_type', 'target_id']);
            $table->index(['target_type', 'target_id']);
        });

        Schema::create('bot_commands', function (Blueprint $table) {
            $table->id();
            $table->foreignId('developer_app_id')->constrained()->cascadeOnDelete();
            // null — глобальна команда, інакше — лише в цьому встановленні (як команди сервера в Discord).
            $table->foreignId('bot_install_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('name', 32);
            $table->string('description', 100);
            $table->json('options')->nullable();
            $table->timestamps();
            $table->unique(['developer_app_id', 'bot_install_id', 'name']);
        });

        Schema::create('bot_interactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('developer_app_id')->constrained()->cascadeOnDelete();
            $table->foreignId('bot_install_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('conversation_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            // 2 — команда, 3 — кнопка чи список (як у Discord)
            $table->unsignedTinyInteger('type');
            $table->json('data');
            $table->string('token_hash', 64)->unique();
            // Повідомлення, з кнопки якого прийшла взаємодія, і відповідь бота («@original»).
            $table->foreignId('message_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('response_message_id')->nullable()->constrained('messages')->nullOnDelete();
            $table->timestamp('responded_at')->nullable();
            $table->timestamp('expires_at');
            $table->timestamps();
            $table->index('expires_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bot_interactions');
        Schema::dropIfExists('bot_commands');
        Schema::dropIfExists('bot_installs');
        Schema::table('conversations', function (Blueprint $table) {
            $table->dropConstrainedForeignId('bot_app_id');
        });
        Schema::table('developer_apps', function (Blueprint $table) {
            $table->dropColumn(['bot_enabled', 'bot_name', 'bot_avatar_path', 'bot_public', 'interactions_url', 'bot_public_key', 'bot_signing_key', 'bot_message_content', 'bot_builder']);
        });
    }
};
