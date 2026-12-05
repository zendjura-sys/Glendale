<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Група 8 (LiveCast): цілі ефіру, рейд, «Ставка ефіру» (голосування глядачів), гості в ефірі й розклад.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('livecasts', function (Blueprint $table) {
            if (! Schema::hasColumn('livecasts', 'goals')) {
                $table->json('goals')->nullable();
            }
            if (! Schema::hasColumn('livecasts', 'raid_to_id')) {
                $table->unsignedBigInteger('raid_to_id')->nullable();
                $table->unsignedInteger('raid_viewers')->nullable();
            }
        });

        if (! Schema::hasTable('livecast_polls')) {
            Schema::create('livecast_polls', function (Blueprint $table) {
                $table->id();
                $table->foreignId('livecast_id')->constrained()->cascadeOnDelete();
                $table->string('question', 120);
                $table->json('options');
                $table->timestamp('closes_at')->nullable();
                $table->timestamp('closed_at')->nullable();
                $table->timestamps();
            });
        }
        if (! Schema::hasTable('livecast_poll_votes')) {
            Schema::create('livecast_poll_votes', function (Blueprint $table) {
                $table->id();
                $table->foreignId('livecast_poll_id')->constrained()->cascadeOnDelete();
                $table->foreignId('user_id')->constrained()->cascadeOnDelete();
                $table->unsignedTinyInteger('option');
                $table->timestamps();
                $table->unique(['livecast_poll_id', 'user_id']);
            });
        }
        if (! Schema::hasTable('livecast_guests')) {
            Schema::create('livecast_guests', function (Blueprint $table) {
                $table->id();
                $table->foreignId('livecast_id')->constrained()->cascadeOnDelete();
                $table->foreignId('user_id')->constrained()->cascadeOnDelete();
                // waiting | on_air | done
                $table->string('status', 16)->default('waiting');
                $table->boolean('camera')->default(false);
                $table->string('note', 120)->nullable();
                $table->timestamps();
                $table->unique(['livecast_id', 'user_id']);
            });
        }
        if (! Schema::hasTable('livecast_schedules')) {
            Schema::create('livecast_schedules', function (Blueprint $table) {
                $table->id();
                $table->foreignId('host_id')->constrained('users')->cascadeOnDelete();
                $table->string('title', 80);
                $table->string('category', 60)->nullable();
                $table->timestamp('starts_at');
                $table->timestamp('announced_at')->nullable();
                $table->foreignId('livecast_id')->nullable()->constrained()->nullOnDelete();
                $table->timestamps();
                $table->index(['starts_at', 'announced_at']);
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('livecast_schedules');
        Schema::dropIfExists('livecast_guests');
        Schema::dropIfExists('livecast_poll_votes');
        Schema::dropIfExists('livecast_polls');
        Schema::table('livecasts', function (Blueprint $table) {
            $table->dropColumn(['goals', 'raid_to_id', 'raid_viewers']);
        });
    }
};
