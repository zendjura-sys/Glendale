<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bot_reports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('developer_app_id')->constrained('developer_apps')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('reason', 20);
            $table->string('note', 500)->nullable();
            $table->string('status', 12)->default('open');
            $table->foreignId('resolved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
            $table->index(['developer_app_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bot_reports');
    }
};
