<?php

namespace App\Console\Commands;

use App\Support\NoiseAssets;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;

/** Завантажує DeepFilterNet3 (wasm + модель) у public/voice/dfn3, щоб браузер брав їх з нашого сервера. */
class VoiceNoiseAssets extends Command
{
    protected $signature = 'voice:noise-assets {--force : Завантажити знову, навіть якщо файли вже є}';

    protected $description = 'Завантажити файли шумодава DeepFilterNet3 на сервер';

    /** Джерела: збірка під AudioWorklet (пакет deepfilternet3-noise-filter) і офіційна модель DeepFilterNet. */
    private const SOURCES = [
        'v3/pkg/df_bg.wasm' => ['https://cdn.mezon.ai/AI/models/datas/noise_suppression/deepfilternet3/v3/pkg/df_bg.wasm'],
        'v3/models/DeepFilterNet3_onnx.tar.gz' => [
            'https://cdn.mezon.ai/AI/models/datas/noise_suppression/deepfilternet3/v3/models/DeepFilterNet3_onnx.tar.gz',
            'https://raw.githubusercontent.com/Rikorose/DeepFilterNet/main/models/DeepFilterNet3_onnx.tar.gz',
        ],
    ];

    public function handle(): int
    {
        if (NoiseAssets::ready() && ! $this->option('force')) {
            $this->info('Файли вже є: '.NoiseAssets::path());

            return self::SUCCESS;
        }
        foreach (self::SOURCES as $file => $urls) {
            $target = NoiseAssets::path($file);
            @mkdir(dirname($target), 0755, true);
            $ok = false;
            foreach ($urls as $url) {
                $res = Http::timeout(120)->withOptions(['sink' => $target])->get($url);
                if ($res->successful() && is_file($target) && filesize($target) > 1024) {
                    $this->line("✓ $file (".round(filesize($target) / 1048576, 1).' МБ)');
                    $ok = true;
                    break;
                }
            }
            if (! $ok) {
                @unlink($target);
                $this->error("Не вдалося завантажити $file");

                return self::FAILURE;
            }
        }
        $this->info('Готово: шумодав «Максимальний» доступний.');

        return self::SUCCESS;
    }
}
