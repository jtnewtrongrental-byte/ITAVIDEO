@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\bootstrap.ps1" -InstallAutostart -Start
echo.
echo ITA Meet is installed on this PC and will start at every sign-in.
echo App: http://localhost/ITAVIDEO
pause
