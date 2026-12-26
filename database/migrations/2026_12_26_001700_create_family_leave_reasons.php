<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Чому йдуть із сім’ї — лише лічильники за місяць. Рядка про окрему людину чи день немає навмисно:
 * поруч із журналом сім’ї він показав би, хто що відповів.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('family_leave_reasons', function (Blueprint $table) {
            $table->id();
            $table->foreignId('family_id')->constrained()->cascadeOnDelete();
            $table->date('month');
            $table->string('reason', 16);
            $table->unsignedInteger('count')->default(0);
            $table->unsignedInteger('shown')->default(0);
            $table->unique(['family_id', 'month', 'reason']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('family_leave_reasons');
    }
};
