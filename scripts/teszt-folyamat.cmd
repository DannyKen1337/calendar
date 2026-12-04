@echo off
rem A futo tesztek haladasa (tests/e2e/folyamat.mjs)
chcp 65001 >nul
title Tavern tesztek
cd /d "%~dp0.."
node tests/e2e/folyamat.mjs
pause
