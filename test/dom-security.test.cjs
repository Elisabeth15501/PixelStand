'use strict';

/* test/dom-security.test.cjs — T13 文本转义 / DOM 安全
 *
 * 断言：
 *   1. dom.js 只写 textContent / setAttribute：恶意 agent_name（<script>、引号、emoji）原样作为纯文本，不产生子元素
 *   2. app/*.js 不含 innerHTML / outerHTML / insertAdjacentHTML / document.write / eval / new Function 等 HTML 注入面
 *   3. index.html 不含内联事件处理器；外部脚本只按顺序加载本地 app/*.js
 *   4. 恶意名字贯穿 adapter -> board -> scene -> render 全链路：保持为字符串数据，render 仅把它当 fillText 文本
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { ROOT, fixture, clone, loadSN15Inputs } = require('./_util.cjs');

const dom = require(path.join(ROOT, 'app', 'dom.js'));
const adapter = require(path.join(ROOT, 'app', 'adapter.js'));
const boardApi = require(path.join(ROOT, 'app', 'board.js'));
const sceneApi = require(path.join(ROOT, 'app', 'scene.js'));
const renderApi = require(path.join(ROOT, 'app', 'render.js'));
const lexicon = require(path.join(ROOT, 'app', 'lexicon.js'));

const HOSTILE = `<script>alert("x&y")</script> 'single' "double" 😀 <img src=x onerror=alert(1)>`;

/** 极简假 DOM：记录 textContent、属性与子节点；无任何 HTML 解析能力 */
function makeFakeDocument() {
  function makeNode(tag) {
    const node = {
      tagName: String(tag).toUpperCase(),
      className: '',
      _text: '',
      children: [],
      attributes: Object.create(null),
      get firstChild() {
        return this.children.length ? this.children[0] : null;
      },
      get textContent() {
        return this._text;
      },
      set textContent(v) {
        this._text = String(v);
        this.children.length = 0;
      },
      appendChild(child) {
        this.children.push(child);
        if (child && typeof child === 'object') child.parentNode = this;
        return child;
      },
      removeChild(child) {
        const i = this.children.indexOf(child);
        if (i < 0) throw new Error('removeChild: not a child');
        this.children.splice(i, 1);
        return child;
      },
      setAttribute(name, value) {
        this.attributes[name] = String(value);
      },
      getAttribute(name) {
        return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null;
      }
    };
    return node;
  }
  return {
    createElement(tag) {
      return makeNode(tag);
    },
    createDocumentFragment() {
      return makeNode('#fragment');
    }
  };
}

test('T13 dom.js：恶意字符串只进 textContent，不解析标签、不产生子节点', () => {
  const doc = makeFakeDocument();
  const node = dom.el(doc, 'span', 'roster-name', HOSTILE);
  assert.equal(node.textContent, HOSTILE, 'textContent 应原样保存恶意文本');
  assert.equal(node.children.length, 0, '不应因文本产生任何子元素（无 HTML 解析）');
  assert.equal(typeof node.innerHTML, 'undefined', '假 DOM 不提供 innerHTML；dom.js 也不应尝试写入');
  assert.equal(node.className, 'roster-name');

  dom.setText(node, null);
  assert.equal(node.textContent, '', 'null -> 空串');
  dom.setText(node, undefined);
  assert.equal(node.textContent, '', 'undefined -> 空串');
  dom.setText(node, 0);
  assert.equal(node.textContent, '0', '0 应显示为 "0" 而不是空');
  dom.setText(null, 'x');
  assert.doesNotThrow(() => dom.setText(null, 'x'));

  // append / clear / attr
  const parent = dom.el(doc, 'div', 'roster');
  const a = dom.el(doc, 'span', '', HOSTILE);
  const b = dom.el(doc, 'span', '', 'ok');
  dom.append(parent, [a, null, undefined, b]);
  assert.equal(parent.children.length, 2);
  dom.attr(a, 'title', 'official · ' + HOSTILE);
  assert.equal(a.attributes.title, 'official · ' + HOSTILE);
  dom.clear(parent);
  assert.equal(parent.children.length, 0);
  assert.equal(parent.firstChild, null);
});

test('T13b 静态扫描：app/*.js 无 HTML 注入面；index.html 无内联事件处理器', () => {
  const appDir = path.join(ROOT, 'app');
  const jsFiles = fs.readdirSync(appDir).filter((f) => f.endsWith('.js'));
  assert.ok(jsFiles.length >= 9, 'app/ 下应有完整脚本');
  const banned = [
    /\.innerHTML\b/,
    /\.outerHTML\b/,
    /insertAdjacentHTML\s*\(/,
    /document\.write\s*\(/,
    /document\.writeln\s*\(/,
    /\beval\s*\(/,
    /new\s+Function\s*\(/,
    /\bdangerouslySetInnerHTML\b/,
    /\.srcdoc\b/
  ];
  for (const file of jsFiles) {
    const src = fs.readFileSync(path.join(appDir, file), 'utf8');
    for (const re of banned) {
      assert.ok(!re.test(src), `${file} 命中禁止模式 ${re}`);
    }
  }

  const html = fs.readFileSync(path.join(appDir, 'index.html'), 'utf8');
  assert.ok(!/\son[a-z]+\s*=\s*["']/i.test(html), 'index.html 不应有内联事件处理器');
  assert.ok(!/javascript:/i.test(html), 'index.html 不应有 javascript: URL');
  const scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(scripts, [
    './dom.js',
    './adapter.js',
    './lexicon.js',
    './board.js',
    './scene.js',
    './render.js',
    './api.js',
    './state.js',
    './main.js'
  ]);
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i.test(html), '不应有内联脚本正文');
});

test('T13c 恶意 agent_name 贯穿全链路：保持字符串数据，render 只把它当 fillText 文本', () => {
  // SN118：把冠军名替换为恶意字符串（冠军会进舞台标签）
  const raw = fixture('sn118-leaderboard.json');
  const hostile = clone(raw);
  const championId = hostile.emissions.champion_agent_id;
  const target = hostile.entries.find((e) => e.agent_id === championId);
  target.agent_name = HOSTILE;
  const arena = adapter.normalizeSN118(hostile, { mode: 'fixture', stale: false, capturedAt: 'T' });
  const board = boardApi.toBoard(arena, { lexicon: lexicon.get('arena') });
  const row = board.rows.find((r) => r.id === championId);
  assert.equal(row.name, HOSTILE, 'BoardModel 应保留原始名字字符串');
  assert.equal(board.spotlight.name, HOSTILE);
  const scene = sceneApi.buildScene(board);
  const nameLabel = scene.labels.find((l) => l.id === 'champion-name');
  assert.ok(nameLabel && nameLabel.text.includes('<script>alert("x&y")</script>'), '场景标签只做字符串拼接');

  const calls = [];
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    fillText(t, x, y) {
      calls.push([t, x, y]);
    }
  };
  renderApi.render(ctx, scene);
  const hit = calls.find((c) => typeof c[0] === 'string' && c[0].includes(typeof HOSTILE === 'string' ? HOSTILE : ''));
  assert.ok(hit, 'render 应把恶意名字作为纯文本传给 fillText');
  assert.equal(hit[0], '★ ' + HOSTILE + ' #1', 'fillText 文本应就是原字符串（不被解释为标签）');
  for (const c of calls) assert.equal(typeof c[0], 'string');

  // 经 dom 写入详情/名册时仍是 textContent 纯文本
  const doc = makeFakeDocument();
  const nameNode = dom.el(doc, 'span', 'roster-name', row.name);
  assert.equal(nameNode.textContent, HOSTILE);
  assert.equal(nameNode.children.length, 0);

  // SN15：恶意名字进入 leaderboard.entries[0].agent_name 也不得抛错/改变结构
  const inputs = loadSN15Inputs();
  inputs.leaderboard.entries[0].agent_name = HOSTILE;
  const a15 = adapter.normalizeSN15(inputs.leaderboard, inputs.raceCurrent, inputs.suiteCurrent, inputs.agentStatus, {
    mode: 'fixture',
    stale: false,
    capturedAt: 'T'
  });
  const b15 = boardApi.toBoard(a15, { lexicon: lexicon.get('arena') });
  assert.equal(b15.rows[0].name, HOSTILE);
  assert.doesNotThrow(() => renderApi.render(ctx, sceneApi.buildScene(b15)));
});
