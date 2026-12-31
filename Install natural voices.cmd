@echo off
setlocal
cd /d "%~dp0"
title StreamSuite - Optional natural voices
echo This optional download installs local Kokoro voices in %LOCALAPPDATA%\StreamSuite\Kokoro-1
echo Keep 1 GB free during setup. The temporary files are removed afterward.
node voices/install.mjs
if errorlevel 1 (
  echo Setup failed. Your browser voices are still available.
  pause
  exit /b 1
)
echo Refresh StreamSuite and open TTS settings beside the speaker.
pause
