@echo off

cd /d "%~dp0"

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-windows.ps1" %*

set "VEZQUILL_EXIT_CODE=%errorlevel%"
if not "%VEZQUILL_EXIT_CODE%"=="0" pause
exit /b %VEZQUILL_EXIT_CODE%
