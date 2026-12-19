/* app/dom.js — DOM 安全辅助（UMD；浏览器用 document，Node 测试可传假节点）
 *
 * 规则：外部字符串（agent_name 等）一律只经 textContent 写入；禁止 innerHTML / outerHTML /
 * insertAdjacentHTML / document.write。本模块不读业务数据、不发请求。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PixelStandDom = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** 纯文本写入（node.textContent = String(value)）；null/undefined -> 空串 */
  function setText(node, value) {
    if (!node) return node;
    node.textContent = value === null || value === undefined ? '' : String(value);
    return node;
  }

  /** 创建元素：el(doc, 'div', 'row', '文本') */
  function el(doc, tag, className, text) {
    var node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) setText(node, text);
    return node;
  }

  /** 清空子节点（用 removeChild，不用 innerHTML） */
  function clear(node) {
    if (!node) return node;
    while (node.firstChild) node.removeChild(node.firstChild);
    return node;
  }

  /** 设置属性（值转字符串） */
  function attr(node, name, value) {
    if (node && typeof node.setAttribute === 'function') node.setAttribute(name, String(value));
    return node;
  }

  /** 追加多个子节点 */
  function append(node, children) {
    if (!node) return node;
    for (var i = 0; i < children.length; i++) {
      if (children[i]) node.appendChild(children[i]);
    }
    return node;
  }

  return {
    setText: setText,
    el: el,
    clear: clear,
    attr: attr,
    append: append
  };
});
