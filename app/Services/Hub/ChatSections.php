<?php

namespace App\Services\Hub;

use App\Models\User;
use App\Support\Modules\ModuleManager;
use App\Support\NetworkModes;
use Illuminate\Support\Str;

/**
 * # у чатах: розділи й підрозділи GameCon, які людина бачить у своєму режимі.
 * «#кіно», «#турніри», «#серії-з-друзями» — посилання без URL.
 */
class ChatSections
{
    public function __construct(private readonly ModuleManager $modules) {}

    /**
     * @return list<array{name: string, href: string, parent: string|null}>
     */
    public function for(User $user): array
    {
        $visible = app(NetworkModes::class)->modulesFor($user);
        $hrefs = [];
        $out = [];
        $seen = [];
        $add = function (string $name, string $href, ?string $parent) use (&$out, &$seen) {
            $key = mb_strtolower($name);
            if ($name === '' || isset($seen[$key])) {
                return;
            }
            $seen[$key] = true;
            $out[] = ['name' => $name, 'href' => $href, 'parent' => $parent];
        };
        foreach ($this->modules->navigation() as $item) {
            if (! in_array($item['key'], $visible, true)) {
                continue;
            }
            $hrefs[$item['key']] = $item['href'];
            $add($item['label'], $item['href'], null);
        }
        foreach ((array) config('lobby.categories') as $key => $category) {
            $module = $category['module'] ?? null;
            if ($module !== null && ! isset($hrefs[$module])) {
                continue;
            }
            $href = $category['href'] ?? ($module !== null ? $hrefs[$module] : null);
            if ($href === null) {
                continue;
            }
            $parent = (string) $category['label'];
            $add($parent, $href, null);
            foreach ((array) ($category['subs'] ?? []) as $sub) {
                $label = is_array($sub) ? (string) $sub['label'] : (string) $sub;
                $add($this->short($label), is_array($sub) && isset($sub['href']) ? (string) $sub['href'] : $href, $parent);
            }
        }

        return $out;
    }

    /** «Хаб: сім’ї, клани…» → «Хаб»; «Серії з друзями 🔥» → «Серії з друзями». */
    private function short(string $label): string
    {
        $label = preg_split('/[:—(]| - /u', $label)[0] ?? $label;
        $label = trim((string) preg_replace('/[^\p{L}\p{N}\s’\'+-]/u', '', $label));
        $label = (string) preg_replace('/\s+/u', ' ', $label);

        return Str::limit($label, 40, '');
    }
}
