import json
import os
import sys
from contextlib import redirect_stdout
from wechat_status import require_wechat, WeChatUnavailable

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if root not in sys.path:
    sys.path.insert(0, root)

try:
    with redirect_stdout(sys.stderr):
        from wechatauto import WeChatDB
        state = require_wechat()
        db = WeChatDB(db_dir=state["dbDir"], account=state["account"])
        if db.account != state["account"]:
            raise RuntimeError("数据库账号与当前微信登录账号不一致。")
        conn = db._contact_conn()
        if conn is None:
            raise RuntimeError("The local WeChat contact database is unavailable.")
        try:
            rows = conn.execute(
                "SELECT username, nick_name, remark FROM contact "
                "WHERE username IS NOT NULL AND username <> '' "
                "ORDER BY remark, nick_name LIMIT 5000"
            ).fetchall()
        finally:
            conn.close()
        contacts = [
            {"username": row["username"], "name": row["remark"] or row["nick_name"] or row["username"]}
            for row in rows
            if row["username"] != db.wxid
            and not row["username"].endswith("@chatroom")
        ]
    print(json.dumps(contacts, ensure_ascii=False))
except Exception as exc:
    print(json.dumps({"error": str(exc)}, ensure_ascii=False))
    sys.exit(1)
