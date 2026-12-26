<?php

namespace App\Support\Help;

/**
 * Розділ довідки: цеглинки, з яких складають статті (типи описано в HelpCatalog).
 *
 * @phpstan-import-type Block from HelpCatalog
 * @phpstan-import-type Article from HelpCatalog
 * @phpstan-import-type Category from HelpCatalog
 */
abstract class HelpSection
{
    /** @return Category */
    abstract public static function make(): array;

    /** @return Block */
    protected static function p(string $text): array
    {
        return ['type' => 'p', 'text' => $text];
    }

    /**
     * Скриншот у тексті: кадр $shot (scripts/help-shots.cjs) і мітки «зона кадру → що тут робити».
     *
     * @param  array<string, string>  $pins
     * @return Block
     */
    protected static function shot(string $shot, string $alt, array $pins): array
    {
        $list = [];
        foreach ($pins as $at => $text) {
            $list[] = ['at' => $at, 'text' => $text];
        }

        return ['type' => 'shot', 'shot' => $shot, 'alt' => $alt, 'pins' => $list];
    }

    /**
     * Блок лише для сайту: застосунок його не отримує (правила Google Play — жодних цін і оплат поза Play).
     *
     * @param  Block  $block
     * @return Block
     */
    protected static function web(array $block): array
    {
        return [...$block, 'web' => true];
    }

    /** @return Block */
    protected static function h(string $text): array
    {
        return ['type' => 'h', 'text' => $text];
    }

    /** @return Block */
    protected static function tip(string $text): array
    {
        return ['type' => 'tip', 'text' => $text];
    }

    /** @return Block */
    protected static function note(string $text): array
    {
        return ['type' => 'note', 'text' => $text];
    }

    /**
     * @param  list<string>  $items
     * @return Block
     */
    protected static function steps(array $items): array
    {
        return ['type' => 'steps', 'items' => $items];
    }

    /**
     * @param  list<string>  $items
     * @return Block
     */
    protected static function list(array $items): array
    {
        return ['type' => 'list', 'items' => $items];
    }

    /**
     * @param  list<Block>  $blocks
     * @param  list<string>  $related
     * @return Article
     */
    protected static function article_(string $slug, string $title, string $summary, array $blocks, array $related = []): array
    {
        return ['slug' => $slug, 'title' => $title, 'summary' => $summary, 'blocks' => $blocks, 'related' => $related];
    }

    /**
     * @param  list<Article>  $articles
     * @return Category
     */
    protected static function category_(string $slug, string $title, string $summary, string $icon, ?string $module, array $articles): array
    {
        return ['slug' => $slug, 'title' => $title, 'summary' => $summary, 'icon' => $icon, 'module' => $module, 'articles' => $articles];
    }
}
