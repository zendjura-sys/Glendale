<?php

namespace App\Console\Commands;

use App\Services\I18n\CatalogTranslator;
use App\Support\I18n\Locales;
use Illuminate\Console\Command;

class I18nTranslate extends Command
{
    protected $signature = 'i18n:translate {locale? : Код мови; без нього — усі додані мови} {--all : Перекласти заново все, крім виправленого вручну}';

    protected $description = 'Докладає переклади нових рядків інтерфейсу через DeepL (ліміт вичерпано — через LibreTranslate)';

    public function handle(CatalogTranslator $translator, Locales $locales): int
    {
        $locale = $this->argument('locale');
        $codes = is_string($locale)
            ? [Locales::normalize($locale)]
            : array_column($locales->configured(), 'code');
        foreach (array_filter($codes) as $code) {
            $result = $translator->run((string) $code, (bool) $this->option('all'));
            $this->line("{$code}: перекладено {$result['translated']}".($result['error'] ? " — {$result['error']}" : ''));
        }

        return self::SUCCESS;
    }
}
