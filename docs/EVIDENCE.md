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

## 待补（Day 1–3）

- [ ] `tools/capture.mjs` 首次真实抓取 → fixtures 与 manifest（Day 1）
- [ ] `adapter.js` / `inspect.mjs` / golden 快照（Day 1）
- [ ] 画面截图（Day 2，放 `docs/evidence/`）
- [ ] live 代理、断网 STALE、录屏（Day 3）
