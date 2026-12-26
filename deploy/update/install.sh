#!/usr/bin/env bash
# Один раз на сервері (root): вмикає команду «gamecon-update» і кнопку в Адмінка → Оновлення сайту.
#   sudo bash deploy/update/install.sh <нік власника> [гілка]
#   sudo bash deploy/update/install.sh - [гілка]     — лише команда, без кнопки
# Кнопку побачить лише ця людина, і лише з кодом двоетапного входу. Повторний запуск змінює власника чи гілку;
# без гілки лишається та, що вже записана на сервері.
# Хто запустив це через sudo, далі оновлює сайт без пароля — тільки «gamecon-update» і «gamecon-update rollback».
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "✗ Запустіть від root" >&2; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"; APP="${GAMECON_APP:-/var/www/gamecon}"
NICK="${1:?Вкажіть нік власника: bash install.sh nick}"; BRANCH="${2:-$(sed -n 's/^BRANCH=//p' /etc/gamecon/update.conf 2>/dev/null || true)}"; BRANCH="${BRANCH:-main}"
[[ "$BRANCH" =~ ^[A-Za-z0-9._/-]+$ ]] || { echo "✗ Дивна назва гілки" >&2; exit 1; }
if [ "$NICK" != - ]; then
    OWNER_ID="$(cd "$APP" && php artisan site:owner "$NICK" | tail -1)"
    [[ "$OWNER_ID" =~ ^[0-9]+$ ]] || { echo "✗ Немає адміністратора з ніком $NICK" >&2; exit 1; }
fi
REPO=zendjura-sys/Glendale

install -d -m 700 /etc/gamecon
install -d -m 755 /var/lib/gamecon-deploy /usr/local/lib/gamecon
TOKEN_LINE="$(grep -E '^GH_TOKEN=' /etc/gamecon/update.conf 2>/dev/null || true)"
{ echo "REPO=$REPO"; echo "BRANCH=$BRANCH"; echo "APP=$APP"; echo "$TOKEN_LINE"; } > /etc/gamecon/update.conf
chmod 600 /etc/gamecon/update.conf
install -m 755 "$HERE/gamecon-update" /usr/local/sbin/gamecon-update
install -m 755 "$HERE/../rollback.sh" /usr/local/lib/gamecon/rollback.sh

if [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != root ]; then
    RULE="$(mktemp)"
    printf '%s ALL=(root) NOPASSWD: /usr/local/sbin/gamecon-update "", /usr/local/sbin/gamecon-update rollback\n' "$SUDO_USER" > "$RULE"
    # Зламаний файл у sudoers.d вимкнув би sudo зовсім — спершу перевіряємо.
    visudo -cqf "$RULE" || { rm -f "$RULE"; echo "✗ Не вдалося дозволити команду для $SUDO_USER" >&2; exit 1; }
    install -m 440 -o root -g root "$RULE" /etc/sudoers.d/gamecon-update
    rm -f "$RULE"
    echo "✓ $SUDO_USER оновлює сайт без пароля"
fi
if [ "$NICK" = - ]; then
    echo "✅ Готово. Команда: gamecon-update (назад: gamecon-update rollback, журнал: gamecon-update log)."
    exit 0
fi

printf '{"owner_id":%s,"repo":"%s","branch":"%s"}\n' "$OWNER_ID" "$REPO" "$BRANCH" > /var/lib/gamecon-deploy/config.json
chmod 644 /var/lib/gamecon-deploy/config.json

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
