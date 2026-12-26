<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** «Сповістити, коли буде місце» на повному сервері (T32). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('server_slot_waits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('gta_server_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamp('expires_at')->index();
            $table->timestamp('created_at')->nullable();
            $table->unique(['gta_server_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('server_slot_waits');
    }
};
