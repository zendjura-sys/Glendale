<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Попередні версії опублікованого запису: бачать лише автор і модератори. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('post_edits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('post_id')->constrained()->cascadeOnDelete();
            $table->text('body')->nullable();
            $table->timestamp('written_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('post_edits');
    }
};
