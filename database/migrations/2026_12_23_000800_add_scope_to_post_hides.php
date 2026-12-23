<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // «author» — разом із записом прибрати автора з «Цікавого» (як було досі), «post» — лише цей запис.
        Schema::table('post_hides', function (Blueprint $table) {
            $table->string('scope', 12)->default('author');
        });
    }

    public function down(): void
    {
        Schema::table('post_hides', function (Blueprint $table) {
            $table->dropColumn('scope');
        });
    }
};
