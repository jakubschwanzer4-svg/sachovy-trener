@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Instaluji potrebne soucasti...
python -m pip install chess requests pyinstaller
echo.
echo Sestavuji aplikaci, chvili to potrva...
python -m PyInstaller --onefile --windowed --icon ikona.ico --name "Sachovy trener" trener_sachovnice.pyw
if errorlevel 1 goto chyba
copy /y stockfish*.exe dist\ >nul
echo.
echo HOTOVO. Aplikace je ve slozce dist (Sachovy trener.exe a Stockfish).
echo Cele obsah slozky dist muzes presunout kamkoli.
explorer dist
pause
exit /b
:chyba
echo.
echo Neco se pokazilo. Vyfot toto okno a posli mi ho.
pause
