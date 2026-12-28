<?php

namespace App\Services\Admin;

use App\Models\AdminChange;
use App\Models\User;
use App\Support\Maintenance;
use App\Support\Modules\ModuleManager;
use App\Support\Plugins\Plugins;
use App\Support\Settings\SiteSettings;
use Closure;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use InvalidArgumentException;

/**
 * Журнал змін адмінки: «було → стало» й «Повернути» (T124). Повернення — теж зміна й теж у журналі.
 * Пише лише налаштування сайту, модулі, техроботи, плагіни та їхній відсоток; ключі, паролі й токени —
 * ніколи, навіть якщо хтось передасть їх сюди помилково.
 */
class AdminChanges
{
    public const SETTING = 'setting';

    public const MODULE = 'module';

    public const MAINTENANCE = 'maintenance';

    public const PLUGIN = 'plugin';

    public const ROLLOUT = 'rollout';

    /** Поля сторінки «Налаштування»: лише їх показує й повертає журнал. */
    public const SETTINGS = [
        'site_name' => 'Назва сайту', 'tagline' => 'Слоган', 'seo_description' => 'Опис', 'analytics_ga_id' => 'Google Analytics 4',
        'seo_same_as' => 'Офіційні сторінки в соцмережах', 'play_store_enabled' => 'Кнопка Google Play', 'play_store_url' => 'Адреса в Google Play',
        'play_store_badge' => 'Напис на кнопці Google Play', 'registration_open' => 'Відкрита реєстрація', 'email_verification' => 'Підтвердження пошти',
        'max_post_length' => 'Довжина запису', 'max_attachments' => 'Фото в записі', 'max_upload_mb' => 'Розмір файлу, МБ',
        'max_message_file_mb' => 'Файли в повідомленнях, МБ', 'music_max_track_mb' => 'Аудіотреки, МБ', 'maintenance_message' => 'Текст оголошення',
        'legal_operator' => 'Продавець', 'legal_email' => 'Пошта для звернень', 'legal_address' => 'Адреса', 'legal_country' => 'Країна (право якої застосовується)',
        'legal_updated' => 'Дата редакції документів', 'legal_tax_id' => 'РНОКПП (ІПН)', 'legal_registry' => 'Запис в ЄДР', 'legal_phone' => 'Телефон', 'legal_tax_status' => 'Податковий статус',
    ];

    public function __construct(private readonly SiteSettings $settings, private readonly ModuleManager $modules, private readonly Plugins $plugins) {}

    /**
     * Виконує зміну й пише в журнал те, що справді змінилося.
     *
     * @param  list<string>  $keys
     */
    public function track(User $by, string $kind, array $keys, Closure $change): void
    {
        $before = $this->currents($kind, $keys);
        $change();
        $this->write($by, $kind, $before, null);
    }

    /** @return LengthAwarePaginator<int, array{id: int, kind: string, title: string, by: string|null, at: string, old: mixed, new: mixed, current: mixed, stale: bool, can_revert: bool, is_revert: bool, reverted: bool}> */
    public function page(?string $kind): LengthAwarePaginator
    {
        $page = AdminChange::query()->with('user')->when($kind, fn ($q) => $q->where('kind', $kind))->latest('id')->paginate(40)->withQueryString();
        $reverted = AdminChange::query()->whereIn('reverts_id', $page->pluck('id'))->pluck('reverts_id')->flip();

        return $page->through(function (AdminChange $change) use ($reverted): array {
            $known = $this->known($change);
            $current = $known ? $this->current($change->kind, $change->key) : null;

            return [
                'id' => $change->id,
                'kind' => $change->kind,
                'title' => $this->title($change),
                'by' => $change->user?->name,
                'at' => $change->created_at->toIso8601String(),
                'old' => $change->old,
                'new' => $change->new,
                'current' => $current,
                // Відтоді змінювали ще раз: повернення зітре й ту, пізнішу зміну.
                'stale' => $known && ! self::same($current, $change->new),
                'can_revert' => $known && ! self::same($current, $change->old),
                'is_revert' => $change->reverts_id !== null,
                'reverted' => $reverted->has($change->id),
            ];
        });
    }

    /** @param bool $force Людина бачила попередження, що відтоді значення змінилося. */
    public function revert(User $by, AdminChange $change, bool $force): void
    {
        abort_unless($this->known($change), 422, 'Цього налаштування вже немає.');
        $before = $this->currents($change->kind, [$change->key]);
        $current = $before[$change->key];
        abort_if(self::same($current, $change->old), 422, 'Так уже й налаштовано.');
        abort_if(! self::same($current, $change->new) && ! $force, 409, 'Відтоді значення змінили ще раз. Оновіть сторінку й перевірте.');

        try {
            $this->apply($change->kind, $change->key, $change->old);
        } catch (InvalidArgumentException) {
            abort(422, 'Цей розділ не можна перемкнути.');
        }
        $this->write($by, $change->kind, $before, $change->id);
    }

    /** @param array<string, mixed> $before */
    private function write(User $by, string $kind, array $before, ?int $reverts): void
    {
        $after = $this->currents($kind, array_keys($before));
        DB::transaction(function () use ($by, $kind, $before, $after, $reverts): void {
            foreach ($before as $key => $old) {
                if (self::same($old, $after[$key]) || in_array($key, SiteSettings::SECRETS, true)) {
                    continue;
                }
                AdminChange::query()->create(['user_id' => $by->id, 'kind' => $kind, 'key' => $key, 'old' => $old, 'new' => $after[$key], 'reverts_id' => $reverts, 'created_at' => now()]);
                Log::info('admin: change', ['by' => $by->id, 'kind' => $kind, 'key' => $key, 'reverts' => $reverts]);
            }
        });
    }

    /**
     * @param  list<string>  $keys
     * @return array<string, mixed>
     */
    private function currents(string $kind, array $keys): array
    {
        $out = [];
        foreach ($keys as $key) {
            $out[$key] = $this->current($kind, $key);
        }

        return $out;
    }

    private function current(string $kind, string $key): mixed
    {
        return match ($kind) {
            self::MODULE => $this->modules->enabledForSite($key),
            self::MAINTENANCE => Maintenance::all()[$key] ?? null,
            self::PLUGIN => $this->plugins->onForSite($key),
            self::ROLLOUT => $this->plugins->rollout($key),
            default => isset(self::SETTINGS[$key]) ? $this->settings->get($key) : null,
        };
    }

    private function apply(string $kind, string $key, mixed $value): void
    {
        match ($kind) {
            self::MODULE => $this->modules->set($key, (bool) $value),
            self::MAINTENANCE => Maintenance::set($key, is_string($value) ? $value : null),
            self::PLUGIN => $this->plugins->set($key, (bool) $value),
            self::ROLLOUT => $this->plugins->setRollout($key, (int) $value),
            default => $this->settings->put([$key => $value]),
        };
    }

    /** Чи є ще що повертати: плагін могли прибрати з коду, а секрет сюди не потрапляє взагалі. */
    private function known(AdminChange $change): bool
    {
        return match ($change->kind) {
            self::MODULE, self::MAINTENANCE => $this->modules->exists($change->key),
            self::PLUGIN, self::ROLLOUT => $this->plugins->name($change->key) !== null,
            self::SETTING => isset(self::SETTINGS[$change->key]) && ! in_array($change->key, SiteSettings::SECRETS, true),
            default => false,
        };
    }

    private function title(AdminChange $change): string
    {
        return match ($change->kind) {
            self::MODULE, self::MAINTENANCE => $this->modules->all()->firstWhere('key', $change->key)['name'] ?? $change->key,
            self::PLUGIN, self::ROLLOUT => $this->plugins->name($change->key) ?? $change->key,
            default => self::SETTINGS[$change->key] ?? $change->key,
        };
    }

    /** Форма надсилає «20», а в базі 20; порожній рядок і «нема значення» — те саме. */
    private static function same(mixed $a, mixed $b): bool
    {
        return is_array($a) || is_array($b) ? $a == $b : (string) $a === (string) $b;
    }
}
