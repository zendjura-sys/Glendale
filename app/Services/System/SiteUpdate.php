<?php

namespace App\Services\System;

use App\Models\User;
use App\Notifications\AccountNotice;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Кнопка «Оновити сайт». Сайт не запускає команд і не має на це прав: він кладе у файл одне слово,
 * а службу з правами запускає systemd (deploy/update). Власника, репозиторій і гілку записано поза сайтом.
 */
class SiteUpdate
{
    public const ACTIONS = ['update', 'rollback'];

    private function dir(): string
    {
        return (string) config('services.site_update.dir');
    }

    /**
     * @return array<string, mixed>
     */
    private function json(string $file): array
    {
        $path = $this->dir().'/'.$file;
        $data = is_file($path) ? json_decode((string) @file_get_contents($path), true) : null;

        return is_array($data) ? $data : [];
    }

    /** Чи встановлено службу на сервері. */
    public function ready(): bool
    {
        return (int) ($this->json('config.json')['owner_id'] ?? 0) > 0;
    }

    /** «власник/репозиторій», звідки оновлюється сайт. */
    public function repo(): ?string
    {
        $repo = (string) ($this->json('config.json')['repo'] ?? '');

        return preg_match('~^[\w.-]+/[\w.-]+$~', $repo) === 1 ? $repo : null;
    }

    public function isOwner(User $user): bool
    {
        return $this->ready() && $user->isAdmin() && $user->id === (int) $this->json('config.json')['owner_id'];
    }

    /** Номер версії й кодове слово, які бачать люди. */
    public function version(): string
    {
        return config('release.version').' «'.config('release.codename').'»';
    }

    /** Код і повідомлення останнього коміту, що зараз працює. */
    public function current(): ?string
    {
        $path = base_path('REVISION');

        return is_file($path) ? (trim((string) @file_get_contents($path)) ?: null) : null;
    }

    /**
     * @return array{pending: bool, running: bool, last: array<string, mixed>|null, history: list<array<string, mixed>>, log: string, step: int}
     */
    public function status(): array
    {
        $last = $this->json('status.json');
        $path = $this->dir().'/history.jsonl';
        $history = is_file($path) ? array_filter(array_map(fn (string $l) => json_decode($l, true), explode("\n", (string) @file_get_contents($path))), 'is_array') : [];

        return [
            'pending' => is_file($this->requestPath()),
            'running' => ($last['state'] ?? null) === 'running',
            'last' => $last === [] ? null : $last,
            'history' => array_values($history),
            'log' => $log = $this->log(),
            'step' => $this->step($last, $log),
        ];
    }

    /**
     * Крок поточного оновлення: 0 копія бази, 1 збірка, 2 заміна, 3 перевірка, 4 усе. Повернення версії кроків не має.
     *
     * @param  array<string, mixed>  $last
     */
    private function step(array $last, string $log): int
    {
        if (($last['state'] ?? null) === 'done') {
            return 4;
        }
        foreach ([3 => '✓ Сайт був закритий', 2 => '✓ Нову версію зібрано', 1 => '✓ Бекап:'] as $step => $mark) {
            if (str_contains($log, $mark)) {
                return $step;
            }
        }

        return 0;
    }

    /** Звістка власнику, коли оновлення чи повернення завершилося: один запуск — одне сповіщення. */
    public function announce(): void
    {
        $last = $this->json('status.json');
        $id = (string) ($last['started_at'] ?? '');
        if ($id === '' || ! in_array($last['state'] ?? null, ['done', 'failed'], true) || Cache::get('site-update.announced') === $id) {
            return;
        }
        Cache::forever('site-update.announced', $id);
        // Служба працювала й до цієї функції: про давнє не пишемо.
        $finished = strtotime((string) ($last['finished_at'] ?? ''));
        $owner = User::query()->find((int) ($this->json('config.json')['owner_id'] ?? 0));
        if ($owner === null || $finished === false || $finished < time() - 3600) {
            return;
        }
        $done = $last['state'] === 'done';
        $back = ($last['action'] ?? null) === 'rollback';
        [$title, $text] = match (true) {
            $done && $back => ['Повернуто попередню версію', 'Зараз працює '.$this->version().'.'],
            $done => ['Сайт оновлено', 'Зараз працює '.$this->version().'.'],
            $back => ['Повернути версію не вдалося', 'Сайт лишився як був. Причина — у журналі оновлення.'],
            default => ['Сайт не оновлено', 'Працює попередня версія. Причина — у журналі оновлення.'],
        };
        $owner->notify(new AccountNotice('site_update', null, $title, $text, '/admin/update'));
    }

    /** Кінець журналу без кольорових кодів термінала. */
    private function log(): string
    {
        $path = $this->dir().'/log';
        if (! is_file($path)) {
            return '';
        }
        $tail = (string) @file_get_contents($path, false, null, max(0, (int) filesize($path) - 12000));
        $clean = (string) preg_replace('/\e\[[0-9;?]*[A-Za-z]/', '', mb_scrub($tail));

        return implode("\n", array_slice(explode("\n", $clean), -120));
    }

    public function busy(): bool
    {
        $status = $this->status();

        return $status['pending'] || $status['running'];
    }

    public function request(string $action): void
    {
        abort_unless(in_array($action, self::ACTIONS, true), 422);
        File::ensureDirectoryExists(dirname($this->requestPath()));
        File::put($this->requestPath(), $action);
    }

    private function requestPath(): string
    {
        return storage_path('app/deploy/request');
    }

    /**
     * Що додасть оновлення: перші рядки комітів між робочою версією й гілкою. Null — дізнатися не вдалося.
     *
     * @return list<string>|null
     */
    public function news(): ?array
    {
        $config = $this->json('config.json');
        $sha = strtok((string) $this->current(), ' ');
        $repo = (string) ($config['repo'] ?? '');
        if (! is_string($sha) || preg_match('/^[0-9a-f]{7,40}$/', $sha) !== 1 || $repo === '') {
            return null;
        }

        return Cache::remember("site-update.news.{$sha}", now()->addMinutes(2), function () use ($sha, $repo, $config): ?array {
            try {
                $response = Http::timeout(6)->acceptJson()->get("https://api.github.com/repos/{$repo}/compare/{$sha}...".rawurlencode((string) $config['branch']));

                return $response->successful()
                    ? array_map(fn ($c) => mb_substr((string) strtok((string) data_get($c, 'commit.message'), "\n"), 0, 160), array_slice(array_reverse(array_values((array) $response->json('commits'))), 0, 30))
                    : null;
            } catch (Throwable) {
                return null;
            }
        });
    }
}
