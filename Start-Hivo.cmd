@echo off
setlocal DisableDelayedExpansion
title Hivo Studio - Launcher
pushd "%~dp0"
if errorlevel 1 goto folder_error
where.exe node.exe >nul 2>nul
if errorlevel 1 goto node_missing
node.exe "%~dp0scripts\windows\start.mjs"
set "HIVO_START_EXIT=%errorlevel%"
if not "%HIVO_START_EXIT%"=="0" pause
popd
exit /b %HIVO_START_EXIT%

:node_missing
echo Node.js was not found. Install Node.js 24 from:
echo https://nodejs.org/en/download/
echo Then double-click Setup-Hivo.cmd once, followed by Start-Hivo.cmd.
pause
popd
exit /b 1

:folder_error
echo The Hivo project folder could not be opened. Extract the complete project to a writable local folder and retry.
pause
exit /b 1
