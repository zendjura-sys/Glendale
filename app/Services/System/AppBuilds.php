<?php

namespace App\Services\System;

use App\Support\AppFiles;
use App\Support\Settings\SiteSettings;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Throwable;

/**
 * Готові збірки застосунків на GitHub, новіші за викладені на сайт (Адмінка → Дизайн).
 * Виклали файл або сховали версію — пропозиція зникає до наступної збірки.
 */
class AppBuilds
{
    public const PLATFORMS = ['apk', 'windows', 'macos', 'linux'];

    /** Налаштування сайту: {платформа: версія}, яку адміністратор сховав. */
    private const HIDDEN = 'app_builds_hidden';

    public function __construct(private readonly SiteUpdate $update, private readonly SiteSettings $settings) {}

    /**
     * @return list<array{platform: string, version: string, url: string, built_at: string, site: string|null}>|null null — GitHub не відповів
     */
    public function fresh(): ?array
    {
        $builds = $this->builds();
        if ($builds === null) {
            return null;
        }
        $files = AppFiles::all($this->settings);
        $hidden = (array) $this->settings->get(self::HIDDEN, []);
        $fresh = [];
        foreach ($builds as $build) {
            $file = $files[$build['platform']] ?? null;
            $site = $file === null ? null : AppFiles::version($file['name']);
            $published = match (true) {
                $file === null => false,
                $site !== null => version_compare($site, $build['version'], '>='),
                // У назві файлу немає версії — порівнюємо час: викладене після збірки вважаємо нею.
                default => $file['uploaded_at'] !== '' && Carbon::parse($file['uploaded_at'])->gte(Carbon::parse($build['built_at'])),
            };
            if (! $published && ($hidden[$build['platform']] ?? null) !== $build['version']) {
                $fresh[] = [...$build, 'site' => $site];
            }
        }

        return $fresh;
    }

    public function hide(string $platform, string $version): void
    {
        $this->settings->put([self::HIDDEN => [...(array) $this->settings->get(self::HIDDEN, []), $platform => $version]]);
    }

    /**
     * Остання вдала збірка кожної платформи. Без ключа GitHub дозволяє 60 запитів на годину, тому відповідь живе 15 хвилин.
     *
     * @return list<array{platform: string, version: string, url: string, built_at: string}>|null
     */
    private function builds(): ?array
    {
        $repo = $this->update->repo();
        if ($repo === null) {
            return [];
        }
        $known = Cache::get("app-builds.{$repo}");
        if (is_array($known)) {
            return array_values($known);
        }
        try {
            $builds = [
                ...$this->workflow($repo, 'app-build.yml', 'mobile/pubspec.yaml', '/^gamecon_version:\s*([\d.]+)/m', ['apk' => 'gamecon-']),
                ...$this->workflow($repo, 'pc-build.yml', 'pc/package.json', '/"version":\s*"([\d.]+)"/', ['windows' => 'GameCon-Setup', 'macos' => 'GameCon-Mac', 'linux' => 'GameCon-Linux']),
            ];
        } catch (Throwable) {
            return null;
        }
        Cache::put("app-builds.{$repo}", $builds, now()->addMinutes(15));

        return $builds;
    }

    /**
     * @param  array<string, string>  $artifacts  платформа => початок назви файлу збірки
     * @return list<array{platform: string, version: string, url: string, built_at: string}>
     *
     * @throws ConnectionException
     */
    private function workflow(string $repo, string $workflow, string $file, string $pattern, array $artifacts): array
    {
        $runs = (array) $this->github()->get("https://api.github.com/repos/{$repo}/actions/workflows/{$workflow}/runs", ['status' => 'success', 'per_page' => 10])->throw()->json('workflow_runs');
        $found = [];
        $versions = [];
        // Збірка для macOS і Linux є не в кожному запуску, тож дивимося кілька останніх.
        $looked = 0;
        foreach ($runs as $run) {
            // Запуск із чужої копії репозиторію нам не пропонуємо.
            if (strcasecmp((string) data_get($run, 'head_repository.full_name'), $repo) !== 0 || data_get($run, 'event') === 'pull_request') {
                continue;
            }
            if (++$looked > 3 || count($found) === count($artifacts)) {
                break;
            }
            $id = (int) data_get($run, 'id');
            $sha = (string) data_get($run, 'head_sha');
            foreach ((array) $this->github()->get("https://api.github.com/repos/{$repo}/actions/runs/{$id}/artifacts")->throw()->json('artifacts') as $artifact) {
                foreach ($artifacts as $platform => $prefix) {
                    if (isset($found[$platform]) || data_get($artifact, 'expired') === true || ! str_starts_with((string) data_get($artifact, 'name'), $prefix)) {
                        continue;
                    }
                    $versions[$sha] ??= $this->versionAt($repo, $sha, $file, $pattern);
                    $found[$platform] = ['platform' => $platform, 'version' => $versions[$sha], 'url' => "https://github.com/{$repo}/actions/runs/{$id}#artifacts", 'built_at' => (string) data_get($run, 'updated_at')];
                }
            }
        }

        return array_values($found);
    }

    /** @throws ConnectionException */
    private function versionAt(string $repo, string $sha, string $file, string $pattern): string
    {
        $text = Http::timeout(6)->get("https://raw.githubusercontent.com/{$repo}/{$sha}/{$file}")->throw()->body();

        return preg_match($pattern, $text, $m) === 1 ? $m[1] : throw new RuntimeException('У збірці немає версії.');
    }

    private function github(): PendingRequest
    {
        return Http::timeout(6)->acceptJson();
    }
}
