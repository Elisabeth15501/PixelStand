/* app/scene.js — 纯函数：ArenaState -> SceneModel（Day 0 骨架，待 Day 2 实现）
 * 形态：UMD（浏览器 window.PixelStandScene / Node require）。
 * 计划契约：按 agent.rank 生成确定性排位；champion 戴冠与光环、banned 加封条/灰化、
 *   discarded 半透明、phase=qualifying 加迷雾未揭晓层；同一 ArenaState 必须得到深度相等的 SceneModel。
 * 禁止：Date.now()、未播种的 Math.random()、DOM 访问。
 * TODO(Day 2)：实现 buildScene(arenaState) -> SceneModel，并产出 test/golden/scene-model.json。
 */
