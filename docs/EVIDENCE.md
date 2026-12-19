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

## 待补（Day 2–3）

- [ ] `lexicon.js` / `board.js` / `scene.js` / `render.js` 看台首屏（Day 2）
- [ ] 画面截图（Day 2，放 `docs/evidence/`）
- [ ] `serve.mjs` 多源只读代理、`api.js` / `state.js` 超时回退、断网 STALE、SN118 切换、录屏（Day 3）
