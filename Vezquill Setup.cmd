@echo off

cd /d "%~dp0"

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-windows.ps1" %*

set "LEMMATA_EXIT_CODE=%errorlevel%"
if not "%LEMMATA_EXIT_CODE%"=="0" pause
exit /b %LEMMATA_EXIT_CODE%
