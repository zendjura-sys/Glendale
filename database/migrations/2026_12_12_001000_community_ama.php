<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
| AMA в спільноті (група 15): «питайте що завгодно» — питання заздалегідь, голоси за найкращі,
| відповіді закріплюються нагорі.
*/
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('community_amas', function (Blueprint $table) {
            $table->id();
            $table->foreignId('community_id')->constrained()->cascadeOnDelete();
            $table->foreignId('host_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('title', 160);
            $table->timestamp('starts_at')->nullable();
            $table->string('status', 12)->default('open'); // open | live | done
            $table->timestamps();
            $table->index(['community_id', 'status']);
        });

        Schema::create('community_ama_questions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('community_ama_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('body', 500);
            $table->text('answer')->nullable();
            $table->timestamp('answered_at')->nullable();
            $table->unsignedInteger('votes')->default(0);
            $table->timestamps();
            $table->index(['community_ama_id', 'votes']);
        });

        Schema::create('community_ama_votes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('community_ama_question_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->unique(['community_ama_question_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('community_ama_votes');
        Schema::dropIfExists('community_ama_questions');
        Schema::dropIfExists('community_amas');
    }
};
