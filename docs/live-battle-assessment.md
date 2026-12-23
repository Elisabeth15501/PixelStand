# PixelStand「即时战况」可行性评估与分源赛场动画方案

> 日期：2026-12-23 · 状态：**评估提案（未实现）** · 适用版本：v0.1 之后的候选增量（v0.2 前后）
> 关联文档：`requirements.md` §9（需求项）、`docs/DATA-SOURCES.md`（字段与端点）、`docs/EVIDENCE.md`（实测证据）
> 评估范围：① 顶部矿工提交 / 评分动画与验证者打分播报；② 侧边每 15 秒更新的即时排行榜；③ 观众猜「最终冠军」的悬念层；④ ORO（SN15）与 Hey Ditto（SN118）各自不同的赛场动画方案。

---

## 0. 结论摘要

| 诉求 | 判定 | 结论 | 关键前提 / 限制 |
|---|---|---|---|
| 顶部「矿工提交 / 评分」动画 + 验证者打分播报 | **部分可行（有条件通过）** | 可做「**快照差分播报**」：每次新快照与上一份比较，生成入榜、分数变化、阶段切换、待定转正、王冠易主等事件；可做**聚合进度**（如已评分数、资格人数）。**做不到**逐笔提交事件流，也做不到对全部 agent 的逐验证者实时打分播报。 | 公开端点只有快照，没有 WebSocket / SSE / 事件接口；Ditto 公开榜只有聚合 `score_count / score_quorum / finalized`；ORO 的 `runs` 只能按单个 agent 查。所有播报须标「检测到 + 观测时间 + 依据字段」，不得写「刚刚发生」或伪造验证者打分。 |
| 侧栏「每 15 秒更新」即时排行榜 | **可行（需新增快车道 + 明确新鲜度口径）** | 把侧栏 TOP 榜改为 15s 快车道（只拉 leaderboard），其余赛事 / 状态保持 60s 慢车道；单飞、页面隐藏暂停、失败退避。 | 「15s 更新」是**刷新节奏**，不是数据新鲜度 SLA。Ditto 上游实测 `Cache-Control: public, max-age=30`，叠加轮询间隔，最坏约 **30–45s** 才看到变化；ORO 响应头未见缓存指令。带宽：15s 拉取约 SN15 **12.9 MB/h**、SN118 **18.7 MB/h**（单活跃舞台、未压缩）。 |
| 观众猜「最终冠军」 | **可行（仅本地、非官方互动层）** | 作为前端本地互动（选候选 / 记一票 / 等官方揭晓），不写回源站、不影响看台数据；揭晓只认官方字段变化。 | ORO 当前没有在位 top agent、当前无赛事；只能改问「**下一任 top / 本赛段赢家**」，当前应禁用并说明原因。Ditto 只有「王冠是否易主 / 谁先集齐确认」，没有赛季终局。禁止真钱 / 博彩化表述；预测结果不得与官方冠军混合展示。 |
| 两套不同动画 | **可行，且必须不同** | ORO 用「**冲榜赛段**」：资格闸门 → 正赛 → 三轮综合分的流程驱动；Ditto 用「**王座卫冕战**」：在任冠军 + 挑战者对决条 + 共享种子确认 + 前 3 守卫。 | 两者对「冠军」的定义不同：ORO 的 top agent 是滚动 3 场 Overall 的产物且当前空缺；Ditto 的 champion 是显式字段 `champion_agent_id`，`rank #1 ≠ champion` 是常态。共用外壳、分开词表与事件模型。 |

**总体判断**：在现有「只读公开快照」能力内，可以把看台从「静态榜单」升级为**准实时战况看台**（快照差分 + 15s 快榜 + 数据驱动的分源动画），适合 Hackathon 演示与观众围观；但**不能宣称真正的实时逐笔战况**。任何「实时」字样都应限定为「15s 刷新 / 快照差分」。

---

## 1. 现状与数据能力盘点

### 1.1 已接入的公开端点与可观察信号

| 来源 | 端点（只读 GET） | 本次快照大小 | 可观察信号（用于动画） | 刷新/限制 |
|---|---|---:|---|---|
| SN15 ORO | `/v1/public/leaderboard` | 53,908 B（100 行） | `rank`、`final_score`、`race_score`、`is_current_top`、`was_top`、`top_at`、`is_active_qualifier`、`is_discarded`、`is_miner_banned`、`eliminated_at`、`outranked_by_agent_version_id`、`eligible_at`；顶层 `total`、`unique_miners`、`agents_submitted_24h`、`challenge_threshold` | 无缓存头记录；当前 60s 轮询 |
| SN15 ORO | `/v1/public/races/current` | 41,532 B | `race.status`（`QUALIFYING_OPEN` 等）、`qualifying_closes_at`、`race_started_at`、`race_completed_at`、`winner_agent_version_id`、`winner_agent_name`、`winner_score`、`qualifier_count`、`scored_count`、`qualifying_threshold`、`qualifiers[]` | 同上；**当前实时返回 `race:null, qualifiers:[], racing_paused:true`** |
| SN15 ORO | `/v1/public/suites/current` | 302 B | `benchmark_name`、`benchmark_number`、`contract_version`、`runtime_version` | 同上 |
| SN15 ORO | `/v1/public/agent-versions/{id}/status` | 1,146 B | 单个 agent 的 `state`、`release_state`、`code_available_at`、`submitted_at`、`final_score`、`race_score`、`is_active_qualifier` 等 | 只覆盖当前 subject 一个 agent |
| SN15 ORO | `/v1/public/agent-versions/{id}/runs` | 4,693 B（4 条） | 单个 agent 的验证者 run 列表：`validator_hotkey`、`status`、`is_included`、`validator_score`、`score_components_summary`、`claimed_at`、`completed_at` | 按 agent 查询；不是全局验证者事件流 |
| SN15 ORO | `/v1/public/agent-versions/{id}/problems` | 124,150 B | 单 agent 的题目结果（`generated_results`） | 数据大，非首屏刚需 |
| SN118 Hey Ditto | `/api/v1/public/leaderboard` | 77,881 B（25 行） | 每行 `rank`（可空）、`finalized`、`score_count`、`score_quorum`、`official_composite`、`composite`、`emission_eligible`、`effective_composite`、`bench_version`、`shared_seed_confirmations`；顶层 `generated_at`、`count`、`current_bench_version`、`emission_bench_version`、`active_bench_version`、`emissions{champion_agent_id, recipients[], champion_share, rank_shares, crown_rules, champion_defense{challenger_lead, required_lead, dethrones, shared_seed_count, method, …}}`、`efficiency{active}` | 上游 `Cache-Control: public, max-age=30, stale-while-revalidate=120`；robots `Crawl-delay: 5` |

### 1.2 数据缺口（决定了「即时战况」的天花板）

| 缺口 | 影响 |
|---|---|
| 两源均无 WebSocket / SSE / 事件流端点；公开 API 只有快照 | 只能「轮询 + 差分」；事件时间是**观测时间**，不是源站发生时间 |
| 无全局「提交事件」接口（ORO 仅 `agents_submitted_24h` 计数、行内 `eligible_at`；Ditto 行内 `first_seen` / `crown_first_seen` 等） | 「新矿工提交」只能等其进入榜单 / 已评分后才被发现；不能做实时提交流水 |
| ORO `runs` 只能按单个 agent 查；Ditto 公开榜无逐验证者身份与分数 | 「每个验证者打分播报」只可在 ORO 对锁定/选中的单个 agent 展示 run 列表（P1）；Ditto 只能播报聚合 `score_count 1→2→3` / `finalized`，**不能编造**验证者姓名或打分 |
| Ditto 上游最多缓存 30s | 15s 轮询可能连续两次拿到同一份快照；界面显示的 `generated_at` 才是数据时间 |
| ORO 当前 `race:null` + `racing_paused:true`，且 `is_current_top` 全 false | 动画必须有「无赛事 / 无在位冠军」的静止态，不能演空动画 |
| 快照跨 bench version 不可比 | Ditto 切换 bench 版本时必须当「换赛季」处理，不能把分数变化演成名次超越 |

### 1.3 带宽与请求预算（按实测字节估算）

| 来源 | 单次 leaderboard | 15s 轮询（4 次/分） | 小时流量（单活跃舞台） | 现 60s 轮询小时流量 |
|---|---:|---:|---:|---:|
| SN15 | 53,908 B | 215,632 B/min | **≈ 12.9 MB/h**（另加 60s 的 race/suite/status 约 2.6 MB/h） | ≈ 5.8 MB/h |
| SN118 | 77,881 B | 311,524 B/min | **≈ 18.7 MB/h** | ≈ 4.7 MB/h |

- 请求频率：15s 快车道 = 每源 4 次/分；SN15 另加 1 次/分的慢端点共约 7 次/分；SN118 4 次/分。Ditto robots `Crawl-delay: 5`（最低 12 次/分）仍有余量，但不应再压缩到 10s 以内。
- 若同时轮询两个舞台，带宽翻倍（约 31.6 MB/h）；建议**只对当前活跃舞台开快车道**，切源即停旧源快车道。
- 浏览器后台标签页会被节流；既有 `visibilitychange` 暂停策略继续保留。

---

## 2. 三项「即时战况」诉求的可行性拆解

### 2.1 顶部：矿工提交 / 评分动画 + 验证者打分播报

**能做的（真实、可验证）**

1. **快照差分事件**（纯函数，新增 `battle.js` 或并入 `board.js` 之外的新模块）：`prevState` 与 `nextState` 同源同模式才比较；输出事件列表，每个事件带 `type`、`agentId/name`、`before → after`、`sourcePath`、`observedAt`、`severity`。
   - 通用：新行出现 / 行消失、名次变化、分数变化、封禁 `is_miner_banned` 变 true、淘汰 `is_discarded` / `eliminated_at`、封存 `isSealed` 变 true。
   - ORO 专项：`race.status` / `phase` 变化、`qualifier_count` / `scored_count` 变化、`is_current_top` 出现或消失（**即位 / 空位**）、`winner_agent_version_id` 公布、`is_active_qualifier` 变化、`top_at` 更新。
   - Ditto 专项：`score_count` / `score_quorum` 增加、`finalized` false→true、`rank` null→数字（待定转正）、`official_composite` 变化、`champion_agent_id` 变化（**王冠易主**）、`champion_defense` 的 `challenger_lead / required_lead / dethrones / shared_seed_count` 变化、`recipients` 变化、`current_bench_version` 与 `emission_bench_version` 变化（口径切换）、`efficiency.active` 变化。
2. **聚合级进度展示**：ORO「资格者 122 / 已评分 0」、`agents_submitted_24h` 24；Ditto「3 次验证者评分完成：`score_count 3/3` · `finalized`」。
3. **ORO 单 agent 验证者 run 进度（P1，按需）**：当前 `agent-runs.json` 有 4 条 run，带 `validator_hotkey`、`status: SUCCESS`、`is_included: true`、`validator_score: 0.0778`；可作为「选中 agent 的验证者打分」小卡，但必须标注「仅该 agent、已验证 run」并只展示真实字段，空值显示 `—`。

**不能做的（不要承诺）**

- 逐笔「某矿工刚刚提交了 agent」的实时流（没有接口；只能用 `eligible_at` / 新行出现近似）。
- 全体 agent 的逐验证者实时打分墙（ORO 需要逐个 agent 查 `runs`，成本高且非事件流；Ditto 公开榜没有验证者身份/分数）。
- 把 Ditto `score_count` 的增加说成「某验证者打了 0.8x 分」——公开榜只有计数，没有分数来源。

**判定**：**部分可行**。建议 v0.2 做「快照差分播报 + 聚合进度」，ORO 单 agent 验证者小卡列为 P1。播报文案统一用「检测到」「较上次快照」「数据时间」，不写「实时播报」。

### 2.2 侧栏：每 15 秒更新的即时排行榜

**可行条件**

| 条件 | 要求 |
|---|---|
| 快慢双频 | 快车道 15s 只拉当前舞台的 leaderboard；慢车道 60s 拉赛事 / suite / status 等。两条车道独立失败：快车道连续失败才降级为 `STALE` 并保留上一份榜单；不因单次抖动清空画面。 |
| 单飞与重入保护 | 上一个快车道请求未结束时不再发；用 `AbortController` 取消过期请求；切源 / 切模式立刻作废旧请求与计时器。 |
| 数据正确性 | 即时榜排序仍只认官方 `rank`（ORO 的 `rank`，Ditto 的非空 `rank`）；Ditto `rank:null` 放「待定区」不排名；不按分数本地重排。 |
| 新鲜度标注 | 面板显示 `generated_at` / `captured_at` 原样时间 + 「每 15s 刷新」；Ditto 加注「上游允许缓存 30s」。不显示「实时」绝对化字样。 |
| 限流与退避 | 页面隐藏暂停；失败后指数退避（如 15s → 30s → 60s，恢复重置）；429 / 5xx 不重试风暴；尊重 robots 的 5s 下限；对拒绝的请求不触达上游。 |
| 跨版本 / 换源 | Ditto `current_bench_version` 变化时，即时榜清空名次升降箭头并标注「口径切换」；切换舞台时清空旧源事件队列。 |
| 流量预算 | 单活跃舞台；若需要省流模式，可提供 30s 切换（MAY）；不默认双源并发快车道。 |

**判定**：**可行**。15s 是刷新节奏；Ditto 实际可见延迟约 30–45s 上限（30s 缓存 + 15s 间隔），ORO 以轮询 + 上游实际响应为准。这不是缺陷，**必须在 UI 上标清楚**。

### 2.3 观众「猜最终冠军」的悬念层

**可行定位**：前端本地互动层（localStorage 保存匿名选择），不计入官方看板数据、不写回任何服务；候选只来自当前官方榜单；揭晓只认官方字段。

| 来源 | 可做的悬念 | 官方揭晓信号 | 必须禁止的表述 |
|---|---|---|---|
| SN15 ORO | 「**谁先成为在位 top agent**」或「**本赛段赢家**」；当前 `race:null / racing_paused:true` 且 `is_current_top` 为空 → 竞猜**禁用**，显示「等待下一赛段」 | `is_current_top` 由无到有（或易主）；或 `race.winner_agent_version_id` 公布（两者是不同头衔，要分开） | 不能叫「最终冠军」而不说明是「当前 top」；不能把 rank1 当冠军候选结果；不能在有 `racing_paused` 时假装开赛 |
| SN118 Hey Ditto | 「**本轮王冠是否易主**」「**谁先成为挑战者**」「**新王是谁**」 | `emissions.champion_agent_id` 变化；若一轮结束王冠未动，只显示「王冠守住」，不要给猜测者伪造「冠军」 | 不能把 `rank #1` 当冠军；不能把 `champion_defense.dethrones=true` 当王冠已经易主（须等 `champion_agent_id` 变化与官方结算）；不能宣传真钱 / 博彩 / 投资 |

**判定**：**可行，但必须明示非官方 + 娱乐性质**；它是「悬念包装」，不是预测模型。对 ORO 当前状态，先把「下一任 top」作为竞猜对象，并在无赛事时禁用，避免演假戏。

---

## 3. 两个子网的生态、竞赛与计分机制（核实）

### 3.1 ORO（Bittensor SN15）

**生态与流程**（来源：ORO 官方文档 `oroagents.com/docs`，Architecture / Scoring / FAQ，2026-12-23 读取）

- ORO 运行 Bittensor **Subnet 15**，评测对象是 **AI 购物/商务 agent**，基准为 **ORO-Bench**（前身 ShoppingBench）。矿工提交 Python agent（`agent_main`），后端做校验并按 content-addressed **EnvPack** 固定任务集；验证者在隔离 Docker 沙箱中执行，环境运行时按 grader 规则评分。
- **任务分**：每个购物任务只有 0 或 1（订单/拒单完全符合 shopper 说明为 1，否则 0；agent 崩溃/超时/未完成记 0，**无部分分**）。
- **验证者 run 分**：该 run 的期望任务集的平均任务分。
- **资格 / 正赛分**：多个验证者独立运行，按所需成功数（X-of-Y）聚合；资格阶段用公开冻结任务集，正赛用隐藏任务集；聚合成功 run 的均值形成资格分 / race 原始分（raw race score）。
- **Overall 分（决定 top agent）**：按该场比赛的 field baseline 做难度调整，再对配置窗口内**最近三场**取平均；新版本从自己的历史开始，窗口中缺失位置按 field baseline 计（避免重新提交白占便宜）。
- **每日赛制**：每日一场 race；资格每日 12:00 PM PT 关闭（文档）；随后进入正赛，完成后最高 Overall 的 agent 自动成为 top agent；挑战者的门槛（challenge margin）随时间衰减，使长期在位者更易被替换。
- **淘汰**：足够大的正赛后，按 raw race score 淘汰底部 65% 参与者（在位者与 race winner 豁免）；按 agent version 淘汰，不按 hotkey。
- **排放**：top agent 拿大头，最近一场的受保护尾部（protected tail）分享一部分，另可选 burn；top agent 的代码立即公布，其余提交在提交后 5 天公布。
- **状态机**：`QUALIFYING_OPEN → QUALIFYING_CLOSED → RACE_RUNNING → RACE_COMPLETE`（或 `CANCELLED`）。

**「冠军」在 ORO 里的真实语义**

- API 中没有一个叫 `champion` 的字段；对应概念是 **top agent**：`leaderboard.entries[].is_current_top`（配合 `was_top`、`top_at`），以及 race 自己的 `winner_agent_version_id / winner_score`（**race winner 不等于当前 top agent**）。
- 所以：**冠军 = 仅由 `is_current_top === true` 且未被 banned 覆盖的行**；`rank === 1` 不等于 champion（Top agent 由 Overall 决定，可能空缺或由非 rank1 保持）。本仓库 `adapter.js` 已按此实现（T04–T06）。

**当前状态核实（2026-12-23 约 23:10 GMT+8，实时 GET）**

| 字段 | 实测 |
|---|---|
| `leaderboard` | `total=9284`，本页 `entries=100`，`unique_miners=1181`，`agents_submitted_24h=24`，`challenge_threshold≈0.2104` |
| `entries.filter(is_current_top)` | **0 条** |
| rank 1 | `Meridian`（`agent_version_id=06b2392a-…`），`is_miner_banned=true`，`is_current_top=false`，`eliminated_at=2026-12-18T01:31:45.427594` |
| `/races/current` | `{"race":null,"qualifiers":[],"racing_paused":true}`（200） |
| 快照基线（2026-12-19T17:01Z） | race #59 `QUALIFYING_OPEN`，`qualifying_closes_at=2026-12-19T19:00:00`（无时区后缀），`qualifier_count=122`，`scored_count=0`，`qualifying_threshold=0.55`；本页 `is_current_top` 0 条；Meridian（#1）`release_state=HIDDEN`、`code_available_at=2026-12-22T07:43:36.545883` |

> 结论：**「目前 ORO 没有冠军」在当前时刻成立**，准确说是「**当前无在位 top agent，且当前无进行中的 race（`racing_paused`）**」，而不是 ORO 没有 top agent 机制。快照的 Meridian 还是被 ban 状态，进一步说明不能拿 rank1 补位。

### 3.2 Hey Ditto（Bittensor SN118）

**生态与流程**（来源：Hey Ditto 文档 `heyditto.ai/docs/mining-scoring`、`dittobench.ai` 页面文本、`legible.network/sn/118`、本仓库 live JSON，2026-12-23 读取）

- SN118 的评测对象是 **agent 记忆 / 工具调用 harness**（不只是 prompt），基准为 **DittoBench**。矿工提交 harness 容器；验证者在隔离 Docker 沙箱中运行；每次运行使用**重新生成**的工具用例与记忆 haystack（benchmark version 混入 seed），所有 harness 使用**同一锁定模型 Qwen3-32B**（文档），目标是比「记忆与工具逻辑」而非底层模型。
- **单次 composite（0..1）**：
  `composite = (0.5 × tool_mean + 0.5 × memory_mean) × efficiency × consistency × canary`
  - `tool_mean`：工具选择 0.4、参数 0.4、顺序与调用纪律 0.2；缺/多调用扣分；grader 直接跑 mock 工具服务器。
  - `memory_mean`：按答案类型（值、数字、列表、时长、拒答等）规则判分；答错他人事实/诱饵/该答不答记 0。
  - `efficiency / consistency / canary` 为有界乘子（不是清零）；延迟**不计入**分数。
- **多验证者**：多个验证者独立跑各自 seed 并签名打分；最终按验证者评分的中位数 / 三票 quorum 聚合；公开榜的 **official score** 是「三次 quorum 分的持续均值 + 完成的 retest waves」（页面自述 `continual mean of the three quorum scores plus completed retest waves`），不是单次 canonical composite。
- **KOTH（王座）**：存在显式 **champion**（`emissions.champion_agent_id`，页面称 King）。挑战者必须在**共享种子**正面对决中超过冠军；领先幅度需超过「统计不确定度带」与保护边际的较大者（基础 `0.007`，`1.64 × sqrt(SE_challenger² + SE_champion²)`，再乘 bench version 的 high-score curve 系数），且**至少 3 次共享种子确认**（`crown_rules.min_dethrone_confirmations=3`）才计入对决；**King 必须保持官方前 3**（`champion_standing_rank=3`），否则最佳合格挑战者接管。页面上明说 **"Rank is not the crown"**：榜按 official score 排，但王冠只由共享种子 head-to-head 决定。
- **排放/受益者**：`emissions.recipients` 含 champion 与 tail；**当前实测 JSON** 为 `champion_share=0.5`、`rank_shares=[0.5, 0.2, 0.13, 0.1, 0.07]`、`tail_size=4`（本快照 recipient：champion 0.5，tail 0.2 / 0.13 / 0.10 / 0.07）。注意：Hey Ditto 的公开文档页写「约 90%」，与当前 JSON 字段不一致——**项目只以实际 JSON 字段为准，不硬编码文档比例**。
- **bench version**：`current_bench_version`、`active_bench_version`、`emission_bench_version` 可不同（rollout 期间）；不同版本分数不可直接比较；新版本激活时整份账本切换口径。

**当前状态核实（2026-12-23 约 23:10 GMT+8，实时 GET；`generated_at=2026-12-23T15:09:53.495117Z`）**

| 字段 | 实测 |
|---|---|
| `count / entries` | 14 行；`rank` 非空 9 行，`rank:null` 5 行 |
| `current_bench_version` / `active_bench_version` / `emission_bench_version` | 20 / 20 / 20 |
| `emissions.champion_agent_id` | `ce36e1ea-444f-4014-9605-314dbfb0b5eb` → 对应行 **Hades**，`rank=1`，`official_composite=0.902118` |
| `crown_rules` | `active=true`, `required_protocol=34`, `min_dethrone_confirmations=3`, `champion_standing_rank=3` |
| `champion_defense` | `dethrones=false`, `challenger_lead=-0.023944`, `required_lead=0.017492`, `shared_seed_count=0`, `method="unpaired"` |
| `recipients` | 5 条：champion 0.5（raw_rank 1）；tail 0.2 / 0.13 / 0.1 / 0.07（raw_rank 2..5） |
| 快照基线（2026-12-19T17:00Z） | 25 行，13 行有 rank，12 行 `rank:null`；`champion_agent_id` 对应 **quartz-47**（rank 1）；`champion_defense.dethrones=false`、`shared_seed_count=0`；`efficiency.active=false` → `effective_composite` 全 null |

> 结论：**「Hey Ditto 有冠军」成立**：有显式、持续在位的 `champion_agent_id` 与王座防守状态。注意冠军随共享种子对决/结算变化：12-19 快照是 `quartz-47`，12-23 实时是 `Hades`；页面也多次出现「rank #1 不是 champion」的情形（官方页面原文 "Rank is not the crown"）。

### 3.3 现状确认表

| 问题 | SN15 ORO | SN118 Hey Ditto |
|---|---|---|
| 冠军是否有显式字段 | 有 top agent 语义：`is_current_top`（非字段名 champion）；race winner 另有 `winner_*` | 有：`emissions.champion_agent_id` |
| 当前是否有冠军 | **无**：本页 `is_current_top` 0 条；当前 `race:null, racing_paused:true`；rank1 Meridian 被 ban | **有**：`Hades`（`ce36e1ea-…`，rank1，official 0.902118） |
| 排名第 1 是否等于冠军 | 否（本页 rank1 是 banned，且 `is_current_top=false`） | 否；官方直接声明 "Rank is not the crown"，由共享种子 head-to-head + 确认数 + 前 3 守卫决定 |
| 一句话结论 | **目前没有在位冠军**，但不是没有机制；是「当前空缺 + 停赛」 | **目前有在位冠军**；冠军是独立于 score 排序的显式字段 |

---

## 4. 差异决策依据（为什么两套动画不能共用一套）

| 维度 | SN15 ORO | SN118 Hey Ditto | 对动画的硬约束 |
|---|---|---|---|
| 竞争单元 | 每日 race：资格 → 正赛（隐藏任务集）；按 agent version 参赛/淘汰 | 持续 KOTH：冠军 vs 挑战者，共享种子正面对决；按 miner/harness 参赛 | ORO 画「赛段流程 + 资格闸门」；Ditto 画「王座 + 对决」 |
| 分数如何产生 | 任务 0/1 → 验证者 run 均分 → 资格/race 分 → 难度调整 → **最近 3 场滚动 Overall** | composite 公式（工具 + 记忆）× 有界乘子 → 验证者评分聚合 → 持续重测均值 | ORO 需要「三轮滚动」与门槛线；Ditto 需要「对决领先带 / 确认数」 |
| 冠军如何产生 | `is_current_top`：Overall 最高且未被 ban；**可能空缺** | `champion_agent_id`：共享种子对决超过统计带 + 至少 3 次确认；King 须在前 3 | ORO 王座可空且不能由 rank1 填充；Ditto 王座不因 rank1 变化而移动 |
| 名次与冠军关系 | rank1 未必是 top；本页 rank1 被 ban | rank 1 常常不是 champion；rank 是 Board 排序，冠军是独立头衔 | 两源都禁止「按分数/名次推冠军」 |
| 赛程节奏 | 每日资格 12:00 PM PT 关闭；当前可能暂停/无 race | 按区块周期与 bench version rollout；无「赛季终局」 | ORO 可演阶段切换与暂停；Ditto 要演 rollout / 口径切换与「王冠守住」 |
| 数据新鲜度 | 快照 `QUALIFYING_OPEN` 时 `scored_count=0`（评分集中公布） | 上游缓存 30s；retest waves 持续改变 official score | 「即时战况」必须标数据时间；不得把缓存延迟说成实时 |
| 排放/尾部 | top agent 大头 + protected tail + 可选 burn（官方文档） | champion 0.5 + tail 0.2/0.13/0.1/0.07（当前 JSON）；文档「约 90%」与 JSON 不一致 | 展示只用 JSON 字段和 `recipients` 原样；不硬编码比例 |

**设计原则：动画演的是「规则状态变化」，不是气氛。** 每个动作必须能追溯到官方字段的一次变化；没有字段支撑的事件不做动画。

---

## 5. 两套赛场动画方案

### 5.1 共用外壳（两源相同）

1. **顶部「战况条」**（新增，位于舞台标题与钩子之间）：显示当前来源、阶段标签、数据时间（`upstreamGeneratedAt` / `capturedAt` 原样）、距上次刷新、连接徽章；最新 1 条播报 + 排队计数；点击可展开本次快照的事件列表（每条带 `sourcePath` 与 `before → after`）。
2. **侧栏「即时榜 TOP 12」**（新增，位于统计卡上方或与名册并存）：15s 快车道刷新；只显示官方排名行；更名变化用「↑/↓ n」与高亮，Ditto 未定稿行进「待定区」不排名；底部显示「每 15s 刷新 · 数据时间 …」；点击行跳到现有详情。
3. **事件队列**：同一快照只入队一次；新快照到达后按严重度排序（冠军 > 赛事状态 > 封禁/待定 > 分数/名次）；同画面最多演 1 条，其余滚动可见；`prefers-reduced-motion` 时退化为文字更新。
4. **数据诚实**：所有动画文案用「检测到」「较上次快照」；无新字段时保持静止；切源/切模式/从 live 回退 fixture 时清空队列、不生成跨状态差分事件。

### 5.2 ORO 方案：**「冲榜赛段」**（流程 / 门槛驱动）

**舞台语义**：不是「谁戴王冠」，而是「谁正在冲上当前 top 席位」。中央顶部保留「在位 top 席」；若 `is_current_top` 不存在，席位空置并明确文字「当前无在位 top（冠军不在本页）」，绝不把 rank1 放上去。

| 可观察字段变化 | 动画 / 展示 | 限制 |
|---|---|---|
| `race.status` 变化 / `race` 为 null / `racing_paused=true` | 顶部「赛段条」：`资格赛进行中 → 资格已关闭 → 正赛进行中 → 本轮完成 / 暂无进行中的比赛（暂停）`；阶段切换时旗标翻面 + 播报 | 未知 status 显示原值 + `unknown`，不猜阶段；暂停时不演开赛 |
| `qualifier_count` 变化、`scored_count` 变化 | 「资格闸门」计数：入围 +N、已评分 +M；右侧进度条用 `scored_count / qualifier_count`（分母为 0 时显示 —） | 只做除法显示，不推断还差多久；`qualifying_closes_at` 原样展示，不做倒计时 |
| 行 `is_active_qualifier` false→true | 对应机器人获得「入围」徽章并亮起 | 徽章来自官方字段 |
| 新行出现 / `rank` 变化 / 行消失 | 机器人入席、按名次换位、淘汰者灰化离席；播报「名次 n→m」「新进榜」 | 只在同源同模式且非 bench 切换时比较；无 `rank` 不放位 |
| `is_current_top` false→true（且不在 banned） | 在位席亮灯，机器人走上顶席，戴上像素王冠，播报「成为在位 top agent」 | 这是 ORO 唯一允许出现王冠的时机；`banned` 与 `is_current_top` 同时为 true 时不加冕（T06） |
| `is_current_top` true→false（无新 top） | 王冠熄灭，顶席回到空位文案，播报「top 席位空缺」 | 不把王冠移交给 rank1 |
| `race.winner_agent_version_id / winner_agent_name / winner_score` 出现（非空） | 舞台横幅「第 N 轮赢家：… score=…」，用独立「赛段赢家」标记，不默认加冕 | 与 top agent 分开显示；若同一人则并列说明 |
| `is_miner_banned` true / `eliminated_at` 非空 / `is_discarded` true | 对应机器人灰化 / 封条 / 离席 | 只用官方布尔与时间字段 |
| `release_state === "HIDDEN"` | 封存罩 + `code_available_at` 原文小字 | 不做时区换算；不显示「即将解封」倒计时 |
| `agents_submitted_24h` 变化（顶层统计） | 侧栏统计卡数字滚动 +N | 只是 24 小时聚合计数，**不得**演成「刚刚有人提交」 |

**三轮 Overall 展示**：只有源数据给出对应字段（`race_score`、`weighted_score`、`window` 非 null）时才画三格「近三轮」条；为 null 时显示「未公开 / —」。快照中 `weighted_score`、`window` 为 null，故首版不伪造三轮历史。

**ORO 的「悬念」**：竞猜对象为「谁先成为在位 top」或「本轮 race 赢家」。当前 `race:null` + `racing_paused` → 竞猜面板显示「等待下一赛段（官方暂停中）」且不可提交。揭晓只认 `is_current_top` 变化或 `winner_*` 公布。

### 5.3 Hey Ditto 方案：**「王座卫冕战」**（冠军-挑战者驱动）

**舞台语义**：王座上永远坐着 `champion_agent_id` 对应的机器人（即使其 `rank` 不是 1），戴王冠并标「官方冠军 · rank N」。挑战者席中若出现 rank 更高的非冠军，用「挑战者」高亮而不是王冠。

| 可观察字段变化 | 动画 / 展示 | 限制 |
|---|---|---|
| `champion_agent_id` 变化（旧 → 新） | 王冠从旧冠军头上飞向新冠军（或交接动画），播报「王冠易主：旧 → 新」，both 带 `sourcePath` | **唯一**允许移动王冠的信号；`rank #1` 变化、`official_composite` 超过冠军、`dethrones=true` 都不直接移动王冠 |
| `champion_defense.challenger_lead` / `required_lead` | 对决条：挑战者相对冠军的领先值、需达到的领先门槛；下方原文显示 `method`（paired/unpaired）与差值；跨过门槛时播报「领先越过门槛，待确认/待结算」 | 数值按源字段显示（保留足够小数）；不自行重算门槛公式（bench version 曲线可能变化）；门槛字段缺失显示 — |
| `champion_defense.shared_seed_count` 与 `crown_rules.min_dethrone_confirmations` | 3 枚「共享种子」槽位逐枚点亮（0→1→2→3）；未满 3 显示「确认中 x/3」 | 只用真实整数；`shared_seed_count` 为 null 显示 — |
| `champion_defense.dethrones` false→true | 王座震动 / 锁定条闪红，文案「正面对决胜出 · 等待下一 pin 结算」 | 仍**不**搬王冠，直到 `champion_agent_id` 改变；避免提前加冕 |
| `crown_rules.champion_standing_rank` 与冠军当前排名 | 若冠军不在前 3（找到其 `rank` 且 >3，或不在当前页则标「未在当前页」），显示警示「国王跌出前 3 · 挑战者接管条件」 | 找不到行时不推断其排名；不代替官方做接管 |
| 行 `rank:null` / `finalized:false` 的 `score_count` / `score_quorum` 变化 | 待定区（不占正赛席位）：`score_count 0→1→2→3` 三个评分点，`finalized:true` 时转为已定稿并可入榜；播报「验证者评分 3/3 · 待定 → 定稿」 | 这是聚合分数计数，不能写成「验证者 X 打出 Y 分」；Ditto 公开榜无验证者身份 |
| `official_composite` 变化（同 bench version 且行有 rank） | 分数数字滚动 + 即时榜高亮；播报「分数 0.803974 → 0.80xxxx」 | 同 bench version 才比较；不把 `composite`（三验证者中位）当主分 |
| `current_bench_version` / `emission_bench_version` 变化 | 顶部「赛季口径条」标注 `current v20 / emission v19` 等；切换时「换赛季」横幅，清空升降箭头并暂停名次超越动画 | 跨版本分数不可比；版本不一致时不做「超越」播报 |
| `recipients` 变化 | 受益者面板按 `role / share_of_miner_pool / raw_rank` 原样展示，份额变化时高亮对应行 | 不按名次推份额；不改写份额 |
| `champion_agent_id` 为空 / 无冠军（burn 情形） | 王座空置，显示「当前无冠军 · 排放按规则 burn（若字段如此）」 | 无字段说明时不补文案 |

**Ditto 的「悬念」**：竞猜对象为「本轮王冠是否守住 / 谁会成为挑战者 / 若易主新王是谁」。落地页显示「官方冠军：Hades · 卫冕中（defense）」，竞猜卡单独分区并标「观众娱乐 · 非官方」；揭晓只认 `champion_agent_id` 变化；若一轮结算后未变，显示「王冠守住」。

### 5.4 词表与代码边界

- 两个方案的事件词表分开：ORO 用「在位 top / 入围 / 赛段赢家 / 资格闸门」；Ditto 用「王冠 / 挑战者 / 共享种子确认 / 正面决胜 / 前 3 守卫 / 口径切换」。禁止把「加冕」「王冠」套到 ORO 的空缺 top 上（除非 `is_current_top` 实时为 true，且文案标「top agent」）；禁止把「入围赛」套到 Ditto（Ditto 没有 qualifying 语义，已有 T30 隔离）。
- 新代码建议：`app/battle.js`（纯函数差分，无 DOM/时钟/随机）→ `app/battle-board.js` 或并入 `board.js` 生成展示模型；`main.js` 只负责定时器、队列播放与 DOM 更新；Canvas 动画仍由 `scene.js/render.js` 的扩展或独立的小 Canvas 图层完成。所有外部字符串仍只经 `dom.js` 的 `textContent` 写入。

---

## 6. 需补充到 `requirements.md` 的需求项（摘要）

> 完整条文与验收标准见 `requirements.md` §9。优先级：**P0** = 建议 v0.2 前完成；**P1** = 视时间；**P2** = 后置。

| ID | 优先级 | 需求 | 关键验收 |
|---|---|---|---|
| R-LIVE-01 | P0 | 快慢双频取数：15s 快车道仅 leaderboard；60s 慢车道；单飞、隐藏暂停、失败退避 | 假时钟 / stub fetch：无重叠、隐藏零请求、退避序列正确、恢复重置 |
| R-LIVE-02 | P0 | 快照差分纯函数（事件带 sourcePath / before→after / 观测时间；首载、切源、bench 切换不发伪事件） | 单测：同快照零事件、null 不产生 0 事件、跨源/跨版本仅 `baseline_reset` |
| R-LIVE-03 | P0 | 顶部战况条 + 播报队列（分源词表；ORO 只在 `is_current_top` 时加冕；Ditto 只在 `champion_agent_id` 变化时移王冠） | 合成状态测试；无冠/停赛不出现王冠动画；reduced-motion 降级 |
| R-LIVE-04 | P0 / P1 | 矿工提交 / 评分：P0 聚合进度（计数、`score_count`/`finalized`）；P1 ORO 单 agent `runs` 验证者进度（标注范围） | 只展示真实字段；Ditto 不出现伪造验证者；空值显示 — |
| R-LIVE-05 | P0 | 侧栏「即时榜 TOP 12」：只认官方 rank；未定稿入待定区；显示数据时间与刷新节奏；变化才高亮 | 15s 更新；重排只按官方 rank；无 rank 不占位；切源清空 |
| R-LIVE-06 | P1 | 观众竞猜（本地 localStorage、非官方、无真钱）：ORO 当前暂停时禁用；揭晓只认官方字段 | 不写网络、可重置、与官方冠军视觉分离、无官方信号时显示未揭晓 |
| R-LIVE-07 | P0 | 数据新鲜度与限流：标注缓存上限；单活跃舞台；429/5xx 退避；遵守 robots；拒绝请求不转发 | 字节/请求预算复测；退避测试；上游缓存说明可见 |
| R-LIVE-08 | P0 | 异常与口径切换：`race:null`/`racing_paused`、`is_current_top` 全空、`rank:null`、bench 版本变化、live→fixture 回退 | 各异常态有明确文案；回退时暂停播报并保留 `lastGoodAt`；不伪造过渡 |
| R-LIVE-09 | P2 | 性能与可访问性：diff 100 行 < 16ms；不阻塞 Canvas；`aria-live`；reduced-motion；无布局抖动 | 性能计时记录；键盘路径；对比/动效降级 |

---

## 7. 风险与未确认项

1. **ORO 当前接口非常态**：`/races/current` 返回 `race:null, qualifiers:[], racing_paused:true`；需兼容 `racing_paused` 字段出现/消失、race 恢复时的状态枚举（文档只列出 4 个主状态 + CANCELLED）。未知枚举按原样显示，不猜。
2. **ORO 逐验证者分数范围**：`runs` 仅按 agent 查询，且有效分/是否计入由 `is_included`、`status` 决定；无法做成「全体验证者实时墙」。P1 只做选中 agent。
3. **Ditto 文档与实时 JSON 的参数差异**：Hey Ditto 文档页写 champion 约 90% 排放，当前 JSON 实证 `champion_share=0.5`、`rank_shares=[0.5,0.2,0.13,0.1,0.07]`。一律以当前 JSON 字段为准并在页面显示 `sourcePath`；不硬编码。
4. **Ditto 缓存 30s**：15s 刷新可能两次同快照，需以 `generated_at` 判重，只有快照内容变化才播报，避免重复动画。
5. **Ditto 域名双轨**：当前代理上游仍为 `dittobench.ai/api/v1/public/leaderboard`（200）；搜索结果同时出现 `heyditto.ai` / `subnet.heyditto.ai` 前端与文档。若上游迁移，需更新 `serve.mjs` 白名单与 `docs/DATA-SOURCES.md`；本次不改（夹具与测试均验证 `dittobench.ai`）。
6. **「冠军」措辞**：ORO 官方术语是 top agent；Ditto 是 champion/King。UI 词表沿用源字段含义，不把两者混称；不做投资、赔率、真钱竞猜。
7. **任务范围**：本文件是评估与方案，不改 v0.1 页面行为；需求项实现前先确认优先级与排期。

---

## 8. 复现命令（本次核实）

```bash
# 1) 现有快照基线（离线）
cd C:/Users/elisa/dev/PixelStand
node tools/inspect.mjs --source all

# 2) ORO 实时：top agent 计数与 rank1 状态
curl -s -m 12 https://api.oroagents.com/v1/public/leaderboard | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);const e=j.entries||[];console.log('total',j.total,'entries',e.length,'is_current_top',e.filter(x=>x.is_current_top).length);console.log('rank1',e[0]&&e[0].agent_name,'banned',e[0]&&e[0].is_miner_banned,'is_current_top',e[0]&&e[0].is_current_top)})"

# 3) ORO 当前赛事（2026-12-23 实测：race:null, racing_paused:true）
curl -s -m 12 https://api.oroagents.com/v1/public/races/current

# 4) Ditto 实时：冠军字段、防守、受益者与排名数
curl -s -m 12 https://dittobench.ai/api/v1/public/leaderboard | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const j=JSON.parse(s);const e=j.entries||[];const cid=j.emissions&&j.emissions.champion_agent_id;const ch=e.find(x=>x.agent_id===cid);console.log('generated_at',j.generated_at,'count',j.count,'bench',j.current_bench_version,'champ',ch&&ch.agent_name,'rank',ch&&ch.rank,'official',ch&&ch.official_composite);console.log('ranked',e.filter(x=>x.rank!=null).length,'unranked',e.filter(x=>x.rank==null).length);console.log('defense',JSON.stringify(j.emissions.champion_defense));console.log('recipients',(j.emissions.recipients||[]).map(r=>r.role+':'+r.share_of_miner_pool+'@raw'+r.raw_rank).join(' | '))})"

# 5) 回归基线与文档一致性
npm test
npm run test:legacy
```

## 9. 参考来源

- ORO Documentation（Architecture / Scoring / FAQ / Miner Monitoring）：`https://oroagents.com/docs`（2026-12-23 读取；含「每日资格 12:00 PM PT 关闭」「Overall = 最近三场难度调整平均」「top agent 代码立即公布，其余 5 天后」「验证者沙箱执行」）。
- Hey Ditto Docs · Scoring & Rewards：`https://heyditto.ai/docs/mining-scoring`（2026-12-23 读取；composite 公式、锁定 Qwen3-32B、KOTH 说明）。
- Hey Ditto / DittoBench 前端：`https://dittobench.ai/`、`https://subnet.heyditto.ai/`（页面原文 "Rank is not the crown."、crown/defense 解释，2026-12-23 搜索快照）。
- 第三方索引：`https://www.legible.network/sn/118`（KOTH 参数与历史差异备注，2026-12-23 搜索快照；不作为本项目字段依据）。
- 本仓库实测：`fixtures/manifest.json`（`captured_at=2026-12-19T17:01:24.994Z`）、`docs/DATA-SOURCES.md`、2026-12-23 实时 GET 输出（见 §3.1 / §3.2）。
