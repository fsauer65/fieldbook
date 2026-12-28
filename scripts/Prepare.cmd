@echo off
setlocal
set "target=win-x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "target=win-arm64"
if /i "%PROCESSOR_ARCHITEW6432%"=="ARM64" set "target=win-arm64"
rem Some x64 shells on Windows on Arm expose AMD64 without ARCHITEW6432.
if /i "%PROCESSOR_IDENTIFIER:~0,3%"=="ARM" set "target=win-arm64"
"%~dp0..\Runtime\%target%\resources\app\core\runtime\reader\python.exe" -IB "%~dp0init.py" %*
set "status=%errorlevel%"
if "%~1"=="" pause
exit /b %status%
