/* app/state.js — 连接状态机（Day 0 骨架，待 Day 3 实现）
 * 形态：UMD 纯 reducer。appState = { connection, mode, selectedAgentId, panel, lastGoodAt, error }
 * 计划契约：BOOT -> LIVE | FIXTURE | ERROR；LIVE 轮询 60s，单次失败 -> STALE（保留上一份画面与 lastGoodAt）；
 *   FIXTURE 不轮询；重试按钮可重新进入 BOOT；不得抛未捕获异常。
 * TODO(Day 3)：实现 createState() / reduce(state, event) 及轮询调度辅助函数。
 */
