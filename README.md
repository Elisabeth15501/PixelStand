# 像素看台 · PixelStand

> 只读、像素风的「旁观看台」：把 Bittensor 子网的公开只读数据，翻译成新人 3 分钟能看懂的像素世界——谁在榜、谁领先、什么状态、每条状态依据哪个字段。
> 2026 Bittensor Global Hackathon · **Track 2 — Tools & Infrastructure**。
> **非官方项目**，仅为独立第三方旁观层；不复制 ORO / Ditto / Lium 等标识。

## 当前状态：Day 1 数据层（2026-12-20）

真实快照已抓取并入库（SN15 × 6 文件 + SN118 × 1 文件 + `manifest.json`），两套归一化（`normalizeSN15` / `normalizeSN118`）与契约测试已通过；看台画面与 live 代理排在 Day 2–3（见文末路线）。

| 路径 | 当前状态 |
|---|---|
| `fixtures/` | **真实快照**：`leaderboard.json`、`races-current.json`、`suites-current.json`、`agent-status.json`、`agent-runs.json`、`agent-problems.json`、`sn118-leaderboard.json`、`manifest.json`（sha256 / bytes / url / http_status / source / netuid） |
| `app/adapter.js` | **可用**（UMD，纯函数）：`normalizeSN15`（六条规则）、`normalizeSN118`（Ditto 映射 + 不适用语义）、`normalize`（= `normalizeSN15` 别名）、`formatScore` |
| `tools/capture.mjs` | **可用**：唯一默认联网脚本；仅 GET 7 个公开端点；全部成功才落盘；写 `fixtures/*.json` + `manifest.json` |
| `tools/inspect.mjs` | **可用**：`node tools/inspect.mjs [--source sn15\|sn118\|all] [--json]` 打印归一化摘要 |
| `tools/update-golden.mjs` | 可用（`npm run golden`）：显式更新 `test/golden/arena-state-*.json`（测试不会自动改 golden） |
| `tools/serve.mjs` | 可用：仅静态文件（`127.0.0.1:8787`，仅 `app/`、`fixtures/`，仅 GET/HEAD）；`/api/*` 代理尚未接入（Day 3） |
| `app/index.html` · `api.js` · `scene.js` · `render.js` · `state.js` · `main.js` | 仍为 Day 0 占位（Day 2–3 实现） |
| `test/` | `baseline.test.cjs`（2 项）+ `manifest.test.cjs`（T01 / T01b） + `adapter.test.cjs`（T02–T10、T21–T28、golden、UMD、纯函数性） |
| `docs/DATA-SOURCES.md` | 端点清单、快照实测事实、SN118 字段映射与陷阱、CORS / robots |
| `docs/EVIDENCE.md` | 各阶段实际执行的命令与结果 |
| `legacy/poi-pixel-miner/` | 2026-12-13 旧原型原样存档（见下方披露） |

## 运行

- **Node 版本锁定**：仓库根 `.nvmrc` = `22.23.4`（Windows 与 WSL 用同一版本；WSL 内 `nvm use` 即读取该文件）。`package.json` 的 `engines.node` 为 `>=22`（`node --test "test/**/*.test.cjs"` 的 glob 参数依赖 Node 22+）。**零 npm 依赖**：无 `node_modules`、无 lockfile、不需要 `npm install`。

```bash
npm test                      # 24 passed：baseline 2 + T01/T01b + T02–T10 + T21–T28 + golden/UMD/纯函数
npm run capture               # 重新抓取公开快照 → fixtures/*.json + manifest.json（唯一联网步骤）
npm run inspect               # 打印 SN15 + SN118 归一化摘要（+ --source sn15|sn118、--json）
npm run test:legacy           # 16 passed：旧原型 core.js 回归
npm run golden                # 显式更新 test/golden/arena-state-*.json（更新后请人工 git diff）
npm start                     # 静态服务 http://127.0.0.1:8787/app/index.html（当前仍是占位页）
```

`npm run inspect` 当前输出（快照 `2026-12-19T17:01:24.994Z`）：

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
  - 排名只看 `rank`（可空）：**绝不按 `official_composite` 重排**——本快照有 8 行 `rank:null` 的分数高于第 1 名。
  - `official_composite` → 主分 `finalScore`；`composite` → `compositeMedian` 仅溯源；`effective_composite` 为 `null` 保持 `null`（`efficiency.active=false` → 「不适用（未启用）」）。
  - 冠军 = `emissions.champion_agent_id`（不是 `emission_eligible`、不是 rank 1）；`crown.rules` / `crown.defense` 原样；`beneficiaries` = `emissions.recipients` 原样（份额与名次不单调，不假设第 N 名对应固定份额）。
  - 不适用语义：`capabilities{phase,ban,seal,qualify}` 全 `false`，`race.phase = "not_applicable"`；看台不画封条、不画雾、不画阶段条。

## 目录（节选）

```text
app/
  adapter.js        # 纯函数：SN15 / SN118 原始 JSON -> ArenaState（UMD）
  index.html …      # 占位页（Day 2–3 换成看台）
fixtures/           # 真实快照 + manifest.json（sha256 锁定）
tools/
  capture.mjs       # 唯一联网脚本：GET 7 个公开端点 -> fixtures/
  inspect.mjs       # CLI 摘要（sn15 / sn118 / all）
  update-golden.mjs # 显式更新 golden
  serve.mjs         # 本地静态服务（Day 3 加只读代理）
test/
  baseline.test.cjs # legacy 基线 sha256（2）
  manifest.test.cjs # T01 / T01b
  adapter.test.cjs  # T02–T10、T21–T28、golden、UMD、纯函数
  golden/           # arena-state-sn15.json、arena-state-sn118.json
docs/
  DATA-SOURCES.md   # 端点、快照事实、字段映射、CORS / robots
  EVIDENCE.md       # 实测记录
legacy/             # 旧原型存档（不参与新应用逻辑）
```

## 既有资产 vs 赛期新增（披露）

| 资产 | 来源 / 时间 | 是否已提交参赛 | 位置 | 说明 |
|---|---|---|---|---|
| POI 智矿争锋 · 像素原型（`poi-pixel-miner`） | 2026-12-13 本机原型 | **否**（用户确认未提交） | `legacy/poi-pixel-miner/` | 原样复制存档；只借画风/模块写法/测试写法；其 41/41/18 分账等为**虚构游戏模型**，不作为真实机制展示 |
| `legacy/baseline-sha256.json` | 2026-12-17 生成 | — | `legacy/` | 记录 26 个原型文件的 sha256，证明基线身份 |
| 赛期新增代码与文档 | 2026-12-17 起 | 是 | `app/` `tools/` `test/` `docs/` `fixtures/` `package.json` `README.md` | 评审只应计入这部分 |

## 路线（简）

- **Day 1（已完成）**：`capture.mjs` 双子网抓取 → `adapter.js` 归一化 → T01–T10 + T21–T28 测试 → `inspect.mjs` → 文档
- **Day 2（12/23–24）**：`lexicon.js` / `board.js`（`BoardModel`）→ `scene.js` / `render.js` 像素看台首屏 + 数据来源面板（字段路径 + `official`/`curated`）
- **Day 3（12/25–27）**：`serve.mjs` 多源只读代理 → `api.js` / `state.js` 超时回退与 `LIVE / FIXTURE / STALE` → SN118 看台切换 → **可用原型 v0.1**
- **Day 4（12/28–1/3）**：Market 舞台（SN51 Lium）→ `v0.2`；Ledger（SN71）只写路线图，不实现
- **Day 5–8**：外壳统一与功能冻结 → 证据包 → 录屏与模拟评审 → 提交（硬截止 2027-01-19 23:59 UTC+8）

## 边界与原则

- 只读：只发 GET 到公开端点；无 key、无 cookie、无钱包、无私钥、无签名、无 POST、无链上调用。
- 零依赖：只用 Node 内置模块；`package.json` 无 `dependencies`。
- 诚实：`null` 永远显示 `—` / 「未揭晓」/「不适用」，不转 0；未定稿不排名；时间字符串原样展示，不做时区换算；无字段支撑的表现一律不做或标 mock。
- 安全：外部字符串只经 `textContent` 写入 DOM，禁止 `innerHTML` 拼接数据（Day 2 起生效）。
- 非官方：不复制子网方标识，不暗示官方关联；不提供投资建议；数据以源站为准。
