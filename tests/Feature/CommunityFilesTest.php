<?php

namespace Tests\Feature;

use App\Models\Community;
use App\Models\CommunityFile;
use App\Models\CommunityLog;
use App\Models\User;
use App\Services\Account\AccountDeletion;
use App\Services\Communities\CommunityPermissions;
use App\Services\CommunityService;
use App\Services\Moderation\ReportSubjects;
use App\Support\Plugins\Plugins;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\TestCase;

/** T151: файлообмінник спільноти — хто додає, хто завантажує і як забирають доступ. */
class CommunityFilesTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private User $member;

    private Community $community;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(CommunityFile::DISK);
        $this->owner = User::factory()->create();
        $this->member = User::factory()->create(['username' => 'modder']);
        $this->community = app(CommunityService::class)->create($this->owner, [
            'name' => 'Моди', 'type' => Community::TYPE_GROUP, 'privacy' => Community::PRIVACY_OPEN, 'wall' => Community::WALL_OPEN, 'category' => 'games',
        ]);
        app(CommunityService::class)->join($this->community, $this->member);
    }

    private function base(): string
    {
        return "/c/{$this->community->slug}/files";
    }

    /** @param array<string, mixed> $data */
    private function open(array $data = []): void
    {
        $this->actingAs($this->owner)->put($this->base().'/settings', ['on' => true, 'upload' => 'members', 'view' => 'members', ...$data])->assertSessionHasNoErrors();
        $this->community->refresh();
        app(CommunityPermissions::class)->forget();
    }

    private function add(User $by, string $name = 'ліхтар.zip'): CommunityFile
    {
        $this->actingAs($by)->post($this->base(), ['title' => 'Ліхтар', 'version' => '1.0', 'file' => UploadedFile::fake()->create($name, 20)])->assertSessionHasNoErrors();

        return CommunityFile::query()->latest('id')->firstOrFail();
    }

    public function test_section_is_closed_until_leader_opens_it(): void
    {
        $this->actingAs($this->member)->get($this->base())->assertForbidden();
        $this->actingAs($this->member)->put($this->base().'/settings', ['on' => true, 'upload' => 'members', 'view' => 'everyone'])->assertForbidden();
        $this->actingAs($this->owner)->get($this->base())->assertInertia(fn (Assert $p) => $p->component('communities/files')->where('access.on', false)->where('can.manage', true));

        $this->open();
        $this->actingAs($this->member)->get($this->base())->assertInertia(fn (Assert $p) => $p->where('access', null)->where('can', ['manage' => false, 'upload' => true]));
        $this->actingAs(User::factory()->create())->get($this->base())->assertForbidden();
        $this->assertTrue(CommunityLog::query()->where('action', 'file.settings')->exists());
    }

    public function test_member_shares_file_and_others_download_it(): void
    {
        $this->open();
        $file = $this->add($this->member);
        $this->assertSame('ліхтар.zip', $file->name);
        Storage::disk(CommunityFile::DISK)->assertExists($file->path);
        $this->assertStringNotContainsString('ліхтар', $file->path);

        $before = $file->updated_at;
        $this->travel(5)->minutes();
        $this->actingAs($this->owner)->get($this->base()."/{$file->id}/download")->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff')->assertHeader('Content-Type', 'application/octet-stream');
        $this->assertSame(1, $file->fresh()->downloads);
        $this->assertTrue($before->equalTo($file->fresh()->updated_at)); // завантаження не робить файл «новим»

        // Нова версія на тому самому місці: старий файл зникає, лічильник лишається.
        $old = $file->path;
        $this->actingAs($this->member)->post($this->base()."/{$file->id}", ['title' => 'Ліхтар 2', 'version' => '2.0', 'file' => UploadedFile::fake()->create('new.zip', 30)])->assertSessionHasNoErrors();
        $file->refresh();
        $this->assertSame(['Ліхтар 2', '2.0', 'new.zip', 1], [$file->title, $file->version, $file->name, $file->downloads]);
        Storage::disk(CommunityFile::DISK)->assertMissing($old);
        Storage::disk(CommunityFile::DISK)->assertExists($file->path);

        $this->actingAs($this->owner)->get($this->base().'?q=Ліхтар')->assertInertia(fn (Assert $p) => $p->has('files', 1)->where('files.0.author.username', 'modder'));
        $this->actingAs($this->owner)->get($this->base().'?q=%25')->assertInertia(fn (Assert $p) => $p->has('files', 0));
    }

    public function test_outsiders_download_only_when_open_for_everyone(): void
    {
        $this->open();
        $file = $this->add($this->member);
        $stranger = User::factory()->create();
        $this->actingAs($stranger)->get($this->base()."/{$file->id}/download")->assertForbidden();
        $this->open(['view' => 'everyone']);
        $this->actingAs($stranger)->get($this->base()."/{$file->id}/download")->assertOk();
        $this->actingAs($stranger)->post($this->base(), ['title' => 'Чужий', 'file' => UploadedFile::fake()->create('a.zip', 1)])->assertForbidden();
        $this->actingAs($stranger)->delete($this->base()."/{$file->id}")->assertForbidden();

        // Закрита спільнота не показує файли чужим навіть з «усім».
        $this->community->update(['privacy' => Community::PRIVACY_CLOSED]);
        $this->actingAs($stranger)->get($this->base()."/{$file->id}/download")->assertForbidden();
        // І з чужої спільноти файл не відкрити.
        $mine = app(CommunityService::class)->create($stranger, ['name' => 'Інша', 'type' => 'group', 'privacy' => 'open', 'wall' => 'open', 'category' => 'games']);
        $this->actingAs($stranger)->get("/c/{$mine->slug}/files/{$file->id}/download")->assertNotFound();
        $this->actingAs($stranger)->delete("/c/{$mine->slug}/files/{$file->id}")->assertNotFound();
    }

    public function test_leader_closes_file_and_revokes_person(): void
    {
        $this->open();
        $file = $this->add($this->member);
        $reader = User::factory()->create();
        app(CommunityService::class)->join($this->community, $reader);

        $this->actingAs($this->member)->put($this->base()."/{$file->id}/access", ['closed' => true])->assertForbidden();
        $this->actingAs($this->owner)->put($this->base()."/{$file->id}/access", ['closed' => true])->assertRedirect();
        $this->actingAs($reader)->get($this->base()."/{$file->id}/download")->assertForbidden();
        $this->actingAs($reader)->get($this->base())->assertInertia(fn (Assert $p) => $p->has('files', 0));
        $this->actingAs($this->member)->get($this->base())->assertInertia(fn (Assert $p) => $p->where('files.0.is_closed', true)->where('files.0.can_download', false));
        $this->actingAs($this->owner)->put($this->base()."/{$file->id}/access", ['closed' => false]);
        $this->actingAs($reader)->get($this->base()."/{$file->id}/download")->assertOk();

        // Забрали доступ в людини: не бачить, не завантажує, не додає.
        $this->actingAs($this->owner)->put($this->base().'/person', ['username' => '@modder', 'blocked' => true])->assertSessionHasNoErrors();
        $this->actingAs($this->member)->get($this->base())->assertForbidden();
        $this->actingAs($this->member)->get($this->base()."/{$file->id}/download")->assertForbidden();
        $this->actingAs($this->member)->post($this->base(), ['title' => 'Ще', 'file' => UploadedFile::fake()->create('b.zip', 1)])->assertForbidden();
        $this->actingAs($this->owner)->get($this->base())->assertInertia(fn (Assert $p) => $p->where('access.blocked.0.username', 'modder'));
        $this->actingAs($this->owner)->put($this->base().'/person', ['username' => 'modder', 'blocked' => false]);
        $this->actingAs($this->member)->get($this->base())->assertOk();

        $this->actingAs($this->owner)->put($this->base().'/person', ['username' => 'nobody-here', 'blocked' => true])->assertSessionHasErrors('username');
        $this->actingAs($this->owner)->put($this->base().'/person', ['username' => $this->owner->username, 'blocked' => true])->assertSessionHasErrors('username');

        // Розділ вимкнули — доступ зник у всіх, крім керівників; файли на місці.
        $this->open(['on' => false]);
        $this->actingAs($reader)->get($this->base()."/{$file->id}/download")->assertForbidden();
        $this->actingAs($this->owner)->get($this->base()."/{$file->id}/download")->assertOk();
        $this->assertModelExists($file);
    }

    public function test_only_leaders_upload_when_so_chosen_and_programs_are_refused(): void
    {
        $this->open(['upload' => 'managers']);
        $this->actingAs($this->member)->post($this->base(), ['title' => 'Мод', 'file' => UploadedFile::fake()->create('a.zip', 1)])->assertForbidden();
        foreach (['virus.exe', 'app.apk', 'page.html', 'shell.php', 'archive.zip.exe', 'noext'] as $name) {
            $this->actingAs($this->owner)->post($this->base(), ['title' => 'Мод', 'file' => UploadedFile::fake()->create($name, 1)])->assertSessionHasErrors('file');
        }
        $this->actingAs($this->owner)->post($this->base(), ['title' => 'Мод', 'file' => UploadedFile::fake()->create('big.zip', CommunityFile::MAX_MB * 1024 + 1)])->assertSessionHasErrors('file');
        $this->assertSame(0, CommunityFile::query()->count());

        $file = $this->add($this->owner);
        CommunityFile::query()->whereKey($file->id)->update(['size' => CommunityFile::COMMUNITY_MB * 1024 * 1024]);
        $this->actingAs($this->owner)->post($this->base(), ['title' => 'Мод', 'file' => UploadedFile::fake()->create('a.zip', 1)])->assertSessionHasErrors('file');
    }

    public function test_role_with_right_manages_files(): void
    {
        $role = DB::table('community_roles')->insertGetId(['community_id' => $this->community->id, 'name' => 'Куратор', 'permissions' => CommunityPermissions::FILES, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('community_role_user')->insert(['community_role_id' => $role, 'user_id' => $this->member->id]);
        $this->actingAs($this->member)->put($this->base().'/settings', ['on' => true, 'upload' => 'managers', 'view' => 'members'])->assertSessionHasNoErrors();
        $this->add($this->member);
        $this->assertSame(1, CommunityFile::query()->count());
    }

    public function test_file_goes_away_with_report_account_and_plugin(): void
    {
        $this->open();
        $file = $this->add($this->member);
        $this->actingAs($this->owner)->postJson('/report', ['type' => 'community_file', 'id' => $file->id, 'reason' => 'other'])->assertCreated();
        $this->assertTrue(app(ReportSubjects::class)->remove('community_file', $file->id));
        Storage::disk(CommunityFile::DISK)->assertMissing($file->path);

        $second = $this->add($this->member);
        app(AccountDeletion::class)->purge($this->member->fresh());
        $this->assertModelMissing($second);
        Storage::disk(CommunityFile::DISK)->assertMissing($second->path);

        $this->app->make(Plugins::class)->set('community_files', false);
        $this->actingAs($this->owner)->get($this->base())->assertNotFound();
    }
}
