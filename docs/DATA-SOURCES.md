# PixelStand 数据来源（Day 0 占位）

> 状态：**尚未抓取**。本仓库的 `fixtures/` 目前为空；`tools/capture.mjs` 计划在 Day 1 实现并执行首次抓取。
> 抓取完成后，本文件补齐：端点清单、HTTP 状态、抓取时间（UTC+8）、字段表、CORS 说明与证据。

## 计划使用的公开端点（只读 GET，无钱包 / 无 API key / 不签名）

基础地址：`https://api.oroagents.com`

| 文件（计划） | 端点 | 用途 | 状态 |
|---|---|---|---|
| `fixtures/leaderboard.json` | `/v1/public/leaderboard` | 排行榜（`entries[]`：rank、分数、is_current_top、is_miner_banned、is_discarded、is_active_qualifier 等） | 待抓取 |
| `fixtures/races-current.json` | `/v1/public/races/current` | 当前 race（race_number、status、qualifier_count、winner_agent_name 等） | 待抓取 |
| `fixtures/suites-current.json` | `/v1/public/suites/current` | 当前 suite 与版本字段（benchmark、contract_version、runtime_version 等） | 待抓取 |
| `fixtures/agent-status.json` | `/v1/public/agent-versions/{id}/status` | 单个 agent 的 state / release_state / code_available_at 等 | 待抓取（P1） |
| `fixtures/agent-runs.json` | `/v1/public/agent-versions/{id}/runs` | 单个 agent 的评测 run 列表 | 待抓取（P1） |
| `fixtures/agent-problems.json` | `/v1/public/agent-versions/{id}/problems` | 单个 agent 的题目列表 | 待抓取（P1） |
| `fixtures/manifest.json` | — | captured_at、URL、HTTP 状态、sha256 | 待生成 |

## 已知约束（来自赛前方案实测记录，需 Day 1 抓取时复核）

- 未观察到 `Access-Control-Allow-Origin` 响应头 → 浏览器需经本地 `tools/serve.mjs` 的 `/api/*` 代理访问（代理计划 Day 3 实现）。
- `qualifying_closes_at`、`code_available_at` 等时间字符串无时区后缀，页面**原样展示**，不做时区换算或倒计时。
- 分数为 `null` 时在 UI 中显示 `—` / 「未揭晓」，**绝不显示为 0**。
