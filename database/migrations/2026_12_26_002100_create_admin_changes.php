<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Ключі, паролі й токени сюди не потрапляють: App\Services\Admin\AdminChanges::record.
        Schema::create('admin_changes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('kind', 20);
            $table->string('key', 100);
            $table->text('old')->nullable();
            $table->text('new')->nullable();
            $table->foreignId('reverts_id')->nullable()->constrained('admin_changes')->nullOnDelete();
            $table->timestamp('created_at')->index();
            $table->index(['kind', 'key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('admin_changes');
    }
};
