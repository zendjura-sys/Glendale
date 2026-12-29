<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('developer_apps', function (Blueprint $table) {
            // Тестова група бота: закрита спільнота розробника, бот там уже встановлений.
            $table->unsignedBigInteger('sandbox_community_id')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('developer_apps', function (Blueprint $table) {
            $table->dropColumn('sandbox_community_id');
        });
    }
};
