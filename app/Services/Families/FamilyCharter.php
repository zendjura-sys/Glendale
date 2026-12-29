<?php

namespace App\Services\Families;

use App\Models\Family;
use App\Models\FamilyCharterVersion;
use App\Models\User;
use Illuminate\Validation\ValidationException;

/**
 * Статут сім’ї й тест за ним перед вступом.
 * Зберігається в settings сім’ї: charter (текст), charter_quiz (питання з варіантами), charter_pass (поріг у %).
 */
class FamilyCharter
{
    public const MAX_QUESTIONS = 10;

    public const MAX_TEXT = 20000;

    /** Скільки версій статуту тримаємо в історії. */
    public const MAX_VERSIONS = 50;

    public function text(Family $family): ?string
    {
        $text = trim((string) ($family->settings['charter'] ?? ''));

        return $text === '' ? null : $text;
    }

    /** @return list<array{q: string, options: list<string>, correct: int}> */
    public function quiz(Family $family): array
    {
        return self::clean((array) ($family->settings['charter_quiz'] ?? []), self::MAX_QUESTIONS);
    }

    /**
     * Лише повні запитання: текст, від двох варіантів і правильний серед них.
     *
     * @param  array<int|string, mixed>  $items
     * @return list<array{q: string, options: list<string>, correct: int}>
     */
    public static function clean(array $items, int $max): array
    {
        $quiz = [];
        foreach ($items as $item) {
            if (! is_array($item)) {
                continue;
            }
            $options = array_values(array_filter(array_map(fn ($o) => trim((string) $o), (array) ($item['options'] ?? [])), fn ($o) => $o !== ''));
            $q = trim((string) ($item['q'] ?? ''));
            $correct = (int) ($item['correct'] ?? 0);
            if ($q === '' || count($options) < 2 || $correct < 0 || $correct >= count($options)) {
                continue;
            }
            $quiz[] = ['q' => $q, 'options' => $options, 'correct' => $correct];
        }

        return array_slice($quiz, 0, $max);
    }

    /**
     * Скільки правильних відповідей.
     *
     * @param  list<array{q: string, options: list<string>, correct: int}>  $quiz
     * @param  array<int|string, mixed>  $answers
     */
    public static function right(array $quiz, array $answers): int
    {
        $right = 0;
        foreach ($quiz as $i => $item) {
            if (isset($answers[$i]) && is_numeric($answers[$i]) && (int) $answers[$i] === $item['correct']) {
                $right++;
            }
        }

        return $right;
    }

    /**
     * Питання без правильних відповідей — для кандидата.
     *
     * @return list<array<string, mixed>>
     */
    public function publicQuiz(Family $family): array
    {
        return array_map(fn (array $item) => ['q' => $item['q'], 'options' => $item['options']], $this->quiz($family));
    }

    public function passPercent(Family $family): int
    {
        return max(50, min(100, (int) ($family->settings['charter_pass'] ?? 80)));
    }

    /**
     * Перевірити відповіді. Повертає рядок «N з M» або кидає помилку, якщо тест не пройдено.
     *
     * @param  array<int|string, mixed>  $answers
     */
    public function grade(Family $family, array $answers): ?string
    {
        $quiz = $this->quiz($family);
        if ($quiz === []) {
            return null;
        }
        $right = self::right($quiz, $answers);
        $total = count($quiz);
        if ($right * 100 < $this->passPercent($family) * $total) {
            throw ValidationException::withMessages(['quiz' => "Тест за статутом не пройдено: {$right} з {$total}. Перечитайте статут і спробуйте ще раз."]);
        }

        return "{$right} з {$total}";
    }

    /**
     * @param  list<array{q?: string, options?: list<string>, correct?: int}>  $quiz
     */
    public function save(Family $family, ?string $text, array $quiz, int $pass, ?User $author = null): void
    {
        $settings = (array) $family->settings;
        $before = $this->text($family);
        $settings['charter'] = $text === null ? null : mb_substr(trim($text), 0, self::MAX_TEXT);
        $this->remember($family, $before, $settings['charter'] === '' ? null : $settings['charter'], $author);
        $settings['charter_quiz'] = array_slice(array_values($quiz), 0, self::MAX_QUESTIONS);
        $settings['charter_pass'] = max(50, min(100, $pass));
        $family->forceFill(['settings' => $settings])->save();
    }

    /**
     * Версія статуту при кожній зміні тексту. Якщо історії ще немає, а статут уже був — спершу
     * зберігаємо його як «до історії», щоб першу ж правку можна було порівняти й відкотити.
     */
    private function remember(Family $family, ?string $before, ?string $after, ?User $author, ?string $note = null): void
    {
        if (trim((string) $before) === trim((string) $after)) {
            return;
        }
        $versions = FamilyCharterVersion::query()->where('family_id', $family->id);
        if (! $versions->exists() && trim((string) $before) !== '') {
            FamilyCharterVersion::query()->create(['family_id' => $family->id, 'text' => $before, 'note' => 'До історії версій']);
        }
        FamilyCharterVersion::query()->create(['family_id' => $family->id, 'user_id' => $author?->id, 'text' => $after, 'note' => $note]);
        $keep = FamilyCharterVersion::query()->where('family_id', $family->id)->orderByDesc('id')->skip(self::MAX_VERSIONS)->take(1)->value('id');
        if ($keep !== null) {
            FamilyCharterVersion::query()->where('family_id', $family->id)->where('id', '<=', $keep)->delete();
        }
    }

    /**
     * Історія версій (новіші вгорі).
     *
     * @return array<int, array{id: int, author: string|null, at: string|null, chars: int, note: string|null, current: bool}>
     */
    public function versions(Family $family): array
    {
        $current = trim((string) $this->text($family));
        $first = true;

        return FamilyCharterVersion::query()->with('author:id,name')->where('family_id', $family->id)->orderByDesc('id')->get()
            ->map(function (FamilyCharterVersion $v) use (&$first, $current) {
                $isCurrent = $first && trim((string) $v->text) === $current;
                $first = false;

                return [
                    'id' => $v->id,
                    'author' => $v->author?->name,
                    'at' => $v->created_at?->toIso8601String(),
                    'chars' => mb_strlen((string) $v->text),
                    'note' => $v->note,
                    'current' => $isCurrent,
                ];
            })->values()->all();
    }

    /** Повернути текст статуту з версії (сама версія лишається в історії, відкат — нова версія). */
    public function restore(Family $family, FamilyCharterVersion $version, ?User $author): void
    {
        abort_unless($version->family_id === $family->id, 404);
        $settings = (array) $family->settings;
        $before = $this->text($family);
        $settings['charter'] = $version->text;
        $this->remember($family, $before, $version->text, $author, 'Відновлено версію від '.$version->created_at?->format('d.m.Y H:i'));
        $family->forceFill(['settings' => $settings])->save();
    }
}
