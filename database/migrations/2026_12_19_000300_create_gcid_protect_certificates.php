<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('gcid_protect_certificates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('developer_app_id')->nullable()->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('serial', 32)->unique();
            $table->string('level', 16);
            $table->string('subject', 120);
            $table->string('fingerprint', 64)->index();
            $table->unsignedSmallInteger('key_bits');
            $table->text('certificate');
            $table->timestamp('not_before');
            $table->timestamp('not_after');
            $table->timestamp('revoked_at')->nullable();
            $table->string('revoke_reason', 200)->nullable();
            $table->foreignId('revoked_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
            $table->index(['developer_app_id', 'revoked_at']);
        });
        Schema::table('developer_apps', function (Blueprint $table) {
            $table->boolean('protect_seal_webhooks')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('developer_apps', fn (Blueprint $table) => $table->dropColumn('protect_seal_webhooks'));
        Schema::dropIfExists('gcid_protect_certificates');
    }
};
