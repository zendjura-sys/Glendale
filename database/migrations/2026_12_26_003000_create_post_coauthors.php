<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Спільний пост. У запис другий автор потрапляє лише після згоди; доти — тільки запрошення. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('posts', function (Blueprint $table) {
            $table->foreignId('coauthor_id')->nullable()->constrained('users')->nullOnDelete();
        });
        Schema::create('post_coauthor_invites', function (Blueprint $table) {
            $table->id();
            $table->foreignId('post_id')->unique()->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('post_coauthor_invites');
        Schema::table('posts', fn (Blueprint $table) => $table->dropConstrainedForeignId('coauthor_id'));
    }
};
