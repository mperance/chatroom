@echo off
chcp 65001 >nul
title 局域网多媒体聊天室 - 运行中（请勿关闭本窗口）
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel% neq 0 (
    echo 【错误】未检测到 Node.js 环境！请举手让老师检查。
    pause
    exit /b 1
)

cls
echo ====================================================
echo      小学五年级 Vibe Coding 局域网聊天室服务
echo ====================================================
echo 服务正在启动中，请稍候...
echo.

node server.js
pause
