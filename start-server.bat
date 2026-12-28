@echo off
chcp 65001 >nul
setlocal
set "DIR=%~dp0"
set "NODE=node"
where node >nul 2>nul || set "NODE=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if not exist "%NODE%" if not "%NODE%"=="node" (
  echo 找不到 Node.js，请安装 Node.js 后再运行。
  pause
  exit /b 1
)
"%NODE%" "%DIR%serve.mjs" %*
pause
