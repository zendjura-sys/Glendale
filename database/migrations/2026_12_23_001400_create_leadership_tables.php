<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Передача лідерства за згодою, заміна зниклого лідера й чорний список клану та спільноти. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('leadership_requests', function (Blueprint $table) {
            $table->id();
            $table->string('kind', 16);
            $table->unsignedBigInteger('subject_id');
            // offer — лідер пропонує людині; claim — людина просить замінити зниклого лідера.
            $table->string('type', 8);
            $table->foreignId('leader_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('status', 12)->default('pending');
            $table->timestamp('due_at');
            $table->timestamp('decided_at')->nullable();
            $table->timestamps();
            $table->index(['kind', 'subject_id', 'status']);
            $table->index(['status', 'due_at']);
        });

        Schema::create('group_blocks', function (Blueprint $table) {
            $table->id();
            $table->string('kind', 16);
            $table->unsignedBigInteger('subject_id');
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('blocked_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->unique(['kind', 'subject_id', 'user_id']);
        });

        // Збір коштів є в сім’ї та спільноти — тепер і в клану.
        Schema::table('clans', function (Blueprint $table) {
            $table->string('donation_jar', 200)->nullable();
            $table->string('donation_note', 200)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('clans', fn (Blueprint $table) => $table->dropColumn(['donation_jar', 'donation_note']));
        Schema::dropIfExists('group_blocks');
        Schema::dropIfExists('leadership_requests');
    }
};
