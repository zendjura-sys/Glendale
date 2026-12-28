<?php

namespace Tests\Feature;

use App\Models\User;
use App\Models\UserReport;
use App\Services\Auth\TwoFactorCode;
use App\Services\System\AppBuilds;
use App\Services\System\SiteUpdate;
use App\Support\AppFiles;
use App\Support\Settings\SiteSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Inertia\Testing\AssertableInertia as Assert;
use Symfony\Component\Process\Process;
use Tests\TestCase;

/** Група 11: пошук по адмінці, «Чекає на вас» і безпечне оновлення сайту. */
class AdminUpdateSearchTest extends TestCase
{
    use RefreshDatabase;

    private string $dir;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutVite();
        $this->dir = storage_path('framework/testing/update-'.uniqid());
        File::ensureDirectoryExists($this->dir);
        config(['services.site_update.dir' => $this->dir]);
        File::delete(storage_path('app/deploy/request'));
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->dir);
        File::delete([storage_path('app/deploy/request'), storage_path('app/deploy/planned.json')]);
        parent::tearDown();
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => 'admin']);
    }

    public function test_the_owner_hears_about_a_finished_update_once(): void
    {
        $owner = $this->admin();
        $this->install($owner);
        $run = fn (array $extra) => file_put_contents($this->dir.'/status.json', json_encode(['action' => 'update', 'started_at' => now()->subMinutes(3)->toIso8601String(), 'finished_at' => now()->toIso8601String(), ...$extra]));
        $say = fn () => app(SiteUpdate::class)->announce();

        $run(['state' => 'running', 'finished_at' => null]);
        $say();
        $this->assertSame(0, $owner->notifications()->count());
        $run(['state' => 'done']);
        $say();
        $say();
        $this->assertSame(1, $owner->notifications()->count());
        $this->assertStringContainsString('Сайт оновлено', json_encode($owner->notifications()->first()->data, JSON_UNESCAPED_UNICODE));

        // Давній запуск (до появи функції) мовчить.
        $run(['state' => 'failed', 'started_at' => now()->subDays(2)->toIso8601String(), 'finished_at' => now()->subDays(2)->toIso8601String()]);
        $say();
        $this->assertSame(1, $owner->notifications()->count());
    }

    public function test_app_build_buttons_appear_only_for_versions_not_on_the_site(): void
    {
        $owner = $this->admin();
        $this->install($owner);
        Storage::fake('public');
        $run = fn (int $id, string $sha, string $repo = 'acme/site') => ['id' => $id, 'head_sha' => $sha, 'event' => 'push', 'updated_at' => '2026-12-25T10:00:00Z', 'head_repository' => ['full_name' => $repo]];
        Http::fake([
            '*/workflows/app-build.yml/*' => Http::response(['workflow_runs' => [$run(9, 'bad', 'stranger/site'), $run(1, 'aaa')]]),
            '*/workflows/pc-build.yml/*' => Http::response(['workflow_runs' => [$run(2, 'bbb'), $run(3, 'ccc')]]),
            '*/runs/1/artifacts' => Http::response(['artifacts' => [['name' => 'gamecon-1.2612.11+290', 'expired' => false]]]),
            '*/runs/2/artifacts' => Http::response(['artifacts' => [['name' => 'GameCon-Setup', 'expired' => false]]]),
            '*/runs/3/artifacts' => Http::response(['artifacts' => [['name' => 'GameCon-Linux', 'expired' => false], ['name' => 'GameCon-Mac', 'expired' => true]]]),
            '*/aaa/mobile/pubspec.yaml' => Http::response("version: 1.2612.11+290\ngamecon_version: 1.2612.11.5\n"),
            '*/bbb/pc/package.json' => Http::response('{"version": "1.2612.18"}'),
            '*/ccc/pc/package.json' => Http::response('{"version": "1.2612.17"}'),
        ]);
        $list = fn () => collect(app()->make(AppBuilds::class)->fresh())->mapWithKeys(fn (array $b) => [$b['platform'] => $b['version']])->all();
        $publish = function (array $names) {
            foreach ($names as $platform => $name) {
                Storage::disk('public')->put("downloads/{$platform}/{$name}", 'x');
            }
            app(SiteSettings::class)->put([AppFiles::SETTING => collect($names)->map(fn (string $name, string $platform) => ['path' => "downloads/{$platform}/{$name}", 'name' => $name])->all()]);
        };

        $this->assertSame(['apk' => '1.2612.11.5', 'windows' => '1.2612.18', 'linux' => '1.2612.17'], $list());
        $publish(['apk' => 'gamecon_1_2612_11_4.apk', 'windows' => 'GameCon-1.2612.18.exe']);
        $this->assertSame(['apk' => '1.2612.11.5', 'linux' => '1.2612.17'], $list());
        $publish(['apk' => 'gamecon_1_2612_11_5.apk', 'windows' => 'GameCon-1.2612.18.exe']);
        $this->actingAs(User::factory()->create())->post('/admin/update/builds/hide', ['platform' => 'linux', 'version' => '1.2612.17'])->assertForbidden();
        $this->actingAs($owner)->post('/admin/update/builds/hide', ['platform' => 'linux', 'version' => '1.2612.17'])->assertRedirect();
        $this->assertSame([], $list());
    }

    private function install(User $owner): void
    {
        file_put_contents($this->dir.'/config.json', json_encode(['owner_id' => $owner->id, 'repo' => 'acme/site', 'branch' => 'main']));
    }

    public function test_only_the_server_owner_with_a_fresh_code_can_ask_for_an_update(): void
    {
        [$owner, $other] = [$this->admin(), $this->admin()];
        $request = storage_path('app/deploy/request');
        $codes = $this->mock(TwoFactorCode::class);
        $codes->shouldReceive('valid')->andReturnUsing(fn (User $u, string $code) => $code === '123456');

        // Служби ще немає — не може ніхто.
        $this->actingAs($owner)->post('/admin/update', ['action' => 'update', 'code' => '123456'])->assertForbidden();
        $this->install($owner);
        $this->actingAs($other)->post('/admin/update', ['action' => 'update', 'code' => '123456'])->assertForbidden();
        $this->actingAs(User::factory()->create())->post('/admin/update', ['action' => 'update', 'code' => '123456'])->assertForbidden();
        $this->actingAs($owner)->post('/admin/update', ['action' => 'update', 'code' => '000000'])->assertSessionHasErrors('code');
        $this->assertFileDoesNotExist($request);
        $this->actingAs($owner)->post('/admin/update', ['action' => 'update; rm -rf /', 'code' => '123456'])->assertSessionHasErrors('action');

        $this->actingAs($owner)->post('/admin/update', ['action' => 'update', 'code' => '123456'])->assertSessionHasNoErrors();
        $this->assertSame('update', file_get_contents($request));
        $this->actingAs($owner)->post('/admin/update', ['action' => 'rollback', 'code' => '123456'])->assertSessionHasErrors('code');
        $this->assertSame('update', file_get_contents($request));
    }

    public function test_an_update_can_be_planned_for_the_night_announced_and_cancelled(): void
    {
        [$owner, $other] = [$this->admin(), $this->admin()];
        $this->install($owner);
        $this->mock(TwoFactorCode::class)->shouldReceive('valid')->andReturnUsing(fn (User $u, string $code) => $code === '123456');
        $request = storage_path('app/deploy/request');
        $update = app(SiteUpdate::class);
        $plan = fn (string $when, string $code = '123456') => $this->actingAs($owner)->post('/admin/update', ['action' => 'update', 'code' => $code, 'when' => $when]);
        $this->travelTo(now('Europe/Kyiv')->setTime(23, 30));
        $night = now('Europe/Kyiv')->addDay()->setTime(4, 0)->getTimestamp();

        // Код питаємо одразу; чужий адміністратор не планує й не скасовує.
        $plan('night', '000000')->assertSessionHasErrors('code');
        $this->actingAs($other)->post('/admin/update', ['action' => 'update', 'code' => '123456', 'when' => 'night'])->assertForbidden();
        $this->assertNull($update->plannedAt());
        $plan('night')->assertSessionHasNoErrors();
        $this->assertSame($night, $update->plannedAt());
        $this->assertFileDoesNotExist($request);
        $this->actingAs($other)->delete('/admin/update/plan')->assertForbidden();

        // Час бачать і сайт, і застосунок.
        $this->actingAs($other)->get('/admin/update')->assertInertia(fn (Assert $p) => $p->where('updateAt', $night)->where('status.planned_at', $night));
        $this->getJson('/api/v1/app/update?platform=android')->assertHeader('X-Site-Update-At', (string) $night);

        $this->getJson('/api/v1/site-update')->assertExactJson(['at' => $night]);

        // Скасували — не оновлюється.
        $this->actingAs($owner)->delete('/admin/update/plan')->assertSessionHasNoErrors();
        $this->travelTo(now('Europe/Kyiv')->addDay()->setTime(4, 0));
        $this->assertFalse($update->runPlanned());
        $this->assertFileDoesNotExist($request);
        $this->getJson('/api/v1/app/update?platform=android')->assertHeaderMissing('X-Site-Update-At');

        // Настав час — рівно один запит.
        $plan('soon');
        $this->assertFalse($update->runPlanned());
        $this->travel(17)->minutes();
        $this->assertTrue($update->runPlanned());
        $this->assertSame('update', file_get_contents($request));
        File::delete($request);
        $this->assertFalse($update->runPlanned());
        $this->assertFileDoesNotExist($request);

        // Ручне повернення версії скасовує заплановане; сервер пролежав пів дня — удень не оновлюємо.
        $plan('night');
        $this->actingAs($owner)->post('/admin/update', ['action' => 'rollback', 'code' => '123456']);
        $this->assertNull($update->plannedAt());
        File::delete($request);
        $plan('night');
        $this->travel(2)->days();
        $this->assertFalse($update->runPlanned());
        $this->assertNull($update->plannedAt());
        $this->assertFileDoesNotExist($request);
    }

    public function test_the_owner_keeps_the_button_after_changing_the_nickname(): void
    {
        $owner = $this->admin();
        $this->install($owner);
        $old = $owner->username;
        $owner->update(['username' => 'zovsim.inshyi']);
        // Старий нік зайняла інша людина — кнопки вона не отримує.
        $taker = User::factory()->create(['role' => 'admin', 'username' => $old]);
        Http::fake(['api.github.com/*' => Http::response(['commits' => []])]);

        $this->actingAs($owner->fresh())->get('/admin/update')->assertInertia(fn (Assert $p) => $p->where('owner', true)->where('nick', 'zovsim.inshyi'));
        $this->actingAs($taker)->get('/admin/update')->assertInertia(fn (Assert $p) => $p->where('owner', false));
    }

    /** Кожне оновлення з новим кодом дає +1 і нове слово; без нового коду чи з рядками від розробника — без зайвого. */
    public function test_an_update_raises_the_site_version_and_picks_a_codename(): void
    {
        [$app, $src] = [$this->dir.'/live', $this->dir.'/new'];
        $config = fn (array $rows) => preg_replace('/\$releases = \[.*?\n\];/s', '$releases = '.var_export($rows, true).';', (string) file_get_contents(config_path('release.php')));
        foreach ([$app, $src] as $dir) {
            File::ensureDirectoryExists($dir.'/config');
            File::ensureDirectoryExists($dir.'/deploy');
            file_put_contents($dir.'/config/release.php', $config(['2026-01-01' => ['Lyra', '']]));
        }
        file_put_contents($app.'/REVISION', "aaaaaaa Перша\n");
        $stamp = function (string $sha) use ($app, $src): array {
            $process = new Process(['php', base_path('deploy/update/stamp-release.php'), $src, $app, str_repeat($sha, 40)]);
            $process->mustRun();
            $release = require $src.'/config/release.php';
            // «Заміна»: нова версія стає робочою.
            File::copyDirectory($src, $app);
            file_put_contents($app.'/REVISION', str_repeat($sha, 7)." Код\n");

            return $release;
        };

        $same = $stamp('a');
        $this->assertSame(['2026-01-01'], $same['log']);
        $this->assertSame('Lyra', $same['codename']);

        $first = $stamp('b');
        $this->assertCount(2, $first['log']);
        $this->assertNotSame('Lyra', $first['codename']);
        $second = $stamp('c');
        $this->assertCount(3, $second['log']);
        $this->assertCount(3, array_unique($second['names']));
        $this->assertStringEndsWith('.0.1', $second['version']);
        $this->assertSame($second['version'], $stamp('c')['version'], 'той самий код — та сама версія');

        // Два завдання з рядками від розробника: +2 і його слово, без додаткового рядка.
        $day = now()->addDay()->format('Y-m-d');
        file_put_contents($src.'/config/release.php', $config(['2026-01-01' => ['Lyra', ''], $day => null, $day.'.2' => ['Orion', '']]));
        $third = $stamp('d');
        $this->assertCount(5, $third['log']);
        $this->assertSame('Orion', $third['codename']);
    }

    public function test_the_update_page_shows_state_history_and_log_without_terminal_codes(): void
    {
        $owner = $this->admin();
        $this->install($owner);
        $run = ['state' => 'done', 'action' => 'update', 'by' => 'console', 'started_at' => now()->toIso8601String(), 'finished_at' => now()->toIso8601String(), 'from' => 'a', 'to' => 'b'];
        file_put_contents($this->dir.'/status.json', json_encode($run));
        file_put_contents($this->dir.'/history.jsonl', json_encode($run)."\nзламаний рядок\n");
        file_put_contents($this->dir.'/log', "\e[32m✓ Бекап\e[0m\n");
        Http::fake(['api.github.com/*' => Http::response(['commits' => []])]);

        $this->actingAs($owner)->get('/admin/update')->assertInertia(fn (Assert $p) => $p->component('admin/update')
            ->has('nick')
            ->where('ready', true)->where('owner', true)->where('two_factor', false)->has('status.history', 1)
            ->where('status.log', "✓ Бекап\n")->where('status.running', false));
        $this->actingAs($this->admin())->get('/admin/update')->assertInertia(fn (Assert $p) => $p->where('owner', false));
        $this->actingAs(User::factory()->create(['role' => 'moderator']))->get('/admin/update')->assertForbidden();
    }

    /** Сама серверна команда: приймає лише два слова, не ходить за символьними посиланнями й пише стан. */
    public function test_the_server_command_accepts_only_known_requests(): void
    {
        $app = $this->dir.'/app';
        $lib = $this->dir.'/lib';
        File::ensureDirectoryExists($app.'/storage/app/deploy');
        File::ensureDirectoryExists($lib);
        file_put_contents($app.'/REVISION', "abc1234 \"Лапки\" й текст\n");
        file_put_contents($lib.'/rollback.sh', "echo повернуто\n");
        file_put_contents($this->dir.'/update.conf', "REPO=acme/site\nBRANCH=main\nAPP={$app}\nSRC={$this->dir}/src\n");
        $request = $app.'/storage/app/deploy/request';
        $run = function () use ($lib): Process {
            $process = new Process(['bash', base_path('deploy/update/gamecon-update'), '--from-site'], null, [
                'GAMECON_UPDATE_CONF' => $this->dir.'/update.conf', 'GAMECON_UPDATE_STATE' => $this->dir, 'GAMECON_UPDATE_LIB' => $lib,
            ]);
            $process->run();

            return $process;
        };

        file_put_contents($request, 'rm -rf');
        $this->assertSame(1, $run()->getExitCode());
        $this->assertFileDoesNotExist($request);
        $this->assertFileDoesNotExist($this->dir.'/status.json');

        file_put_contents($this->dir.'/elsewhere', 'rollback');
        symlink($this->dir.'/elsewhere', $request);
        touch($this->dir.'/last-site-run', time() - 300);
        $this->assertSame(1, $run()->getExitCode());
        $this->assertFileExists($this->dir.'/elsewhere');

        file_put_contents($request, 'rollback');
        touch($this->dir.'/last-site-run', time() - 300);
        $process = $run();
        $this->assertSame(0, $process->getExitCode(), $process->getErrorOutput());
        $status = json_decode((string) file_get_contents($this->dir.'/status.json'), true);
        $this->assertSame(['done', 'rollback', 'site', 'abc1234 Лапки й текст'], [$status['state'], $status['action'], $status['by'], $status['to']]);
        $this->assertStringContainsString('повернуто', (string) file_get_contents($this->dir.'/log'));

        // Друга спроба одразу — ні.
        file_put_contents($request, 'rollback');
        $run();
        $this->assertCount(1, array_filter(explode("\n", (string) file_get_contents($this->dir.'/history.jsonl'))));
    }

    public function test_search_finds_people_plugins_and_connections_and_respects_sections(): void
    {
        $admin = $this->admin();
        $person = User::factory()->create(['username' => 'olenka', 'name' => 'Олена Шукай']);
        $kinds = fn (string $q, User $as): array => array_values(array_unique(array_column((array) $this->actingAs($as)->getJson('/admin/search?q='.urlencode($q))->assertOk()->json('hits'), 'kind')));

        $this->actingAs($admin)->getJson('/admin/search?q=olenk')->assertJsonPath('hits.0.kind', 'person')->assertJsonPath('hits.0.href', '/admin/users?q=olenka');
        $this->assertContains('person', $kinds($person->email, $admin));
        $this->assertContains('plugin', $kinds('Серія днів', $admin));
        $this->assertContains('integration', $kinds('Kodik', $admin));
        $this->assertSame([], $kinds('о', $admin));

        $moderator = User::factory()->create(['role' => 'moderator', 'staff_sections' => ['families']]);
        $this->assertSame([], $kinds('olenk', $moderator));
        $this->assertSame([], $kinds('Kodik', $moderator));
        $this->actingAs($person)->getJson('/admin/search?q=olenk')->assertForbidden();
    }

    public function test_dashboard_starts_with_what_is_waiting(): void
    {
        [$bad, $by] = User::factory()->count(2)->create();
        UserReport::query()->create(['user_id' => $bad->id, 'reporter_id' => $by->id, 'reason' => 'spam', 'status' => UserReport::PENDING]);

        $this->actingAs($this->admin())->get('/admin')->assertInertia(fn (Assert $p) => $p->where('waiting.0.key', 'reports')->where('waiting.0.count', 1));
    }
}
