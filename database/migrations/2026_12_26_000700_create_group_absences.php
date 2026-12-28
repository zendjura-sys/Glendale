<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** «Мене не буде з … до …» у сім’ї та клані; скільки днів дозволено — вирішує лідер. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('group_absences', function (Blueprint $table) {
            $table->id();
            $table->string('group_kind', 12);
            $table->unsignedBigInteger('group_id');
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->date('starts_on');
            $table->date('ends_on');
            $table->string('reason', 200)->nullable();
            $table->timestamp('returned_at')->nullable();
            $table->timestamps();

            $table->index(['group_kind', 'group_id', 'returned_at']);
            $table->index(['returned_at', 'ends_on']);
        });
        foreach (['families', 'clans'] as $name) {
            Schema::table($name, fn (Blueprint $table) => $table->unsignedTinyInteger('absence_days')->default(30));
        }
    }

    public function down(): void
    {
        foreach (['families', 'clans'] as $name) {
            Schema::table($name, fn (Blueprint $table) => $table->dropColumn('absence_days'));
        }
        Schema::dropIfExists('group_absences');
    }
};
