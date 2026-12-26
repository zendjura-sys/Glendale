<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('family_tasks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('family_id')->constrained()->cascadeOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('family_members')->nullOnDelete();
            $table->foreignId('assignee_id')->nullable()->constrained('family_members')->nullOnDelete();
            $table->string('title', 120);
            $table->string('note', 500)->nullable();
            $table->date('due_on')->nullable();
            $table->string('status', 16)->default('waiting');
            $table->timestamp('done_at')->nullable();
            $table->foreignId('done_by')->nullable()->constrained('family_members')->nullOnDelete();
            // Київський день останнього нагадування: щодня — не більше одного.
            $table->date('reminded_on')->nullable();
            $table->timestamps();
            $table->index(['family_id', 'status', 'due_on']);
            $table->index(['status', 'due_on']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('family_tasks');
    }
};
