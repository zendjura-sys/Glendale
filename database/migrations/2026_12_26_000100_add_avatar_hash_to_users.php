<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Відбиток аватара (dHash, 64 біти) — щоб упізнати чужу картинку в незнайомця. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            // null — ще не пораховано; «-» — картинку не прочитати.
            $table->string('avatar_hash', 16)->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropIndex(['avatar_hash']);
            $table->dropColumn('avatar_hash');
        });
    }
};
