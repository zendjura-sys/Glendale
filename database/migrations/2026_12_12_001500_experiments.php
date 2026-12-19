<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** A/B-тести в адмінці: варіанти пресета, тексту чи онбордингу для нових людей і хто кого отримав. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('experiments', function (Blueprint $table) {
            $table->id();
            $table->string('slot', 40)->index();
            $table->string('name', 120);
            $table->string('status', 12)->default('draft'); // draft | running | finished
            $table->json('variants');
            $table->string('winner', 40)->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('ended_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('experiment_assignments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('experiment_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('variant', 40);
            $table->timestamp('created_at')->useCurrent();
            $table->unique(['experiment_id', 'user_id']);
            $table->index(['experiment_id', 'variant']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('experiment_assignments');
        Schema::dropIfExists('experiments');
    }
};
