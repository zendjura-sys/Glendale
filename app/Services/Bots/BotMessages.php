<?php

namespace App\Services\Bots;

use App\Models\DeveloperApp;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Повідомлення бота у форматі Discord: content, embeds (картки) і components (рядки кнопок і списки).
 * Усе, що приходить від бота, обрізаємо до лімітів Discord і зберігаємо в meta повідомлення.
 */
class BotMessages
{
    public const CONTENT_MAX = 2000;

    public const BUTTON_STYLES = [1 => 'primary', 2 => 'secondary', 3 => 'success', 4 => 'danger', 5 => 'link'];

    /**
     * @param  array<string, mixed>  $payload
     * @param  array<string, mixed>  $extra  додаткові поля meta (interaction, loading)
     * @return array{body: ?string, meta: array<string, mixed>}
     */
    public function build(DeveloperApp $app, array $payload, int $permissions, array $extra = []): array
    {
        $content = is_string($payload['content'] ?? null) ? trim($payload['content']) : '';
        if (mb_strlen($content) > self::CONTENT_MAX) {
            throw ValidationException::withMessages(['content' => 'Текст повідомлення — до 2000 символів.']);
        }
        if (! BotPermissions::has($permissions, BotPermissions::MENTION_EVERYONE)) {
            $content = preg_replace('/@(all|everyone|here)\b/u', '@​$1', $content) ?? $content;
        }
        $rich = BotPermissions::has($permissions, BotPermissions::EMBED_LINKS);
        $embeds = $rich ? $this->embeds($payload['embeds'] ?? []) : [];
        $components = $rich ? $this->components($payload['components'] ?? []) : [];
        if ($content === '' && $embeds === [] && $components === [] && ! ($extra['loading'] ?? false)) {
            throw ValidationException::withMessages(['content' => 'Порожнє повідомлення: потрібен content, embeds чи components.']);
        }

        return [
            'body' => $content === '' ? null : $content,
            'meta' => array_filter([
                'bot' => self::author($app),
                'embeds' => $embeds ?: null,
                'components' => $components ?: null,
                ...$extra,
            ], fn ($value) => $value !== null),
        ];
    }

    /**
     * Підпис автора повідомлення: ім’я й аватар бота.
     *
     * @return array{name: string, app_id: int, avatar: ?string}
     */
    public static function author(DeveloperApp $app): array
    {
        return ['name' => $app->botName(), 'app_id' => $app->id, 'avatar' => $app->bot_avatar_url];
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function embeds(mixed $raw): array
    {
        if (! is_array($raw)) {
            return [];
        }
        $out = [];
        foreach (array_slice(array_values($raw), 0, 10) as $embed) {
            if (! is_array($embed)) {
                continue;
            }
            $fields = [];
            foreach (array_slice(array_values(is_array($embed['fields'] ?? null) ? $embed['fields'] : []), 0, 25) as $field) {
                if (is_array($field) && filled($field['name'] ?? null) && filled($field['value'] ?? null)) {
                    $fields[] = ['name' => $this->text($field['name'], 256), 'value' => $this->text($field['value'], 1024), 'inline' => (bool) ($field['inline'] ?? false)];
                }
            }
            $item = array_filter([
                'title' => $this->text($embed['title'] ?? null, 256),
                'description' => $this->text($embed['description'] ?? null, 4096),
                'url' => $this->url($embed['url'] ?? null),
                'color' => is_int($embed['color'] ?? null) ? max(0, min(0xFFFFFF, $embed['color'])) : null,
                'author' => is_array($embed['author'] ?? null) && filled($embed['author']['name'] ?? null)
                    ? array_filter(['name' => $this->text($embed['author']['name'], 256), 'url' => $this->url($embed['author']['url'] ?? null), 'icon_url' => $this->url($embed['author']['icon_url'] ?? null)])
                    : null,
                'fields' => $fields ?: null,
                'image' => $this->media($embed['image'] ?? null),
                'thumbnail' => $this->media($embed['thumbnail'] ?? null),
                'footer' => is_array($embed['footer'] ?? null) && filled($embed['footer']['text'] ?? null)
                    ? array_filter(['text' => $this->text($embed['footer']['text'], 2048), 'icon_url' => $this->url($embed['footer']['icon_url'] ?? null)])
                    : null,
                'timestamp' => is_string($embed['timestamp'] ?? null) && strtotime($embed['timestamp']) !== false ? date(DATE_ATOM, (int) strtotime($embed['timestamp'])) : null,
            ], fn ($value) => $value !== null && $value !== '');
            if ($item !== [] && array_diff(array_keys($item), ['color']) !== []) {
                $out[] = $item;
            }
        }

        return $out;
    }

    /**
     * Рядки компонентів (type 1) з кнопками (type 2, до 5) або одним списком (type 3). До 5 рядків.
     *
     * @return list<array{type: int, components: list<array<string, mixed>>}>
     */
    public function components(mixed $raw): array
    {
        if (! is_array($raw)) {
            return [];
        }
        $rows = [];
        $ids = [];
        foreach (array_slice(array_values($raw), 0, 5) as $row) {
            if (! is_array($row) || (int) ($row['type'] ?? 0) !== 1 || ! is_array($row['components'] ?? null)) {
                continue;
            }
            $items = [];
            foreach (array_values($row['components']) as $component) {
                if (! is_array($component)) {
                    continue;
                }
                $type = (int) ($component['type'] ?? 0);
                if ($type === 2 && count($items) < 5 && ($items[0]['type'] ?? 2) === 2) {
                    $button = $this->button($component);
                    if ($button !== null && (! isset($button['custom_id']) || ! isset($ids[$button['custom_id']]))) {
                        if (isset($button['custom_id'])) {
                            $ids[$button['custom_id']] = true;
                        }
                        $items[] = $button;
                    }
                } elseif ($type === 3 && $items === []) {
                    $select = $this->select($component);
                    if ($select !== null) {
                        $items[] = $select;
                        break;
                    }
                }
            }
            if ($items !== []) {
                $rows[] = ['type' => 1, 'components' => $items];
            }
        }

        return $rows;
    }

    /**
     * @param  array<string, mixed>  $raw
     * @return array<string, mixed>|null
     */
    private function button(array $raw): ?array
    {
        $style = (int) ($raw['style'] ?? 1);
        if (! isset(self::BUTTON_STYLES[$style])) {
            $style = 1;
        }
        $label = $this->text($raw['label'] ?? null, 80);
        $emoji = is_array($raw['emoji'] ?? null) ? $this->text($raw['emoji']['name'] ?? null, 32) : null;
        if ($label === null && $emoji === null) {
            return null;
        }
        $button = ['type' => 2, 'style' => $style, 'label' => $label, 'emoji' => $emoji ? ['name' => $emoji] : null, 'disabled' => (bool) ($raw['disabled'] ?? false)];
        if ($style === 5) {
            $url = $this->url($raw['url'] ?? null);
            if ($url === null) {
                return null;
            }
            $button['url'] = $url;
        } else {
            $id = $this->customId($raw['custom_id'] ?? null);
            if ($id === null) {
                return null;
            }
            $button['custom_id'] = $id;
        }

        return array_filter($button, fn ($value) => $value !== null);
    }

    /**
     * @param  array<string, mixed>  $raw
     * @return array<string, mixed>|null
     */
    private function select(array $raw): ?array
    {
        $id = $this->customId($raw['custom_id'] ?? null);
        $options = [];
        foreach (array_slice(array_values(is_array($raw['options'] ?? null) ? $raw['options'] : []), 0, 25) as $option) {
            $label = is_array($option) ? $this->text($option['label'] ?? null, 100) : null;
            $value = is_array($option) ? $this->text($option['value'] ?? null, 100) : null;
            if ($label !== null && $value !== null) {
                $options[] = array_filter([
                    'label' => $label,
                    'value' => $value,
                    'description' => $this->text($option['description'] ?? null, 100),
                    'default' => ($option['default'] ?? false) === true ? true : null,
                ], fn ($v) => $v !== null);
            }
        }
        if ($id === null || $options === []) {
            return null;
        }
        $min = max(0, min(25, (int) ($raw['min_values'] ?? 1)));
        $max = max(1, min(count($options), (int) ($raw['max_values'] ?? 1)));

        return array_filter([
            'type' => 3,
            'custom_id' => $id,
            'placeholder' => $this->text($raw['placeholder'] ?? null, 150),
            'min_values' => min($min, $max),
            'max_values' => $max,
            'options' => $options,
            'disabled' => ($raw['disabled'] ?? false) === true ? true : null,
        ], fn ($value) => $value !== null);
    }

    private function customId(mixed $value): ?string
    {
        return is_string($value) && $value !== '' && mb_strlen($value) <= 100 ? $value : null;
    }

    private function text(mixed $value, int $max): ?string
    {
        if (! is_string($value) && ! is_int($value) && ! is_float($value)) {
            return null;
        }
        $value = trim((string) $value);

        return $value === '' ? null : Str::limit($value, $max, '…');
    }

    private function url(mixed $value): ?string
    {
        return is_string($value) && mb_strlen($value) <= 2048 && preg_match('~^https://[^\s<>"]+$~i', $value) === 1 ? $value : null;
    }

    /**
     * @return array{url: string}|null
     */
    private function media(mixed $value): ?array
    {
        $url = is_array($value) ? $this->url($value['url'] ?? null) : null;

        return $url !== null ? ['url' => $url] : null;
    }
}
