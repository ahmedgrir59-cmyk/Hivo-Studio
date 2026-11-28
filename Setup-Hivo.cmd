@echo off
setlocal DisableDelayedExpansion
title Hivo Studio - Setup
pushd "%~dp0"
if errorlevel 1 goto folder_error
where.exe node.exe >nul 2>nul
if errorlevel 1 goto node_missing
node.exe "%~dp0scripts\windows\setup.mjs"
set "HIVO_SETUP_EXIT=%errorlevel%"
echo.
pause
popd
exit /b %HIVO_SETUP_EXIT%

:node_missing
echo Node.js was not found. Install Node.js 24 with npm from:
echo https://nodejs.org/en/download/
echo Then close this window and double-click Setup-Hivo.cmd again.
pause
popd
exit /b 1

:folder_error
echo The Hivo project folder could not be opened. Extract the complete project to a writable local folder and retry.
pause
exit /b 1
