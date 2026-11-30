@echo off
title Samarth - Save Local Key
color 0a

echo =====================================================================
echo        Samarth - Encrypt ^& Store Local API Key in .env.local
echo =====================================================================
echo.
echo Your key will be hidden while typing/pasting and encrypted with
echo Windows Data Protection (DPAPI) before saving to .env.local.
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\set_key.ps1"

echo.
pause
