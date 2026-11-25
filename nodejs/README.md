# Nuxt 微信实时监控

这是 `wechatauto-replica` 的网页端监控示例。Nuxt 服务端会启动 `scripts/wechat_bridge.py`，由 Python 复用 `wechatauto.db.WeChatDB` 和 `wechatauto.db.Listener`，通过 SSE 把联系人、历史消息和新增消息推送给浏览器。

## 启动

先确保微信桌面客户端已登录，Python 为 64 位，并且仓库根目录的 `.venv` 已安装项目依赖：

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
