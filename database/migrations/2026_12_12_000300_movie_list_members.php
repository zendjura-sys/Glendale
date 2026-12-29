<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Спільний список «подивитися разом»: друзі-співавтори добірки теж додають і прибирають тайтли. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('movie_list_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('movie_list_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamps();
            $table->unique(['movie_list_id', 'user_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('movie_list_members');
    }
};
