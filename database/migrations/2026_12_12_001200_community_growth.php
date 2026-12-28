<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Група 15C: ролі спільноти й онбординг, партнерства спільнот. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('community_roles', function (Blueprint $table) {
            $table->id();
            $table->foreignId('community_id')->constrained()->cascadeOnDelete();
            $table->string('name', 40);
            $table->string('color', 9)->nullable();
            $table->string('discord_role_id', 32)->nullable();
            $table->boolean('self_assign')->default(true);
            $table->unsignedInteger('position')->default(0);
            $table->timestamps();
            $table->index(['community_id', 'position']);
        });

        Schema::create('community_role_user', function (Blueprint $table) {
            $table->foreignId('community_role_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->primary(['community_role_id', 'user_id']);
        });

        Schema::table('community_members', function (Blueprint $table) {
            $table->timestamp('onboarded_at')->nullable();
        });

        Schema::create('community_partners', function (Blueprint $table) {
            $table->id();
            $table->foreignId('community_id')->constrained()->cascadeOnDelete();
            $table->foreignId('partner_id')->constrained('communities')->cascadeOnDelete();
            $table->string('status', 12)->default('pending'); // pending | accepted
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->unique(['community_id', 'partner_id']);
            $table->index(['partner_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('community_partners');
        Schema::table('community_members', function (Blueprint $table) {
            $table->dropColumn('onboarded_at');
        });
        Schema::dropIfExists('community_role_user');
        Schema::dropIfExists('community_roles');
    }
};
