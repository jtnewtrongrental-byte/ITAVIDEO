@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\bootstrap.ps1" -InstallAutostart -Start
echo.
echo ITA Meet setup has finished. If a browser did not open, double-click the ITAVIDEO desktop shortcut.
pause
