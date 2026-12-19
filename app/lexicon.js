/* app/lexicon.js — 看台词表（UMD；纯数据 + 查询，不读业务数据、不发请求）
 *
 * 规则（M2 §4.4）：
 *   - 每个词条 / 徽章都带 kind：'official'（源字段直出）或 'curated'（PixelStand 派生，必须加「PixelStand 评·非官方」角标）
 *   - Arena 词表只含 official 词条；curated 徽章留给 Market（Day 4）
 *   - 词表不跨模式借用：arena 用 champion / banned / HIDDEN / qualifying；market 不使用这些词
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PixelStandLexicon = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var ARENA = {
    kind: 'arena',
    stageName: 'Arena',
    // 术语显示名（只做翻译，不改语义）
    terms: {
      phase: {
        qualifying: '资格赛进行中',
        racing: '正赛进行中',
        completed: '已完赛',
        unknown: '未知赛段（原样状态）',
        not_applicable: '不适用'
      },
      role: {
        champion: '冠军',
        banned: '封禁',
        discarded: '已作废',
        qualifier: '入围',
        contender: '参赛者'
      },
      recipientRole: {
        champion: '冠军',
        tail: '尾部'
      },
      signal: '信号'
    },
    // 徽章定义：id -> {label, kind, sourcePath, tone}
    // sourcePath 写「该徽章的依据字段」；实例化时由 board.js 原样带出
    badges: {
      champion_sn15: { label: '冠军', kind: 'official', sourcePath: 'entries[].is_current_top === true', tone: 'gold' },
      banned: { label: '封禁', kind: 'official', sourcePath: 'entries[].is_miner_banned === true', tone: 'red' },
      discarded: { label: '已作废', kind: 'official', sourcePath: 'entries[].is_discarded === true', tone: 'dim' },
      qualifier: { label: '入围', kind: 'official', sourcePath: 'entries[].is_active_qualifier === true', tone: 'cyan' },
      sealed: { label: '封存', kind: 'official', sourcePath: 'agent-status.release_state === "HIDDEN"', tone: 'violet' },
      champion_sn118: { label: '冠军', kind: 'official', sourcePath: 'emissions.champion_agent_id', tone: 'gold' },
      recipient: { label: '受益者', kind: 'official', sourcePath: 'emissions.recipients[]', tone: 'cyan' },
      pending: { label: '未定稿', kind: 'official', sourcePath: 'entries[].rank === null', tone: 'dim' },
      emission_eligible: { label: '有资格', kind: 'official', sourcePath: 'entries[].emission_eligible === true', tone: 'green' }
    },
    // 图例：术语 -> 一句话解释 + 依据字段（全部官方语义）
    legend: {
      sn15: [
        { term: '资格赛', explain: 'race.status = QUALIFYING_OPEN：合格提交在窗口内比拼资格分，窗口结束后进入正赛。', sourcePath: 'race.status', kind: 'official' },
        { term: '冠军（is_current_top）', explain: '只认 is_current_top === true；本页没有就显示「冠军不在本页」，不按 rank 1 推断。', sourcePath: 'entries[].is_current_top', kind: 'official' },
        { term: '封禁', explain: 'is_miner_banned === true；同一 agent 同时是 champion 时，封禁优先。', sourcePath: 'entries[].is_miner_banned', kind: 'official' },
        { term: '封存（HIDDEN）', explain: 'release_state === "HIDDEN"；code_available_at 为代码解封时间（原样字符串，不换算时区）。', sourcePath: 'agent-status.release_state', kind: 'official' },
        { term: '入围', explain: 'is_active_qualifier === true：当前处于资格赛入围状态。', sourcePath: 'entries[].is_active_qualifier', kind: 'official' },
        { term: '—（未揭晓）', explain: '分数 / 时间为 null 时显示 —，永不显示 0。', sourcePath: 'entries[].final_score', kind: 'official' }
      ],
      sn118: [
        { term: '官方名次（rank）', explain: '1-based，可为 null（未定稿）。名次只认 rank 字段，不按分数重排。', sourcePath: 'entries[].rank', kind: 'official' },
        { term: '官方成绩（official_composite）', explain: '排榜依据的主分：「quality that ranks the board」。', sourcePath: 'entries[].official_composite', kind: 'official' },
        { term: '三验证者中位数（composite）', explain: '仅作溯源记录，不用于排名（按它排顺序会变）。', sourcePath: 'entries[].composite', kind: 'official' },
        { term: '效率折叠分（effective_composite）', explain: 'efficiency.active=false 时源字段为 null → 显示「不适用（未启用）」，不是 0。', sourcePath: 'entries[].effective_composite', kind: 'official' },
        { term: '有资格（emission_eligible）', explain: '行级资格标记，不等于冠军，也不等于受益者。', sourcePath: 'entries[].emission_eligible', kind: 'official' },
        { term: '冠军（crown test）', explain: '冠军取 emissions.champion_agent_id：由共享种子对决决定，不由分数列决定。', sourcePath: 'emissions.champion_agent_id', kind: 'official' },
        { term: '受益者份额（recipients）', explain: 'emissions.recipients 原样展示；份额与名次不单调，不假设「第 N 名对应某一份额」。', sourcePath: 'emissions.recipients', kind: 'official' },
        { term: '未定稿', explain: 'rank 为 null 的行：分数可能很高，但不进名次序列，单独列在未定稿区。', sourcePath: 'entries[].rank', kind: 'official' },
        { term: '不适用', explain: 'SN118 没有资格赛阶段 / 封禁 / 封存字段：不画阶段条、不画封条、不画雾。', sourcePath: 'capabilities', kind: 'official' }
      ]
    }
  };

  // Day 4 将扩展 MARKET 词表；当前只提供 arena
  function get(kind) {
    return kind === 'arena' ? ARENA : null;
  }

  return {
    ARENA: ARENA,
    get: get
  };
});
