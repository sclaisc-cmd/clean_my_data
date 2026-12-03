@echo off
chcp 65001 >nul
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
    echo [Clean My Data] 找不到 Python！請先安裝 Python 3.10 以上版本，並勾選「Add Python to PATH」。
    echo 下載網址：https://www.python.org/downloads/
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo [Clean My Data] 正在建立 Python 虛擬環境...
    python -m venv .venv
)

".venv\Scripts\python.exe" -c "import uvicorn" 2>nul
if errorlevel 1 (
    echo [Clean My Data] 正在安裝離線套件...
    ".venv\Scripts\pip.exe" install -r requirements.txt
)

echo [Clean My Data] 正在啟動本地去敏工具（100%% 離線執行）...
".venv\Scripts\python.exe" run.py
if errorlevel 1 pause
