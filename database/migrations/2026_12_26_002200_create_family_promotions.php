<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('family_members', function (Blueprint $table) {
            // Відколи людина в нинішньому ранзі; порожньо — від вступу.
            $table->timestamp('rank_since')->nullable();
            $table->timestamp('promotion_later_until')->nullable();
            $table->timestamp('promotion_noticed_at')->nullable();
        });

        Schema::create('family_rank_exams', function (Blueprint $table) {
            $table->id();
            $table->foreignId('member_id')->constrained('family_members')->cascadeOnDelete();
            $table->unsignedTinyInteger('rank');
            // Знімок запитань: лідер може змінити екзамен, поки людина відповідає.
            $table->text('questions');
            $table->unsignedTinyInteger('pass');
            $table->unsignedTinyInteger('score')->nullable();
            $table->boolean('passed')->default(false);
            $table->timestamp('created_at');
            $table->timestamp('finished_at')->nullable();
            $table->index(['member_id', 'rank', 'id']);
        });

        // Хто вже отримував ранг — рахуємо від останньої зміни в журналі.
        DB::table('family_audit_logs')->whereIn('action', ['RANK_UPDATE', 'NEWBIE_PROMOTE'])->whereNotNull('target_member_id')
            ->selectRaw('target_member_id, max(created_at) as at')->groupBy('target_member_id')->orderBy('target_member_id')
            ->each(fn ($row) => DB::table('family_members')->where('id', $row->target_member_id)->update(['rank_since' => $row->at]));
    }

    public function down(): void
    {
        Schema::dropIfExists('family_rank_exams');
        Schema::table('family_members', fn (Blueprint $table) => $table->dropColumn(['rank_since', 'promotion_later_until', 'promotion_noticed_at']));
    }
};
