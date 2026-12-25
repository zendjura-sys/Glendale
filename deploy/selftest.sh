#!/usr/bin/env bash
# Пробний деплой на цій машині: справжні server-deploy.sh → remote.sh → rollback.sh, але в тимчасову теку,
# з базою SQLite і без збірки (vendor і public/build беремо з репозиторію). Для CI; на сервері не запускати.
#   sudo bash deploy/selftest.sh <користувач із sudo без пароля>
# Перевіряє те, на чому сайт відкочувався 23–25 грудня 2026: власника bootstrap/cache і старий кеш пакетів.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "✗ Запустіть від root" >&2; exit 1; }
[ ! -e /var/www/gamecon ] || { echo "✗ Це робочий сервер — тут не можна" >&2; exit 1; }
OWNER="${1:?Вкажіть користувача-власника}"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
ROOT="$(mktemp -d /srv/gamecon-selftest.XXXX)"
chmod 755 "$ROOT"
trap 'rm -rf "$ROOT"' EXIT
export GAMECON_APP="$ROOT/app" GAMECON_PREV="$ROOT/prev" GAMECON_NODE_ROOT="$ROOT/node"

# Репозиторій у CI належить іншому користувачеві — для git від root це треба дозволити (лише в цьому процесі).
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=safe.directory GIT_CONFIG_VALUE_0='*'
# Підставні команди: збірка вже готова, служб тут немає, база — файл.
mkdir -p "$ROOT/bin" "$GAMECON_NODE_ROOT"
for cmd in npm composer systemctl; do printf '#!/bin/sh\nexit 0\n' > "$ROOT/bin/$cmd"; done
printf '#!/bin/sh\nhead -c 200000 /dev/urandom\n' > "$ROOT/bin/mysqldump"
chmod +x "$ROOT"/bin/*
NODE_NAME=$(sed -n 's/^NODE_VERSION=//p' "$REPO/deploy/node.sh")
case "$(uname -m)" in aarch64) ARCH=arm64 ;; *) ARCH=x64 ;; esac
mkdir -p "$GAMECON_NODE_ROOT/node-v$NODE_NAME-linux-$ARCH/bin"
cp "$ROOT/bin/npm" "$GAMECON_NODE_ROOT/node-v$NODE_NAME-linux-$ARCH/bin/npm"
cp "$ROOT/bin/npm" "$GAMECON_NODE_ROOT/node-v$NODE_NAME-linux-$ARCH/bin/node"

src() { # свіжий «клон» із міткою версії
    rm -rf "$ROOT/src"
    git clone --quiet "file://$REPO" "$ROOT/src"
    # Скрипти — з робочої теки, щоб перевіряти й незакомічене.
    cp "$REPO"/deploy/*.sh "$ROOT/src/deploy/"
    cp "$REPO"/deploy/update/*.php "$ROOT/src/deploy/update/"
    cp "$REPO/config/release.php" "$ROOT/src/config/"
    rsync -a --exclude=.git "$REPO/vendor/" "$ROOT/src/vendor/"
    cp -a "$REPO/public/build" "$ROOT/src/public/build"
    # Деплой робить усе справжнє, крім reload служб і перевірки в браузері (сайт тут не відкритий).
    sed -i 's/^    composer run-script/    true #/; s/^sudo systemctl .*/true/; s/{ sudo apt-get update/{ false/' "$ROOT/src/deploy/remote.sh"
    printf '#!/bin/sh\nexit %s\n' "${SMOKE:-0}" > "$ROOT/src/deploy/smoke.sh"
    echo "$1" > "$ROOT/src/public/selftest.txt"
}
deploy() { PATH="$ROOT/bin:$PATH" bash "$ROOT/src/deploy/server-deploy.sh" > "$ROOT/log" 2>&1; }
fail() { echo "✗ $1" >&2; tail -40 "$ROOT/log" >&2; exit 1; }
healthy() {
    [ ! -e "$GAMECON_APP/storage/framework/down" ] || fail "$1: сайт лишився закритим"
    [ "$(stat -c %U:%G "$GAMECON_APP/bootstrap/cache")" = "$OWNER:www-data" ] || fail "$1: чужий власник bootstrap/cache"
    sudo -u www-data test -w "$GAMECON_APP/bootstrap/cache" || fail "$1: www-data не може писати в bootstrap/cache"
    sudo -u www-data php "$GAMECON_APP/artisan" about --only=environment > /dev/null 2>"$ROOT/log" || fail "$1: сайт не запускається"
}

# «Робочий сайт» до оновлення — у стані, який лишили невдалі деплої.
src стара
cp -a "$ROOT/src" "$GAMECON_APP"
rm -rf "$GAMECON_APP/.git"
sed 's/^DB_CONNECTION=.*/DB_CONNECTION=sqlite/; s/^\(CACHE_STORE\|SESSION_DRIVER\)=.*/\1=file/; s/^QUEUE_CONNECTION=.*/QUEUE_CONNECTION=sync/; s/^BROADCAST_CONNECTION=.*/BROADCAST_CONNECTION=log/' \
    "$REPO/deploy/.env.production.example" | grep -v '^DB_DATABASE=' > "$GAMECON_APP/.env"
echo "DB_DATABASE=$GAMECON_APP/storage/selftest.sqlite" >> "$GAMECON_APP/.env"
touch "$GAMECON_APP/storage/selftest.sqlite"
chown -R "$OWNER":www-data "$GAMECON_APP"
sudo -u "$OWNER" php "$GAMECON_APP/artisan" key:generate --force > /dev/null
bash "$GAMECON_APP/deploy/fix-perms.sh" "$GAMECON_APP" > /dev/null
# Консольні шаблони, які на живому сайті створили черга й розклад (www-data): старші за код із клону (25.12.2026).
sudo -u www-data php "$GAMECON_APP/artisan" view:cache > /dev/null
CLI_VIEWS="$GAMECON_APP/storage/framework/views-cli"
find "$CLI_VIEWS" -mindepth 2 -type f -name '*.php' -exec cp -t "$CLI_VIEWS" {} +
chown -R www-data:www-data "$CLI_VIEWS"
find "$CLI_VIEWS" -type f -exec touch -d 2026-01-01 {} +
[ -n "$(find "$CLI_VIEWS" -type f -print -quit)" ] || { echo "✗ Немає консольних шаблонів для проби" >&2; exit 1; }
chown root:root "$GAMECON_APP/bootstrap/cache"
chmod 755 "$GAMECON_APP/bootstrap/cache"
echo "<?php return ['stale/package' => ['providers' => ['Stale\\\\Package\\\\Provider']]];" > "$GAMECON_APP/bootstrap/cache/packages.php"

src нова
deploy || fail "деплой не пройшов"
[ "$(cat "$GAMECON_APP/public/selftest.txt")" = нова ] || fail "код не оновився"
grep -q 'Нова версія' "$ROOT/log" || fail "версія сайту не зросла"
healthy "після деплою"
version() { (cd "$GAMECON_APP" && php -r '$r = require "bootstrap/cache/config.php"; echo $r["release"]["version"], " ", $r["release"]["codename"];'); }
VERSION="$(version)"
echo "✓ Деплой проходить і лікує теку після невдалих спроб"

SMOKE=1 src зламана
if deploy; then fail "зламану версію прийнято"; fi
grep -q 'САЙТ НЕ ОНОВЛЕНО' "$ROOT/log" || fail "немає явного попередження"
[ "$(cat "$GAMECON_APP/public/selftest.txt")" = нова ] || fail "відкат не повернув попередню версію"
healthy "після відкату"
[ "$(version)" = "$VERSION" ] || fail "відкат не повернув версію сайту"
echo "✓ Зламана версія відкочується сама, і про це сказано прямо"
