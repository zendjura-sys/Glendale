<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** «Коли всім зручно»: картка — повідомлення типу time_poll, варіанти часу й відповіді «можу / якщо треба / ні» — окремо. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('time_polls', function (Blueprint $table) {
            $table->id();
            $table->foreignId('message_id')->unique()->constrained()->cascadeOnDelete();
            $table->foreignId('conversation_id')->constrained()->cascadeOnDelete();
            $table->dateTime('closed_at')->nullable();
            // Що з нього вийшло: call або event; порожньо — автор просто закрив.
            $table->string('outcome', 8)->nullable();
            $table->unsignedBigInteger('chosen_id')->nullable();
            $table->timestamps();
            $table->index(['conversation_id', 'closed_at']);
        });
        Schema::create('time_poll_options', function (Blueprint $table) {
            $table->id();
            $table->foreignId('time_poll_id')->constrained()->cascadeOnDelete();
            $table->dateTime('starts_at');
            $table->unique(['time_poll_id', 'starts_at']);
        });
        Schema::create('time_poll_answers', function (Blueprint $table) {
            $table->foreignId('option_id')->constrained('time_poll_options')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('answer', 5);
            $table->timestamp('created_at')->useCurrent();
            $table->primary(['option_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('time_poll_answers');
        Schema::dropIfExists('time_poll_options');
        Schema::dropIfExists('time_polls');
    }
};
