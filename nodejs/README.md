# Nuxt 微信实时监控

这是 `wechatauto-replica` 的网页端监控示例。Nuxt 服务端会启动 `scripts/wechat_bridge.py`，由 Python 复用 `wechatauto.db.WeChatDB` 和 `wechatauto.db.Listener`，通过 SSE 把联系人、历史消息和新增消息推送给浏览器。

## 启动

Python 需为 64 位，仓库根目录的 `.venv` 需已安装项目依赖。可以先启动网页；微信未启动或尚未登录时，页面会显示提示，登录后自动开始同步：

```powershell
cd C:\Users\admin\Desktop\wechatauto-replica\nodejs
npm install
npm run dev
```

打开 `http://localhost:3000`。如果 Python 不在仓库 `.venv`，可以配置：

```powershell
$env:WECHAT_PYTHON = 'C:\path\to\python.exe'
$env:WECHAT_DB_DIR = 'C:\path\to\WeChat\xwechat_files'
npm run dev
```

`WECHAT_ACCOUNT` 可选，用于指定多账号中的账号目录名。数据库解密失败时，请按根目录 `AGENTS.md` 的说明运行 `python -m wechatauto.diagnose_keys`。

## 运行结构

- `scripts/wechat_bridge.py`：读取初始会话和消息，并用 `Listener.add_all(discover=True)` 监听新增消息。
- `server/api/events.get.ts`：Nuxt SSE 接口。
- `server/utils/bridge.ts`：管理 Python 子进程、SSE 客户端和服务端内存状态。
- `pages/realtime-messages.vue`：实时消息模块，包含联系人、消息列表和监听状态。
- `pages/index.vue`：根路径重定向到实时消息模块。
- `pages/mass-assistant.vue`：独立群发助手模块，管理定时任务及逐联系人执行状态。
- `server/utils/mass-tasks.ts`：任务 CRUD、JSON 持久化及定时调度；任务数据保存在 `nodejs/.data/mass-tasks.json`。
- `server/api/mass-contacts.get.ts`：从本机微信通讯录读取可选联系人。
- `scripts/send_task_message.py`：调度到期后调用现有 GUI 发送 API，并尝试从本机数据库确认发送结果。

群发任务保存后默认为草稿，必须手动启动才会按计划时间执行。发送需要微信桌面客户端已登录、解锁且桌面可见；服务或电脑关闭期间无法执行到期任务。目标从本机通讯录加载，接口和发送器都按 username 校验。运行中可暂停，发送失败的目标可在继续任务时手动重试；发送结果不确定时不会自动重发。

任务支持设置发送间隔（1–3600 秒，默认 5 秒），旧任务默认补齐为 5 秒。第一位到期即开始执行，此后每位执行结束（成功或失败）后等待设定间隔，再处理下一位；最后一位结束后不额外等待。间隔等待中可以暂停任务，继续时仍遵守距上次执行结束的间隔。

## 微信状态检测

`GET /api/wechat-status` 返回客户端状态；`/api/state` 的 `wechat` 字段及 SSE 的 `wechat-status` 事件也携带相同信息。服务端每 3 秒检测一次（单次检测超时为 10 秒），区分 `not_running`（未启动）、`logged_out`（已发现登录窗口）、`logged_in`（已确认当前账号）和 `unknown`（权限不足、账号不明确或暂无充分证据）。

检测只读枚举 Weixin.exe 进程、当前持有的数据库文件及已有窗口信息，不使用磁盘数据库、密钥缓存或历史消息判断在线，不自动登录或唤醒微信。Qt 未暴露登录窗口、Windows 无法完整枚举文件句柄时显示“登录状态待确认”，不会把探测失败误报为未登录。这里检测的是本机客户端会话，不代表微信服务器网络连接状态。

微信退出或登录会话变化后，停止旧监听并清空页面旧账号数据；确认登录后重新建立监听。群发任务启动、通讯录读取及每次发送前均检查状态；运行中失去可用状态会暂停任务，保留尚未发送的目标，登录后需手动继续任务。

可运行以下回归检查（模拟进程及发送器，不操作真实微信）：

```powershell
# 在仓库根目录执行
.venv\Scripts\python.exe nodejs\scripts\test_wechat_status.py
cd nodejs
node scripts/test_wechat_lifecycle.mjs
npm run typecheck
```

真实环境验收：未启动微信时检查页面提示；打开登录窗口检查未登录/状态待确认提示；完成登录后检查自动同步；退出微信后检查旧数据清空；重新登录后检查监听恢复。GUI 发送仍需解锁且可见的桌面。
