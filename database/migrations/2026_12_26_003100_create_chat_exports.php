<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** «Зберегти листування»: файл HTML за вибрані дні, живе добу. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('chat_exports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('conversation_id')->constrained()->cascadeOnDelete();
            $table->date('from_day');
            $table->date('to_day');
            $table->string('timezone', 40);
            $table->boolean('photos')->default(false);
            $table->string('status', 12)->default('pending');
            $table->string('path')->nullable();
            $table->unsignedBigInteger('size')->default(0);
            $table->unsignedInteger('messages_count')->default(0);
            $table->timestamp('expires_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'created_at']);
            $table->index('expires_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('chat_exports');
    }
};
