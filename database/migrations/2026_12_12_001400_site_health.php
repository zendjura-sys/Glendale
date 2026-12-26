<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Панель здоров'я сайту: підсумки запитів за годину, повільні й збійні запити, моменти релізів. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('health_hours', function (Blueprint $table) {
            $table->id();
            $table->dateTime('hour')->unique();
            $table->unsignedInteger('requests')->default(0);
            $table->unsignedInteger('errors')->default(0);
            $table->unsignedInteger('slow')->default(0);
            $table->unsignedBigInteger('total_ms')->default(0);
        });

        Schema::create('health_events', function (Blueprint $table) {
            $table->id();
            $table->string('kind', 8); // error | slow
            $table->string('method', 8);
            $table->string('route', 190);
            $table->unsignedSmallInteger('status');
            $table->unsignedInteger('ms');
            $table->string('release', 32)->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['kind', 'created_at']);
        });

        Schema::create('health_releases', function (Blueprint $table) {
            $table->id();
            $table->string('version', 32)->unique();
            $table->string('codename', 60)->nullable();
            $table->timestamp('seen_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('health_releases');
        Schema::dropIfExists('health_events');
        Schema::dropIfExists('health_hours');
    }
};
