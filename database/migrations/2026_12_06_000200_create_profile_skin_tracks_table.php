<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Саундтреки скінів профілю: адмін завантажує трек до скіна (config/profile_skins.php). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('profile_skin_tracks', function (Blueprint $table) {
            $table->id();
            $table->string('skin', 40)->unique();
            $table->string('path');
            $table->string('title', 120)->nullable();
            $table->foreignId('uploaded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('profile_skin_tracks');
    }
};
