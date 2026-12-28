<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Видалення акаунта із 14 днями на роздуми; облік оплат лишається без особистих даних (вимога закону). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('delete_at')->nullable()->index();
            $table->boolean('delete_messages')->default(false);
        });
        Schema::create('payment_archive', function (Blueprint $table) {
            $table->id();
            $table->string('source', 24);
            $table->unsignedBigInteger('source_id');
            $table->unsignedBigInteger('former_user_id')->index();
            $table->string('product', 60)->nullable();
            $table->integer('amount');
            $table->string('method', 30)->nullable();
            $table->string('reference', 120)->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamp('created_at')->nullable();
            $table->unique(['source', 'source_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_archive');
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn(['delete_at', 'delete_messages']));
    }
};
