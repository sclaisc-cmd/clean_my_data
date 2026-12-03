"""Local launcher for Clean My Data (127.0.0.1 only)."""

from __future__ import annotations

import argparse
import os
import socket
import threading
import time
import webbrowser

import uvicorn

from app.main import app


def _find_free_port(host: str, start_port: int = 8765, max_tries: int = 30) -> int:
    for offset in range(max_tries):
        port = start_port + offset
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(0.2)
            if sock.connect_ex((host, port)) != 0:
                return port
    return start_port


def main() -> None:
    parser = argparse.ArgumentParser(description="Clean My Data local offline PII redaction server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=0, help="Port to bind (0 = auto starting at 8765)")
    parser.add_argument("--no-browser", action="store_true", help="Do not automatically open browser")
    args = parser.parse_args()

    port = args.port if args.port > 0 else _find_free_port(args.host, 8765)
    url = f"http://{args.host}:{port}"
    print(f"Clean My Data 已啟動於本機位址：{url}")
    print("所有資料僅在本機處理，不會上傳至任何外部伺服器。按 Ctrl+C 或點介面「退出程式」即可關閉。")

    config = uvicorn.Config(app, host=args.host, port=port, log_level="warning")
    server = uvicorn.Server(config)

    def _shutdown_handler() -> None:
        server.should_exit = True
        # Ensure keep-alive browser sockets cannot stall exit
        fallback = threading.Timer(1.5, lambda: os._exit(0))
        fallback.daemon = True
        fallback.start()

    app.state.shutdown_handler = _shutdown_handler

    if not args.no_browser:
        def _open_browser() -> None:
            time.sleep(0.9)
            webbrowser.open(url)

        threading.Thread(target=_open_browser, daemon=True).start()

    server.run()


if __name__ == "__main__":
    main()
