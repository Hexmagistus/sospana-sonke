@echo off
cd /d "%~dp0"
echo ==================================================
echo   Sospana Sonke - sync (pull) then push
echo ==================================================
echo.
taskkill /F /IM git.exe >nul 2>&1
ping -n 3 127.0.0.1 >nul
if exist ".git\index.lock" del /f /q ".git\index.lock"
if exist ".git\HEAD.lock" del /f /q ".git\HEAD.lock"
if exist ".git\config.lock" del /f /q ".git\config.lock"
if exist ".git\refs\heads\main.lock" del /f /q ".git\refs\heads\main.lock"
if exist ".git\stale-index.lock" del /f /q ".git\stale-index.lock"
if exist ".git\stale-HEAD.lock" del /f /q ".git\stale-HEAD.lock"
echo Pulling latest (daily opportunities refresh etc.)...
git pull --no-rebase -c core.autocrlf=false origin main > update-log.txt 2>&1
echo Committing your changes...
git add -A
git -c commit.gpgsign=false -c user.email="lungani@sospana-sonke.local" -c user.name="Lungani Tshabalala" commit -m "Local changes from Sospana Sonke workstation" >> update-log.txt 2>&1
echo Uploading to GitHub...
git push origin main >> update-log.txt 2>&1
echo. >> update-log.txt
echo === recent commits === >> update-log.txt
git log --oneline -6 >> update-log.txt 2>&1
echo.
type update-log.txt
echo.
echo --------------------------------------------------
echo Finished. (If it says "nothing to commit", that's fine - the pull still synced you.)
echo --------------------------------------------------
pause
