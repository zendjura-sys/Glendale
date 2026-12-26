<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Повернення доступу через підтримку: рішення адміністратора, 72 години очікування, скасування власником. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('access_recoveries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('ticket_id')->nullable()->constrained('support_tickets')->nullOnDelete();
            $table->string('contact_email', 190);
            // pending | approved | sent | done | rejected | cancelled
            $table->string('status', 16)->default('pending');
            $table->foreignId('decided_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('release_at')->nullable();
            $table->timestamps();
            $table->index(['status', 'release_at']);
            $table->index(['user_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('access_recoveries');
    }
};
