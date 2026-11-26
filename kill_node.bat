@echo off
chcp 65001 >nul
echo 正在检测并关闭残留的后台聊天室进程...
taskkill /f /im node.exe >nul 2>nul
echo 已清理完毕！现在可以重新运行 run.bat 启动聊天室了。
timeout /t 2 >nul