<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('push_devices', function (Blueprint $table) {
            // Застосунок сам складає всі сповіщення в групи (чати, спільноти, ігри, решта) і малює живий відлік до події.
            $table->boolean('group_render')->default(false)->after('action_render');
        });
    }

    public function down(): void
    {
        Schema::table('push_devices', function (Blueprint $table) {
            $table->dropColumn('group_render');
        });
    }
};
