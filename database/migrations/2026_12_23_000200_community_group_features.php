<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Група C «Спільноти»: форум-канали, згадки @ролі, картинки в опитуванні, платні квитки на зустрічі. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('community_topics', function (Blueprint $table) {
            $table->id();
            $table->foreignId('community_id')->constrained()->cascadeOnDelete();
            $table->foreignId('channel_id')->constrained('community_channels')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('title', 160);
            $table->text('body')->nullable();
            $table->boolean('is_pinned')->default(false);
            $table->boolean('is_locked')->default(false);
            $table->unsignedInteger('replies_count')->default(0);
            // Остання активність: створення або остання відповідь — за нею сортуємо.
            $table->timestamp('active_at')->useCurrent();
            $table->timestamps();
            $table->softDeletes();
            $table->index(['channel_id', 'is_pinned', 'active_at']);
        });
        Schema::create('community_topic_replies', function (Blueprint $table) {
            $table->id();
            $table->foreignId('topic_id')->constrained('community_topics')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('parent_id')->nullable()->constrained('community_topic_replies')->nullOnDelete();
            $table->text('body');
            $table->timestamps();
            $table->softDeletes();
            $table->index(['topic_id', 'id']);
        });
        Schema::table('community_roles', function (Blueprint $table) {
            $table->boolean('mentionable')->default(false);
        });
        Schema::table('poll_options', function (Blueprint $table) {
            $table->string('image_path')->nullable();
        });
        Schema::table('community_events', function (Blueprint $table) {
            // Ціна квитка в сотих частках GC; 0 — вхід вільний.
            $table->unsignedInteger('ticket_price')->default(0);
            $table->unsignedInteger('tickets_fee')->default(0);
            $table->timestamp('tickets_settled_at')->nullable();
        });
        Schema::table('community_event_rsvps', function (Blueprint $table) {
            $table->unsignedInteger('paid')->default(0);
        });
    }

    public function down(): void
    {
        Schema::table('community_event_rsvps', fn (Blueprint $table) => $table->dropColumn('paid'));
        Schema::table('community_events', fn (Blueprint $table) => $table->dropColumn(['ticket_price', 'tickets_fee', 'tickets_settled_at']));
        Schema::table('poll_options', fn (Blueprint $table) => $table->dropColumn('image_path'));
        Schema::table('community_roles', fn (Blueprint $table) => $table->dropColumn('mentionable'));
        Schema::dropIfExists('community_topic_replies');
        Schema::dropIfExists('community_topics');
    }
};
