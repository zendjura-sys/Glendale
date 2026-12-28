<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Гість у голосовій (T118): посилання на дві години й ті, хто ним зайшов. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('voice_guest_links', function (Blueprint $table) {
            $table->id();
            $table->foreignId('voice_room_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('token', 40)->unique();
            $table->timestamp('expires_at')->index();
            $table->timestamp('closed_at')->nullable();
            $table->timestamps();
        });
        Schema::create('voice_guests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('voice_guest_link_id')->constrained()->cascadeOnDelete();
            $table->foreignId('voice_room_id')->constrained()->cascadeOnDelete();
            $table->string('name', 24);
            // Адресу не зберігаємо — лише відбиток, щоб прибраний гість не зайшов знову.
            $table->string('ip_hash', 64);
            $table->string('browser', 64);
            $table->timestamp('joined_at')->nullable();
            $table->timestamp('left_at')->nullable();
            $table->timestamp('kicked_at')->nullable();
            $table->timestamps();
            $table->index(['voice_room_id', 'left_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('voice_guests');
        Schema::dropIfExists('voice_guest_links');
    }
};
