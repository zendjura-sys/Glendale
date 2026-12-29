<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Заплановані дзвінки в чатах: картка — повідомлення типу call_plan, відповіді «Буду / Не зможу» — окремо. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('call_plans', function (Blueprint $table) {
            $table->id();
            $table->foreignId('message_id')->unique()->constrained()->cascadeOnDelete();
            $table->foreignId('conversation_id')->constrained()->cascadeOnDelete();
            $table->dateTime('starts_at');
            // Подія сім’ї, клану чи спільноти, до якої прив’язано дзвінок: час і назва — її.
            $table->string('event_kind', 16)->nullable();
            $table->unsignedBigInteger('event_id')->nullable();
            $table->dateTime('reminded_at')->nullable();
            $table->dateTime('cancelled_at')->nullable();
            $table->timestamps();
            $table->index(['conversation_id', 'starts_at']);
            $table->index('starts_at');
        });
        Schema::create('call_plan_answers', function (Blueprint $table) {
            $table->foreignId('call_plan_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->boolean('going');
            $table->timestamp('created_at')->useCurrent();
            $table->primary(['call_plan_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('call_plan_answers');
        Schema::dropIfExists('call_plans');
    }
};
