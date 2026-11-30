@echo off
title Samarth - Local Server
color 0b

echo =====================================================================
echo                Samarth - Privacy-First Career Workspace
echo =====================================================================
echo.

where node >nul 2>nul
if %errorlevel% neq 0 (
    color 0c
    echo [ERROR] Node.js is not found in your system PATH.
    echo Please install Node.js from https://nodejs.org/ and try again.
    echo.
    pause
    exit /b 1
)

cd /d "%~dp0"

if not exist ".env.local" (
    copy ".env.example" ".env.local" >nul 2>nul
    echo [INFO] Created .env.local from .env.example. Fill in your Supabase and API settings.
    echo.
)

if not exist "node_modules" (
    echo [INFO] Dependencies not found. Installing packages...
    call npm install
    if %errorlevel% neq 0 (
        color 0c
        echo [ERROR] Failed to install npm dependencies.
        pause
        exit /b 1
    )
)

echo [INFO] Starting Samarth server on http://localhost:3000 ...
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"
call npm run dev

pause
