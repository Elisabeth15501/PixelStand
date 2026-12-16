/* app/render.js — Canvas 2D 绘制（Day 0 骨架，待 Day 2 实现）
 * 计划契约：render(ctx, sceneModel, options) 仅做绘制，无业务判断、无取数、不读时钟；
 *   画布逻辑分辨率 320×180，按整数比例放大；所有外部文本由 HUD 以 textContent 写入 DOM。
 * 可测性：接受 stub ctx 记录调用，所有传入坐标必须为有限数。
 * TODO(Day 2)：实现 drawBackdrop / drawAgent / drawCrown / drawBanTape / drawFog。
 */
