<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('family_maps', function (Blueprint $table) {
            $table->id();
            $table->foreignId('family_id')->constrained()->cascadeOnDelete();
            $table->string('name', 60);
            $table->string('image_path');
            $table->unsignedSmallInteger('width');
            $table->unsignedSmallInteger('height');
            $table->foreignId('created_by')->nullable()->constrained('family_members')->nullOnDelete();
            $table->timestamps();
        });
        Schema::create('family_map_marks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('map_id')->constrained('family_maps')->cascadeOnDelete();
            $table->foreignId('member_id')->nullable()->constrained('family_members')->nullOnDelete();
            $table->string('kind', 12);
            $table->string('title', 60);
            $table->string('note', 300)->nullable();
            // Частка ширини й висоти картинки: 0…1.
            $table->decimal('x', 6, 5);
            $table->decimal('y', 6, 5);
            $table->timestamp('removed_at')->nullable();
            $table->timestamps();
        });
        Schema::create('family_map_mark_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('mark_id')->constrained('family_map_marks')->cascadeOnDelete();
            $table->foreignId('member_id')->nullable()->constrained('family_members')->nullOnDelete();
            $table->string('action', 12);
            $table->string('note', 200)->nullable();
            $table->timestamp('created_at')->nullable();
        });
        Schema::table('family_events', function (Blueprint $table) {
            $table->foreignId('map_mark_id')->nullable()->constrained('family_map_marks')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('family_events', fn (Blueprint $table) => $table->dropConstrainedForeignId('map_mark_id'));
        Schema::dropIfExists('family_map_mark_logs');
        Schema::dropIfExists('family_map_marks');
        Schema::dropIfExists('family_maps');
    }
};
