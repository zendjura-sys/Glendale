<?php

namespace App\Services\Bots;

use App\Models\BotCommand;
use App\Models\BotInstall;
use App\Models\Conversation;
use App\Models\DeveloperApp;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Команди через «/» (Application Commands Discord, тип CHAT_INPUT): глобальні або для одного встановлення.
 * Типи параметрів — як у Discord: 3 рядок, 4 ціле, 5 так/ні, 6 людина, 10 число.
 */
class BotCommandRegistry
{
    public const MAX_COMMANDS = 100;

    public const OPTION_TYPES = [3 => 'string', 4 => 'integer', 5 => 'boolean', 6 => 'user', 10 => 'number'];

    public function __construct(private readonly BotHub $hub) {}

    /**
     * Замінити всі команди (як PUT /applications/{id}/commands у Discord).
     *
     * @param  list<mixed>  $commands
     * @return list<BotCommand>
     */
    public function overwrite(DeveloperApp $app, ?BotInstall $install, array $commands): array
    {
        if (count($commands) > self::MAX_COMMANDS) {
            throw ValidationException::withMessages(['commands' => 'До 100 команд.']);
        }
        $clean = [];
        foreach ($commands as $i => $command) {
            $one = $this->validate($command, "commands.{$i}");
            if (isset($clean[$one['name']])) {
                throw ValidationException::withMessages(["commands.{$i}.name" => 'Назви команд не повторюються.']);
            }
            $clean[$one['name']] = $one;
        }

        return DB::transaction(function () use ($app, $install, $clean) {
            BotCommand::query()->where('developer_app_id', $app->id)->where('bot_install_id', $install?->id)->whereNotIn('name', array_keys($clean) ?: [''])->delete();
            $out = [];
            foreach ($clean as $name => $data) {
                $out[] = BotCommand::query()->updateOrCreate(
                    ['developer_app_id' => $app->id, 'bot_install_id' => $install?->id, 'name' => $name],
                    ['description' => $data['description'], 'options' => $data['options']],
                );
            }

            return $out;
        });
    }

    /** Створити чи оновити одну команду (POST /commands). */
    public function upsert(DeveloperApp $app, ?BotInstall $install, mixed $command): BotCommand
    {
        $data = $this->validate($command, 'command');
        $exists = BotCommand::query()->where('developer_app_id', $app->id)->where('bot_install_id', $install?->id)->where('name', $data['name'])->exists();
        if (! $exists && BotCommand::query()->where('developer_app_id', $app->id)->where('bot_install_id', $install?->id)->count() >= self::MAX_COMMANDS) {
            throw ValidationException::withMessages(['name' => 'До 100 команд.']);
        }

        return BotCommand::query()->updateOrCreate(
            ['developer_app_id' => $app->id, 'bot_install_id' => $install?->id, 'name' => $data['name']],
            ['description' => $data['description'], 'options' => $data['options']],
        );
    }

    /**
     * Команди, доступні людині в бесіді: глобальні й команди цього встановлення всіх ботів бесіди.
     *
     * @return list<array<string, mixed>>
     */
    public function available(Conversation $conversation): array
    {
        $installs = $this->hub->installsIn($conversation)
            ->filter(fn (BotInstall $install) => $install->can(BotPermissions::USE_APPLICATION_COMMANDS) && $this->hub->botSees($conversation));
        if ($installs->isEmpty()) {
            return [];
        }
        $commands = BotCommand::query()->whereIn('developer_app_id', $installs->pluck('developer_app_id'))
            ->where(fn ($q) => $q->whereNull('bot_install_id')->orWhereIn('bot_install_id', $installs->pluck('id')))
            ->orderBy('name')->get();
        $out = [];
        foreach ($commands as $command) {
            $install = $installs->firstWhere('developer_app_id', $command->developer_app_id);
            if ($install === null) {
                continue;
            }
            $out[] = [
                'id' => $command->id,
                'app_id' => $command->developer_app_id,
                'bot' => BotMessages::author($install->app),
                'name' => $command->name,
                'description' => $command->description,
                'options' => $command->options ?? [],
            ];
        }

        return $out;
    }

    /**
     * @return list<string>
     */
    public static function namesFor(BotInstall $install): array
    {
        return array_values(BotCommand::query()->where('developer_app_id', $install->developer_app_id)
            ->where(fn ($q) => $q->whereNull('bot_install_id')->orWhere('bot_install_id', $install->id))
            ->orderBy('name')->pluck('name')->map(fn ($name) => (string) $name)->all());
    }

    /**
     * Значення параметрів від людини → список у форматі Discord ({name, type, value}).
     *
     * @param  array<string, mixed>  $values
     * @return array{options: list<array{name: string, type: int, value: mixed}>, users: array<int, User>}
     */
    public function resolveOptions(BotCommand $command, array $values): array
    {
        $options = [];
        $users = [];
        foreach ($command->options ?? [] as $definition) {
            $name = (string) $definition['name'];
            $type = (int) $definition['type'];
            $raw = $values[$name] ?? null;
            if ($raw === null || $raw === '') {
                if ($definition['required'] ?? false) {
                    throw ValidationException::withMessages(["options.{$name}" => "Вкажіть «{$name}»."]);
                }

                continue;
            }
            $value = match ($type) {
                4 => filter_var($raw, FILTER_VALIDATE_INT),
                10 => is_numeric($raw) ? (float) $raw : false,
                5 => filter_var($raw, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE) ?? false,
                6 => $this->user($raw),
                default => is_scalar($raw) ? mb_substr(trim((string) $raw), 0, (int) ($definition['max_length'] ?? 6000)) : false,
            };
            if ($value === false && $type !== 5) {
                throw ValidationException::withMessages(["options.{$name}" => "Неправильне значення «{$name}»."]);
            }
            if (in_array($type, [4, 10], true) && ((isset($definition['min_value']) && $value < $definition['min_value']) || (isset($definition['max_value']) && $value > $definition['max_value']))) {
                throw ValidationException::withMessages(["options.{$name}" => "«{$name}» поза межами."]);
            }
            if ($type === 3 && isset($definition['min_length']) && mb_strlen((string) $value) < (int) $definition['min_length']) {
                throw ValidationException::withMessages(["options.{$name}" => "«{$name}» закоротке."]);
            }
            if (isset($definition['choices']) && is_array($definition['choices']) && ! in_array($value, array_column($definition['choices'], 'value'), false)) {
                throw ValidationException::withMessages(["options.{$name}" => "Оберіть «{$name}» зі списку."]);
            }
            if ($value instanceof User) {
                $users[$value->id] = $value;
                $value = (string) $value->id;
            }
            $options[] = ['name' => $name, 'type' => $type, 'value' => $value];
        }

        return ['options' => $options, 'users' => $users];
    }

    /**
     * Текст «/назва решта» (старі клієнти): решту — у перший текстовий параметр.
     *
     * @return array<string, mixed>
     */
    public static function valuesFromText(BotCommand $command, string $rest): array
    {
        $rest = trim($rest);
        foreach ($command->options ?? [] as $definition) {
            if ((int) $definition['type'] === 3) {
                return $rest === '' ? [] : [(string) $definition['name'] => $rest];
            }
        }

        return [];
    }

    private function user(mixed $raw): User|false
    {
        if (! is_scalar($raw)) {
            return false;
        }
        $raw = ltrim(trim((string) $raw), '@');
        $user = ctype_digit($raw) ? User::query()->find((int) $raw) : User::query()->where('username', $raw)->first();

        return $user ?? false;
    }

    /**
     * @return array{name: string, description: string, options: list<array<string, mixed>>}
     */
    private function validate(mixed $command, string $path): array
    {
        if (! is_array($command)) {
            throw ValidationException::withMessages([$path => 'Команда — це об’єкт.']);
        }
        $name = is_string($command['name'] ?? null) ? $command['name'] : '';
        if (preg_match('/^[-_\p{Ll}\p{N}]{1,32}$/u', $name) !== 1) {
            throw ValidationException::withMessages(["{$path}.name" => 'Назва: 1–32 малі літери, цифри, «-» чи «_».']);
        }
        $description = is_string($command['description'] ?? null) ? trim($command['description']) : '';
        if ($description === '' || mb_strlen($description) > 100) {
            throw ValidationException::withMessages(["{$path}.description" => 'Опис: 1–100 символів.']);
        }
        $options = [];
        $raw = is_array($command['options'] ?? null) ? array_values($command['options']) : [];
        if (count($raw) > 25) {
            throw ValidationException::withMessages(["{$path}.options" => 'До 25 параметрів.']);
        }
        $seenOptional = false;
        foreach ($raw as $i => $option) {
            $at = "{$path}.options.{$i}";
            if (! is_array($option) || ! isset(self::OPTION_TYPES[(int) ($option['type'] ?? 0)])) {
                throw ValidationException::withMessages([$at => 'Тип параметра: 3, 4, 5, 6 або 10.']);
            }
            $optionName = is_string($option['name'] ?? null) ? $option['name'] : '';
            if (preg_match('/^[-_\p{Ll}\p{N}]{1,32}$/u', $optionName) !== 1) {
                throw ValidationException::withMessages(["{$at}.name" => 'Назва параметра: 1–32 малі літери, цифри, «-» чи «_».']);
            }
            $required = ($option['required'] ?? false) === true;
            if ($required && $seenOptional) {
                throw ValidationException::withMessages(["{$at}.required" => 'Обов’язкові параметри — перед необов’язковими.']);
            }
            $seenOptional = $seenOptional || ! $required;
            $choices = [];
            foreach (array_slice(is_array($option['choices'] ?? null) ? array_values($option['choices']) : [], 0, 25) as $choice) {
                if (is_array($choice) && is_string($choice['name'] ?? null) && (is_string($choice['value'] ?? null) || is_int($choice['value'] ?? null) || is_float($choice['value'] ?? null))) {
                    $choices[] = ['name' => mb_substr($choice['name'], 0, 100), 'value' => $choice['value']];
                }
            }
            $options[] = array_filter([
                'type' => (int) $option['type'],
                'name' => $optionName,
                'description' => mb_substr(trim((string) ($option['description'] ?? $optionName)), 0, 100) ?: $optionName,
                'required' => $required,
                'choices' => $choices ?: null,
                'min_value' => is_numeric($option['min_value'] ?? null) ? $option['min_value'] + 0 : null,
                'max_value' => is_numeric($option['max_value'] ?? null) ? $option['max_value'] + 0 : null,
                'min_length' => is_int($option['min_length'] ?? null) ? max(0, min(6000, $option['min_length'])) : null,
                'max_length' => is_int($option['max_length'] ?? null) ? max(1, min(6000, $option['max_length'])) : null,
            ], fn ($value) => $value !== null);
        }

        return ['name' => $name, 'description' => $description, 'options' => $options];
    }
}
