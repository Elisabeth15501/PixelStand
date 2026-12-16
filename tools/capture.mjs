#!/usr/bin/env node
/* tools/capture.mjs — 抓取 SN15 公开只读 API 快照到 fixtures/（Day 0 占位，Day 1 实现）
 *
 * 计划契约（Day 1）：
 *   - 仅 GET，仅以下端点：
 *       https://api.oroagents.com/v1/public/leaderboard
 *       https://api.oroagents.com/v1/public/races/current
 *       https://api.oroagents.com/v1/public/suites/current
 *       https://api.oroagents.com/v1/public/agent-versions/{id}/status
 *       https://api.oroagents.com/v1/public/agent-versions/{id}/runs
 *       https://api.oroagents.com/v1/public/agent-versions/{id}/problems
 *   - 写入 fixtures/{leaderboard,races-current,suites-current,agent-status,agent-runs,agent-problems}.json
 *     与 fixtures/manifest.json（captured_at / URL / HTTP 状态 / sha256）
 *   - 这是仓库中唯一默认联网的脚本；测试默认不联网。
 */
console.error('[capture] 尚未实现：计划 Day 1 完成（见 docs/DATA-SOURCES.md）。');
process.exitCode = 1;
