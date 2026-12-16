# 最小可玩版本验收

项目/版本：POI 智矿争锋 · 像素 demo v1；目标平台/环境：浏览器（本轮 msedge + 本地 HTTP，Node v22.23.4）；运行路径：`C:/Users/elisa/WorkBuddy/spaces/2026_12_13_13-08-54/poi-pixel-miner/`；证据日期：2026-12-13。
口径：以 team-lead 锁定规格为准（目标 80、60/43/51 px/s、+7%/+6%/tempo、55/30/15→25/50/25、E=100 拆 41/41/18、floor 粉尘、升级 8/12/10×1.5^level）。本文件只记录实际执行结果，不把逻辑推导写成浏览器或真人结论。

## 场景验收表

| 场景 | 操作与预期 | 实际结果/证据 | 状态 |
|---|---|---|---|
| 启动 | 打开页面进入首个可操作画面；无 Canvas/core.js 时显示 fallback | msedge `open` + `goto` 成功，标题 `POI 智矿争锋 · 像素 demo`；`eval` 得 canvas 320×180、`ctx=true`、`fallbackHidden=true`、`corePresent=true`、D-pad 4 键、规则折叠；`01-ready.png` 显示 `POI MINER / SPACE` 起始浮层与 HUD `T1/6 18s C0/80 S0 VS0`。Space 后 `status=running`，对手开始移动、矿石生成 | 通过 |
| 操作 | 方向键/WASD、D-pad 移动，斜向不加速，边界受限 | 真实键盘 ArrowRight 600 ms：玩家 x 38→75（Δ37 px，≈60 px/s），y 不变；真实鼠标按住 D-pad 右 500 ms：x 248.5→278.5（Δ30 px）。斜向归一化与非法输入拒绝见 `node --test test.cjs` 第 3、10 项；WASD 未在浏览器逐个实测 | 通过（WASD 仅逻辑层覆盖） |
| 核心循环 | 拾取→送验证区扫描→得分→节拍结算→升级→下一 tempo | 浏览器实机：T1 拾取 1 块灰矿（`pickup`）；T1 结算 `tempoEnd/emission/upgradeOffer`，玩家 0 分⇒0 币，rivalA 26、rivalB 14，`03-upgrade.png` 显示 8C/12C/10C 三卡（C0 时红色不可购）；按 `1` 仍在 upgrade，Space 跳过进入 T2；T2 事件 `scanStart` t=27.192 → `delivery` t=27.592、`scoreDelta=1`，玩家 score 0→1、carried 清空。完整 6 tempo 与胜利画面浏览器未跑完 | 通过（单循环；整局待测） |
| 失败 | 对手先到 80 或 6 轮后总分落后即失败，原因可解释 | 浏览器未跑到失败结算。core 层独立场景（见命令 C6）：`rivalReaches80: lost {"id":"rivalB","reason":"rivalCoins"}`；`finalLead: won`（10>9>8）；`exactTie: won`（全 5 分 3 币）；`finalBehind: lost`。失败浮层未做浏览器视觉验证 | 部分通过（逻辑通过 / 浏览器待测） |
| 暂停/恢复 | P 暂停后位置与计时冻结，恢复继续；失焦自动暂停 | T3 `p` 后 `t=15.55`、`x=248.5`，等待 1000 ms 后仍 `15.55` / `248.5`；再按 `p` 后 `t=15.04` 继续递减。合成 `window.dispatchEvent(new Event("blur"))` 后 `status=paused`。首次在 T2 末尾 0.27 s 按 P 的测试恰逢节拍结算，已重跑 T3 取得干净结果 | 通过（失焦为合成事件，非真实切窗） |
| 重开 | R 清空本局进度并从头可玩 | `R` 后：`status=running`、`tempo=1`、`timeLeft≈17.11`、玩家 `x=38,y=92,score=0,coins=0,carried=[]`、两对手回到起点且速度回 43/51；`04-after-restart.png` 为新一局画面 | 通过 |

阻断缺陷：本轮未发现崩溃级或阻断级缺陷。一般级 1 项、提示级 2 项见 `docs/design-review.md`。
实际成员参与及原始交接：仅本角色（qa-release）独立执行；未记录其他成员自评或意见，未伪造真人试玩。

## 逻辑测试（实际命令与输出）

均在 `poi-pixel-miner/` 根目录执行，Node v22.23.4：

- C1 `node --check core.js` → 无输出，退出码 **0**。
- C2 `node --test test.cjs` → `# tests 16 / # pass 16 / # fail 0 / # cancelled 0 / # skipped 0`，退出码 **0**（逐项 ok 1–16：初始状态含目标 80、移动、斜向归一化、拾取、扫描得分、41/41/18 与合计、份额算例 22 币、暂停冻结、重开、非法 dt/轴拒绝、升级购买与复利、跳过、80 币即胜、serialize 隔离、双对手速度差、矿石配比插值）。
- C3 内联脚本编译：`node -e "…new vm.Script(每个 <script> 内容)…"` → `inline_scripts=2`、`script0_compile=OK`、`script1_compile=OK`，退出码 **0**。
- C4 包内 `node --test scripts/check_playable.mjs`（在 `C:/Users/elisa/.workbuddy/plugins/marketplaces/experts/plugins/e168-indie-game-team/` 执行）→ 10/10 通过，退出码 **0**。**范围限制**：该脚本第 6 行固定加载 `templates/playable-starter/core.mjs`，验证的是随附模板，不验证本项目；本项目结论以 C1–C3、C6 为准。
- C5 数值路线工具未执行：本项目 `core.js` 非随附 `core.mjs`，`route_report.mjs` 的移动/收集模型不适用；本轮不对移动用时或“最短路线”下界作数值声明。
- C6 `node -e` 四个终局场景（直接调用 `core.js`，stdout）：`rivalReaches80: lost {"id":"rivalB","reason":"rivalCoins"}`、`finalLead: won {"id":"player","reason":"final"}`、`exactTie: won {"id":"player","reason":"final"}`、`finalBehind: lost {"id":"rival","reason":"final"}`，退出码 **0**。

## 浏览器交互（实际命令与观察）

- 端口 8765 初次 `curl` 返回 200，随后浏览器报 `net::ERR_CONNECTION_REFUSED`，复查 `curl` 退出码 7，判定该服务已结束；`file://` 被 playwright-cli 拒绝（Access to "file:" protocol is blocked）。改用 `python -m http.server 8767 --bind 127.0.0.1`（后台）后成功。
- playwright-cli 路径：`/c/Users/elisa/.workbuddy/binaries/node/versions/22.23.4-6/playwright-cli`；`open --browser=msedge http://127.0.0.1:8767/`、`press Space`、`press 1`、`press Space`、`press r`、`eval`、`run-code`（真实 `page.keyboard` / `page.mouse`）、`screenshot`、`console --all`。快照写入 `.playwright-cli/page-2026-12-13T08-09-07-975Z.yml` 与后续时间戳文件。
- 交互期间通过 `eval` 在页面运行时包装 `window.PoiMiner.step` 记录状态与事件；**磁盘代码未修改**。该观察器的 `pickups/deliveries` 计数不随游戏内 R 重开清零，重开以状态字段判定。
- 控制台 `console --all`：共 2 条 ERROR，均为 `favicon.ico` 404（两次页面加载）；0 警告，无脚本异常。
- 截图：`docs/evidence/01-ready.png`（起始浮层）、`02-playing.png`（T1 引导箭头、矿与对手）、`03-upgrade.png`（升级三卡，C0 不可购）、`04-after-restart.png`（重开后新局）。

## 分层结论与边界

- 逻辑测试：**通过**（C1–C4、C6 均为实际执行；C4 不适用于本项目）。
- 浏览器交互：**通过**（启动、键盘/触摸方向、拾取、交付、结算、升级、暂停/恢复、重开；失败浮层与完整 6 轮未覆盖）。
- 真人试玩：**待做**。不写“上手快/好玩/愿意复玩”等结论；`docs/design-review.md` 的试玩项均标注待验证。
- 平台发布：**待做/阻塞放行**。目标平台、商店页文案、素材授权与平台合规文档均未提供；本轮不做发布放行，也不以“无外部素材/无网络”的自述代替逐条合规自查。
- 其他限制：HTTP 路径已验证，`file://` 双击路径被工具限制未能验证；触屏为鼠标指针模拟，非真实触摸设备；没有跑完整局，胜负画面、长时间稳定性与性能未测。

放行结论：**不放行发布；原型可交付演示**。主理人终审：design-review.md 第 1 项裁决为改文档匹配简化版实现（不改代码，已执行）、第 2 项 DESIGN.md 旧参数已修正、第 3 项目标 80 保持不变并列为真人试玩必测项。剩余整改路径仅为：真人试玩 + 目标平台逐条合规自查（未提供平台，无法在本轮完成）。
