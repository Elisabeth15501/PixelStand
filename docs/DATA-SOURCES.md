# PixelStand 数据来源（Day 1 已抓取）

> 状态：**已抓取真实快照**（`npm run capture`，2026-12-19T17:01:24.994Z / UTC+8 2026-12-20 01:01）。
> 本文记录：端点清单、HTTP 状态、抓取时间、字段表、SN118 字段映射与陷阱、CORS / robots 说明。
> 原始数据在 `fixtures/`；每个文件的字节数与 sha256 见 `fixtures/manifest.json`（由 `test/manifest.test.cjs` 校验）。

## 1. 端点清单（只读 GET，无 key / 无 cookie / 无钱包 / 不签名 / 无 POST）

### SN15 — ORO 公开 API（netuid 15，基础地址 `https://api.oroagents.com`）

| 文件 | 端点 | HTTP | 字节 | 用途 |
|---|---|---:|---:|---|
| `fixtures/leaderboard.json` | `/v1/public/leaderboard` | 200 | 53,908 | 排行榜（默认 `limit=100&offset=0`）：`entries[]`（rank、final_score、race_score、is_current_top、is_miner_banned、is_discarded、is_active_qualifier、outranked_by_agent_version_id、eliminated_at 等）+ `suite` 元数据 + `total / unique_miners / agents_submitted_24h / challenge_threshold` |
| `fixtures/races-current.json` | `/v1/public/races/current` | 200 | 41,532 | 当前 race：`race{race_number,status,qualifying_closes_at,race_started_at,race_completed_at,winner_*,qualifier_count,scored_count,qualifying_threshold}` + `qualifiers[]` |
| `fixtures/suites-current.json` | `/v1/public/suites/current` | 200 | 302 | 当前 suite 与版本字段（`benchmark_name`、`benchmark_number`、`environment.contract_version`、`runtime_version`） |
| `fixtures/agent-status.json` | `/v1/public/agent-versions/{id}/status` | 200 | 1,146 | 单个 agent：`state`、`release_state`、`code_available_at`、`final_score`、`race_score` 等 |
| `fixtures/agent-runs.json` | `/v1/public/agent-versions/{id}/runs` | 200 | 4,693 | 单个 agent 的评测 run 列表（P1 详情用） |
| `fixtures/agent-problems.json` | `/v1/public/agent-versions/{id}/problems` | 200 | 124,150 | 单个 agent 的题目列表（P1 详情用） |

- `{id}` 选取规则（确定性，见 `capture.mjs`）：`entries` 中 `is_current_top === true` 优先，否则 `rank === 1`，否则第一条。选中值写入 `manifest.subjects.sn15_agent_version_id`。
- 列表默认只返回前 100 名（`limit=100`）；`is_current_top` 的行可能在页外 → `champion=null` 时 UI 显示「冠军不在当前页」，**不按 rank 1 推断**。

### SN118 — Ditto 公开排行榜（netuid 118，`https://dittobench.ai`）

| 文件 | 端点 | HTTP | 字节 | 用途 |
|---|---|---:|---:|---|
| `fixtures/sn118-leaderboard.json` | `/api/v1/public/leaderboard` | 200 | 77,881 | 公开排行榜 JSON：`generated_at`、`count`、`entries[]`、`emissions{champion_agent_id, recipients[], crown_rules, champion_defense, …}`、`efficiency{active, …}`、`current_bench_version` 等 |

### `fixtures/manifest.json`（schema `pixelstand.manifest.v1`）

- 顶层：`captured_at`（ISO 8601 UTC）、`subjects.sn15_agent_version_id`、`files{}`。
- 每个文件：`source`（`sn15`/`sn118`）、`netuid`（15/118）、`url`、`http_status`、`bytes`、`sha256`、`bench_version`（SN118 = `current_bench_version`）、`generated_at`（SN118）、SN15 的 `suite_id` / `benchmark_number`、`subject_agent_version_id`。

## 2. 本次快照实测事实（2026-12-19T17:01:24.994Z）

### SN15

- suite：`suite_id=160`、`benchmark_name=ORO-Bench`、`benchmark_number=6`、`contract_version=oro.world.contract.8`、`runtime_version=4.0.0`。
- 榜单：`total=9098`、`unique_miners=1168`、`agents_submitted_24h=72`、`challenge_threshold≈0.1791`；本页 100 条。
- 本页角色：`is_current_top=true` 0 条（→ `champion=null`，页面显示「冠军不在当前页」）；`is_miner_banned=true` 0 条；`is_discarded=true` 0 条。
- 当前 race：`race_number=59`、`status="QUALIFYING_OPEN"`、`qualifying_closes_at="2026-12-19T19:00:00"`（**无时区后缀，原样展示**）、`race_started_at=null`、`race_completed_at=null`、`qualifier_count=122`、`scored_count=0`、`qualifying_threshold=0.55`。
- subject agent：rank 1 `Meridian`（`agent_version_id=06b2392a-82ed-7776-8000-750caa11de7c`）：`release_state="HIDDEN"` → `isSealed=true`；`code_available_at="2026-12-22T07:43:36.545883"`（原样字符串）；`state="ELIGIBLE"`、`is_closed=true`。
- 说明：封禁 / 冠军 / 封存会随赛程变化。本快照的看台钩子是「冠军不在当前页 + 榜首已封存」；封禁与「冠军=is_current_top」的判定逻辑由 T04–T06 的合成输入覆盖。

### SN118

- `generated_at=2026-12-19T17:00:57.272710Z`、`current_bench_version=20`、`emission_bench_version=19`、`count=25`、`entries` 25 行。
- `rank` 非空 13 行（1..13）；`rank:null` 12 行（未定稿 / 待确认）。
- **8 行 `rank:null` 且 `official_composite` 高于第 1 名**（第 1 名 quartz-47 = 0.803974；最高分 loom-mem = 0.825252，未定稿）。若按分数重排，榜首会算错 → 名次只认 `rank` 字段（T22）。
- `composite` 与 `official_composite` 在 10 行上不同；`rank` 顺序与 `composite` 降序不一致（按 `composite` 排榜首会变）→ `composite` 仅作溯源（T23）。
- `effective_composite` 25 行全为 `null`；`efficiency.active=false`、`cohort_size=0` → 显示「不适用（未启用）」，不写 0（T24）。
- `emission_eligible=true` 13 行，恰好等于 `rank` 非空的 13 行：行级资格 ≠ 冠军（T25）。
- 冠军：`emissions.champion_agent_id=8de1d4ed-700b-4330-ad81-664c9a5c97dd` = `quartz-47`（rank 1）；`champion_reward_eligible=true`、`provisional_champion=false`；`crown_rules={active:true, required_protocol:34, min_dethrone_confirmations:3, champion_standing_rank:3}`；`champion_defense`（含 `dethrones:false`、`challenger_lead`、`required_lead`、`shared_seed_count` 等）原样保存在 `ArenaState.crown`。
- 受益者 `emissions.recipients`（5 条，份额与名次**不单调**）：

  | role | agent | share_of_miner_pool | raw_rank |
  |---|---|---:|---:|
  | champion | quartz-47 | 0.50 | 3 |
  | tail | wren-mem | 0.20 | 2 |
  | tail | folio | 0.13 | 1 |
  | tail | sarutobi | 0.10 | 4 |
  | tail | sakura | 0.07 | 6 |

  → 页面只原样展示 `recipients`，**不假设「第 N 名对应某一份额」**。

## 3. SN118 字段映射（`app/adapter.js` `normalizeSN118`，对应 M2 §4.4）

| 源字段 | ArenaState 输出 | 展示标注 | 规则 |
|---|---|---|---|
| `rank`（1-based，可为 null） | `agents[].rank` | official | 仅非空时有名次；**绝不本地按分数重排**；未定稿行 `rank=null` 不进名次序列 |
| `official_composite` | `agents[].finalScore` / `officialComposite` | official | 唯一官方主分（“quality that ranks the board”） |
| `composite` | `agents[].compositeMedian` | official · 溯源 | 三验证者中位数，只做溯源角标，不参与排序 |
| `effective_composite` | `agents[].effectiveComposite` | official | 源为 null 则保持 null；`efficiency.active=false` → 文案「不适用（未启用）」 |
| `emission_eligible` | `agents[].emissionEligible` | official | 行级资格（= 已定稿且有名次），**不是冠军** |
| `emissions.champion_agent_id` | `champion{id,name,rank}`、`championOnPage`、该行 `role="champion"` | official | 冠军 = 共享种子对决（crown test）结果，非分数列；`crown.rules/defense` 原样 |
| `emissions.recipients[]` | `beneficiaries[{agentId, role, share, rawRank}]` | official | 原样、保序、不改写份额 |
| `generated_at` | `meta.upstreamGeneratedAt` | official | 原样字符串 |
| `current_bench_version` | `meta.benchVersion` / `meta.benchmarkNumber` | official | 快照为 20 |
| `efficiency.active` | `meta.efficiencyActive` | official | 快照为 false |
| `banned` / `HIDDEN` / `qualifying` / `race` / 封禁 / 封存 | `capabilities{phase,ban,seal,qualify}=false`，`race.phase="not_applicable"` | — | **不适用**：UI 不画封条、不画雾、不画阶段条 |

## 4. 约束与声明

- **CORS**：两个源均未返回 `Access-Control-Allow-Origin`（2026-12-20 复核响应头：SN15 仅 `Content-Type: application/json` + `x-content-type-options: nosniff`；SN118 为 Cloudflare + `Cache-Control: public, max-age=30, stale-while-revalidate=120`）→ 浏览器不能直连，live 模式必须经本地 `tools/serve.mjs` 只读代理（Day 3 实现），代理白名单只放行本文端点。
- **Ditto robots.txt**（2026-12-20 读取）：`User-agent: * / Allow: / / Allow: /api/ / Disallow: /*? / Crawl-delay: 5`，并写明 “All crawlers (including AI bots) are welcome on every page in the sitemap and on the public read API”。本项目只 GET 公开读 API、不抓查询串变体。
- **时间**：`qualifying_closes_at`、`code_available_at` 无时区后缀；`generated_at` 带 `Z`。全部**原样展示**，不做时区换算、不做倒计时。
- **空值**：分数 / 分位为 `null` 时显示 `—` 或「不适用 / 未定稿」，**绝不显示 0**；缺失字段（源里没有该键）记入 `meta.warnings`，不抛异常。
- **边界**：非官方项目，不复制 ORO / Ditto 标识；仅只读 GET；无钱包 / 私钥 / 签名 / 链上调用；不提供投资建议；数据以源站为准。
- **已知未知**：SN118 各 composite 的官方最终排名口径以 Ditto 文档（`dittobench.ai/llms-full.txt`）与实时 JSON 字段语义为准；SN15 其它状态枚举值（`race.status`）未穷举，未知值按 `phase=unknown` 原样显示。

## 5. 本地只读代理与看台取数（Day 3 实现）

浏览器不能直连两个源（无 CORS 头），看台只向**同源** `http://127.0.0.1:8787` 发请求；`tools/serve.mjs` 监听 `127.0.0.1`（不监听 `0.0.0.0`），静态只放行 `/app/*` 与 `/fixtures/*`，`/` 302 → `/app/index.html`。

### 5.1 代理白名单（`resolveProxy`）

| 本地请求路径 | 上游 URL | 查询串 | 备注 |
|---|---|---|---|
| `GET/HEAD /api/sn15/v1/public/<path>` | `https://api.oroagents.com/v1/public/<path>` | 允许，字符集 `[A-Za-z0-9_=&%.+-]` | `<path>` 形如 `leaderboard`、`races/current`、`suites/current`、`agent-versions/<id>/status` |
| `GET/HEAD /api/sn118/api/v1/public/leaderboard` | `https://dittobench.ai/api/v1/public/leaderboard` | **不允许**（带查询串 → 403） | 对应 robots `Disallow: /*?` |
| `GET/HEAD /api/sn51/api/public/v1/<path>` | `https://lium.io/api/public/v1/<path>` | 允许 | Day 4 Market 预留，当前 UI 未使用 |

- 其余 `/api/*` → 404；路径含 `..` / `.` 段 → 403；含反斜杠或空字节 → 400；非 `GET` / `HEAD` → 405（`Allow: GET, HEAD`）；坏查询串 → 400。被拒绝的请求**不发起上游调用**（T14 用 stub fetch 计数为 0 验证）。
- 上游请求永远 `GET`（含客户端 `HEAD` 时）；`User-Agent: PixelStand-proxy/0.1 (read-only; unofficial)`；`AbortSignal.timeout(10000)`，超时 → 504，网络错 → 502；上游非 200 **原样回传状态码与正文**（不伪造数据）；响应带 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`；不转发任何凭据 / Cookie / Set-Cookie。

### 5.2 看台取数（`app/api.js`）

| 模式 | 请求 | 行为 |
|---|---|---|
| `fixture` | `/fixtures/manifest.json` + 各源 fixture 文件（SN15 额外 `/fixtures/agent-status.json`） | 离线可演示；SN15 文件：`leaderboard.json`、`races-current.json`、`suites-current.json`、`agent-status.json`（可选） |
| `live` | SN15：`/api/sn15/v1/public/leaderboard`、`races/current`、`suites/current`，再尽力请求 `/api/sn15/v1/public/agent-versions/<subjectId>/status`；SN118：`/api/sn118/api/v1/public/leaderboard` | 每次 fetch 5s 超时（`AbortController` + 计时器双保险）；`subjectId` 选取规则与 `capture.mjs` 相同（`is_current_top` → rank 1 → 首条）；status 失败只记 `warnings`，不影响主数据 |

- `live` 任一主端点失败（超时 / 非 200 / 网络错）→ 自动回退 `fixture`，返回 `mode="fixture"`、`stale=true`、`warnings` 追加 `live failed: … → fell back to fixture`。
- `live` 与 `fixture` 都失败 → reject `live and fixture both failed: …`；显式 `fixture` 模式失败直接 reject，不现场造数。
- `capturedAt`：fixture 取 `manifest.captured_at`；live 成功取本机此刻 ISO 时间（界面标为 `last ok` 本机注记；源数据时间 `generated_at` 仍原样展示）。
- 所有 fetch 均为同源相对路径 `GET`，无 `Authorization` / key / cookie。

### 5.3 页面状态（`app/state.js` + `app/main.js`）

| 徽章 | 触发 | 画面 | 轮询 |
|---|---|---|---|
| `BOOT` | 首屏 / 刷新 / 重试 / 切舞台 / 切模式 | 占位，保留旧画面直到新数据到达 | 否 |
| `LIVE` | live 成功 | 实时数据；`lastGoodAt` 更新 | 每 60s |
| `FIXTURE` | 显式 `?mode=fixture` 成功 | 仓库快照；`captured_at` 来自 manifest | 否 |
| `STALE` | 首屏 live 失败回退 fixture，或 LIVE 轮询失败 | 回退快照或保留上一份成功画面；黄色横幅 + 原因；`lastGoodAt` 不变 | 每 60s 自动重试；`重试` 按钮立即重试 |
| `ERROR` | 连 fixture 都取不到 | `ERROR` 红色横幅 + 重试；不白屏报错 | 否 |

- 页面隐藏时暂停轮询，回到前台恢复；`visibilitychange` 只控制定时器。
- URL 参数：`?source=sn15|sn118`、`?mode=live|fixture`（默认 live；操作后用 `history.replaceState` 同步，`sn15` 与 `live` 为默认值时省略）。
- `Ledger · 未实现（roadmap）` 只是禁用占位：不发请求、不产生 BoardModel、不渲染伪造数据。

### 5.4 快照补充事实（Day 2–3 实测，同一快照）

- SN15：`is_active_qualifier=true` 4 行（`#19 child`、`#33 Lenovo`、`#34 Real TOP`、`#93 Sasu`；看台 `qualifier` 徽章，official）；`isSealed=true` 1 行（Meridian #1，`code_available_at=2026-12-22T07:43:36.545883` 原样）；`champion=null` 界面显示「冠军不在当前页」，Canvas 空台 + 12 挑战者席位 + 资格赛雾。
- SN118：25 行中 13 行 `rank` 非空、12 行 `rank:null`（未定稿不占席位，计入 `pendingCount=12`）；Canvas 为冠军 `quartz-47` 上台 + 12 席；无雾、无封条、无封存罩；看台页面可见文本不含 `qualifying`，徽章不含 `封存` / `封禁`。
