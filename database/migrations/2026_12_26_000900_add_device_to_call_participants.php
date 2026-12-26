<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('call_participants', function (Blueprint $table) {
            // Звідки людина зараз у дзвінку й мітка саме цього підключення.
            $table->string('device', 12)->nullable();
            $table->string('link', 16)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('call_participants', fn (Blueprint $table) => $table->dropColumn(['device', 'link']));
    }
};
