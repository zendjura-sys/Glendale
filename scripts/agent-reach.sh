#!/usr/bin/env bash
# Agent-Reach: читання відкритих сторінок (сайти, YouTube, Reddit…) для ШІ-агента. Лише читає.
# Ставимо з офіційного випуску на GitHub: пакет agent-reach на PyPI належить іншому проєкту.
set -euo pipefail
VERSION="v1.6.3"
command -v uv >/dev/null || { echo "Потрібен uv: https://docs.astral.sh/uv/"; exit 1; }
uv tool install --force --python 3.12 "git+https://github.com/Panniantong/Agent-Reach@${VERSION}"
agent-reach channels web --text 2>/dev/null || agent-reach channels web
