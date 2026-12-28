<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('games', function (Blueprint $table) {
            // Дубль лишається в базі (приховано) і веде на головну картку.
            $table->foreignId('merged_into_id')->nullable()->constrained('games')->nullOnDelete();
            $table->timestamp('filled_at')->nullable()->index();
        });

        // Середній онлайн за день — не останній замір, який припадав на північ.
        Schema::table('server_online_samples', function (Blueprint $table) {
            $table->unsignedInteger('peak')->nullable();
            $table->unsignedInteger('total')->default(0);
            $table->unsignedSmallInteger('checks')->default(0);
        });

        Schema::create('server_online_hours', function (Blueprint $table) {
            $table->foreignId('gta_server_id')->constrained()->cascadeOnDelete();
            $table->timestamp('hour');
            $table->unsignedInteger('peak');
            $table->primary(['gta_server_id', 'hour']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('server_online_hours');
        Schema::table('server_online_samples', fn (Blueprint $table) => $table->dropColumn(['peak', 'total', 'checks']));
        Schema::table('games', function (Blueprint $table) {
            $table->dropConstrainedForeignId('merged_into_id');
            $table->dropColumn('filled_at');
        });
    }
};
