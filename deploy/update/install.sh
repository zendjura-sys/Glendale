#!/usr/bin/env bash
# Один раз на сервері (root): вмикає команду «gamecon-update» і кнопку в Адмінка → Оновлення сайту.
#   bash /var/www/gamecon/deploy/update/install.sh <нік власника> [гілка]
# Кнопку побачить лише ця людина, і лише з кодом двоетапного входу. Повторний запуск змінює власника чи гілку.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "✗ Запустіть від root" >&2; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"; APP="${GAMECON_APP:-/var/www/gamecon}"
NICK="${1:?Вкажіть нік власника: bash install.sh nick}"; BRANCH="${2:-main}"
[[ "$BRANCH" =~ ^[A-Za-z0-9._/-]+$ ]] || { echo "✗ Дивна назва гілки" >&2; exit 1; }
OWNER_ID="$(cd "$APP" && php artisan site:owner "$NICK" | tail -1)"
[[ "$OWNER_ID" =~ ^[0-9]+$ ]] || { echo "✗ Немає адміністратора з ніком $NICK" >&2; exit 1; }
REPO=zendjura-sys/Glendale

install -d -m 700 /etc/gamecon
install -d -m 755 /var/lib/gamecon-deploy /usr/local/lib/gamecon
TOKEN_LINE="$(grep -E '^GH_TOKEN=' /etc/gamecon/update.conf 2>/dev/null || true)"
{ echo "REPO=$REPO"; echo "BRANCH=$BRANCH"; echo "APP=$APP"; echo "$TOKEN_LINE"; } > /etc/gamecon/update.conf
chmod 600 /etc/gamecon/update.conf
printf '{"owner_id":%s,"repo":"%s","branch":"%s"}\n' "$OWNER_ID" "$REPO" "$BRANCH" > /var/lib/gamecon-deploy/config.json
chmod 644 /var/lib/gamecon-deploy/config.json
install -m 755 "$HERE/gamecon-update" /usr/local/sbin/gamecon-update
install -m 755 "$HERE/../rollback.sh" /usr/local/lib/gamecon/rollback.sh

cat > /etc/systemd/system/gamecon-update.service <<UNIT
[Unit]
Description=GameCon: оновлення за запитом власника з адмінки
[Service]
Type=oneshot
Environment=HOME=/root
ExecStart=/usr/local/sbin/gamecon-update --from-site
TimeoutStartSec=45min
UNIT
cat > /etc/systemd/system/gamecon-update.path <<UNIT
[Unit]
Description=GameCon: чекати запит на оновлення
[Path]
PathExists=$APP/storage/app/deploy/request
[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now gamecon-update.path
echo "✅ Готово. Команда: gamecon-update (назад: gamecon-update rollback). Кнопка: Адмінка → Оновлення сайту."
echo "   Закритий репозиторій? Додайте рядок GH_TOKEN=… у /etc/gamecon/update.conf."
