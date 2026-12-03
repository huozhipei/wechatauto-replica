import json
import os
import sys
from contextlib import redirect_stdout
from wechat_status import require_wechat, WeChatUnavailable

sys.stdin.reconfigure(encoding="utf-8")
sys.stdout.reconfigure(encoding="utf-8", errors="replace")

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

try:
    payload = json.load(sys.stdin)
    username = str(payload.get("username") or "").strip()
    content = str(payload.get("content") or "")
    if not username or not content:
        raise ValueError("Target username and message content are required.")
    if username.endswith("@chatroom"):
        raise ValueError("Mass assistant only supports individual contacts, not group chats.")
    with redirect_stdout(sys.stderr):
        from wechatauto import WeChatDB, WeChatGUI
        state = require_wechat()
        db = WeChatDB(db_dir=state["dbDir"], account=state["account"])
        if db.account != state["account"]:
            raise RuntimeError("数据库账号与当前微信登录账号不一致。")
        if not any(item.get("username") == username for item in db.search_contact(username)):
            raise ValueError("Target username was not found in the local contact database.")
        current = require_wechat()
        if current["session"] != state["session"]:
            raise WeChatUnavailable("微信登录会话已变化，请重新启动任务。")
        result = WeChatGUI().send_msg(content, who=username, verify=True)
    data = result.get("data") or {}
    if result.is_success:
        print(json.dumps({"ok": True}, ensure_ascii=False))
    else:
        response = {
            "ok": False,
            "uncertain": bool(data.get("submitted")),
            "error": str(result.get("message", "Send failed.")),
        }
        print(json.dumps(response, ensure_ascii=False))
        sys.exit(1)
except WeChatUnavailable as exc:
    print(json.dumps({"ok": False, "unavailable": True, "error": str(exc)}, ensure_ascii=False))
    sys.exit(1)
except Exception as exc:
    print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
    sys.exit(1)
