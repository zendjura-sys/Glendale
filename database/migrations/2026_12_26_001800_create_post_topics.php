<?php

use App\Services\Feed\Topics;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/** Хештеги записів окремою таблицею: точний збіг (#rp — не #rpg), кирилиця, і без пошуку по всьому тексту. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('post_topics', function (Blueprint $table) {
            $table->foreignId('post_id')->constrained()->cascadeOnDelete();
            $tag = $table->string('tag', 40);
            // Звичайне порівняння MySQL вважає «й» та «и» однією літерою.
            if (DB::getDriverName() !== 'sqlite') {
                $tag->charset('utf8mb4')->collation('utf8mb4_bin');
            }
            $table->primary(['post_id', 'tag']);
            $table->index(['tag', 'post_id']);
        });

        DB::table('posts')->where('body', 'like', '%#%')->select(['id', 'body'])->chunkById(500, function ($posts) {
            $rows = [];
            foreach ($posts as $post) {
                foreach (Topics::extract($post->body) as $tag) {
                    $rows[] = ['post_id' => $post->id, 'tag' => $tag];
                }
            }
            foreach (array_chunk($rows, 500) as $part) {
                DB::table('post_topics')->insertOrIgnore($part);
            }
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('post_topics');
    }
};
