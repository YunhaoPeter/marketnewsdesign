#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
BUILD_DIR="${OCB_BUILD_DIR:-/tmp/ocb-market-intel-build}"
IMAGE="${OCB_IMAGE:-ocb-market-intel-demo:1.0.0}"

if ! docker info >/dev/null 2>&1; then
  echo "Docker daemon 未运行，请先启动 Docker Desktop。"
  exit 1
fi

mkdir -p "$BUILD_DIR"
rsync -a --delete \
  --exclude node_modules \
  --exclude dist \
  --exclude runtime \
  --exclude '*.pen' \
  --exclude '.git' \
  "$ROOT_DIR/" "$BUILD_DIR/"

docker build --tag "$IMAGE" "$BUILD_DIR"

cd "$ROOT_DIR"
docker compose up -d --no-build

echo
echo "本地 Demo 已启动：http://127.0.0.1:8080"
echo "演示账号：analyst / demo123"
echo "管理员：admin / admin123"
