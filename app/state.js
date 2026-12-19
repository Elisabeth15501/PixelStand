/* app/state.js — 连接状态机（UMD 纯 reducer；Day 3）
 *
 * appState = { connection: "BOOT"|"LIVE"|"FIXTURE"|"STALE"|"ERROR",
 *              mode: "live"|"fixture", source: "sn15"|"sn118",
 *              selectedAgentId: string|null, panel: "overview"|"agent",
 *              lastGoodAt: string|null, error: string|null }
 *
 * 规则（M1 §3.5）：
 *   BOOT -> 加载成功：LIVE（live）或 FIXTURE（fixture）；live 失败回退 fixture -> STALE（保留已加载画面；lastGoodAt 只在 live 成功时更新）
 *   加载全失败 -> ERROR
 *   LIVE 轮询失败（POLL_FAIL）-> STALE（保留上一份画面与 lastGoodAt）；再失败仍 STALE；恢复用 LOAD_OK -> LIVE
 *   FIXTURE 不轮询：POLL_FAIL 不改变状态
 *   RETRY -> BOOT（error 清空）；未知事件原样返回，不抛异常
 * 禁止：DOM、网络、时钟（时间由事件传入）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PixelStandState = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var POLL_INTERVAL_MS = 60000;
  var TIMEOUT_MS = 5000;
  var SOURCES = ['sn15', 'sn118'];

  function copy(s, patch) {
    var out = {};
    var k;
    for (k in s) {
      if (Object.prototype.hasOwnProperty.call(s, k)) out[k] = s[k];
    }
    for (k in patch) {
      if (Object.prototype.hasOwnProperty.call(patch, k)) out[k] = patch[k];
    }
    return out;
  }

  function createState(overrides) {
    var base = {
      connection: 'BOOT',
      mode: 'live',
      source: 'sn15',
      selectedAgentId: null,
      panel: 'overview',
      lastGoodAt: null,
      error: null
    };
    if (overrides && typeof overrides === 'object') {
      for (var k in overrides) {
        if (Object.prototype.hasOwnProperty.call(overrides, k)) base[k] = overrides[k];
      }
    }
    if (base.mode !== 'live' && base.mode !== 'fixture') base.mode = 'live';
    if (SOURCES.indexOf(base.source) < 0) base.source = 'sn15';
    return base;
  }

  function errText(e) {
    if (e === null || e === undefined) return null;
    if (typeof e === 'string') return e;
    return e.message ? String(e.message) : String(e);
  }

  /**
   * @param {object} state
   * @param {{type:string, [k:string]:any}} event
   * @returns {object} next state（不修改入参）
   */
  function reduce(state, event) {
    var s = state && typeof state === 'object' ? state : createState();
    var ev = event && typeof event === 'object' ? event : {};

    switch (ev.type) {
      case 'BOOT':
        return copy(s, { connection: 'BOOT', error: null });

      case 'LOAD_OK':
        if (ev.requestedMode === 'fixture') {
          return copy(s, { connection: 'FIXTURE', mode: 'fixture', error: null, lastGoodAt: ev.at || s.lastGoodAt });
        }
        return copy(s, { connection: 'LIVE', mode: 'live', error: null, lastGoodAt: ev.at || s.lastGoodAt });

      case 'LOAD_STALE':
        // live 请求失败但已回退到 fixture 快照（画面可显示）；lastGoodAt 保持原值（不把 fixture 时间当 live 成功）
        return copy(s, { connection: 'STALE', mode: 'fixture', error: errText(ev.error), lastGoodAt: s.lastGoodAt });

      case 'LOAD_ERROR':
        return copy(s, { connection: 'ERROR', error: errText(ev.error) });

      case 'POLL_FAIL':
        if (s.connection === 'FIXTURE' || s.connection === 'ERROR') return copy(s, {});
        return copy(s, { connection: 'STALE', error: errText(ev.error) });

      case 'RETRY':
        return copy(s, { connection: 'BOOT', error: null });

      case 'SET_MODE':
        return copy(s, { mode: ev.mode === 'fixture' ? 'fixture' : 'live' });

      case 'SET_SOURCE':
        return copy(s, {
          source: SOURCES.indexOf(ev.source) >= 0 ? ev.source : 'sn15',
          selectedAgentId: null,
          panel: 'overview',
          connection: 'BOOT',
          error: null
        });

      case 'SELECT_AGENT':
        return copy(s, {
          selectedAgentId: ev.id ? String(ev.id) : null,
          panel: ev.id ? 'agent' : 'overview'
        });

      case 'SET_PANEL':
        return copy(s, { panel: ev.panel === 'agent' ? 'agent' : 'overview' });

      default:
        return copy(s, {});
    }
  }

  /** 是否应继续 60s 轮询：只有 LIVE 且 mode=live 才轮询 */
  function isPolling(state) {
    return !!state && state.connection === 'LIVE' && state.mode === 'live';
  }

  /** 连接徽章色调（文案由 UI 层决定） */
  function connectionTone(connection) {
    switch (connection) {
      case 'LIVE': return 'good';
      case 'FIXTURE': return 'violet';
      case 'STALE': return 'warn';
      case 'ERROR': return 'red';
      default: return 'dim';
    }
  }

  return {
    createState: createState,
    reduce: reduce,
    isPolling: isPolling,
    connectionTone: connectionTone,
    POLL_INTERVAL_MS: POLL_INTERVAL_MS,
    TIMEOUT_MS: TIMEOUT_MS,
    SOURCES: SOURCES
  };
});
