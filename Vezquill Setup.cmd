@echo off
setlocal DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
rem Leave batch context before setup can uninstall this file.
(goto) 2>nul & "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-windows.ps1" %*
