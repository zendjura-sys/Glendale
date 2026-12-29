<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tactic_boards', function (Blueprint $table) {
            // Дошка розмови: room-{id} чи call-{id}, як у RoomLive.
            $table->string('room_key', 40)->nullable()->index();
            $table->string('image_path')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tactic_boards', function (Blueprint $table) {
            $table->dropIndex(['room_key']);
            $table->dropColumn(['room_key', 'image_path']);
        });
    }
};
