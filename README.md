# 像素看台 · PixelStand

> 只读、像素风的「旁观看台」原型：把 SN15 ORO 公开 API 里的一场 AI Agent 竞赛，变成新人打开就能看懂的像素世界。
> 2026 Bittensor Global Hackathon · Track 2 — Tools & Infrastructure。
> **非 ORO 官方项目**，仅为独立第三方旁观层。

## 当前状态：Day 0 骨架（2026-12-17）

仓库已初始化，**尚无赛期应用逻辑**：目录、脚本入口、占位页面与基线校验测试已就位；
数据抓取、归一化、画面与 live 代理分别排在 Day 1–3（见文末路线）。

| 路径 | 当前状态 |
|---|---|
| `app/index.html` + `styles.css` + `main.js` | 可打开的静态占位页（经本地服务），不展示任何数据 |
| `app/api.js` · `adapter.js` · `scene.js` · `render.js` · `state.js` | 仅模块契约注释，待 Day 1–3 实现 |
| `tools/serve.mjs` | **可用**：仅静态文件，`127.0.0.1:8787`，仅 `app/`、`fixtures/`，仅 GET/HEAD |
| `tools/capture.mjs` · `inspect.mjs` | 占位（运行会提示未实现并退出码 1），待 Day 1 |
| `fixtures/` | 空（仅 `.gitkeep`），待 Day 1 抓取 |
| `test/baseline.test.cjs` | 可用：校验 legacy 基线 sha256（2 项） |
| `docs/DATA-SOURCES.md` | 端点计划清单，待抓取后补字段表 |
| `docs/EVIDENCE.md` | Day 0 实测记录 |
| `legacy/poi-pixel-miner/` | 2026-12-13 旧原型原样存档（见下方披露） |

## 运行

- **Node 版本锁定**：仓库根 `.nvmrc` 固定为 `22.23.4`（Windows 与 WSL 用同一版本；WSL 内装好 nvm 后 `nvm use` 即读取该文件）。`package.json` 的 `engines.node` 为 `>=22`——`npm test` 的 `--test "test/**/*.test.cjs"` 依赖 Node 22+ 的 glob 参数。本项目零 npm 依赖，无 `node_modules`，无需 `npm install`。

```bash
nvm use                       # 可选：按 .nvmrc 切到 v22.23.4（无 nvm 时跳过）
node tools/serve.mjs          # http://127.0.0.1:8787/app/index.html  （或 npm start）
npm test                      # 2 passed：legacy 基线 sha256 校验
npm run test:legacy           # 16 passed：旧原型 core.js 回归
node --check tools/serve.mjs  # 语法检查
```

`npm test` 实际执行 `node --test "test/**/*.test.cjs"`（本机 Node v22.23.4 Windows 实测 `node --test test/` 会把目录当模块加载而失败，详见 `docs/EVIDENCE.md`）。
`npm run capture` / `npm run inspect` 目前为占位，将在 Day 1 接入。

不直接双击 `app/index.html`：页面当前只有静态占位，正式版会要求经本地服务访问以便同源取数。

## 既有资产 vs 赛期新增（披露）

| 资产 | 来源 / 时间 | 是否已提交参赛 | 位置 | 说明 |
|---|---|---|---|---|
| POI 智矿争锋 · 像素原型（`poi-pixel-miner`） | 2026-12-13 本机原型 | **否**（用户确认未提交） | `legacy/poi-pixel-miner/` | 原样复制存档；只借画风/模块写法/测试写法；其 41/41/18 分账等为**虚构游戏模型**，不作为真实机制展示 |
| `legacy/baseline-sha256.json` | 2026-12-17 生成 | — | `legacy/` | 记录 26 个原型文件的 sha256，证明基线身份 |
| 赛期新增代码与文档 | 2026-12-17 起 | 是 | `app/` `tools/` `test/` `docs/` `fixtures/` `package.json` `README.md` | 评审只应计入这部分 |

## 路线（简）

- **Day 1**：`capture.mjs` 抓 fixtures → `adapter.js` 归一化 + 测试 → `inspect.mjs`
- **Day 2**：`scene.js` + `render.js` + 占位页替换为像素看台 + 数据来源面板
- **Day 3**：`serve.mjs` `/api/*` 只读代理 → `api.js` / `state.js` 超时回退与 LIVE/FIXTURE/STALE → 测试补齐、README、录屏

## 边界与原则

- 只读：只发 GET 到 SN15 公开端点；无钱包、无私钥、无签名、无 POST。
- 零依赖：只用 Node 内置模块；`package.json` 无 `dependencies`。
- 诚实：`null` 永远显示 `—` / 「未揭晓」，不转 0；时间字符串原样展示，不做时区换算；无字段支撑的表现一律标 mock。
- 安全：外部字符串只经 `textContent` 写入 DOM，禁止 `innerHTML` 拼接数据。
- 非官方：不复制 ORO 标识，不暗示官方关联。
