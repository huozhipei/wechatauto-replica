"""把微信本地数据库监听转换为面向网页的 JSON Lines 事件流。"""
from __future__ import annotations

import json
import os
import sys
import threading
import time
from typing import Any

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from wechatauto.db import Listener, WeChatDB
from wechat_status import require_wechat


def emit(kind: str, payload: Any) -> None:
    """向 Node.js 输出一行 JSON；stdout 只承载协议，日志写入 stderr。"""
    print(json.dumps({"event": kind, "data": payload}, ensure_ascii=False, default=str), flush=True)


def timestamp(value: Any) -> float:
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def clean_message(db: WeChatDB, message: dict, self_username: str, self_display: str = "我") -> dict:
    """把数据库消息压缩为前端需要的稳定字段，并补充发送者名称。"""
    sender_username = message.get("sender_username") or ""
    sender_name = db.get_nickname(sender_username) if sender_username else "未知联系人"
    if sender_username == self_username:
        sender_name = self_display
    return {
        "local_id": message.get("local_id"),
        "sort_seq": message.get("sort_seq"),
        "type": message.get("type") or "未知消息",
        "content": str(message.get("content") or ""),
        "create_time": timestamp(message.get("create_time")),
        "sender_username": sender_username,
        "sender": {"username": sender_username, "name": sender_name},
        "isMine": sender_username == self_username,
    }


def build_contacts(db: WeChatDB) -> list[dict]:
    """读取会话和联系人名称，不扫描消息分片。"""
    contacts = []
    for session in db.get_sessions(limit=500):
        username = session.get("username") or ""
        if not username:
            continue
        name = db.get_nickname(username)
        contacts.append({
            "username": username,
            "name": name or username,
            "nickname": name,
            "summary": session.get("summary") or "",
            "unread": int(session.get("unread") or 0),
            "last_time": timestamp(session.get("last_time")),
        })
    return contacts


def build_snapshot(db: WeChatDB, self_username: str, self_display: str, message_limit: int = 80) -> dict:
    """读取会话列表和每个会话的最近消息，生成网页初始快照。"""
    contacts = build_contacts(db)
    messages = {}
    for contact in contacts:
        username = contact["username"]
        rows = db.get_messages(username, limit=message_limit)
        # 数据库返回倒序，网页按时间从早到晚展示。
        messages[username] = [clean_message(db, row, self_username, self_display) for row in reversed(rows)]
    return {"self": db.get_self_info(), "contacts": contacts, "messages": messages}


def main() -> None:
    """初始化数据库，先输出快照，再持续输出 Listener 的增量消息。"""
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except AttributeError:
        pass

    try:
        state = require_wechat()
        if os.environ.get("WECHAT_SESSION") and state["session"] != os.environ["WECHAT_SESSION"]:
            raise RuntimeError("微信登录会话已变化，正在重新连接。")
        db = WeChatDB(
            db_dir=os.environ.get("WECHAT_DB_DIR") or None,
            account=os.environ.get("WECHAT_ACCOUNT") or None,
        )
        if db.account != state["account"]:
            raise RuntimeError("数据库账号与当前微信登录账号不一致。")
        self_info = db.get_self_info()
        self_username = self_info.get("username") or db.wxid
        self_display = self_info.get("remark") or self_info.get("nick_name") or "我"
        output_lock = threading.Lock()

        def safe_emit(kind: str, payload: Any) -> None:
            with output_lock:
                emit(kind, payload)

        def on_message(row: dict, _listener: Listener) -> None:
            username = row.get("username") or ""
            message = clean_message(db, row, self_username, self_display)
            safe_emit("message", {"username": username, "message": message})

        listener = Listener(db, interval=float(os.environ.get("WECHAT_LISTEN_INTERVAL", "1.0")))
        listener.add_all(on_message, discover=True)
        emit("snapshot", build_snapshot(db, self_username, self_display))
    except Exception as exc:
        emit("bridge-error", {"message": str(exc), "kind": type(exc).__name__})
        return
    listener.start()
    safe_emit("status", {"status": "connected", "account": self_info})

    last_snapshot = time.monotonic()
    previous_contacts = None
    try:
        while True:
            time.sleep(1.0)
            if time.monotonic() - last_snapshot < 5.0:
                continue
            last_snapshot = time.monotonic()
            current_contacts = build_contacts(db)
            compact = [(c["username"], c["summary"], c["unread"], c["last_time"]) for c in current_contacts]
            if compact != previous_contacts:
                previous_contacts = compact
                safe_emit("contacts", {"contacts": current_contacts})
    except KeyboardInterrupt:
        pass
    finally:
        listener.stop()


if __name__ == "__main__":
    main()
