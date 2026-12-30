@echo off
chcp 65001 >nul
cd /d "%~dp0"

call :detect_python
if defined PY_CMD goto found_python

echo [Clean My Data] 找不到 Python 3.10 以上版本！
choice /C YN /M "是否立即透過 winget 自動安裝 Python 3.12"
if errorlevel 2 goto no_python

where winget >nul 2>nul
if errorlevel 1 goto no_winget

echo [Clean My Data] 正在透過 winget 安裝 Python 3.12...
winget install -e --id Python.Python.3.12 --scope user --accept-package-agreements --accept-source-agreements
if errorlevel 1 goto winget_fail

call :detect_python
if defined PY_CMD goto found_python

echo [Clean My Data] Python 已安裝完成！請關閉並重新開啟視窗後，再執行 start.bat。
pause
exit /b 0

:no_winget
echo [Clean My Data] 此電腦找不到 winget，請手動下載安裝 Python 3.10 以上版本並勾選「Add Python to PATH」。
echo 下載網址：https://www.python.org/downloads/
pause
exit /b 1

:winget_fail
echo [Clean My Data] winget 安裝失敗，請改為手動下載安裝 Python 3.10 以上版本。
echo 下載網址：https://www.python.org/downloads/
pause
exit /b 1

:no_python
echo [Clean My Data] 已取消安裝。請自行安裝 Python 3.10 以上版本並勾選「Add Python to PATH」。
echo 下載網址：https://www.python.org/downloads/
pause
exit /b 1

:detect_python
set "PY_CMD="
python -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
if not errorlevel 1 set "PY_CMD=python"
if defined PY_CMD exit /b 0

py -3 -c "import sys; raise SystemExit(0 if sys.version_info >= (3, 10) else 1)" >nul 2>nul
if not errorlevel 1 set "PY_CMD=py -3"
if defined PY_CMD exit /b 0

if exist "%LOCALAPPDATA%\Programs\Python\Python313\python.exe" set "PY_CMD=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
if defined PY_CMD exit /b 0
if exist "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" set "PY_CMD=%LOCALAPPDATA%\Programs\Python\Python312\python.exe"
if defined PY_CMD exit /b 0
if exist "%LOCALAPPDATA%\Programs\Python\Python311\python.exe" set "PY_CMD=%LOCALAPPDATA%\Programs\Python\Python311\python.exe"
if defined PY_CMD exit /b 0
if exist "%LOCALAPPDATA%\Programs\Python\Python310\python.exe" set "PY_CMD=%LOCALAPPDATA%\Programs\Python\Python310\python.exe"
if defined PY_CMD exit /b 0
if exist "%ProgramFiles%\Python312\python.exe" set "PY_CMD=%ProgramFiles%\Python312\python.exe"
exit /b 0

:found_python
if exist ".venv\Scripts\python.exe" goto check_deps
echo [Clean My Data] 正在建立 Python 虛擬環境...
"%PY_CMD%" -m venv .venv 2>nul
if not errorlevel 1 goto after_venv
%PY_CMD% -m venv .venv
if errorlevel 1 goto venv_fail
:after_venv
if not exist ".venv\Scripts\python.exe" goto venv_fail

:check_deps
".venv\Scripts\python.exe" -c "import uvicorn, zxingcpp" 2>nul
if not errorlevel 1 goto run_app
echo [Clean My Data] 正在安裝離線套件...
".venv\Scripts\pip.exe" install -r requirements.txt
if errorlevel 1 goto pip_fail

:run_app
echo [Clean My Data] 正在啟動本地去敏工具（100%% 離線執行）...
".venv\Scripts\python.exe" run.py
if errorlevel 1 pause
exit /b 0

:venv_fail
echo [Clean My Data] 建立虛擬環境失敗，請確認 Python 安裝完整。
pause
exit /b 1

:pip_fail
echo [Clean My Data] 安裝套件失敗，請檢查網路或錯誤訊息後重試。
pause
exit /b 1
