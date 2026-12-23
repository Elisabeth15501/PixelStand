# 演示脚本 · PixelStand 像素看台（2–3 分钟）

> 录屏目标：让评审在 3 分钟内看到「是什么 → 画面依据 → 切换舞台 → 实时与降级 → 安全与边界」。
> 状态：脚本已定稿；录屏（`docs/evidence/` 下 MP4/GIF）待拍。

## 录制前准备

```bash
cd PixelStand
npm test          # 57 pass / 0 fail / 0 skip（可截 1 秒结果）
npm start         # http://127.0.0.1:8787/app/index.html
```

浏览器窗口 1440×900 左右；提前打开 3 个标签页：

1. `http://127.0.0.1:8787/app/index.html?mode=fixture`（SN15 离线快照）
2. `http://127.0.0.1:8787/app/index.html?mode=fixture&source=sn118`（SN118 离线快照）
3. `http://127.0.0.1:8787/app/index.html`（默认 live）

## 时间轴（约 2 分 30 秒）

| 时间 | 画面 | 口播要点 |
|---|---|---|
| 0:00–0:15 | 标签 1（SN15 fixture）全景 | 「PixelStand 是只读、像素风的旁观看台：把 Bittensor SN15 ORO 的公开 JSON，翻译成 3 秒能看懂的看台。顶部 `FIXTURE` 说明现在读的是仓库快照，离线可复现。」 |
| 0:15–0:40 | 指向 Canvas：空台 + 12 个机器人 + 封存罩 | 「这个舞台没有冠军——源数据本页 `is_current_top` 一条都没有，所以显示『冠军不在当前页』，不按第 1 名瞎猜。左边 #1 Meridian 带青色封存罩：`release_state=HIDDEN`，代码解封时间原样展示，不换算时区。其它 12 个席位是前 12 名；资格赛进行中所以有雾。」 |
| 0:40–1:00 | 鼠标划过顶部钩子 / 跑马灯 / 统计卡 | 「每个结论下都写着依据字段：钩子、统计、来源面板都能对着 JSON 查。看台数据区 12 张卡每张下方就是 `sourcePath`。」 |
| 1:00–1:20 | 点名册第 1 行 → 下方详情；再点第 3 行 | 「点任意一行看详情：rank、final_score、封存状态、依据路径；原始字段是什么就展示什么，空值永远是『—』而不是 0。」 |
| 1:20–1:45 | 切到标签 2（SN118 fixture） | 「同一个 Arena 看台接第二个子网 Ditto SN118：紫色的 25 条名册，13 条有官方名次、12 条未定稿不占席位；冠军 quartz-47 由共享种子对决（crown test）决定，不是按分数列；下方受益者 5 条原样展示——份额和名次并不单调，我们不假设第 N 名对应哪一份额。」 |
| 1:45–2:00 | 滚动 SN118 页面；点受益者 `wren-mem` 或表内名字 | 「SN118 没有资格赛 / 封禁 / 封存语义，所以页面上没有雾、没有封条、没有 qualifying 字样；徽章只有冠军、受益者、未定稿、有资格。点受益者名字能直接跳到名册对应行。」 |
| 2:00–2:20 | 切到标签 3（live）；等徽章变 `LIVE` | 「默认模式走本地同源只读代理：`127.0.0.1:8787/api/sn15/*` → 官方公开 API，只发 GET；白名单之外的 `/api/*` 404，穿越 403，非 GET/HEAD 405；上游不是 200 就原样回传。CORS 不允许浏览器直连，所以我们不绕过。」 |
| 2:20–2:35 | 模拟上游故障：断网或停掉上游可达后点「刷新」/ 等一次轮询 | 「实时取数失败时自动回退到仓库快照并标 `STALE` 黄条，写明原因；画面不白屏。live 轮询失败则保留上一份画面与 `lastGoodAt`，60 秒后自动重试，也可以点『重试』立即恢复 `LIVE`。」（回退画面截图：`docs/evidence/03-sn15-stale-fallback.png`） |
| 2:35–2:50 | 可选：地址栏改 `?mode=fixture&source=sn118`；或展示 `npm test` 结果 | 「57 项测试全离线全绿：双源归一化、快照 sha256、看台场景确定性、渲染坐标有限、Canvas 后备缓冲放大、恶意 agent_name 只走 textContent、代理白名单、超时回退、轮询失败保持、Windows 路径、legacy 隔离。零 npm 依赖，Node 22 / 24 均验证通过。」 |
| 2:50–3:00 | 收尾 | 「目前完成 Arena 双舞台（SN15 + SN118）与三种连接态；下一步 Market 舞台接 SN51，Ledger 保留在路线图不实现。只读、非官方、不构成投资建议。」 |

## 可选：本地复现 STALE 的最短做法（不依赖公网状态）

1. 断网（或让 `api.oroagents.com` / `dittobench.ai` 不可达）后打开 `http://127.0.0.1:8787/app/index.html`。
2. 首屏 observe：徽章 `STALE`（黄）、横幅显示 `live failed: … → fell back to fixture`、画面仍是 fixture 快照、标题与名册完整；`重试` 按钮出现。
3. 恢复网络后点 `重试`（或等 60s 自动轮询）：徽章恢复 `LIVE`，横幅消失。

> 若只想本地确定复现：在仓库外临时写一个包装脚本，`import { createServer } from './tools/serve.mjs'`，把 `globalThis.fetch` 对 `oroagents.com` / `dittobench.ai` 抛错后 `createServer().listen(8790,'127.0.0.1')`，打开 `http://127.0.0.1:8790/app/index.html?mode=live` 即可（Day 3 验证即此法）。

## 不要做

- 不展示 `Ledger` 作为已实现功能（它只是虚线占位「未实现（roadmap）」）。
- 不口播「官方」「保证收益」；不说「第 N 名对应某一份额」；不把未定稿分数说成名次。
- 不把时间字符串换算成时区或倒计时。
