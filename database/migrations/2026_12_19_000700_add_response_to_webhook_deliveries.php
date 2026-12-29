<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Журнал вебхуків: що відповів сервер розробника (уривок) і скільки тривала доставка. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('developer_webhook_deliveries', function (Blueprint $table) {
            $table->string('response_body', 1000)->nullable()->after('response_code');
            $table->unsignedInteger('duration_ms')->nullable()->after('response_body');
        });
    }

    public function down(): void
    {
        Schema::table('developer_webhook_deliveries', function (Blueprint $table) {
            $table->dropColumn(['response_body', 'duration_ms']);
        });
    }
};
