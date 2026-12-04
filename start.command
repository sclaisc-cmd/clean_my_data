#!/usr/bin/env bash
set -e

cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

PYTHON_BIN=""
for candidate in python3.14 python3.13 python3.12 python3.11 python3.10 python3; do
  if command -v "$candidate" >/dev/null 2>&1; then
    PYTHON_BIN="$candidate"
    break
  fi
done

if [ -z "$PYTHON_BIN" ]; then
  echo "[Clean My Data] 找不到 Python！請先安裝 Python 3.10–3.14（例如：brew install python@3.14）。"
  read -n 1 -s -r -p "按任意鍵關閉..."
  echo
  exit 1
fi

if [ ! -x ".venv/bin/python" ]; then
  echo "[Clean My Data] 使用 $PYTHON_BIN 建立虛擬環境..."
  "$PYTHON_BIN" -m venv .venv
fi

if ! ".venv/bin/python" -c "import uvicorn" >/dev/null 2>&1; then
  echo "[Clean My Data] 正在安裝離線套件..."
  ".venv/bin/pip" install -r requirements.txt
fi

echo "[Clean My Data] 正在啟動本地去敏工具（100% 離線執行）..."
set +e
".venv/bin/python" run.py
EXIT_CODE=$?

if [ "$EXIT_CODE" -ne 0 ]; then
  echo
  read -n 1 -s -r -p "程式發生錯誤（代碼 $EXIT_CODE），按任意鍵關閉..."
  echo
fi
exit "$EXIT_CODE"
