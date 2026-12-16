/* app/api.js — 取数层（Day 0 骨架，待 Day 3 实现）
 * 计划契约：按 ?mode=live|fixture 加载快照；live 走同源 /api/v1/public/*（本地 serve.mjs 代理），
 *   每次 fetch 带 AbortController 5s 超时；失败时回退最近 fixture 并标记 stale。
 * 形态：浏览器全局 + 可注入 fetch 以便测试；禁止在本文件内直接写死 URL 之外的业务逻辑。
 * TODO(Day 3)：实现 loadSnapshot(mode, fetchImpl) -> { raw, mode, capturedAt, warnings }。
 */
