#!/usr/bin/env bash
# 一键安装依赖并启动服务 (Linux / macOS)
set -e
cd "$(dirname "$0")"

if ! command -v go >/dev/null 2>&1; then
  echo "未检测到 Go，请先安装 Go 1.22+：https://go.dev/dl/" >&2
  exit 1
fi

echo ">> 下载依赖 (go mod tidy)..."
go mod tidy

echo ">> 启动服务 (默认 :8080，可用 ADDR / DB_PATH 环境变量覆盖)..."
exec go run .
