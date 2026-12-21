@echo off
setlocal DisableDelayedExpansion
set "vqSetup=%~dp0scripts\setup-windows.ps1"
cd /d "%SystemRoot%" || exit /b 1
rem Leave batch context before setup can uninstall this file.
(goto) 2>nul & "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%vqSetup%" %*
