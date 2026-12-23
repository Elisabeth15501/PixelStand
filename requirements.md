# PixelStand 需求基线 · 运行环境、依赖、配置与展示条件

> 版本：v0.1.0 · 基线日期：2026-12-23
> 适用仓库：PixelStand（Bittensor Global Hackathon · Track 2 · 可用原型）
> 关联文档：`README.md`（使用与验收）、`docs/DATA-SOURCES.md`（端点与字段）、`docs/EVIDENCE.md`（实测记录）、`docs/live-battle-assessment.md`（即时战况可行性评估）。
> 约定：**MUST** = 缺失则不可运行或不可验收；**SHOULD** = 缺失可降级；**MAY** = 可选增强。发生冲突时，以 `.nvmrc`、`package.json` 与实际测试结果为准，并回写本文。

## 1. 定位、范围与非目标

PixelStand 是**只读、零 npm 依赖、像素风**的 Bittensor 子网旁观看台：把子网公开只读 JSON 翻译成观众 3 分钟能看懂的像素场景，并为每个结论标注官方字段路径。

- **本期范围（v0.1）**：Arena 模式的 SN15（ORO）与 SN118（Hey Ditto / DittoBench）；`live` / `fixture` 两种取数；`LIVE / FIXTURE / STALE / ERROR` 四种连接状态；舞台切换、名册、详情、受益者、来源面板与图例。
- **预留未实现**：SN51（Market 模式，Day 4 计划）；SN71（Ledger 模式，仅路线图，不渲染伪造数据）。
- **非目标（MUST NOT）**：不写链、不签名、不管理钱包 / 私钥 / API key、不发交易、不提供投资建议、不冒充官方；不抓取非公开数据；不编造或补齐源站缺失的字段；不提供真钱竞猜或博彩。

## 2. 运行环境（MUST）

| 项 | 要求 | 说明 / 实测 |
|---|---|---|
| **Node.js** | **>= 22.23.4**（LTS 22 线） | `.nvmrc` 锁定 `22.23.4`；`package.json#engines.node` 为 `>=22.23.4`。已在 **v22.23.4** 与 **v24.14.1** 实测 `npm test` 全绿（57/57）。低于 22.23.4 未验证，不在支持范围。 |
| **操作系统** | Windows 10/11、macOS、Linux | 本轮在 Windows（Git Bash 与 PowerShell）实测；脚本仅调用 `node`，不依赖 POSIX-only 命令。macOS / Linux 预期可用，但未在本轮实测。 |
| **浏览器** | 近两年 Chrome / Edge 等常青浏览器；需支持 Canvas 2D、`fetch`、`AbortController`、`URLSearchParams`、ES2017+ | 实测 Chrome headless（1440 宽）。不使用框架、打包器、CDN、远程字体；Firefox / Safari 未实测。需允许执行本地页面 JavaScript。 |
| **显示** | 桌面 ≥ 1280×800 推荐；≤ 1080 双栏收窄；≤ 720 单栏堆叠 | CSS 断点在 1080 / 720。Canvas 必须可见且启用 2D 上下文。 |
| **端口与绑定** | 默认 `127.0.0.1:8787`；可用 `PORT` 覆盖；**只监听回环地址** | 永不监听 `0.0.0.0`；浏览器与本地服务同源，不直连上游。 |
| **权限** | 普通用户即可 | 无需管理员权限、无需全局安装、无需 Docker（Docker 仅子网矿工侧需要，PixelStand 不需要）。 |
| **磁盘** | 运行时只读仓库；无需写入 | 仅 `npm run capture` / `npm run golden` 会改写 `fixtures/` / `test/golden/`。无数据库、无缓存目录。 |

## 3. 依赖

- **npm 运行时与开发依赖：无（0 个）**。无 `node_modules/`，无 lockfile，**不需要 `npm install`**（MUST）。
- **仅使用 Node 内置模块与全局 API**：`node:http`、`node:fs`、`node:path`、`node:url`、`node:crypto`、`node:test`、`node:assert`、`node:child_process`，以及 `fetch`、`AbortController`、`AbortSignal`、`URL`、`URLSearchParams`。
- **浏览器端**：原生 HTML / CSS / ES5+ UMD 脚本（`window.PixelStandDom / Adapter / Lexicon / Board / Scene / Render / Api / State`），无第三方库、无 CDN、无远程字体、无分析脚本；离线可用。
- **外部服务**：仅 live 模式与 `npm run capture` 需要出站 HTTPS 到三个公开只读上游（见 §4.3）；`fixture` 模式与 `npm test` 完全离线。
- **可选验证工具**：Chrome / Edge headless（截图与 DOM 冒烟）、`git`（版本管理）。不安装也可运行与测试。

## 4. 配置

### 4.1 环境变量

| 变量 | 默认 | 作用 | 说明 |
|---|---|---|---|
| `PORT` | `8787` | 本地静态 + 只读代理端口 | 仅 `127.0.0.1`；非法值回退 8787（`Number(process.env.PORT) \|\| 8787`） |

无其他必需环境变量；无密钥 / Token / Cookie 配置项。

### 4.2 URL 参数（看台页面）

| 参数 | 取值 | 默认 | 作用 |
|---|---|---|---|
| `source` | `sn15` \| `sn118` | `sn15` | 选择 Arena 舞台：SN15 ORO / SN118 Hey Ditto |
| `mode` | `live` \| `fixture` | `live` | `fixture` 离线读 `fixtures/`；`live` 经同源代理取数，失败自动回退 `fixture` 并标 `STALE` |

- 非法取值按默认值处理；切换后用 `history.replaceState` 同步 URL，默认值（`sn15` / `live`）省略不写。
- `Ledger · 未实现（roadmap）` 仅为禁用占位：不发请求、不产出 BoardModel、不渲染伪造数据。

### 4.3 本地只读代理白名单

| 本地请求路径（仅 `127.0.0.1`） | 上游（仅 GET，10s 超时） | 查询串 |
|---|---|---|
| `/api/sn15/v1/public/<path>` | `https://api.oroagents.com/v1/public/<path>` | 允许 `[A-Za-z0-9_=&%.+-]` |
| `/api/sn118/api/v1/public/leaderboard` | `https://dittobench.ai/api/v1/public/leaderboard` | **不允许**（带查询串 403，尊重 `Disallow: /*?`） |
| `/api/sn51/api/public/v1/<path>` | `https://lium.io/api/public/v1/<path>` | 允许（Day 4 Market 预留，当前 UI 未使用） |

- 仅允许 `GET` / `HEAD`；其余 405。静态仅放行 `/app/*` 与 `/fixtures/*`；`/` 302 → `/app/index.html`。
- 其余 `/api/*` 404；含 `..` / `.` 段 403；反斜杠或空字节 400；被拒绝的请求**不发起上游调用**。
- 上游永远用 `GET`；上游非 200 原样回传状态码与正文（不伪造）；网络错误 502，超时 504；响应 `Cache-Control: no-store`、`X-Content-Type-Options: nosniff`；不转发任何凭据 / Cookie / Set-Cookie。

### 4.4 超时、轮询与上游节流

| 项 | 当前值 | 位置 | 说明 |
|---|---:|---|---|
| 浏览器端单次取数超时 | 5000 ms | `app/api.js` `TIMEOUT_MS` | 超时即视为本次失败；live 失败回退 fixture |
| 代理上游超时 | 10000 ms | `tools/serve.mjs` `UPSTREAM_TIMEOUT_MS` | 超时返回 504 |
| live 整页轮询间隔 | 60000 ms | `app/state.js` `POLL_INTERVAL_MS` | 仅 `live` 且非隐藏时运行；失败保留上一份画面并标 `STALE` |
| 页面隐藏时 | 暂停轮询 | `app/main.js` `visibilitychange` | 回到前台恢复（立即补一次或按现有逻辑恢复） |
| Ditto 上游缓存头（实测） | `Cache-Control: public, max-age=30, stale-while-revalidate=120` | 上游响应 | 上游允许最多约 30s 缓存；界面不得把「刷新节奏」说成「15s 内必然新鲜」 |
| Ditto robots 限速（实测） | `Crawl-delay: 5` | `dittobench.ai/robots.txt` | 任何新增轮询不得低于 5s 间隔；当前 60s 远低于限值 |

## 5. 网络与数据条件

### 5.1 两种模式

| 模式 | 请求 | 离线可用 | 失败行为 |
|---|---|---|---|
| `fixture` | `/fixtures/manifest.json` + 各源快照文件（SN15 另读 `agent-status.json`；可选 `agent-runs.json` 等） | 是 | 显式 fixture 失败直接 reject → `ERROR` + 重试，不现场造数 |
| `live` | 经同源代理请求各源公开端点：SN15 = `leaderboard`、`races/current`、`suites/current`，并尽力取 subject 的 `agent-versions/<id>/status`；SN118 = `leaderboard` | 否（需能出站访问上游） | 任一主端点失败（超时 / 非 200 / 网络错）→ 自动回退 `fixture`，连接态 `STALE`，黄色横幅写明原因；live 与 fixture 都失败 → `ERROR` |

- **CORS**：两个上游实测均未返回 `Access-Control-Allow-Origin`，浏览器**不能直连**；live 必须经本地同源代理。
- **`file://` 打开**：不取数、不渲染看台，只显示启动提示；必须先 `npm start` 再访问 `http://127.0.0.1:8787/app/index.html`。
- **数据完整性**：`fixtures/manifest.json` 记录 7 个源文件的 `source / netuid / url / http_status / bytes / sha256`，`npm test` 校验；`captured_at` 为 ISO 8601 UTC。
- **安全**：只读 GET；无凭据、无 PII；外部字符串（如 `agent_name`）只经 `textContent` / `setAttribute` 写入，禁止 `innerHTML` 等 HTML 注入面（T13 系列静态与动态扫描）。

### 5.2 实时数据的已知边界

- 没有 WebSocket / SSE / 事件流端点；所有「实时」都来自周期性拉取的公开快照。
- SN15 当前快照存在 `race: null` + `racing_paused: true`，本页 100 行可能 `is_current_top` 全为 `false`；SN118 存在 `rank: null` 的未定稿行与 `bench_version` 切换期。页面必须按「无数据 / 不适用 / 未定稿」显示，不得用 0 或推断值填充。
- 时间字段（`qualifying_closes_at`、`code_available_at` 等）存在无时区后缀的字符串，**原样展示**，不做时区换算、不从无时区字符串推导倒计时。

## 6. 展示条件

### 6.1 页面与 Canvas

- 入口：`/app/index.html`；脚本加载顺序 `dom → adapter → lexicon → board → scene → render → api → state → main`。
- 逻辑坐标系固定 **320×180**；Canvas 后备缓冲按 `width = max(640, round(320 × max(2, cssWidth × DPR / 320)))`、`height = width × 180 / 320` 放大（≥2× 逻辑分辨率），`ctx.setTransform` 保持逻辑坐标；移除 `image-rendering: pixelated`，窗口 resize 后防抖 80ms 重建缓冲并重绘。
- 字体使用系统字体栈（`Segoe UI` / `Microsoft YaHei` / `PingFang SC` / `system-ui`）；无远程字体、无图标字体（图标为内联 SVG 或 Canvas 绘制）。
- 页面必须展示：顶栏（品牌 / 舞台切换 / 连接徽章 / 最近成功时间 / 刷新/重试）、横幅（`STALE` / `ERROR`）、舞台（标题、模式切换、钩子、Canvas、跑马灯、聚光灯）、受益者面板（仅源支持时）、统计、名册、详情、来源面板、图例。

### 6.2 连接状态（MUST）

| 徽章 | 触发 | 画面 | 轮询 |
|---|---|---|---|
| `BOOT` | 首屏 / 刷新 / 重试 / 切舞台 / 切模式 | 占位或保留旧画面直到新数据到达 | 否 |
| `LIVE` | live 成功 | 实时数据；`lastGoodAt` 更新 | 每 60s |
| `FIXTURE` | 显式 `?mode=fixture` 成功 | 仓库快照；`captured_at` 来自 manifest | 否 |
| `STALE` | 首屏 live 失败回退 fixture，或 LIVE 轮询失败 | 回退快照或保留上一份成功画面；黄色横幅 + 原因 + 重试 | 每 60s 自动重试；页面隐藏时暂停 |
| `ERROR` | 连 fixture 都取不到 | 红色横幅 + 重试；不白屏 | 否 |

### 6.3 数据诚实规则（MUST）

- `null` 永不变 0：分数 / 分位为 `null` 时显示 `—` 或「不适用 / 未定稿」。`formatScore(null) === "—"`。
- 排名只认官方 `rank`：SN118 未定稿行（`rank=null`）即使分数更高也不进名次序列，绝不本地按分数重排；未定稿行不占 Canvas 席位。
- 冠军只认官方字段：SN15 仅 `is_current_top === true`（且被 `banned` 优先覆盖）产出 champion；本页没有则为 `champion=null` + 「冠军不在当前页」，**不按 rank 1 推断**。SN118 仅 `emissions.champion_agent_id` 为 champion，**不是** `emission_eligible`，**不是** rank 1。
- 受益者只读 `emissions.recipients` 原样：角色、份额、`raw_rank` 不改写、不假设「第 N 名对应某份额」。
- `official` 与 `curated` 必须区分；当前 Arena 全部为 `official`；每个钩子 / 统计 / 徽章 / 来源项 / 图例都带 `sourcePath`。
- 不适用语义：SN118 快照 `capabilities{phase,ban,seal,qualify}` 全 `false`、`race.phase="not_applicable"` 时，不画封条、不画雾、不画阶段条、页面不出现 `qualifying` 字样。

### 6.4 安全与可访问性（MUST / SHOULD）

- **MUST**：`app/*.js` 不含 `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `document.write` / `eval`；`index.html` 无内联事件处理器；外部数据不拼接为 HTML 属性或脚本。
- **SHOULD**：键盘可操作按钮与名册行；焦点可见；颜色不是唯一状态线索（同时有文字标签）；页面在 720 宽以下不横向溢出。

## 7. 验收基线

| 检查 | 命令 | 期望 |
|---|---|---|
| 单元 / 集成测试（全离线） | `npm test` | **57 pass / 0 fail / 0 skip**（Node 22.23.4 与 24.14.1 均验证） |
| legacy 回归 | `npm run test:legacy` | 16 pass / 0 fail |
| 启动 | `npm start` | 监听 `http://127.0.0.1:8787`；`/app/index.html` 200 |
| 快照模式 | 打开 `.../app/index.html?mode=fixture`、`?mode=fixture&source=sn118` | SN15：`FIXTURE`、`ORO-Bench #6 · 资格赛进行中`、100 行；SN118：`Ditto Bench · 公开擂台`、25 行、12 行待定、5 条受益者 |
| 实时模式 | 打开 `.../app/index.html`（默认 live） | 上游可达时 `LIVE`；不可达时自动回退 fixture → `STALE` + 黄条 + 重试 |
| 浏览器控制台 | 打开页面 F12 / headless 日志 | 0 个 error（含无 favicon 404） |
| 证据 | `docs/EVIDENCE.md`、`docs/evidence/` | 实测命令与结果可复现；截图与当前画面一致 |

> `npm run capture` 是唯一默认联网抓取脚本（仅 GET 7 个公开端点）；`npm run golden` 显式更新 `test/golden/*.json`，测试不会自动改写 golden。

## 8. 演进约束

- 新增子网 / 新字段：归一化只在 `app/adapter.js` 层增加；未知字段容忍、缺字段记 `warnings` 不抛错；缺失或 `null` 语义保持。
- 视图分层不变：`ArenaState → BoardModel（board.js）→ SceneModel（scene.js）→ Canvas（render.js）`；`scene/render` 不引用原始状态对象；纯函数层不读时钟、不用随机数。
- 词表按模式隔离：Arena 词表不借用 Market 术语；新舞台需自带词表与测试，不跨模式复用。
- 保持零 npm 依赖；新增浏览器能力优先用原生 API；如需第三方库须单独评审并更新本文。
- 任何会影响画面 / 数据的变更须同步更新 `README.md`、`docs/DATA-SOURCES.md`、`docs/EVIDENCE.md` 与 golden。

---

> 以下「即时战况」需求项为 2026-12-23 评估提案，来源 `docs/live-battle-assessment.md`；当前**尚未实现**，不改变 v0.1 验收基线。

## 9. 即时战况（Live Battle）需求项（提案，待确认排期）

**目标**：把现有「60s 整页刷新 + 静态像素看台」升级为**准实时战况看台**：顶部快照差分播报（矿工动态 / 评分进度 / 赛段事件）+ 侧栏 15s 即时榜 + 非官方观众竞猜；按子网机制分别使用「ORO 冲榜赛段」与「Ditto 王座卫冕战」两套动画。

**范围与边界（适用全部条目）**：只读公开 GET；零 npm 依赖；不新增写请求；所有播报是「快照差分」而非事件流；所有外部字符串仍只经 `textContent` / `setAttribute`；不使用 `innerHTML`；事件与动画只由官方字段驱动，不得补造缺失字段。

| ID | 优先级 | 需求 | 验收标准 |
|---|---|---|---|
| **R-LIVE-01** 双频取数 | P0 | `live` 模式下拆两条车道：**快车道 15s** 仅拉当前舞台的 leaderboard（`/api/sn15/.../leaderboard` 或 `/api/sn118/.../leaderboard`）；**慢车道 60s** 保持 races/current、suites/current、agent status 等。快车道必须单飞（上一请求未结束不发新请求）、可中止（切源/切模式作废旧请求）、页面隐藏暂停、失败指数退避（15→30→60→120s 上限）、恢复成功后重置。快车道失败不动整页数据，仅进入现有 `STALE` 语义并保留上一份画面。 | 假时钟 / stub fetch 单测：隐藏时请求数为 0；无并发重叠；退避序列正确；恢复后回到 15s；切源后旧源无残留请求；`fixture` 模式不启动任何定时器。 |
| **R-LIVE-02** 快照差分事件 | P0 | 新增纯函数差分模块（建议 `app/battle.js`，UMD，无 DOM / 时钟 / 随机数）：输入同一来源、同一模式的 `prevArenaState` 与 `nextArenaState`（首载或空上一份返回空事件），输出事件数组；每个事件含 `type`、`agentId` / `name`、`before`、`after`、`sourcePath`、`severity`、`kind`（`official`）。事件类型覆盖：行新增/消失、rank 变化、分数变化、banned / discarded / sealed、待定转正（rank null→数字）、ORO phase / qualifier_count / scored_count / is_current_top / race winner、Ditto finalized / score_count / score_quorum / champion_agent_id / champion_defense 关键字段 / recipients / bench version。首载、切源、切模式、live↔fixture 回退、bench version 变化时只发 `baseline_reset`，不产生伪造的分数或名次变化；无变化快照输出 `[]`。 | 单测：相同快照零事件；null→有值/有值→null 不当作 0；跨源 / 跨 bench version 仅 `baseline_reset`；事件顺序稳定；对 100 行 SN15 与 25 行 SN118 的 diff < 16ms（性能记录）；纯函数两次调用深度相等。 |
| **R-LIVE-03** 顶部战况条与分源动画 | P0 | 在舞台顶部新增固定「战况条」：当前源、阶段、数据时间（`upstreamGeneratedAt` / `capturedAt` 原样）、距上次刷新、连接徽章；播报队列同一时间只显示 1 条、其余计数排队（按严重度）。分源词表：**ORO 冲榜赛段**——仅在 `is_current_top===true` 且未被 banned 时给在位席加冕；`is_current_top` 全空 / `race:null` / `racing_paused` 时保持空席文案，王冠不得移给 rank1；race winner 与 top agent 分开展示。**Ditto 王座卫冕战**——王座固定给 `emissions.champion_agent_id`（可 ≠ rank1）；仅当 `champion_agent_id` 变化时才移动王冠；`champion_defense.dethrones=true` 只能提示「待官方结算」，不得提前加冕或改变官方冠军展示。 | 合成状态测试：ORO 无 top 时无王冠动画；Ditto rank1 易主但冠军字段未变时王冠不动；Ditto 冠军字段变化时播报含旧/新 id 与 `sourcePath`；ORO race winner ≠ top 时两者文案不混淆；`prefers-reduced-motion` 下退化为静态文字更新。 |
| **R-LIVE-04** 矿工提交 / 评分进度与验证者播报 | P0（聚合）/ P1（单 agent） | **P0**：只播报公开字段可证的聚合进度——ORO `agents_submitted_24h`、`qualifier_count`、`scored_count`、`race.status`；Ditto `score_count` / `score_quorum` / `finalized`（如 3/3 到齐、待定转定稿）。文案写「检测到 / 较上次快照」，不写「刚刚」。**P1**：ORO 仅对选中（或 subject）单个 agent 读取 `/agent-versions/{id}/runs`，展示 `validator_hotkey`、`status`、`is_included`、`validator_score` 与 `sourcePath`，并标注「仅该 agent 的已报告 run，非全体实时打分」。Ditto 公开榜无验证者身份与分数，不得伪造「某验证者打分」播报。 | 单测 / 页面检查：Ditto 页不出现任何编造的验证者名字或分数；ORO 单 agent 小卡字段与 fixture 一致；空值显示 `—`；恶意 `agent_name` 仍只走 `textContent`。 |
| **R-LIVE-05** 侧栏 15s 即时榜 TOP 12 | P0 | 新增紧凑「即时榜 TOP 12」（侧栏统计卡上方或名册顶部）：每 15s 随快车道更新；只收官方 rank 非空行（ORO `rank`、Ditto `rank` 非空），按官方名次升序截取前 12；Ditto `rank:null` 行放「待定区」且不占位；名次较上一快照变化时高亮并用 `↑/↓ n` 标注（仅同源、同 bench version 可比时）；每行显示官方主分（`formatScore`）；点击行沿用现有详情跳转。面板固定显示「每 15s 刷新 · 数据时间 …」，Ditto 另注「上游缓存最长 30s」。 | 单测 / DOM 冒烟：15s 更新一次；TOP 12 顺序始终等于官方 rank 顺序（不按分数重排）；待定行不出现于名次列；bench version 变化时升降箭头清空；切源即重绘。 |
| **R-LIVE-06** 观众「猜冠军」本地互动层（非官方） | P1 | 仅前端本地（`localStorage` 只存匿名选择/计数，无 PII、无网络写）：Ditto 竞猜「本轮王冠是否守住 / 谁会成为挑战者」；ORO 竞猜「谁先成为在位 top / 本赛段赢家」。必须标注「观众娱乐 · 非官方 · 与官方结果无关」，视觉与官方冠军分区分层；开奖 / 揭晓只认官方字段变化（`champion_agent_id` 变化 / `is_current_top` 变化 / `race.winner_*` 公布）；无官方信号时显示「未揭晓」；ORO `race:null` / `racing_paused` 时面板禁用并说明「官方暂无进行中的比赛」。禁止真钱、赔率、奖品或投资暗示。 | 检查和测试：不产生任何非 GET 网络请求；清空缓存可重置；页面无「官方竞猜 / 内幕 / 稳赚」类措辞；官方冠军变更时竞猜层不遮挡、不改写官方字段。 |
| **R-LIVE-07** 数据新鲜度与限流 | P0 | 界面必须同时呈现「刷新节奏（15s / 60s）」与「数据时间（`generated_at` / `captured_at`）」；对 Ditto 标注「上游 `Cache-Control: max-age=30`，实际可见延迟最坏约 30–45s」；对 ORO 不承诺固定新鲜度。仅对当前活跃舞台开快车道；增量请求遵守 robots `Crawl-delay: 5`；对 429 / 5xx / 超时使用退避且不重试风暴（同一端点连续失败后降低频率）；被拒绝的请求不触达上游。 | stub fetch 计数：单活跃舞台每分钟请求数在预算内（SN15 ≤ 7 次/分，SN118 ≤ 4 次/分，除非用户明确开启省流或更多）；429/5xx 场景无风暴；页面可见「数据时间」与缓存说明文字；切源后旧源无请求。 |
| **R-LIVE-08** 异常态与口径切换 | P0 | 为以下状态提供明确静止态并抑制相应动画：ORO `race:null` / `racing_paused:true`（显示「官方暂无进行中的比赛 / 暂停」）、ORO `is_current_top` 全空（空席）、Ditto `champion_agent_id` 为空（王座空置，显示无冠军）、Ditto `rank:null` / `finalized:false`（待定）、Ditto bench version 变化（「口径切换 · 本赛季重新计分」，清空升降对比）、`live` 失败回退 `fixture` → `STALE`（保留上一份画面，暂停播报，显示 `lastGoodAt` 与快照时间）、`BOOT` 首载（不发差分事件）、`ERROR`（只显示重试）。 | 各状态单测 / 页面检查：无动画、无假名次、无 0 分；STALE 期间不产生「新事件」播报；切源、切模式、重试后事件队列为空；`ERROR` 不白屏。 |
| **R-LIVE-09** 性能与可访问性 | P2 | 快照差分与 DOM 更新不阻塞 Canvas 动画；100 行 diff 目标 < 16ms；播报区使用 `aria-live="polite"`；`prefers-reduced-motion` 下关闭/简化位移动画；按钮与榜单可键盘操作、焦点可见；动画不引起布局抖动（CLS）。 | 性能测量记录（diff 计时）；键盘走查；reduced-motion 样式检查；无横向溢出（720 宽）。 |

**实施前置条件（P0 开始前）**

1. 先定「准实时」口径并写入 UI：**15s 是刷新节奏，不是 15s 内必然新鲜**；顶部 / 侧栏必须展示源数据时间。
2. 确认是否保留现有 60s 整页轮询作为慢车道（推荐：慢车道只取赛事 / 状态；快车道只取 leaderboard，两车道独立失败与退避）。
3. Ditto 实时 champion 当前为 `Hades`（2026-12-23），ORO 当前无 `is_current_top` 且 `racing_paused`；测试与 golden 不应绑定具体名字，按动态字段断言。
4. 任何新事件 / 动画类型都需有对应字段的 `sourcePath` 与单测；无字段支撑的动效不做。

**排期建议**：R-LIVE-01/02/03/05/07/08 为 P0 核心闭环（约 1 个迭代 = 1–2 个开发日 + 测试）；R-LIVE-04 的 P1 单 agent 卡与 R-LIVE-06 竞猜层视时间做；R-LIVE-09 最后做。上述均不阻塞 v0.1 验收。
