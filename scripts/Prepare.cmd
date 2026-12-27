@echo off
cd /d "%~dp0"
"..\Runtime\win-x64\resources\app\core\runtime\reader\python.exe" -IB prepare-drive.py %*
pause
