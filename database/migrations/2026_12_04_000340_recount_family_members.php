<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Лічильник учасників сімей міг розійтися з реальним складом (учасники, додані в обхід сервісу).
 * Перераховуємо один раз; далі його тримає в ладу модель FamilyMember.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('families')->orderBy('id')->select('id')->chunkById(500, function ($families) {
            foreach ($families as $family) {
                DB::table('families')->where('id', $family->id)->update([
                    'members_count' => DB::table('family_members')->where('family_id', $family->id)
                        ->where('status', 'active')->count(),
                ]);
            }
        });
    }

    public function down(): void
    {
        // Перерахунок нічого не ламає — відкочувати нічого.
    }
};
