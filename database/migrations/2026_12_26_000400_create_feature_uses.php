<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Без людей: день, що відкрили й скільки людей на сайті та в застосунку.
        Schema::create('feature_uses', function (Blueprint $table) {
            $table->date('day');
            $table->string('kind', 10);
            $table->string('key', 60);
            $table->unsignedInteger('web')->default(0);
            $table->unsignedInteger('app')->default(0);
            $table->primary(['day', 'kind', 'key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('feature_uses');
    }
};
