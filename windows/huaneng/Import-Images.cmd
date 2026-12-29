@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
set "IMAGES=huaneng-erp-v3.5-kpi-20261226-amd64.tar.gz"
echo Huaneng ERP    Windows x64    Docker Linux containers
echo This step only imports images. It does not start or replace any service.
echo.
if not exist "%IMAGES%" (
    echo Missing image archive. Extract all ZIP contents to the same folder first.
    goto failed
)
docker version --format "{{.Server.Os}}/{{.Server.Arch}}" | findstr /i /x /c:"linux/amd64" >nul
if errorlevel 1 (
    echo This package requires an x64 Linux Docker engine.
    echo Check Docker Desktop and select Switch to Linux containers if needed.
    goto failed
)
echo Verifying SHA-256...
powershell.exe -NoLogo -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; if ((Get-FileHash -Algorithm SHA256 -LiteralPath $env:IMAGES).Hash -ne '6e7e8bb652cbb755c70483b196b5f5f2220bf1f7e9c5d07898f22f0aa29697f5') { exit 1 }"
if errorlevel 1 (
    echo SHA-256 check failed. Check the archive and Windows PowerShell.
    goto failed
)
docker image load --input "%IMAGES%"
if errorlevel 1 goto failed
docker image inspect --format "{{.Os}}/{{.Architecture}}" "huaneng-ezerp-backend:v3.5-kpi-20261226-amd64" | findstr /i /x /c:"linux/amd64" >nul
if errorlevel 1 goto failed
docker image inspect --format "{{.Os}}/{{.Architecture}}" "huaneng-ezerp-frontend:v3.5-kpi-20261226-amd64" | findstr /i /x /c:"linux/amd64" >nul
if errorlevel 1 goto failed
echo.
echo SUCCESS - both images are ready. Running services have not been changed.
echo See the included instructions before upgrading.
popd
pause
exit /b 0
:failed
echo.
echo Import failed. No deployment was started.
popd
pause
exit /b 1
