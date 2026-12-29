#!/usr/bin/env bash
# Strix: ШІ-перевірка безпеки НАШОГО коду. Запускати на своєму комп'ютері: потрібні Docker і ключ ШІ.
# Звіт лишається локально в strix_runs/ (у .gitignore). Не запускати в GitHub Actions: репозиторій
# публічний, тож знайдені вразливості побачили б усі.
#   export STRIX_LLM="anthropic/<модель>"  LLM_API_KEY="…"
#   scripts/strix.sh            — швидка перевірка коду
#   scripts/strix.sh standard   — довша й дорожча
set -euo pipefail
MODE="${1:-quick}"
case "$MODE" in quick | standard | deep) ;; *) echo "Режим: quick, standard або deep"; exit 1 ;; esac
command -v uvx >/dev/null || { echo "Потрібен uv: https://docs.astral.sh/uv/"; exit 1; }
docker info >/dev/null 2>&1 || { echo "Docker не запущено."; exit 1; }
: "${STRIX_LLM:?Вкажіть модель у STRIX_LLM}" "${LLM_API_KEY:?Вкажіть ключ у LLM_API_KEY}"
cd "$(dirname "$0")/.."
# Лише файли з git: .env та інші локальні секрети в пісочницю не потрапляють.
COPY="$(mktemp -d)"
trap 'rm -rf "$COPY"' EXIT
git archive HEAD | tar -x -C "$COPY"
STRIX_TELEMETRY=0 uvx --python 3.12 --from "strix-agent==1.8.1" strix -n -t "$COPY" --scan-mode "$MODE"
