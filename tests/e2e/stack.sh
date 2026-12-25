#!/usr/bin/env bash
# Усе, що потрібно e2e-тестам, на цьому ж комп'ютері: сайт, живі події (Reverb), голос і відео (LiveKit),
# підставний банк. Робочого сайту не торкається. Змінні — .env чи оточення (див. .github/workflows/tests.yml).
#   source tests/e2e/env.sh && bash tests/e2e/stack.sh && (cd tests/e2e && npx playwright test --trace off)
set -euo pipefail
cd "$(dirname "$0")/../.."
LOGS="${E2E_LOGS:-storage/logs}"; mkdir -p "$LOGS"
VERSION=1.14.1
SHA=29343c0fec9fd0ef87e68fd339eb7aae4b8c9c22217db7b5695bb0290f91eb54
BIN="${LIVEKIT_BIN:-$HOME/.cache/gamecon-e2e/livekit-server}"

if [ ! -x "$BIN" ]; then
    mkdir -p "$(dirname "$BIN")"
    curl -fsSL -o "$BIN.tgz" "https://github.com/livekit/livekit/releases/download/v$VERSION/livekit_${VERSION}_linux_amd64.tar.gz"
    echo "$SHA  $BIN.tgz" | sha256sum -c -
    tar -xzf "$BIN.tgz" -C "$(dirname "$BIN")" livekit-server
fi

# Чиста база щоразу: сім'ї, дзвінки й підписки минулого прогону заважали б новому.
case "$DB_DATABASE" in *e2e*.sqlite) ;; *) echo "✗ $DB_DATABASE — не тестова база" >&2; exit 1 ;; esac
if [ -f "$LOGS/e2e.pids" ]; then xargs -r kill < "$LOGS/e2e.pids" 2>/dev/null || true; sleep 1; fi
rm -f "$DB_DATABASE"; touch "$DB_DATABASE"
php artisan cache:clear > /dev/null
php artisan migrate --force > "$LOGS/e2e-db.log"
php artisan db:seed --class=E2eSeeder --force >> "$LOGS/e2e-db.log"

start() { name=$1; shift; nohup "$@" > "$LOGS/e2e-$name.log" 2>&1 & echo $! >> "$LOGS/e2e.pids"; }
: > "$LOGS/e2e.pids"
start bank node tests/e2e/fakes/monobank.mjs
start livekit "$BIN" --dev --bind 127.0.0.1 --node-ip 127.0.0.1 --keys "$LIVEKIT_API_KEY: $LIVEKIT_API_SECRET"
start reverb php artisan reverb:start --host=127.0.0.1 --port="$REVERB_PORT"
# Сервер PHP напряму, без `artisan serve`: та обгортка розбирає журнал шести робітників і може впасти на незрозумілому рядку.
# Якщо сайт усе ж зупиниться посеред тестів, код завершення буде в e2e-site.log.
ROUTER="$PWD/vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php"
start site bash -c 'cd public; trap "kill \$pid" TERM; PHP_CLI_SERVER_WORKERS=6 php -S 127.0.0.1:8134 "$0" & pid=$!; code=0; wait $pid || code=$?; echo "Сайт зупинився, код $code"' "$ROUTER"

for url in http://127.0.0.1:8134/login http://127.0.0.1:7880/ http://127.0.0.1:8136/api/merchant/pubkey; do
    for i in $(seq 1 40); do curl -sf -o /dev/null "$url" && continue 2; sleep 0.5; done
    echo "✗ Не відповідає $url" >&2; tail -n 30 "$LOGS"/e2e-*.log >&2; exit 1
done
echo "✓ Сайт, події, відео й банк працюють"
