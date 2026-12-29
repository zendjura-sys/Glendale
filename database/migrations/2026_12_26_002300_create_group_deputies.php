<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('group_deputies', function (Blueprint $table) {
            $table->id();
            $table->string('group_kind', 16);
            $table->unsignedBigInteger('group_id');
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('leader_id')->constrained('users')->cascadeOnDelete();
            $table->json('permissions');
            $table->timestamp('ends_at');
            // Скасовано, людина пішла або строк минув і про це сказано.
            $table->timestamp('closed_at')->nullable();
            $table->timestamps();
            $table->index(['group_kind', 'group_id', 'closed_at']);
            $table->index(['closed_at', 'ends_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('group_deputies');
    }
};
