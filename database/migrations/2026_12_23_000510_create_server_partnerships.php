<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Безкоштовне партнерство серверів GTA: заявки власників, знак партнера й офіційні новини. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('server_partnerships', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gta_server_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('status', 16)->default('pending')->index();
            $table->string('message', 1000);
            $table->string('review_note', 500)->nullable();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            // Журнал рішень: хто, коли, що і чому.
            $table->json('history')->nullable();
            $table->timestamps();
            $table->index(['gta_server_id', 'status']);
        });

        Schema::table('gta_servers', function (Blueprint $table) {
            $table->timestamp('partner_since')->nullable();
        });

        Schema::table('server_news', function (Blueprint $table) {
            $table->string('title', 120)->nullable();
            $table->boolean('is_official')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('server_news', fn (Blueprint $table) => $table->dropColumn(['title', 'is_official']));
        Schema::table('gta_servers', fn (Blueprint $table) => $table->dropColumn('partner_since'));
        Schema::dropIfExists('server_partnerships');
    }
};
