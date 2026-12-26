<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Копії налаштувань ПК-програми: по одній на комп’ютер, тож два ПК не переписують одне одного. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pc_copies', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->uuid('device');
            $table->string('platform', 10);
            $table->unsignedSmallInteger('format');
            $table->mediumText('data');
            $table->timestamps();
            $table->unique(['user_id', 'device']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pc_copies');
    }
};
