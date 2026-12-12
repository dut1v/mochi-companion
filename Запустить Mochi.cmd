@echo off
rem Starts Mochi. Keep this window open while she runs; closing it closes her.
title Mochi
cd /d "%~dp0"
call npm.cmd run dev
if errorlevel 1 (
  echo.
  echo Mochi could not start. Read the messages above.
  pause
)
