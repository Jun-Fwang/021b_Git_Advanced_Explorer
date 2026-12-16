@echo off
rem Advance Explorer installer: downloads the latest setup.exe from GitHub Releases and runs it.
rem See scripts\install.ps1 for details.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install.ps1" %*
if errorlevel 1 pause
