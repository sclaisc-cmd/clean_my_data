@echo off
chcp 65001 >nul
cd /d "%~dp0"

set "PY_CMD="
where python >nul 2>nul
if not errorlevel 1 set "PY_CMD=python"
if defined PY_CMD goto found_python

where py >nul 2>nul
if not errorlevel 1 set "PY_CMD=py -3"
if defined PY_CMD goto found_python

echo [Clean My Data] 找不到 Python！請先安裝 Python 3.10 以上版本，並勾選「Add Python to PATH」。
echo 下載網址：https://www.python.org/downloads/
echo 亦可在 PowerShell 執行：winget install Python.Python.3.12
pause
exit /b 1

:found_python
if exist ".venv\Scripts\python.exe" goto check_deps
echo [Clean My Data] 正在建立 Python 虛擬環境...
%PY_CMD% -m venv .venv
if errorlevel 1 goto venv_fail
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
