<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Які нагадування про підписку вже надіслано: одне на подію, без повторів. */
    public function up(): void
    {
        Schema::create('billing_reminders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            // plus:5, family:3, clan:9, studio:5, dev:5
            $table->string('subject', 40);
            // charge — буде списання; soon — скоро кінець; ended — закінчилося
            $table->string('stage', 10);
            $table->date('until');
            $table->timestamp('created_at')->nullable();
            $table->unique(['user_id', 'subject', 'stage', 'until']);
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('billing_reminders');
    }
};
