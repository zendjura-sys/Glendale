#!/usr/bin/env bash
# Виконується на сервері в /var/www/gamecon після синхронізації коду.
# PREBUILT=1 (ставить server-deploy.sh) — vendor і public/build уже зібрано й скопійовано: сайт закритий лише
# на міграції й кеші, тобто на секунди. Без нього (deploy.sh) збираємо тут, як раніше.
set -euo pipefail
umask 002
APP="${GAMECON_APP:-/var/www/gamecon}"
PREBUILT="${PREBUILT:-0}"
cd "$APP"

if [ ! -f .env ]; then
    echo "Немає .env — створіть його з deploy/.env.production.example" >&2
    exit 1
fi

# Node.js для збірки — до режиму обслуговування: без нього нового сайту не зібрати, тож зупиняємось одразу.
if [ "$PREBUILT" != 1 ]; then
    NODE_BIN=$(bash deploy/node.sh)
    export PATH="$NODE_BIN:$PATH"
fi

# ffmpeg/ffprobe — кодек і якість треків (Lossless / Hi-Res), теги, обкладинки й копії AAC для браузера.
# Ставимо один раз; не вдалося — деплой не зупиняємо: музика працює, лише без розбору кодеків.
command -v ffprobe >/dev/null 2>&1 \
    || { sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ffmpeg >/dev/null; } \
    || echo "⚠ ffmpeg не встановлено: sudo apt-get install ffmpeg" >&2

# fpcalc (Chromaprint) — відбиток звуку для розпізнавання треків через AcoustID. Так само: один раз, без зупинки деплою.
command -v fpcalc >/dev/null 2>&1 \
    || { sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq libchromaprint-tools >/dev/null; } \
    || echo "⚠ fpcalc не встановлено: sudo apt-get install libchromaprint-tools" >&2

# Hunspell зі словниками uk_UA / en_US — перевірка орфографії текстів адміністрації. Один раз, без зупинки деплою.
{ command -v hunspell >/dev/null 2>&1 && [ -f /usr/share/hunspell/uk_UA.dic ] && [ -f /usr/share/hunspell/en_US.dic ]; } \
    || { sudo apt-get update -qq && sudo DEBIAN_FRONTEND=noninteractive apt-get install -y -qq hunspell hunspell-uk hunspell-en-us >/dev/null; } \
    || echo "⚠ hunspell не встановлено: sudo apt-get install hunspell hunspell-uk hunspell-en-us" >&2

# LibreTranslate — запасний перекладач, коли вичерпано ліміт DeepL. Лише на прохання: INSTALL_LIBRETRANSLATE=1
# (потрібно 2–4 ГБ RAM і кілька ГБ диска). Невдача деплой не зупиняє.
if [ "${INSTALL_LIBRETRANSLATE:-}" = 1 ]; then
    bash deploy/libretranslate.sh || echo "⚠ LibreTranslate не встановлено — див. deploy/libretranslate.sh" >&2
fi

# Залежності ставимо до першого artisan: новий код може посилатися на щойно додані пакети.
# Скрипти composer (package:discover) запускаємо вже після режиму обслуговування.
if [ "$PREBUILT" != 1 ]; then
    composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader --no-progress --no-scripts
fi
# server-deploy.sh уже закрив сайт від root — повторний down упав би на чужому файлі й потрапив у журнал помилок.
[ -f storage/framework/down ] || php artisan down --render=errors.503 --retry=5 >/dev/null 2>&1 || true

# Завжди перед підйомом сайту (клод 7684343a / 68c1b85a): views → www-data, інакше 500 на touch().
# У EXIT — навіть якщо деплой обірветься між optimize і кінцем скрипта.
fix_perms() {
    sudo bash deploy/fix-perms.sh "$APP"
}
# Збій під час server-deploy.sh: сайт лишається закритим ще на мить — його відкриє rollback.sh уже зі старою версією.
finish() {
    local code=$?
    fix_perms || true
    if [ "$code" = 0 ] || [ "$PREBUILT" != 1 ]; then php artisan up >/dev/null 2>&1 || true; fi
}
trap finish EXIT

composer run-script post-autoload-dump --no-interaction
# Кеш маршрутів від попереднього релізу: без очищення Wayfinder під час збірки не бачить нових маршрутів.
php artisan optimize:clear
if [ "$PREBUILT" != 1 ]; then
    npm ci --no-audit --no-fund --loglevel=error
    npm run build
fi

php artisan migrate --force
php artisan db:seed --force
php artisan storage:link 2>/dev/null || true
# Шаблони не збираємо: сайт має власну теку й збирає їх сам, а fix_perms нижче однаково чистить обидві.
php artisan optimize --except=views
# Кеш щойно очищено разом із позначкою «вузол лежить» — перевіряємо edge одразу.
php artisan edge:check || true

fix_perms

# Версія PHP-FPM залежить від релізу Ubuntu (24.04 — 8.3, 26.04 — 8.5): беремо ту, що встановлена.
PHP_FPM="php$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;')-fpm"
sudo systemctl reload "$PHP_FPM"
sudo systemctl restart gamecon-queue gamecon-reverb gamecon-scheduler

echo "✅ Деплой завершено: $(git log -1 --format='%h %s' 2>/dev/null || cat REVISION 2>/dev/null)"
