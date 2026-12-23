# 证据记录 · PixelStand

> 规则：只记录**实际执行过**的命令与结果；未执行的写「待验证」。

## Day 0 — 2026-12-17（骨架与仓库初始化）

环境：Windows + Git Bash · Node **v22.23.4** · git 2.55.0 · 零 npm 依赖。

| 检查 | 命令 | 结果 |
|---|---|---|
| legacy 原型复制 | `cp -a poi-pixel-miner legacy/poi-pixel-miner` | 26 个文件，与源目录一一对应 |
| 基线清单 | `node -e ...` 生成 `legacy/baseline-sha256.json` | `file_count: 26`，算法 sha256 |
| legacy 原测试（新位置） | `npm run test:legacy` | **16 pass / 0 fail** |
| 新仓基线校验测试 | `npm test` | **2 pass / 0 fail** |
| 静态服务 | `PORT=8791 node tools/serve.mjs` + curl | `/app/index.html` 200；`/app/styles.css` 200；`/app/main.js` 200；`/` 302 → `/app/index.html` |
| 方法白名单 | `curl -X POST /app/index.html` | 405 |
| 路径白名单 | `curl /legacy/poi-pixel-miner/core.js` | 404（仅 `app/`、`fixtures/` 可访问） |
| 穿越尝试 | `curl --path-as-is /../.git/config`；`/app/%2e%2e/%2e%2e/.git/config` | 404（未返回文件） |
| 未实现代理 | `curl /api/v1/public/leaderboard` | 501（Day 3 任务） |
| 语法检查 | `node --check tools/serve.mjs tools/capture.mjs tools/inspect.mjs app/main.js` | 全部退出码 0 |
| `capture.mjs` / `inspect.mjs` | 占位实现 | 输出「尚未实现（计划 Day 1）」并置退出码 1 |

### 与开发方案的一处实测偏差

方案 §3.2 原定 `"test": "node --test test/"`。在本机 Node v22.23.4 / Windows 实测：
`node --test test` 与 `node --test test/` 都把目录当模块加载，报
`Cannot find module '...\PixelStand\test'`（0 pass / 1 fail）。
改为 glob 后正常：`node --test "test/**/*.test.cjs"` → 2/2 通过。
`package.json` 的 `test` 脚本已按实测写法固定；`test:legacy` 为新增脚本，指向 `legacy/poi-pixel-miner/test.cjs`。

### git 历史（Day 0 结束时）

1. `baseline: existing POI pixel prototype (created 2026-12-13, not submitted); no new hackathon code` — 仅 `legacy/`（26 个原型文件 + baseline-sha256.json）
2. `chore: scaffold PixelStand app skeleton` — 骨架、脚本占位、README、docs、基线测试

## Day 1 — 2026-12-20（数据层：SN15 + SN118 双子网）

环境：Windows + Git Bash · Node **v22.23.4** · 零 npm 依赖。全部只读 GET。

| 检查 | 命令 | 结果 |
|---|---|---|
| 首次真实抓取 | `npm run capture` | 7 个源 JSON + `manifest.json`；`captured_at=2026-12-19T17:01:24.994Z`；SN15 ×6（leaderboard 53,908B / races-current 41,532B / suites-current 302B / agent-status 1,146B / agent-runs 4,693B / agent-problems 124,150B）+ SN118 ×1（sn118-leaderboard 77,881B） |
| SN15 抓取摘要 | 同上 stdout | `total=9098 entries=100 unique_miners=1168 suite=160/ORO-Bench bench#6`；race `#59 status=QUALIFYING_OPEN closes=2026-12-19T19:00:00 qualifiers=122 scored=0`；subject `06b2392a-…`（Meridian，rank 1）`release_state=HIDDEN` |
| SN118 抓取摘要 | 同上 stdout | `count=25 entries=25 ranked=13 bench=20 generated_at=2026-12-19T17:00:57.272710Z`；`champion_agent_id=8de1d4ed-…`（quartz-47） |
| 归一化摘要 | `node tools/inspect.mjs` | SN15：`phase=qualifying champion=none(onPage=false) banned=0 discarded=0 sealed=1 qualifiers=122 warnings=0`；SN118：`ranked=13 unranked=12 ranked1toN=true champion=quartz-47(rank=1,onPage=true) recipients=5 warnings=0` |
| 单源切换 | `node tools/inspect.mjs --source sn15` / `--source sn118` | 各只打印对应一段；`--source bogus` → 退出码 1 + 错误提示 |
| 全量测试 | `npm test` | **24 pass / 0 fail / 0 skip**：baseline 2 + T01/T01b（manifest 7 文件 sha256/bytes/http_status/source/netuid/subject）+ T02–T10（SN15 六规则）+ T21–T28（SN118 映射 / 不重排 / 主分与溯源 / effective null / 冠军-受益者-资格分离 / 不适用 / 缺字段）+ SN15 golden + SN118 golden + UMD + 纯函数 |
| legacy 回归 | `npm run test:legacy` | 16 pass / 0 fail（未改动 `legacy/`） |
| 语法检查 | `node --check app/adapter.js tools/capture.mjs tools/inspect.mjs tools/update-golden.mjs` | 全部退出码 0 |
| golden 生成 | `npm run golden` | `test/golden/arena-state-sn15.json`（39,027B）、`arena-state-sn118.json`（14,284B）；测试不自动改写 |
| CORS 复核 | `curl -D -` 两个源 | SN15 / SN118 均无 `Access-Control-Allow-Origin` → 浏览器不能直连，live 必须经本地代理（Day 3） |
| robots 复核 | `GET https://dittobench.ai/robots.txt` | `Allow: /`、`Allow: /api/`、`Disallow: /*?`、`Crawl-delay: 5`；明文欢迎爬取公开读 API |

### 与开发方案的两处实测偏差（以实测为准）

1. **T22 的「7 行」改为动态口径**。M1 §5.3 写「快照有 7 行」未定稿分数高于第 1；本次快照（`generated_at 2026-12-19T17:00:57Z`）为 **8 行**（loom-mem 0.825252、son 0.821794、ditto-agent-l1m-20261208 0.820932、apex-mem-v1 0.819125、crown-v307 0.818019、HAPPYMANTOP 0.817247、ICDI 0.814598、doctors 0.806714，均高于 rank1 quartz-47 的 0.803974）。测试 T22 不写死 7，而是断言「存在且 >0」并逐行检查不进名次序列。
2. **T25 的份额示例随快照换人**。旧快照是「rank5 0.20 > rank2 0.10」；本快照为 tail wren-mem（rawRank 2）0.20 > tail folio（rawRank 1）0.13。测试断言「存在份额更高但 rawRank 更靠后的 tail」并比对整份 `recipients` 原样，不绑定具体名字。

> 快照会随时间变化：`capture` 重抓后，T21 的 `agents.length=25` / `ranked=13`、T25/T22 的快照条件、golden 需同步复核（`npm run golden` + 人工 diff）。

## Day 2 — 2026-12-20（看台首屏：词表 / BoardModel / 场景 / 渲染 / 页面）

环境：Windows + Git Bash · Node **v22.23.4** · 零 npm 依赖。全部离线。

| 检查 | 命令 | 结果 |
|---|---|---|
| 模块语法 | `node --check app/{lexicon,board,scene,render,state,api,dom,main}.js tools/serve.mjs` | 全部退出码 0 |
| golden 扩展 | `npm run golden` | 新增 `test/golden/board-sn15.json`（239,850B）、`board-sn118.json`（61,328B）、`scene-sn15.json`（17,401B）、`scene-sn118.json`（15,984B）；原 `arena-state-sn15.json`（39,027B）/ `arena-state-sn118.json`（14,284B）不变 |
| SN15 场景摘要 | `node -e` 读 golden | `championOnPodium=false championId=null slotsUsed=12 emptySlots=0 rankedOnPage=100 pendingCount=0 banCount=0 sealCount=1 actorCount=12`；雾 `active=true`（qualifying + `capabilities.phase=true`）；标签：`冠军不在当前页`、`不按 rank 1 推断`、`#1…` |
| SN118 场景摘要 | 同上 | `championOnPodium=true championId=8de1d4ed-… slotsUsed=12 pendingCount=12 banCount=0 sealCount=0 actorCount=13`；雾 `active=false`；演员顺序 `quartz-47, wren-mem, folio, sarutobi, sakura, dolphin, marram, logan, Snake, kestrel, atlas-agent, RavenCapital, plover` |
| 看台首屏（SN15 fixture） | Chrome headless `--dump-dom` / `--screenshot` 打开 `?mode=fixture` | `FIXTURE` 徽章；标题 `ORO-Bench #6 · 资格赛进行中`；名册 100 行；3 条钩子；12 张统计卡；来源面板 11 行；图例 6 条；截图 `docs/evidence/01-sn15-fixture.png` |
| 看台首屏（SN118 fixture） | 同上 `?mode=fixture&source=sn118` | 标题 `Ditto Bench · 公开擂台`；名册 25 行（12 行 `is-pending`）；受益者表 5 行；聚光灯 `quartz-47`；截图 `docs/evidence/02-sn118-fixture.png` |

### Day 2 实测偏差

1. **SN15 快照中 `is_active_qualifier=true` 的行存在 4 行**（`#19 child`、`#33 Lenovo`、`#34 Real TOP`、`#93 Sasu`）。T29 的「SN15 不应产出」清单按实测排除 `qualifier`（只断言 `champion_sn15/banned/discarded/pending/recipient` 不出现）；`qualifier` 徽章是官方 `entries[].is_active_qualifier` 直出。
2. **`scene.js` 文件头注释曾出现 `ArenaState` 字样**，与 M1 验收 `grep -n "ArenaState" app/scene.js` 无命中冲突；改为「不读状态对象 / 原始 DTO」，`render.js` 头注释同步改；T30b 用源码扫描锁定（scene/render 不出现 `ArenaState`）。

## Day 3 — 2026-12-20（live 代理 / 状态机 / 切换 / 降级 / 安全回归）

| 检查 | 命令 | 结果 |
|---|---|---|
| 全量测试 | `npm test` | **56 pass / 0 fail / 0 skip**（约 5.9s）：原 24 + board-scene-render 10 + dom-security 3 + api 7 + state 5 + serve 5 + platform-legacy 2 |
| 本地服务 | `npm start`（后台）+ curl | `/app/index.html` 200、`/app/styles.css` 200、`/app/main.js` 200、`/fixtures/manifest.json` 200 |
| live 代理（实测联网） | curl `http://127.0.0.1:8787/api/sn15/v1/public/leaderboard`；`.../api/sn118/api/v1/public/leaderboard` | 均 200（上游 `api.oroagents.com` / `dittobench.ai` 当前可达） |
| 方法限制 | `curl -X POST /api/sn15/v1/public/leaderboard` | 405（`Allow: GET, HEAD`）；T14 另测 PUT / DELETE / PATCH 均 405 |
| 穿越拒绝 | T14 原始 HTTP `GET /api/../secret`、`/api/sn15/v1/public/../../secret`、`/api/sn15/v1/public/%2e%2e/secret`、`/api/sn15/v1/public/./leaderboard` 等 | 403；`/api/sn15/v1/public/leaderboard%5c..%5csecret` 400；坏查询 `?x={a}` 400；`/api/sn118/.../leaderboard?x=1` 403；均**未调用上游**（stub fetch 计数 0）；curl 普通 `/api/../secret` 会被客户端规范化成 `/secret` → 404（由测试里的原始请求补证） |
| 代理映射 | T14b stub 上游记录 URL | `sn15` → `https://api.oroagents.com/v1/public/...`；`sn118` → `https://dittobench.ai/api/v1/public/leaderboard`；`sn51` → `https://lium.io/api/public/v1/...`；上游永远 `method=GET`；上游 503 正文原样回传 503；上游抛错 502；超时 504 |
| 浏览器 live | Chrome headless `?mode=live`（无参数） | `connection=LIVE`，`conn-time=ok 2026-12-20 01:26:23`；标题 `ORO-Bench #6 · 资格赛进行中`；banner `hidden` |
| 交互（CDP 驱动） | 无头 Chrome `--remote-debugging-port=9229` + WebSocket 脚本（`.tmp-shots/cdp-test.mjs`） | ① fixture 首屏：`FIXTURE` / 100 行 / 3 钩子 / 12 统计 / 11 来源 / 6 图例；② 点第 1 行 → 详情 `agent 详情 · Meridian`，10 条 facts、10 条 `.path`、1 行选中；再点同一次 → 取消选中；③ 切 SN118 舞台 → `Ditto Bench · 公开擂台`，25 行 / 12 待定 / 5 受益者，`document.body.innerText` 中 `/qualifying/i` 为 `false`，`.badge` 中没有 `封存` / `封禁`；④ 点受益者 `quartz-47` → 详情 `agent 详情 · quartz-47`；⑤ 切回 SN15 再切 `LIVE` → `LIVE`，URL 查询串清空，`LIVE` 按钮高亮，无横幅；⑥ 全程 `Runtime.exceptionThrown` / `Log.error` = **0** |
| STALE 回退 | 包装服务（`.tmp-shots/degraded-server.mjs`：上游 fetch 抛错，经 `createServer()` 起在 `127.0.0.1:8790`）+ Chrome `?mode=live` | 代理返回 502 → `api.js` 回退 fixture → `connection=STALE`；banner 黄色：`STALE：实时取数失败，已自动回退到仓库快照（fixture）；画面为快照内容，非实时。` + `live failed: HTTP 502 for /api/sn15/v1/public/leaderboard → fell back to fixture`；标题仍 `ORO-Bench #6 · 资格赛进行中`；`重试` 按钮显示；`last ok —`；截图 `docs/evidence/03-sn15-stale-fallback.png` |
| file:// 提示 | Chrome headless 打开 `file:///C:/Users/elisa/dev/PixelStand/app/index.html?mode=fixture` | `#file-hint` 无 `hidden`；`#app` 保持 `hidden`；DOM 中 0 个 `.roster-row`（不取数、不渲染） |

### Day 3 实测偏差与说明

1. **嵌套 `node --test` 继承 `NODE_TEST_CONTEXT`**：在父测试里 `spawnSync(node, ['--test', …])`（T19 从 `test/` cwd 复跑、T20 legacy 回归）时，子进程输出为空且 stderr 提示 `node:test run() is being called recursively … skipping running files`。测试工具 `runNode` 已从 env 删除 `NODE_TEST_CONTEXT`；两处断言由此稳定得到 `# tests 16 / # pass 16 / # fail 0` 与 `# fail 0`。
2. **favicon 404 计入 console error**：首次 CDP 运行捕获 2 条 `Failed to load resource: … 404`（`/favicon.ico`）；在 `index.html` 加入内联 `data:image/svg+xml` 图标后重跑 `Log.error` 为 0。
3. **T30 只落 Arena 半边**：`lexicon.get('market')` 当前返回 `null`；测试断言 arena BoardModel 无 `curated`、徽章/图例全部来自 Arena 词表、Arena 词表不含市场术语（`今日地板价` / `已租罄` / `大供给` / `floor_price` / `available_now` 等）；market 词表与 market BoardModel 的禁词检查随 Day 4 `market.js` 补齐。
4. **点行详情范围**：当前详情卡片展示 `BoardModel.rows[]` 的官方 facts / badges / notes（含依据路径），未额外请求或渲染 `agent-runs.json` / `agent-problems.json` 明细（属 Day 3 P1「能省则省」；两份产物仍在 fixtures 与 manifest 中，未接 UI）。

## 验收修复 — 2026-12-23（Node 24 测试兼容 + Canvas 文字清晰度）

用户在 Windows PowerShell（系统 **Node v24.14.1**）运行 `npm test`：54 pass / 2 fail（T19、T20）；同时反馈 Canvas 内小字号中文发糊。

| 检查 | 命令 | 结果 |
|---|---|---|
| 复现（系统 Node 24） | `"/c/Program Files/nodejs/node.exe" --test test/platform-legacy.test.cjs` | T19/T20 复现失败；子进程输出为 **spec reporter**（`✔ …` / `ℹ tests 16`），而非 TAP 的 `# tests 16` |
| 根因 | 读 `process.version` | 系统 Node 为 **v24.14.1**（WorkBuddy 内置为 v22.23.4）；Node 24 默认 test reporter 是 spec（管道下也如此），旧测试用 `/^# (tests|pass|fail)/` 只认 TAP → 断言失败。与 Windows 路径、legacy 代码无关 |
| 修复 | `test/platform-legacy.test.cjs` | ① 子进程 `node --test` 显式追加 `--test-reporter=tap`（CLI 优先于默认值）；② env 删 `FORCE_COLOR`、设 `NO_COLOR=1` 去 ANSI；③ `summaryCount()` 同时识别 `# tests N` 与 `ℹ tests N` 并先 stripAnsi，双保险 |
| 测试（Node 22） | `node --test "test/**/*.test.cjs"`（v22.23.4） | **57 pass / 0 fail / 0 skip** |
| 测试（Node 24） | `"/c/Program Files/nodejs/node.exe" --test "test/**/*.test.cjs"` | **57 pass / 0 fail / 0 skip** |
| 测试（Node 24 + npm） | `PATH="/c/Program Files/nodejs:$PATH" npm test` | **57 pass / 0 fail / 0 skip**（新增 T12c：`canvasSize` 单元测试） |
| 文字发糊根因 | 读 `app/styles.css` / `app/main.js` | Canvas 后备缓冲固定 320×180，CSS 放大到约 700 CSS px 再 `image-rendering: pixelated` 硬放大：7 逻辑像素的中文被放大成约 14px 的粗糙点阵，故「冠军不在当前页 / 不按 rank 1 推断」发糊 |
| 修复（渲染尺寸） | `app/render.js` `canvasSize(cssWidth, dpr)` + `app/main.js` `prepareCanvas()` + `app/styles.css` | 后备缓冲 = `max(2, CSS宽×DPR/320)` 倍逻辑分辨率（本机 1440 宽实测 `<canvas width="701" height="394">`）；`ctx.setTransform(scaleX,0,0,scaleY,0,0)` 保持 320×180 逻辑坐标；`image-rendering: auto`；`resize` 防抖 80ms 重建缓冲并重绘；高 DPR 屏按 DPR 继续放大 |
| 修复（标签可读性） | `app/scene.js` | `vacant-title` 7→9px、`vacant-note` 6→7px、`champion-name` 7→9px 且 y 86→78（不再压在王冠上）、名次标签 6→7px；`npm run golden` 重生成 `scene-sn15.json`（17,400B）/`scene-sn118.json`（15,984B） |
| 截图复核 | Chrome headless 1440 宽截图 `?mode=fixture`、`?mode=fixture&source=sn118`、降级 `STALE` | 中文标题、说明、名次标签清晰；`docs/evidence/01–03` 已用新画面替换 |

## 需求基线 + 即时战况调研 — 2026-12-23

按用户要求先写入 `requirements.md`（环境 / 依赖 / 配置 / 展示条件），再评估「即时战况」可行性并核实 ORO（SN15）与 Hey Ditto（SN118）机制。

| 检查 | 命令 / 来源 | 结果 |
|---|---|---|
| 环境基线文档 | 写入 `requirements.md`；`package.json#engines.node` `>=22` → `>=22.23.4`；README 同步 | 与 `.nvmrc=22.23.4`、实测 Node 22.23.4 / 24.14.1 对齐；文档含 Node / OS / 浏览器 / 端口 / 零依赖 / URL 参数 / 代理白名单 / 超时与轮询 / 网络边界 / Canvas 展示 / 状态机 / 验收命令 |
| 回归测试 | `npm test`、`npm run test:legacy`（写入文档后） | **57 pass / 0 fail / 0 skip**；legacy **16 pass / 0 fail** |
| ORO 实时（2026-12-23 约 23:10 GMT+8） | `GET https://api.oroagents.com/v1/public/leaderboard` | `total=9284`，`entries=100`，`unique_miners=1181`，`agents_submitted_24h=24`，`challenge_threshold≈0.2104`；`is_current_top=true` **0 条**；rank1 `Meridian` `is_miner_banned=true`、`is_current_top=false`、`eliminated_at=2026-12-18T01:31:45.427594` |
| ORO 当前赛事 | `GET https://api.oroagents.com/v1/public/races/current`（HTTP 200） | `{"race":null,"qualifiers":[],"racing_paused":true}` → 当前无进行中的 race |
| Ditto 实时（`generated_at=2026-12-23T15:09:53.495117Z`） | `GET https://dittobench.ai/api/v1/public/leaderboard` | `count=14`；`rank` 非空 9 行、`rank:null` 5 行；`current/active/emission_bench_version = 20/20/20`；`champion_agent_id=ce36e1ea-…` → **Hades**（rank1，`official_composite=0.902118`）；`crown_rules={active:true,min_dethrone_confirmations:3,champion_standing_rank:3}`；`champion_defense={dethrones:false,challenger_lead:-0.023944,required_lead:0.017492,shared_seed_count:0,method:unpaired}`；`recipients` 5 条：champion 0.5（raw_rank1）+ tail 0.2/0.13/0.1/0.07（raw_rank2..5） |
| 机制文档核实 | ORO 文档 `oroagents.com/docs`（Architecture / Scoring / FAQ / Monitoring）；Hey Ditto 文档 `heyditto.ai/docs/mining-scoring`；Ditto 前端 `dittobench.ai` / `subnet.heyditto.ai`；`legible.network/sn/118` | **ORO**：SN15 ORO-Bench 购物 agent；任务 0/1；验证者 Docker 沙箱；每日 race（资格 12:00 PM PT 关闭）；top agent 由「难度调整后最近三场均值」Overall 决定；当前 top 语义为 `is_current_top`，race winner 另有 `winner_*`。**Ditto**：SN118 DittoBench 记忆 / 工具 harness；锁定 Qwen3-32B；`composite=(0.5*tool+0.5*memory)*efficiency*consistency*canary`；验证者中位 / 三票 quorum；official score = 三次 quorum 持续均值 + retest；KOTH champion=`champion_agent_id`，共享种子对决领先带 + 3 次确认 + 前 3 守卫；页面原文 "Rank is not the crown." |
| 文档偏差记录 | 对比 Hey Ditto 文档页与当前 JSON | 文档页称 champion 约 90% 排放；当前 JSON 为 `champion_share=0.5`、`rank_shares=[0.5,0.2,0.13,0.1,0.07]`、`tail_size=4` → `docs/live-battle-assessment.md` 明确以 JSON 字段为准，不硬编码比例 |
| 新增评估文档 | 写入 `docs/live-battle-assessment.md`；`requirements.md` §9（R-LIVE-01..09）；README 表与目录同步 | 评估结论：顶部提交/评分动画 **部分可行（快照差分，非事件流）**；15s 侧栏榜 **可行（刷新节奏 ≠ 新鲜度；Ditto 缓存 30s，最坏约 30–45s）**；猜冠军 **可行但仅本地非官方**；ORO 用「冲榜赛段」、Ditto 用「王座卫冕战」两套方案 |

## 待补

- [ ] **2–3 分钟录屏**（脚本见 `docs/demo-script.md`；首屏截图已归档 `docs/evidence/`）
- [ ] **`git tag v0.1`**：待用户 2026-12-23 验收后打（当前已完成 Day 1–3 代码与证据）
- [ ] Day 4：SN51 Market 舞台（`market.js` / market 词表 / 三模式外壳 / T31–T37 / T30 market 半边）→ `v0.2`
- [ ] `agent-runs.json` / `agent-problems.json` 是否上屏（P1，可选）
