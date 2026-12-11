<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('push_devices', function (Blueprint $table) {
            // Застосунок сам малює сповіщення з кнопками дій («Відповісти», «Піду», «Підмінити») і знає канали звуків за категоріями.
            $table->boolean('action_render')->default(false)->after('alert_render');
        });
    }

    public function down(): void
    {
        Schema::table('push_devices', function (Blueprint $table) {
            $table->dropColumn('action_render');
        });
    }
};
