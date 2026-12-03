"""验证微信状态分类，模拟进程和窗口，不启动或操作微信。"""
import os
import unittest
from types import SimpleNamespace
from unittest.mock import patch

import psutil
import wechat_status as status


def process(pid=100, account="wxid_test_abcd", error=None):
    class Process:
        info = {"name": "Weixin.exe", "create_time": 1000.0}

        def open_files(self):
            if error:
                raise error
            return [] if account is None else [SimpleNamespace(path=rf"C:\WeChat\{account}\db_storage\contact\contact.db")]

    proc = Process()
    proc.pid = pid
    return proc


class StatusTests(unittest.TestCase):
    def probe(self, processes, login=False, env=None):
        with patch.dict(os.environ, env or {}, clear=True), patch.object(psutil, "process_iter", return_value=processes), patch.object(status, "login_window_exists", return_value=login):
            return status.probe_wechat()

    def test_stopped_even_if_cached_databases_exist(self):
        self.assertEqual(self.probe([])["status"], "not_running")

    def test_login_window(self):
        self.assertEqual(self.probe([process(account=None)], login=True)["status"], "logged_out")

    def test_running_without_login_evidence_is_unknown(self):
        self.assertEqual(self.probe([process(account=None)])["status"], "unknown")

    def test_current_database_handle_confirms_login(self):
        result = self.probe([process()])
        self.assertEqual(result["status"], "logged_in")
        self.assertEqual(result["account"], "wxid_test_abcd")
        self.assertEqual(result["dbDir"], r"C:\WeChat")

    def test_access_denied_is_not_logged_out(self):
        self.assertEqual(self.probe([process(error=psutil.AccessDenied(100))])["status"], "unknown")

    def test_multiple_accounts_need_selection(self):
        self.assertEqual(self.probe([process(), process(200, "wxid_other_abcd")])["status"], "unknown")

    def test_selected_account(self):
        result = self.probe([process(), process(200, "wxid_other_abcd")], env={"WECHAT_ACCOUNT": "wxid_other_abcd"})
        self.assertEqual(result["pid"], 200)
        self.assertEqual(result["account"], "wxid_other_abcd")

    def test_configured_account_cannot_use_other_account(self):
        result = self.probe([process()], env={"WECHAT_ACCOUNT": "wxid_missing"})
        self.assertEqual(result["status"], "unknown")

    def test_wrong_database_root(self):
        self.assertEqual(self.probe([process()], env={"WECHAT_DB_DIR": r"D:\WeChat"})["status"], "unknown")

    def test_restart_changes_session(self):
        self.assertNotEqual(self.probe([process()])["session"], self.probe([process(200)])["session"])

    def test_unavailable_guard(self):
        with patch.object(status, "probe_wechat", return_value=status.result("logged_out", "尚未登录")):
            with self.assertRaisesRegex(status.WeChatUnavailable, "尚未登录"):
                status.require_wechat()

    def test_process_scan_error_is_unknown(self):
        with patch.object(psutil, "process_iter", side_effect=OSError("scan failed")):
            self.assertEqual(status.probe_wechat()["status"], "unknown")


if __name__ == "__main__":
    unittest.main()
