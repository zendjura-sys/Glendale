<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Список ігор кожного комп’ютера — окремо. Порожній номер — програма старої версії, яка себе не називала.
        Schema::table('pc_games', function (Blueprint $table) {
            $table->string('device', 36)->default('')->after('user_id');
            $table->unique(['user_id', 'device', 'launcher', 'key']);
        });
        Schema::table('pc_games', fn (Blueprint $table) => $table->dropUnique(['user_id', 'launcher', 'key']));

        Schema::create('pc_devices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('device', 36);
            $table->string('name', 60);
            $table->timestamp('synced_at');
            $table->unique(['user_id', 'device']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('pc_devices');
        // Одна гра на двох комп’ютерах знову стане одним записом.
        $keep = DB::table('pc_games')->groupBy('user_id', 'launcher', 'key')->selectRaw('min(id) as id')->pluck('id');
        DB::table('pc_games')->whereNotIn('id', $keep)->delete();
        Schema::table('pc_games', fn (Blueprint $table) => $table->unique(['user_id', 'launcher', 'key']));
        Schema::table('pc_games', function (Blueprint $table) {
            $table->dropUnique(['user_id', 'device', 'launcher', 'key']);
            $table->dropColumn('device');
        });
    }
};
