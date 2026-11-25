@echo off
chcp 65001 >nul
cd /d %~dp0
set PY="D:\KimiData\daimon-share\daimon\runtime\python\.venv\Scripts\python.exe"

echo ==========================================
echo   QiongLang Chat - publish to 777easyrent.cn
echo ==========================================
echo.

echo [1/3] Packing...
tar -czf chatroom.tar.gz --exclude=node_modules server.js package.json package-lock.json public deploy
if errorlevel 1 goto err

echo [2/3] Uploading...
%PY% remote.py put chatroom.tar.gz /root/chatroom.tar.gz
if errorlevel 1 goto err

echo [3/3] Updating server and restarting app...
%PY% remote.py "cd /opt/qionglang-chat && tar -xzf /root/chatroom.tar.gz && npm ci --omit=dev && pm2 restart qionglang-chat && pm2 save && curl -s -o /dev/null -w 'local-check:%%{http_code}\n' http://127.0.0.1:3001/"
if errorlevel 1 goto err

echo.
echo [OK] Published: https://777easyrent.cn
pause
exit /b 0

:err
echo.
echo [FAIL] Publish failed. Check the errors above.
pause
exit /b 1
