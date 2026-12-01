@echo off
title Samarth - Connect Local Supabase (Encrypted)
color 0a

echo =====================================================================
echo        Samarth - Connect Local Environment (DPAPI Encrypted)
echo =====================================================================
echo.
echo Sensitive keys (Anon key prompt hidden, Encryption KEK ^& AI Key)
echo are encrypted via Windows Data Protection (DPAPI) inside .env.local.
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\connect_supabase.ps1"

echo.
pause
