<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Майно сім’ї: машини, будинки, бізнеси — за ким закріплено, у кого зараз, стан і історія видачі.
 * Працює лише для серверів, підключених до GameCon; external_id — номер майна на сервері.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('family_assets', function (Blueprint $table) {
            $table->id();
            $table->foreignId('family_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 16)->default('car');
            $table->string('name', 80);
            $table->string('details', 120)->nullable();
            $table->string('condition', 16)->default('good');
            $table->foreignId('owner_member_id')->nullable()->constrained('family_members')->nullOnDelete();
            $table->foreignId('holder_member_id')->nullable()->constrained('family_members')->nullOnDelete();
            $table->timestamp('taken_at')->nullable();
            $table->string('note', 300)->nullable();
            $table->string('external_id', 64)->nullable();
            $table->timestamp('synced_at')->nullable();
            $table->timestamps();
            $table->index(['family_id', 'kind']);
            $table->unique(['family_id', 'external_id']);
        });

        Schema::create('family_asset_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('asset_id')->constrained('family_assets')->cascadeOnDelete();
            $table->foreignId('member_id')->nullable()->constrained('family_members')->nullOnDelete();
            $table->foreignId('target_member_id')->nullable()->constrained('family_members')->nullOnDelete();
            $table->string('action', 16);
            $table->string('note', 200)->nullable();
            $table->timestamp('created_at')->nullable();
            $table->index(['asset_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('family_asset_logs');
        Schema::dropIfExists('family_assets');
    }
};
