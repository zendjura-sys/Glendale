<?php

namespace App\Services;

use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Markdown статті → безпечний HTML: сирий HTML вимкнено, небезпечні посилання прибрано,
 * картинки — лише завантажені на GameCon; заголовкам H2/H3 — якорі для змісту.
 */
class ArticleRenderer
{
    /** Перетворюємо лише відомі теги без атрибутів. Сирий HTML і далі відкидає CommonMark. */
    private function normalize(string $source): string
    {
        $parts = preg_split('~(```[\s\S]*?```|\~\~\~[\s\S]*?\~\~\~|`[^`\n]*`|<code>.*?</code>|\[code\].*?\[/code\])~is', $source, -1, PREG_SPLIT_DELIM_CAPTURE);
        if (! is_array($parts)) {
            return $source;
        }
        foreach ($parts as $index => $part) {
            if ($index % 2 === 1) {
                if (preg_match('~^(?:<code>|\[code\])(.*)(?:</code>|\[/code\])$~is', $part, $m)) {
                    preg_match_all('/`+/', $m[1], $runs);
                    $ticks = str_repeat('`', max([0, ...array_map('strlen', $runs[0])]) + 1);
                    $parts[$index] = $ticks.' '.$m[1].' '.$ticks;
                }

                continue;
            }
            $part = (string) preg_replace('~\[url=(https?://[^\s\]\)]+)\]([^\[\]\n]+)\[/url\]~iu', '[$2]($1)', $part);
            $part = (string) preg_replace('~<a href="(https?://[^"\s\)]+)">([^<>\[\]\n]+)</a>~iu', '[$2]($1)', $part);
            $part = (string) preg_replace('~(?:<blockquote>|\[quote\])([^<\[]+)(?:</blockquote>|\[/quote\])~iu', "\n\n> $1\n\n", $part);
            $parts[$index] = (string) preg_replace_callback(
                '~<(/?)(strong|em|b|i|u|s|del|strike|tg-spoiler|br|p|h[1-4]|li|ul|ol)\s*/?>|\[(/?)(b|i|u|s|spoiler|h[1-4])\]~i',
                static function (array $tag): string {
                    $name = strtolower($tag[4] ?? $tag[2]);
                    $closing = ($tag[3] ?? $tag[1]) === '/';

                    return match ($name) {
                        'b', 'strong' => '**',
                        'i', 'em' => '*',
                        's', 'strike', 'del' => '~~',
                        'u' => "\u{E100}",
                        'tg-spoiler', 'spoiler' => '||',
                        'br' => "  \n",
                        'li' => $closing ? "\n" : '- ',
                        'h1', 'h2', 'h3', 'h4' => $closing ? "\n\n" : "\n\n".str_repeat('#', (int) $name[1]).' ',
                        default => "\n\n",
                    };
                }, $part);
        }

        return implode('', $parts);
    }

    /**
     * @return array{html: string, toc: list<array{level: int, text: string, id: string}>}
     */
    public function render(string $markdown): array
    {
        $html = Str::markdown($this->normalize($markdown), [
            'html_input' => 'strip',
            'allow_unsafe_links' => false,
            'max_nesting_level' => 20,
        ]);

        // Змінюємо лише текстові вузли, не атрибути посилань чи вміст коду.
        $html = (string) preg_replace_callback(
            '~<code\b[^>]*>.*?</code>(*SKIP)(*F)|<[^>]+>(*SKIP)(*F)|\|\|([^|<>\n]+)\|\||\x{E100}([^\x{E100}<>\n]+)\x{E100}~su',
            static fn (array $m): string => isset($m[2]) ? '<u>'.$m[2].'</u>' : '<span tabindex="0" class="gc-spoiler">'.$m[1].'</span>',
            $html,
        );

        // Картинки — лише з нашого сховища (без стеження й підміни з чужих сайтів).
        $storage = rtrim(Storage::disk('public')->url(''), '/');
        $html = (string) preg_replace_callback('#<img\s[^>]*src="([^"]*)"[^>]*>#i', function (array $m) use ($storage) {
            if (! str_starts_with($m[1], $storage.'/') && ! str_starts_with($m[1], '/storage/')) {
                return '';
            }

            return str_replace('<img ', '<img loading="lazy" decoding="async" ', $m[0]);
        }, $html);

        // Зовнішні посилання — у новій вкладці й без передачі ваги.
        $html = (string) preg_replace('#<a href="(https?://[^"]+)"#i', '<a href="$1" target="_blank" rel="noopener noreferrer nofollow"', $html);

        $toc = [];
        $used = [];
        $html = (string) preg_replace_callback('#<h([23])>(.*?)</h\1>#s', function (array $m) use (&$toc, &$used) {
            $text = trim(html_entity_decode(strip_tags($m[2]), ENT_QUOTES | ENT_HTML5, 'UTF-8'));
            $base = Str::slug($text) ?: 'section';
            $id = $base;
            for ($i = 2; isset($used[$id]); $i++) {
                $id = $base.'-'.$i;
            }
            $used[$id] = true;
            $toc[] = ['level' => (int) $m[1], 'text' => $text, 'id' => $id];

            return '<h'.$m[1].' id="'.$id.'">'.$m[2].'</h'.$m[1].'>';
        }, $html);

        return ['html' => $html, 'toc' => $toc];
    }

    /** Хвилин читання: ~200 слів за хвилину. */
    public static function minutes(string $markdown): int
    {
        $words = str_word_count(strip_tags($markdown), 0, 'АаБбВвГгҐґДдЕеЄєЖжЗзИиІіЇїЙйКкЛлМмНнОоПпРрСсТтУуФфХхЦцЧчШшЩщЬьЮюЯя\'’');

        return max(1, (int) round($words / 200));
    }
}
