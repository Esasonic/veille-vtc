@echo off
chcp 65001 >nul
title Veille VTC
cd /d "%~dp0"
py -3 -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>&1
if not errorlevel 1 (
  py -3 veille.py %*
  goto fin
)
python -c "import sys; sys.exit(sys.version_info < (3, 9))" >nul 2>&1
if not errorlevel 1 (
  python veille.py %*
  goto fin
)
echo Python est absent. La page de telechargement va s'ouvrir.
echo Installez-le, puis relancez ce fichier.
start "" "https://www.python.org/downloads/"
:fin
pause
