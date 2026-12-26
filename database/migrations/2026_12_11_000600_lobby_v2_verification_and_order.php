<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * «Лобі v2»: сім’я, клан чи гільдія працюють одразу після створення, а значок верифікації — окремо,
 * за заявкою (стример, офіційна сервера, кіберкоманда, партнер, GameCon+).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('families', function (Blueprint $table) {
            $table->string('verification_kind', 24)->nullable()->after('verified_at');
        });
        Schema::table('clans', function (Blueprint $table) {
            $table->timestamp('verified_at')->nullable();
            $table->string('verification_kind', 24)->nullable();
        });
        Schema::create('community_verifications', function (Blueprint $table) {
            $table->id();
            $table->string('subject_type', 16);
            $table->unsignedBigInteger('subject_id');
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('kind', 24);
            $table->text('note')->nullable();
            $table->string('link', 500)->nullable();
            $table->string('status', 16)->default('pending');
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('review_note', 500)->nullable();
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamps();
            $table->index(['subject_type', 'subject_id', 'status']);
            $table->index(['status', 'created_at']);
        });

        // Сім’ї, що чекали перевірки, працюють одразу — перевірка тепер лише для значка.
        DB::table('families')->where('status', 'pending_verification')->update(['status' => 'active']);
    }

    public function down(): void
    {
        Schema::dropIfExists('community_verifications');
        Schema::table('clans', fn (Blueprint $table) => $table->dropColumn(['verified_at', 'verification_kind']));
        Schema::table('families', fn (Blueprint $table) => $table->dropColumn('verification_kind'));
    }
};
