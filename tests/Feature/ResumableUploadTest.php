<?php

namespace Tests\Feature;

use App\Models\Post;
use App\Models\User;
use App\Services\Auth\ApiTokens;
use App\Services\Uploads\ResumableUploads;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/** Великий файл частинами: обрив, повтор, чужі файли, підстановка у звичайну форму. */
class ResumableUploadTest extends TestCase
{
    use RefreshDatabase;

    protected function tearDown(): void
    {
        File::deleteDirectory(storage_path('framework/testing/uploads'));
        parent::tearDown();
    }

    private function part(string $token, string $id, int $offset, string $bytes): TestResponse
    {
        return $this->call('POST', '/api/v1/site/uploads/'.$id, [], [], [], [
            'HTTP_AUTHORIZATION' => 'Bearer '.$token, 'HTTP_ACCEPT' => 'application/json', 'HTTP_UPLOAD_OFFSET' => (string) $offset, 'CONTENT_TYPE' => 'application/octet-stream',
        ], $bytes);
    }

    public function test_upload_survives_a_lost_answer_and_becomes_a_normal_file(): void
    {
        Storage::fake('public');
        $user = User::factory()->create();
        $token = app(ApiTokens::class)->issue($user, 'android');
        $bytes = UploadedFile::fake()->image('a.png', 300, 200)->getContent();
        $half = intdiv(strlen($bytes), 2);

        $id = $this->withToken($token)->postJson('/api/v1/site/uploads', ['name' => '../../зле/фото.png', 'size' => strlen($bytes)])->assertCreated()->json('id');
        $this->part($token, $id, 0, substr($bytes, 0, $half))->assertOk()->assertJsonPath('received', $half);
        // Відповідь загубилась, клієнт повторив ту саму частину — файл не псується, сервер каже справжнє місце.
        $this->part($token, $id, 0, substr($bytes, 0, $half))->assertStatus(409)->assertJsonPath('received', $half);
        $this->withToken($token)->getJson('/api/v1/site/uploads/'.$id)->assertOk()->assertJsonPath('received', $half);

        $post = ['body' => 'З фото', 'visibility' => 'public', '_upload' => ['images' => [$id]]];
        $this->withToken($token)->postJson('/api/v1/posts', $post)->assertStatus(422)->assertJsonValidationErrors('images');

        $this->part($token, $id, $half, substr($bytes, $half).'зайве')->assertOk()->assertJsonPath('received', strlen($bytes));
        $this->withToken($token)->postJson('/api/v1/posts', $post)->assertCreated();

        $file = Post::query()->sole()->attachments()->sole();
        $this->assertSame('image', $file->type);
        $this->assertSame(300, $file->width);
        $this->withToken($token)->getJson('/api/v1/site/uploads/'.$id)->assertNotFound();
    }

    public function test_foreign_and_fake_uploads_are_refused(): void
    {
        Storage::fake('public');
        [$owner, $other] = User::factory()->count(2)->create();
        $mine = app(ApiTokens::class)->issue($owner, 'android');
        $id = app(ResumableUploads::class)->start($owner, 'x.png', 10)['id'];
        $this->part($mine, $id, 0, '<?php echo')->assertOk();

        $this->withToken($mine)->postJson('/api/v1/posts', ['body' => 'код', 'visibility' => 'public', '_upload' => ['images' => [$id]]])->assertStatus(422);
        $this->assertNotNull(app(ResumableUploads::class)->received($owner, $id), 'після відмови файл лишається для повтору');
        $this->assertNull(app(ResumableUploads::class)->received($other, $id));
        $this->actingAs($other)->postJson('/posts', ['body' => 'чуже', 'visibility' => 'public', '_upload' => ['images' => [$id]]])->assertStatus(422);
        $this->assertNull(app(ResumableUploads::class)->received($owner, '../'.$owner->id.'/'.$id));
        $this->postJson('/uploads', ['name' => 'x', 'size' => 5_000_000_000])->assertStatus(422);
    }

    public function test_forgotten_parts_are_pruned(): void
    {
        $user = User::factory()->create();
        $uploads = app(ResumableUploads::class);
        $old = $uploads->start($user, 'old.mp4', 10)['id'];
        $new = $uploads->start($user, 'new.mp4', 10)['id'];
        foreach (['part', 'json'] as $ext) {
            touch(storage_path("framework/testing/uploads/{$user->id}/{$old}.{$ext}"), now()->subDays(2)->getTimestamp());
        }
        $this->assertSame(2, $uploads->prune());
        $this->assertNull($uploads->received($user, $old));
        $this->assertSame(0, $uploads->received($user, $new));
    }
}
