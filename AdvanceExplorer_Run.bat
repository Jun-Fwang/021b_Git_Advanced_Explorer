@echo off
rem Advance Explorer without installing: downloads the latest portable exe from GitHub Releases
rem into the portable folder (not tracked by git) and runs it. See scripts\install.ps1.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install.ps1" -Portable %*
if errorlevel 1 pause
