<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Новачки сім’ї: наставник (учасник тієї ж сім’ї) і коли новачок пройшов авторанг —
 * за цим рахуємо бейдж наставника.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('family_members', function (Blueprint $table) {
            $table->foreignId('mentor_id')->nullable()->after('rank')->constrained('family_members')->nullOnDelete();
            $table->timestamp('graduated_at')->nullable()->after('onboarded_at');
        });
    }

    public function down(): void
    {
        Schema::table('family_members', function (Blueprint $table) {
            $table->dropConstrainedForeignId('mentor_id');
            $table->dropColumn('graduated_at');
        });
    }
};
