<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Ролі спільнот дають права (бітова маска, App\Services\Communities\CommunityPermissions). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('community_roles', function (Blueprint $table) {
            $table->unsignedInteger('permissions')->default(0)->after('self_assign');
        });
    }

    public function down(): void
    {
        Schema::table('community_roles', function (Blueprint $table) {
            $table->dropColumn('permissions');
        });
    }
};
