@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ==== Administrador del hogar ====
docker compose down
docker compose up -d --build
if errorlevel 1 (echo ERROR: abre Docker Desktop e intenta de nuevo. & pause & exit /b 1)
echo.
echo Preparando base de datos y usuarios... GUARDA las claves temporales que aparezcan:
echo.
timeout /t 15 /nobreak >nul
docker compose logs --no-color
echo.
echo Listo. Abre http://localhost:8080
start http://localhost:8080
pause
