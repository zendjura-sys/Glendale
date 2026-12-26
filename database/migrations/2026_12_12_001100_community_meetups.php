<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
| Офлайн-зустрічі спільнот (група 15): LAN-вечірки й зустрічі — адреса, місткість,
| безкоштовна реєстрація з QR-квитком, відмітка на вході, фотоальбом після.
*/
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('community_events', function (Blueprint $table) {
            $table->string('kind', 12)->default('online')->after('title'); // online | meetup
            $table->string('address', 255)->nullable()->after('place');
            $table->unsignedInteger('capacity')->nullable()->after('address');
            $table->foreignId('photo_album_id')->nullable()->after('capacity')->constrained('photo_albums')->nullOnDelete();
        });

        Schema::table('community_event_rsvps', function (Blueprint $table) {
            $table->string('ticket', 12)->nullable()->unique()->after('status');
            $table->timestamp('checked_in_at')->nullable()->after('ticket');
        });
    }

    public function down(): void
    {
        Schema::table('community_event_rsvps', function (Blueprint $table) {
            $table->dropUnique(['ticket']);
            $table->dropColumn(['ticket', 'checked_in_at']);
        });
        Schema::table('community_events', function (Blueprint $table) {
            $table->dropConstrainedForeignId('photo_album_id');
            $table->dropColumn(['kind', 'address', 'capacity']);
        });
    }
};
