"""只读检测微信进程和登录账号，不使用磁盘缓存作为在线依据。"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path


def result(status: str, message: str, **extra) -> dict:
    return {"status": status, "message": message, "pid": None, "account": None,
            "dbDir": None, "session": None, **extra}


def login_window_exists(pids: set[int]) -> bool:
    """只读已有窗口信息；不唤醒窗口、不热激活 UIA、不执行登录。"""
    import win32gui
    import win32process

    windows = []

    def collect(hwnd, _):
        if win32process.GetWindowThreadProcessId(hwnd)[1] in pids:
            windows.append(hwnd)
        return True

    win32gui.EnumWindows(collect, None)
    for hwnd in windows:
        if win32gui.GetClassName(hwnd) == "mmui::LoginWindow":
            return True
    # Qt 的原生窗口类可能只暴露空壳；已存在的 UIA 树可补充登录窗证据。
    if windows:
        import uiautomation as auto
        for hwnd in windows:
            control = auto.ControlFromHandle(hwnd)
            if control and control.ClassName == "mmui::LoginWindow":
                return True
    return False


def probe_wechat() -> dict:
    """从进程当前持有的 db_storage 文件确认账号，支持托盘和最小化。"""
    if sys.platform != "win32":
        return result("unknown", "微信状态检测仅支持 Windows。")
    try:
        import psutil
        processes = []
        for proc in psutil.process_iter(["name", "create_time"]):
            if (proc.info.get("name") or "").lower() == "weixin.exe":
                processes.append(proc)
    except Exception as exc:
        return result("unknown", f"无法检测微信进程：{exc}")
    if not processes:
        return result("not_running", "微信客户端未启动，请先打开微信并登录。")

    sessions = {}
    errors = []
    requested_account = os.environ.get("WECHAT_ACCOUNT", "").strip()
    requested_root = os.environ.get("WECHAT_DB_DIR", "").strip()
    for proc in processes:
        try:
            for opened in proc.open_files():
                path = Path(opened.path)
                parts = path.parts
                for index, part in enumerate(parts):
                    if part.lower() != "db_storage" or index < 2:
                        continue
                    if not path.name.lower().endswith((".db", ".db-wal", ".db-shm")):
                        continue
                    account = parts[index - 1]
                    root = str(Path(*parts[:index - 1]))
                    if requested_account and account.casefold() != requested_account.casefold():
                        continue
                    if requested_root and os.path.normcase(os.path.abspath(root)) != os.path.normcase(os.path.abspath(requested_root)):
                        continue
                    session = f"{proc.pid}:{proc.info['create_time']}:{root}:{account}"
                    sessions[session] = result("logged_in", "微信已启动并登录。", pid=proc.pid,
                                               account=account, dbDir=root, session=session)
        except psutil.NoSuchProcess:
            continue
        except (psutil.Error, OSError) as exc:
            errors.append(str(exc))

    if len(sessions) == 1:
        return next(iter(sessions.values()))
    if len(sessions) > 1:
        return result("unknown", "检测到多个微信登录账号，请通过 WECHAT_ACCOUNT 指定账号。")
    if errors:
        return result("unknown", "微信已启动，但无法读取登录状态；请检查运行权限。", detail="; ".join(errors))
    try:
        if login_window_exists({proc.pid for proc in processes}):
            return result("logged_out", "微信已启动但尚未登录，请在微信客户端完成登录。")
    except Exception:
        pass
    if requested_account or requested_root:
        return result("unknown", "微信已启动，但未检测到配置账号的登录会话，请检查登录账号和 WECHAT_ACCOUNT / WECHAT_DB_DIR。")
    # Windows 的句柄枚举可能不完整；没有数据库句柄不能直接断言已退出登录。
    return result("unknown", "微信已启动，暂无法确认登录状态，请完成登录后等待自动检测。")


class WeChatUnavailable(RuntimeError):
    """微信尚未具备操作条件。"""


def require_wechat() -> dict:
    state = probe_wechat()
    if state["status"] != "logged_in":
        raise WeChatUnavailable(state["message"])
    return state


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print(json.dumps(probe_wechat(), ensure_ascii=False), flush=True)
