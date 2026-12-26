#!/usr/bin/env bash
# Деплой прямо на сервері (без локального комп'ютера): бекап бази → збірка в клоні
# (сайт відкритий) → копія попередньої версії → заміна коду й міграції (сайт закритий на секунди) → перевірка.
# Зламалося — сам повертає попередню версію; вручну: bash /var/www/gamecon/deploy/rollback.sh
#
#   read -s -p "GitHub token: " GH_TOKEN; echo; export GH_TOKEN
#   rm -rf /root/gamecon-src && git clone --depth 1 -b <гілка> \
#       "https://x-access-token:$GH_TOKEN@github.com/zendjura-sys/Glendale.git" /root/gamecon-src
#   bash /root/gamecon-src/deploy/server-deploy.sh
#
# Клон береться з теки, де лежить цей скрипт; .env, storage, vendor і node_modules на сервері не чіпаємо.
set -euo pipefail
# Файли, які створить artisan (журнал, кеш), мають бути доступні на запис і групі www-data.
umask 002

SRC="$(cd "$(dirname "$0")/.." && pwd)"
APP="${GAMECON_APP:-/var/www/gamecon}"
PREV="${GAMECON_PREV:-/root/gamecon-prev}"
OWNER=$(stat -c %U "$APP/vendor" 2>/dev/null || stat -c %U "$APP")

[ -d "$SRC/.git" ] || { echo "✗ $SRC — не git-клон" >&2; exit 1; }
[ -f "$APP/.env" ] || { echo "✗ Немає $APP/.env" >&2; exit 1; }
echo "→ Код: $(git -C "$SRC" log -1 --format='%h %s'), папка: $APP, власник: $OWNER"

# 1. Резервна копія бази.
env_get() { grep -E "^$1=" "$APP/.env" | head -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//'; }
DB=$(env_get DB_DATABASE); U=$(env_get DB_USERNAME); P=$(env_get DB_PASSWORD); H=$(env_get DB_HOST)
BACKUP="$(dirname "$PREV")"/gamecon-$(date +%F-%H%M).sql.gz
(umask 077; mysqldump -h"${H:-127.0.0.1}" -u"$U" -p"$P" --single-transaction "$DB" | gzip > "$BACKUP")
if [ "$(stat -c %s "$BACKUP")" -lt 1000 ]; then
    echo "✗ Бекап підозріло малий: $BACKUP — зупиняюсь" >&2
    exit 1
fi
echo "✓ Бекап: $BACKUP ($(du -h "$BACKUP" | cut -f1))"

# 2. Збірка в клоні, поки сайт працює на старій версії. Не вийде — деплой зупиниться, нічого не змінивши.
NODE_BIN=$(bash "$SRC/deploy/node.sh")
install -m 600 "$APP/.env" "$SRC/.env"
trap 'rm -f "$SRC/.env"' EXIT
(
    cd "$SRC"
    export PATH="$NODE_BIN:$PATH" COMPOSER_ALLOW_SUPERUSER=1
    composer install --no-dev --no-interaction --prefer-dist --optimize-autoloader --no-progress
    npm ci --no-audit --no-fund --loglevel=error
    npm run build
)
[ -f "$SRC/public/build/manifest.json" ] || { echo "✗ Збірка не дала manifest.json — сайт не чіпаю" >&2; exit 1; }
rm -f "$SRC/.env"
echo "✓ Нову версію зібрано"

# Версія сайту й кодове слово. Не вдалося — оновлення важливіше за номер.
php "$SRC/deploy/update/stamp-release.php" "$SRC" "$APP" "$(git -C "$SRC" rev-parse HEAD)" || echo "⚠ Версію не змінено" >&2

# 3. Попередня версія — поруч, щоб повернутися за секунди (без .env, файлів людей і node_modules).
CODE_EXCLUDES=(--exclude='/.git' --exclude='/.env' --exclude='/storage/' --exclude='/node_modules/'
    --exclude='/public/storage' --exclude='/bootstrap/cache/')
mkdir -p "$PREV"
rsync -a --delete "${CODE_EXCLUDES[@]}" "$APP/" "$PREV/"
echo "$BACKUP" > "$PREV/.db-backup"

# 4. Заміна. Старі файли збірки (/build/assets) лишаються на два тижні: відкриті вкладки ще просять їх.
# bootstrap/cache не копіюємо зовсім: rsync від root переписав би власника самої теки, artisan не зміг би в неї
# писати, і деплой відкотився б (так було 23–25 грудня 2026).
STARTED=$(date +%s)
# --render: людина бачить сторінку «Оновлюємо», яка сама повертає на місце; працює без бази й заміненого коду.
(cd "$APP" && { php artisan down --render=errors.503 --retry=5 || php artisan down --retry=5; } >/dev/null 2>&1) || true
# Черга й розклад не мають працювати на напівзаміненому коді. Знову їх запускає remote.sh, а при збої — rollback.sh.
systemctl stop gamecon-queue gamecon-scheduler 2>/dev/null || true
git -C "$SRC" log -1 --format='%h %s' > "$SRC/REVISION"
rsync -a --delete "${CODE_EXCLUDES[@]}" --exclude='/public/build/assets/' "$SRC/" "$APP/"
mkdir -p "$APP/public/build/assets"
rsync -a "$SRC/public/build/assets/" "$APP/public/build/assets/"
# Лише код: storage і bootstrap/cache доглядає fix-perms.sh. Змінити там власника на живому сайті — значить
# забрати в нього журнали й шаблони («Permission denied», «touch(): Utime failed» на кожній сторінці).
own_code() {
    find "$APP" \( -path "$APP/storage" -o -path "$APP/bootstrap/cache" \) -prune -o -exec chown -h "$OWNER":www-data {} +
}
own_code
# Теку лікуємо й після попередніх невдалих деплоїв; кеш старої версії може згадувати пакети, яких уже немає.
mkdir -p "$APP/bootstrap/cache"
chown "$OWNER":www-data "$APP/bootstrap/cache"
chmod 2775 "$APP/bootstrap/cache"
rm -f "$APP"/bootstrap/cache/*.php

cd "$APP"
not_updated() {
    echo "" >&2
    echo "✗✗✗ САЙТ НЕ ОНОВЛЕНО — працює попередня версія. Причина — у рядках вище." >&2
}
apply() {
    if [ "$OWNER" != root ] && sudo -n -u "$OWNER" sudo -n true 2>/dev/null; then
        sudo -u "$OWNER" env PREBUILT=1 GAMECON_APP="$APP" INSTALL_LIBRETRANSLATE="${INSTALL_LIBRETRANSLATE:-}" bash deploy/remote.sh || return 1
    else
        PREBUILT=1 GAMECON_APP="$APP" bash deploy/remote.sh || return 1
        own_code
    fi
    # Після chown знову виставляємо права (views → www-data): інакше Blade падає на touch().
    bash "$APP/deploy/fix-perms.sh" "$APP"
}
if ! apply; then
    echo "✗ Оновлення обірвалося — повертаю попередню версію" >&2
    bash "$SRC/deploy/rollback.sh"
    not_updated
    exit 1
fi
echo "✓ Сайт був закритий $(($(date +%s) - STARTED)) с"
# touch: незмінені файли нової збірки мають стару дату з клону — щоб їх не прибрало чищення.
(cd "$SRC/public/build/assets" && find . -type f -print0) | (cd "$APP/public/build/assets" && xargs -0 touch)
find "$APP/public/build/assets" -type f -mtime +14 -delete

# 5. Сайт відкривається в браузері (порожній екран через помилку JavaScript curl не помічає).
if ! bash deploy/smoke.sh && ! { sleep 10; bash deploy/smoke.sh; }; then
    echo "✗ У браузері нова версія зламана — повертаю попередню" >&2
    bash "$SRC/deploy/rollback.sh"
    not_updated
    exit 1
fi

echo "✅ Готово, сайт оновлено: $(cat REVISION). Відкат бази за потреби: gunzip -c $BACKUP | mysql -u$U -p $DB"
echo "   Повернути попередню версію: bash $APP/deploy/rollback.sh"
