#!/usr/bin/env bash
# Викладка поточного коміту на VDS: ./deploy/deploy.sh [git-ref]
# Потрібні змінні VDS_HOST, VDS_PORT, VDS_USER і SSH-ключ (VDS_KEY_FILE, за замовчуванням ~/.ssh/vds).
set -euo pipefail

REF="${1:-HEAD}"
KEY="${VDS_KEY_FILE:-$HOME/.ssh/vds}"
SSH=(ssh -i "$KEY" -p "${VDS_PORT:-22}" -o StrictHostKeyChecking=accept-new "$VDS_USER@$VDS_HOST")

cd "$(git rev-parse --show-toplevel)"
REVISION="$(git rev-parse --short "$REF") $(git log -1 --format=%s "$REF")"

echo "→ Синхронізація $REVISION"
# Агент має писати в дерево коду (інакше rsync code 23 на файлах від monsory).
"${SSH[@]}" 'sudo find /var/www/gamecon \( -path /var/www/gamecon/storage -o -path /var/www/gamecon/bootstrap/cache \) -prune -o -exec chown -h "$(id -un)":www-data {} + && sudo find /var/www/gamecon -path /var/www/gamecon/storage -prune -o ! -type l -exec chmod ug+rwX {} + && sudo chmod 640 /var/www/gamecon/.env 2>/dev/null || true'

TMP="$(mktemp -d)"
chmod 2775 "$TMP"
git archive "$REF" | tar -x -C "$TMP"
echo "$REVISION" > "$TMP/REVISION"

rsync -az --delete \
    --exclude='/.env' --exclude='/storage/' --exclude='/vendor/' --exclude='/node_modules/' \
    --exclude='/public/build/' --exclude='/public/storage' --exclude='/deploy/release-extra.json' --exclude='/bootstrap/cache/*.php' \
    -e "ssh -i $KEY -p ${VDS_PORT:-22}" "$TMP/" "$VDS_USER@$VDS_HOST:/var/www/gamecon/"
rm -rf "$TMP"

# INSTALL_LIBRETRANSLATE=1 ./deploy/deploy.sh — заодно поставити LibreTranslate (deploy/libretranslate.sh).
LT=0; [ "${INSTALL_LIBRETRANSLATE:-}" = 1 ] && LT=1
"${SSH[@]}" 'mkdir -p /var/www/gamecon/storage/{app/public,framework/{cache,sessions,views},logs} && INSTALL_LIBRETRANSLATE='"$LT"' bash /var/www/gamecon/deploy/remote.sh'
