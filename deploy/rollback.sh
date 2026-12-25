#!/usr/bin/env bash
# Повертає попередню версію сайту, яку зберіг останній server-deploy.sh. Займає секунди: збірка вже готова.
#   bash /var/www/gamecon/deploy/rollback.sh
# База лишається нинішньою: міграції лише додають, а повернення бази стерло б усе, що люди написали після оновлення.
# Копія бази перед оновленням — у файлі, який назве скрипт.
set -euo pipefail
umask 002

APP="${GAMECON_APP:-/var/www/gamecon}"
PREV="${GAMECON_PREV:-/root/gamecon-prev}"
[ -f "$PREV/artisan" ] && [ -f "$PREV/public/build/manifest.json" ] && [ -d "$PREV/vendor" ] \
    || { echo "✗ Немає збереженої попередньої версії в $PREV" >&2; exit 1; }
OWNER=$(stat -c %U "$APP")

echo "→ Повертаю: $(cat "$PREV/REVISION" 2>/dev/null || echo 'попередня версія')"
# --render: людина бачить сторінку «Оновлюємо», яка сама повертає на місце; працює без бази й заміненого коду.
(cd "$APP" && { php artisan down --render=errors.503 --retry=5 || php artisan down --retry=5; } >/dev/null 2>&1) || true
systemctl stop gamecon-queue gamecon-scheduler 2>/dev/null || true
trap '(cd "$APP" && php artisan up >/dev/null 2>&1) || true; systemctl start gamecon-queue gamecon-scheduler 2>/dev/null || true' EXIT
rsync -a --delete-after \
    --exclude='/.git' --exclude='/.env' --exclude='/storage/' --exclude='/node_modules/' --exclude='/public/storage' \
    --exclude='/bootstrap/cache/' --exclude='/public/build/assets/' --exclude='/.db-backup' "$PREV/" "$APP/"
rsync -a "$PREV/public/build/assets/" "$APP/public/build/assets/"
cd "$APP"
mkdir -p bootstrap/cache
rm -f bootstrap/cache/*.php
php artisan package:discover --ansi >/dev/null
php artisan optimize:clear >/dev/null
php artisan optimize --except=views >/dev/null
find "$APP" \( -path "$APP/storage" -o -path "$APP/bootstrap/cache" \) -prune -o -exec chown -h "$OWNER":www-data {} +
bash "$APP/deploy/fix-perms.sh" "$APP"
systemctl reload "php$(php -r 'echo PHP_MAJOR_VERSION.".".PHP_MINOR_VERSION;')-fpm"
systemctl restart gamecon-queue gamecon-reverb gamecon-scheduler
echo "✅ Працює попередня версія. База не змінювалась; копія перед оновленням: $(cat "$PREV/.db-backup" 2>/dev/null || echo '—')"
