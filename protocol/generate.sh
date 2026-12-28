#!/usr/bin/env bash
# Робить код протоколу для сервера (Go). Застосунок додасть свій рядок, коли з’явиться.
# Потрібні: python з grpcio-tools 1.76, protoc-gen-go 1.36.12.
set -euo pipefail
cd "$(dirname "$0")"
PATH="$PATH:$(go env GOPATH)/bin"
rm -rf ../server/gamepb
mkdir -p ../server/gamepb
"${PYTHON:-python3}" -m grpc_tools.protoc -I. \
  --go_out=../server/gamepb --go_opt=paths=source_relative game.proto
