# 像素看台 · PixelStand

> 只读、像素风的「旁观看台」：把 Bittensor 子网的公开只读数据，翻译成新人 3 分钟能看懂的像素世界——谁在榜、谁领先、什么状态、每条状态依据哪个字段。
> 2026 Bittensor Global Hackathon · **Track 2 — Tools & Infrastructure**。
> **非官方项目**，仅为独立第三方旁观层；不复制 ORO / Ditto / Lium 等标识。

## 当前状态：Day 1–3 完成（可用原型 v0.1 候选，2026-12-23 验收修复）

真实快照在库（SN15 × 6 文件 + SN118 × 1 文件 + `manifest.json`），双源归一化、BoardModel、像素看台、Canvas 渲染、同源只读代理、`LIVE / FIXTURE / STALE / ERROR` 状态机、SN15⇄SN118 舞台切换、行详情、数据来源面板与图例全部可用。`npm test` **57 pass / 0 fail / 0 skip**（含安全、代理白名单、超时回退、轮询失败保持、Windows 路径、legacy 隔离）；已在 **Node 22.23.4 与 24.14.1** 实测通过。Canvas 后备缓冲按 CSS 宽 × DPR 放大（≥2× 逻辑分辨率），小字号中文按屏幕分辨率栅格化，不再发糊。

| 路径 | 当前状态 |
|---|---|
| `fixtures/` | **真实快照**：`leaderboard.json`、`races-current.json`、`suites-current.json`、`agent-status.json`、`agent-runs.json`、`agent-problems.json`、`sn118-leaderboard.json`、`manifest.json`（sha256 / bytes / url / http_status / source / netuid） |
| `app/adapter.js` | **可用**（UMD，纯函数）：`normalizeSN15`（六条规则）、`normalizeSN118`（Ditto 映射 + 不适用语义）、`normalize`（别名）、`formatScore` |
| `app/lexicon.js` | **可用**（UMD）：Arena 词表（`terms` / `badges` / `legend`，全部 `official` + `sourcePath`）；`get('market')` 当前为 `null`（Market 词表 Day 4） |
| `app/board.js` | **可用**（UMD，纯函数）：`ArenaState → BoardModel`（标题、hooks、stats、spotlight、rows、beneficiaries、ticker、provenance、legend） |
| `app/scene.js` | **可用**（UMD，纯函数）：`BoardModel → SceneModel`（320×180；12 席位 + 冠军领奖台；王冠 / 封条 / 封存罩 / 雾 / 标签；确定性 FNV-1a 配色） |
| `app/render.js` | **可用**（UMD）：`render(ctx, sceneModel)` 只读 SceneModel 绘制到 Canvas；stub ctx 可测，所有坐标保证有限 |
| `app/api.js` | **可用**（UMD）：`loadArenaSnapshot(source, mode)`；5s 超时；live 失败回退 fixture 标 `stale=true`；SN15 尽力取 subject 的 `agent/…/status` |
| `app/state.js` | **可用**（UMD，纯 reducer）：`BOOT / LIVE / FIXTURE / STALE / ERROR`；`POLL_INTERVAL_MS=60000`、`TIMEOUT_MS=5000` |
| `app/main.js` | **可用**：URL 参数、首屏、60s 轮询、刷新 / 重试、舞台与模式切换、名册 / 受益者点击 → 详情、`file://` 提示 |
| `app/dom.js` | **可用**：`setText` / `el` / `clear` / `attr` / `append`（只写 `textContent` 与 `setAttribute`） |
| `app/index.html` · `styles.css` | **可用**：暗色像素看台（顶栏、状态徽章、钩子、Canvas、跑马灯、聚光灯、受益者表、统计、名册、详情、数据来源面板、图例） |
| `tools/serve.mjs` | **可用**：`127.0.0.1:8787`；静态仅 `app/`、`fixtures/`；只读代理 `/api/sn15/*`、`/api/sn118/*`、`/api/sn51/*`（仅 GET/HEAD） |
| `tools/capture.mjs` | **可用**：唯一默认联网脚本；仅 GET 7 个公开端点；全部成功才落盘 |
| `tools/inspect.mjs` | **可用**：`node tools/inspect.mjs [--source sn15\|sn118\|all] [--json]` |
| `tools/update-golden.mjs` | **可用**（`npm run golden`）：显式更新 `test/golden/*.json`（测试不会自动改 golden） |
| `test/` | **57 项全绿**（见下）；golden：`arena-state-*`、`board-*`、`scene-*` 共 6 份 |
| `requirements.md` | 运行环境 / 依赖 / 配置 / 展示条件基线（Node `>=22.23.4`）；§9 为即时战况需求提案（未实现） |
| `docs/live-battle-assessment.md` | 即时战况可行性评估、ORO / Hey Ditto 机制核实与两套赛场动画方案（2026-12-23 提案） |
| `docs/DATA-SOURCES.md` | 端点、快照事实、SN118 字段映射与陷阱、CORS / robots、本地代理白名单 |
| `docs/EVIDENCE.md` | 各阶段实际执行的命令、结果与偏差 |
| `docs/demo-script.md` | 2–3 分钟演示脚本（录屏待拍） |
| `docs/evidence/` | 首屏截图（SN15 fixture / SN118 fixture / STALE 回退） |
| `legacy/poi-pixel-miner/` | 2026-12-13 旧原型原样存档（见下方披露） |

## 运行

- **Node 版本要求**：`>= 22.23.4`（`.nvmrc` = `22.23.4`，`package.json` 的 `engines.node` 同步；已在 22.23.4 与 24.14.1 实测）。完整环境、依赖、配置与展示条件见 `requirements.md`。**零 npm 依赖**：无 `node_modules`、无 lockfile、不需要 `npm install`。

```bash
npm test                      # 57 passed：见「测试地图」
npm start                     # http://127.0.0.1:8787/app/index.html（静态 + 只读代理）
npm run capture               # 重新抓取公开快照 → fixtures/*.json + manifest.json（唯一联网抓取步骤）
npm run inspect               # 打印 SN15 + SN118 归一化摘要（+ --source sn15|sn118、--json）
npm run test:legacy           # 16 passed：旧原型 core.js 回归
npm run golden                # 显式更新 test/golden/{arena-state,board,scene}-*.json（更新后请人工 git diff）
```

### 打开看台

```text
http://127.0.0.1:8787/app/index.html                 # 默认 live（失败自动回退 fixture → STALE 黄条）
http://127.0.0.1:8787/app/index.html?mode=fixture    # 离线快照（FIXTURE 徽章）
http://127.0.0.1:8787/app/index.html?mode=live       # 实时（经同源只读代理）
http://127.0.0.1:8787/app/index.html?source=sn118&mode=fixture   # SN118 Ditto 看台
```

- 顶栏：`Arena · SN15` / `Arena · SN118` 舞台切换（`Ledger · 未实现（roadmap）` 仅占位，不发请求、不渲染伪造数据）；状态徽章 `LIVE / FIXTURE / STALE / ERROR`；`刷新`、`重试`（STALE/ERROR 时出现）。
- 舞台区：模式切换 `LIVE / FIXTURE` → 事件钩子（3 秒可读事实）→ 320×180 Canvas（冠军领奖台 / 12 挑战者席位 / 王冠 / 封条 / 封存罩 / 资格赛雾 / 名次标签）→ 跑马灯 → 聚光灯（冠军或冠军空缺说明 + 源数据告警）→ 受益者表（SN118）。
- 右栏：看台数据（每项下方是依据字段）+ 名册（有 rank 的按名次升序在前，未定稿在后）。点任一行 → 下方「详情」给出该 agent 的官方字段与依据路径；点受益者名字可直接跳到对应行。
- 下方：数据来源面板（画面状态 → JSON 字段路径 + `official` / `curated` 标记）+ 图例（术语一句话解释 + 依据字段）。
- 安全：外部字符串（`agent_name` 等）只经 `textContent` / `setAttribute` 写入；`app/*.js` 不含 `innerHTML` / `outerHTML` / `insertAdjacentHTML` / `document.write` / `eval`；`file://` 直接打开只显示启动提示，不取数、不渲染。
- 降级：live 首屏失败 → 自动回退 fixture，状态 `STALE`，黄色横幅写明原因，画面为快照内容；LIVE 轮询失败 → 保留上一份画面与 `lastGoodAt` 并标 `STALE`，60s 后自动重试，或点「重试」立即恢复。
- 60s 轮询只在 `live` 模式且状态为 `LIVE` / `STALE` 时运行；页面隐藏时暂停、回到前台恢复。

`npm run inspect` 当前输出（快照 `captured_at=2026-12-19T17:01:24.994Z`）：

```text
[sn15] source=sn15 mode=fixture capturedAt=2026-12-19T17:01:24.994Z phase=qualifying status=QUALIFYING_OPEN race=#59 closesAt=2026-12-19T19:00:00
[sn15] total=9098 agents=100 uniqueMiners=1168 champion=none(onPage=false) banned=0 discarded=0 sealed=1 qualifiers=122 scored=0 warnings=0
[sn15] suite=ORO-Bench#6 contract=oro.world.contract.8 runtime=4.0.0 capabilities={"phase":true,"ban":true,"seal":true,"qualify":true}
[sn15] sealed: Meridian#1(codeAvailableAt=2026-12-22T07:43:36.545883)

[sn118] source=sn118 mode=fixture capturedAt=2026-12-19T17:01:24.994Z upstreamGeneratedAt=2026-12-19T17:00:57.272710Z phase=not_applicable bench=20 efficiency=inactive
[sn118] total=25 agents=25 ranked=13 unranked=12 ranked1toN=true rank1=quartz-47(0.8039741111111112) champion=quartz-47(rank=1,onPage=true) recipients=5 warnings=0
[sn118] capabilities={"phase":false,"ban":false,"seal":false,"qualify":false} (不适用语义：无 phase / 封禁 / 封存 / 入围)
[sn118] recipients: champion:quartz-47 share=0.5 rawRank=3 | tail:wren-mem share=0.2 rawRank=2 | tail:folio share=0.13 rawRank=1 | tail:sarutobi share=0.1 rawRank=4 | tail:sakura share=0.07 rawRank=6
```

> 快照随时间变化：上面的具体数值以 `fixtures/manifest.json` 的 `captured_at` 为准；`npm run capture` 之后请人工复核测试与 `docs/DATA-SOURCES.md` 的事实表。

## 归一化契约（`ArenaState` v1.1，摘要）

纯函数 `app/adapter.js`，浏览器 `window.PixelStandAdapter` 与 Node `require` 通用。完整字段见 `test/golden/arena-state-sn15.json` / `arena-state-sn118.json`。

- **SN15 六条规则**
  1. `phase`：`status === "QUALIFYING_OPEN"` → `qualifying`；`race_completed_at != null` → `completed`；`race_started_at != null && race_completed_at == null` → `racing`；其他 → `unknown`（`race.status` 原样保留，不猜）。
  2. champion 仅由 `is_current_top === true` 判定；本页没有则 `champion=null`、`championOnPage=false`，**绝不按 rank 1 推断**。
  3. `banned` 优先于 `champion`：同为 true 时 `role="banned"`、`isCurrentTop` 仍保留、不产出 champion。
  4. `null` 永不变 0：分数保持 `null`，展示用 `formatScore(null) === "—"`。
  5. `isSealed` 仅由 `release_state === "HIDDEN"` 判定；`codeAvailableAt` 原样字符串，不做时区换算。
  6. 字段缺失（键不存在）记入 `meta.warnings`，不抛异常；显式 `null` 不记 missing warning。
- **SN118 映射（Ditto）**
  - 排名只看 `rank`（可空）：**绝不按 `official_composite` 重排**——本快照有 8 行 `rank:null` 的分数高于第 1 名（另有 12 行未定稿不占席位）。
  - `official_composite` → 主分 `finalScore`；`composite` → `compositeMedian` 仅溯源；`effective_composite` 为 `null` 保持 `null`（`efficiency.active=false` → 「不适用（未启用）」）。
  - 冠军 = `emissions.champion_agent_id`（不是 `emission_eligible`、不是 rank 1）；`crown.rules` / `crown.defense` 原样；`beneficiaries` = `emissions.recipients` 原样（份额与名次不单调，不假设第 N 名对应固定份额）。
  - 不适用语义：`capabilities{phase,ban,seal,qualify}` 全 `false`，`race.phase = "not_applicable"`；看台不画封条、不画雾、不画阶段条。

## 本地代理白名单（`tools/serve.mjs`）

| 本地路径（仅 `127.0.0.1:8787`） | 上游（仅 GET，10s 超时） | 查询串 |
|---|---|---|
| `/api/sn15/v1/public/<path>` | `https://api.oroagents.com/v1/public/<path>` | 允许 `[A-Za-z0-9_=&%.+-]` |
| `/api/sn118/api/v1/public/leaderboard` | `https://dittobench.ai/api/v1/public/leaderboard` | **不允许**（403） |
| `/api/sn51/api/public/v1/<path>` | `https://lium.io/api/public/v1/<path>` | 允许（Day 4 Market 预留） |

其余 `/api/*` 404；含 `..` / `.` 403；反斜杠 / 空字节 400；非 GET/HEAD 405；上游非 200 **原样回传状态码与正文**（不伪造数据）；不转发任何凭据 / Cookie；上游失败 502 / 超时 504。静态只放行 `app/` 与 `fixtures/`，`/` 302 → `/app/index.html`。

## 测试地图（`npm test` → 57 pass / 0 fail / 0 skip）

| 文件 | 项数 | 覆盖 |
|---|---:|---|
| `test/baseline.test.cjs` | 2 | legacy 26 文件基线 sha256 |
| `test/manifest.test.cjs` | 2 | T01 / T01b：7 文件 sha256 / bytes / 来源 / subject |
| `test/adapter.test.cjs` | 20 | T02–T10（SN15 六规则）、T21–T28（SN118）、两源 golden、UMD、纯函数性 |
| `test/board-scene-render.test.cjs` | 11 | T11 场景确定性、T12 渲染坐标有限、T12c Canvas 后备缓冲放大（`canvasSize`）、T17 board/scene golden、T29 溯源、T30 Arena 词表隔离、代码边界扫描 |
| `test/dom-security.test.cjs` | 3 | T13 恶意 `agent_name` 只进 `textContent`；`app/*.js` 无 HTML 注入面；`index.html` 无内联事件 |
| `test/api.test.cjs` | 7 | T15 超时回退（abort → fixture → stale）、live/fixture 正常与失败路径、`pickSubjectId` |
| `test/state.test.cjs` | 5 | T16 轮询失败保持 `STALE` + `lastGoodAt`；FIXTURE/ERROR 不轮询；RETRY / SET_SOURCE / SELECT_AGENT |
| `test/serve.test.cjs` | 5 | T14 代理白名单（穿越 403、非法方法 405、坏查询 400、不转发）；上游映射与透传；T18 启动冒烟（全离线） |
| `test/platform-legacy.test.cjs` | 2 | T19 从仓库根 / `test/` 两个 cwd 运行 inspect；T20 legacy 16/16 且 `app/`、`tools/` 不引用 legacy（子进程显式 `--test-reporter=tap`，兼容 Node 22/24） |

- 测试全离线：网络相关用例全部用 stub `fetch`；代理测试用 `127.0.0.1` 临时端口 + stub 上游。
- T30 的 Market 半边（market BoardModel 不含 champion/banned/HIDDEN/qualifying）随 Day 4 `market.js` 一并补齐；当前断言 `lexicon.get('market') === null`（不跨模式借用 Arena 词表）。
- 更新 golden 后请 `git diff test/golden` 人工核对；测试不会自动改 golden。

## 目录（节选）

```text
app/
  dom.js            # textContent / setAttribute 安全辅助（UMD）
  adapter.js        # 纯函数：SN15 / SN118 原始 JSON -> ArenaState（UMD）
  lexicon.js        # Arena 词表：术语 / 徽章 / 图例（official + sourcePath）
  board.js          # 纯函数：ArenaState -> BoardModel
  scene.js          # 纯函数：BoardModel -> SceneModel（320×180，确定性）
  render.js         # Canvas 2D 绘制（只读 SceneModel）
  api.js            # 取数层：live 代理 / fixture，小超时与回退
  state.js          # 连接状态机 reducer
  main.js           # 浏览器胶水层（事件 / 轮询 / DOM 渲染）
  index.html        # 看台页面（脚本顺序：dom→adapter→lexicon→board→scene→render→api→state→main）
  styles.css        # 暗色像素看台风样式
fixtures/           # 真实快照 + manifest.json（sha256 锁定）
tools/
  capture.mjs       # 唯一联网抓取脚本：GET 7 个公开端点 -> fixtures/
  inspect.mjs       # CLI 摘要（sn15 / sn118 / all / --json）
  update-golden.mjs # 显式更新 golden（arena-state / board / scene）
  serve.mjs         # 本地静态服务 + 多源只读代理（127.0.0.1:8787）
test/
  *.test.cjs        # 57 项测试（见测试地图）
  golden/           # arena-state-sn15/sn118、board-sn15/sn118、scene-sn15/sn118
docs/
  DATA-SOURCES.md   # 端点、快照事实、字段映射、CORS / robots、代理白名单
  EVIDENCE.md       # 实测记录（命令 / 结果 / 偏差）
  live-battle-assessment.md # 即时战况可行性评估与分源动画方案
  demo-script.md    # 2–3 分钟演示脚本
  evidence/         # 首屏截图
requirements.md     # 环境 / 依赖 / 配置 / 展示条件基线 + 即时战况需求提案
legacy/             # 旧原型存档（不参与新应用逻辑）
```

## 既有资产 vs 赛期新增（披露）

| 资产 | 来源 / 时间 | 是否已提交参赛 | 位置 | 说明 |
|---|---|---|---|---|
| POI 智矿争锋 · 像素原型（`poi-pixel-miner`） | 2026-12-13 本机原型 | **否**（用户确认未提交） | `legacy/poi-pixel-miner/` | 原样复制存档；只借画风/模块写法/测试写法；其 41/41/18 分账等为**虚构游戏模型**，不作为真实机制展示 |
| `legacy/baseline-sha256.json` | 2026-12-17 生成 | — | `legacy/` | 记录 26 个原型文件的 sha256，证明基线身份 |
| 赛期新增代码与文档 | 2026-12-17 起 | 是 | `app/` `tools/` `test/` `docs/` `fixtures/` `package.json` `README.md` | 评审只应计入这部分 |

## 路线（简）

- **Day 1（已完成）**：`capture.mjs` 双子网抓取 → `adapter.js` 归一化 → T01–T10 + T21–T28 → `inspect.mjs` → 文档
- **Day 2（已完成）**：`lexicon.js` / `board.js`（`BoardModel`）→ `scene.js` / `render.js` 像素看台首屏 + 数据来源面板 + T11–T13 / T17 / T29–T30
- **Day 3（已完成，待验收）**：`serve.mjs` 多源只读代理 → `api.js` / `state.js` 超时回退与 `LIVE / FIXTURE / STALE / ERROR` → SN118 看台与切换 → 行详情 → T14–T16 / T18–T20 → 演示脚本与截图；`v0.1` tag 与录屏待验收后打
- **Day 4（下一步，12/28 起）**：Market 舞台（SN51 Lium：`capture` + `market.js` + market 词表 + 三模式外壳 + T31–T37）→ `v0.2`；Ledger（SN71）只写路线图，不实现
- **Day 5–8**：外壳统一与功能冻结 → 证据包 → 录屏与模拟评审 → 提交（硬截止 2027-01-19 23:59 UTC+8）

## 边界与原则

- 只读：只发 GET 到公开端点（浏览器只发给同源代理）；无 key、无 cookie、无钱包、无私钥、无签名、无 POST、无链上调用。
- 零依赖：只用 Node 内置模块；`package.json` 无 `dependencies`。
- 诚实：`null` 永远显示 `—` / 「未揭晓」/「不适用」，不转 0；未定稿不排名；时间字符串原样展示，不做时区换算；无字段支撑的表现一律不做。
- 安全：外部字符串只经 `textContent` 写入 DOM，禁止 `innerHTML` 拼接数据；代理按源前缀白名单、拒绝穿越；`legacy/` 代码不参与新应用逻辑。
- 非官方：不复制子网方标识，不暗示官方关联；不提供投资建议；数据以源站为准。
