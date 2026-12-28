#!/usr/bin/env bash
# Node.js для збірки сайту: окрема копія в /opt/gamecon-node, системний Node не чіпаємо.
# Друкує теку з node і npm (решта повідомлень — у stderr): PATH="$(bash deploy/node.sh):$PATH"
#
# Оновити версію: NODE_VERSION і обидві суми з https://nodejs.org/dist/v<версія>/SHASUMS256.txt
# (рядки linux-x64.tar.xz і linux-arm64.tar.xz).
set -euo pipefail

NODE_VERSION=26.15.1
SHA_X64=382e7f8a496c242fcfa2063d23d7904cb5b0629a6cb059e26548f047511e41ae
SHA_ARM64=47740c479c839dec174bfffccda8207540211c4d33031759fa168472f2fa6420
ROOT="${GAMECON_NODE_ROOT:-/opt/gamecon-node}"

case "$(uname -m)" in
    x86_64) ARCH=x64 SHA=$SHA_X64 ;;
    aarch64) ARCH=arm64 SHA=$SHA_ARM64 ;;
    *) ARCH='' SHA='' ;;
esac
NAME="node-v$NODE_VERSION-linux-$ARCH"
BIN="$ROOT/$NAME/bin"

install_node() {
    [ -n "$ARCH" ] || return 1
    local tmp sudo=''
    [ "$(id -u)" = 0 ] || sudo=sudo
    tmp=$(mktemp -d) || return 1
    echo "→ Node.js $NODE_VERSION → $ROOT" >&2
    # Розпаковуємо поруч і перейменовуємо: обірване встановлення не лишить напівпорожньої теки.
    if curl -fsSL --retry 3 --max-time 300 -o "$tmp/node.tar.xz" "https://nodejs.org/dist/v$NODE_VERSION/$NAME.tar.xz" \
        && echo "$SHA  $tmp/node.tar.xz" | sha256sum -c --quiet - >&2 \
        && $sudo mkdir -p "$ROOT" \
        && $sudo rm -rf "$ROOT/.new" && $sudo mkdir "$ROOT/.new" \
        && $sudo tar -xJf "$tmp/node.tar.xz" -C "$ROOT/.new" --no-same-owner \
        && $sudo mv "$ROOT/.new/$NAME" "$ROOT/$NAME"; then
        $sudo rmdir "$ROOT/.new" 2>/dev/null || true
        rm -rf "$tmp"
    else
        rm -rf "$tmp"
        return 1
    fi
}

if [ -x "$BIN/node" ] || install_node; then
    if "$BIN/node" -v >/dev/null 2>&1; then
        echo "$BIN"
        exit 0
    fi
fi

# Не вийшло поставити — годиться й системний, якщо його вистачає для збірки (вимога vite-plus).
if command -v node >/dev/null 2>&1 && node -e '
    const [a, b] = process.versions.node.split(".").map(Number);
    process.exit((a === 22 && b >= 18) || (a === 24 && b >= 11) || a >= 26 ? 0 : 1)'; then
    echo "⚠ Node.js $NODE_VERSION не встановлено, беремо системний $(node -v)" >&2
    dirname "$(command -v node)"
    exit 0
fi

echo "✗ Для збірки потрібен Node.js 22.18+, 24.11+ або 26+, а встановити $NODE_VERSION не вдалося" >&2
exit 1
