@echo off
setlocal
cd /d "%~dp0"
title StreamSuite
where node >nul 2>&1
if errorlevel 1 (
 echo Install Node.js 22.17 or newer to use StreamSuite.
 pause
 exit /b 1
)
node --disable-warning=ExperimentalWarning launcher.mjs
if errorlevel 1 pause
