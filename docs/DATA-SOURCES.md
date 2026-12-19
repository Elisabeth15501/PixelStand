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
