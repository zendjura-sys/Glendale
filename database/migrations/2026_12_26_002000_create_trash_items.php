<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Лише те, що людина видалила сама: прибране модератором чи до появи кошика сюди не потрапляє.
        Schema::create('trash_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 10);
            $table->unsignedBigInteger('item_id');
            $table->timestamp('created_at')->index();
            $table->unique(['kind', 'item_id']);
            $table->index(['user_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('trash_items');
    }
};
