@echo off
setlocal
set "target=win-x64"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" set "target=win-arm64"
if /i "%PROCESSOR_ARCHITEW6432%"=="ARM64" set "target=win-arm64"
rem Some x64 shells on Windows on Arm expose AMD64 without ARCHITEW6432.
if /i "%PROCESSOR_IDENTIFIER:~0,3%"=="ARM" set "target=win-arm64"
start "" "%~dp0Runtime\%target%\Fieldbook.exe"
