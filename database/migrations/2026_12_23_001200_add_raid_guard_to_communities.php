<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Захист спільноти від нальоту: доки діє raid_until, нові люди лише подають заявку й не пишуть. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('communities', function (Blueprint $table) {
            $table->timestamp('raid_since')->nullable();
            $table->timestamp('raid_until')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('communities', fn (Blueprint $table) => $table->dropColumn(['raid_since', 'raid_until']));
    }
};
