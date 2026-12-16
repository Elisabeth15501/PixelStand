/* app/adapter.js — 纯函数：原始 JSON -> ArenaState（Day 0 骨架，待 Day 1 实现）
 * 形态：UMD（浏览器 window.PixelStandAdapter / Node require）。
 * 计划契约见开发方案 §3.4：
 *   - 保留 null 语义（null 永不变 0）
 *   - champion 仅由 is_current_top === true 判定；banned 优先于 champion
 *   - phase 由 race.status / race_started_at / race_completed_at 推导，未知状态原样保留
 *   - isSealed 仅由 release_state === "HIDDEN" 判定；时间字符串原样展示，不做时区换算
 *   - 缺失字段记录 warnings，不抛异常
 * 禁止：Date.now()、Math.random()、innerHTML、网络访问。
 * TODO(Day 1)：实现 normalize(leaderboard, raceCurrent, suiteCurrent, agentStatusById) -> ArenaState。
 */
