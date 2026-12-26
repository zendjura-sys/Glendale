<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Терміновий збір сім’ї: куди їхати й хто їде. Закривається сам — за expires_at. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('family_rallies', function (Blueprint $table) {
            $table->id();
            $table->foreignId('family_id')->constrained()->cascadeOnDelete();
            $table->foreignId('member_id')->constrained('family_members')->cascadeOnDelete();
            $table->foreignId('mark_id')->nullable()->constrained('family_map_marks')->nullOnDelete();
            $table->string('place', 60);
            $table->string('note', 160)->nullable();
            $table->dateTime('expires_at');
            $table->timestamps();
            $table->index(['family_id', 'expires_at']);
        });
        Schema::create('family_rally_replies', function (Blueprint $table) {
            $table->foreignId('rally_id')->constrained('family_rallies')->cascadeOnDelete();
            $table->foreignId('member_id')->constrained('family_members')->cascadeOnDelete();
            $table->boolean('going');
            $table->timestamp('created_at')->useCurrent();
            $table->primary(['rally_id', 'member_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('family_rally_replies');
        Schema::dropIfExists('family_rallies');
    }
};
