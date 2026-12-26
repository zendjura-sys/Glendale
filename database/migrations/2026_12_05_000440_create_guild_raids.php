<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Рейди гільдій у MMO: розклад зі слотами за ролями (танк, хіл, ДД), запис, DKP і здобич. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('guild_raids', function (Blueprint $table) {
            $table->id();
            $table->foreignId('clan_id')->constrained('clans')->cascadeOnDelete();
            $table->string('title', 80);
            $table->string('note', 300)->nullable();
            $table->timestamp('starts_at');
            $table->unsignedSmallInteger('tanks')->default(2);
            $table->unsignedSmallInteger('healers')->default(4);
            $table->unsignedSmallInteger('dps')->default(14);
            $table->unsignedInteger('dkp')->default(10);
            // open → done (DKP нараховано) або cancelled.
            $table->string('status', 12)->default('open')->index();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reminded_at')->nullable();
            $table->timestamps();
            $table->index(['clan_id', 'starts_at']);
        });
        Schema::create('guild_raid_signups', function (Blueprint $table) {
            $table->id();
            $table->foreignId('raid_id')->constrained('guild_raids')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('role', 8);
            // main — у слоті, bench — у запасі (слоти ролі зайняті).
            $table->string('slot', 8)->default('main');
            $table->string('note', 120)->nullable();
            $table->boolean('attended')->nullable();
            $table->timestamps();
            $table->unique(['raid_id', 'user_id']);
        });
        Schema::create('guild_dkp', function (Blueprint $table) {
            $table->id();
            $table->foreignId('clan_id')->constrained('clans')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->integer('amount');
            $table->string('reason', 120);
            $table->foreignId('raid_id')->nullable()->constrained('guild_raids')->nullOnDelete();
            $table->string('item', 120)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->index(['clan_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('guild_dkp');
        Schema::dropIfExists('guild_raid_signups');
        Schema::dropIfExists('guild_raids');
    }
};
