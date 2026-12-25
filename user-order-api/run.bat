@echo off
rem 一键安装依赖并启动服务 (Windows)
cd /d "%~dp0"

where go >nul 2>nul
if errorlevel 1 (
  echo 未检测到 Go，请先安装 Go 1.22+: https://go.dev/dl/
  exit /b 1
)

echo ^>^> go mod tidy ...
go mod tidy || exit /b 1

echo ^>^> 启动服务 :8080 ...
go run .
