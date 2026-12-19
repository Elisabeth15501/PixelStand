/* app/board.js — 舞台状态 + 词表 -> BoardModel（UMD，纯函数）
 *
 * 输入：ArenaState（adapter.js 输出）
 * 输出：BoardModel —— 渲染层唯一消费的「看台视图模型」：
 *   { kind, sourceId, stageLabel, title, capabilities, frame,
 *     hooks[], stats[], spotlight, rows[], beneficiaries[], ticker[],
 *     provenance[], legend[] }
 *
 * 约定（M2 §4.4）：
 *   - 每个 badge = { id, label, kind: 'official'|'curated', sourcePath, tone }
 *   - Arena 舞台的全部徽章 / 来源项都是 official（源字段直出）；curated 留给 Market
 *   - 不适用语义不画：capabilities.phase=false 时不产出阶段条 / 阶段术语；
 *     capabilities.ban/seal/qualify=false 时不产出封条 / 封存 / 入围徽章
 *   - scene.js / render.js 不读 ArenaState 或原始 DTO，只吃本模型
 * 禁止：Date.now()、Math.random()、DOM、网络。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./lexicon.js'));
  } else {
    root.PixelStandBoard = factory(root.PixelStandLexicon);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (lexicon) {
  'use strict';

  function isObj(v) {
    return v !== null && typeof v === 'object';
  }

  function fmtNum(v) {
    if (typeof v === 'number' && isFinite(v)) return String(v);
    return '—';
  }

  function fmtInt(v) {
    if (typeof v === 'number' && isFinite(v)) return String(Math.round(v));
    return '—';
  }

  function fmtBool(v) {
    if (v === true) return 'true';
    if (v === false) return 'false';
    return '—';
  }

  /** 分数展示：null / undefined / 非有限数 -> "—"（永不显示 0） */
  function fmtScore(v) {
    return typeof v === 'number' && isFinite(v) ? String(v) : '—';
  }

  /** 份额 -> 百分比文本（0.5 -> "50%"，0.13 -> "13%"）；null -> "—" */
  function fmtPct(v) {
    if (typeof v !== 'number' || !isFinite(v)) return '—';
    return String(Math.round(v * 10000) / 100) + '%';
  }

  function mkBadge(lex, key, overrides) {
    var def = (lex.badges && lex.badges[key]) || { label: key, kind: 'official', sourcePath: 'unknown', tone: 'dim' };
    var b = {
      id: key,
      label: def.label,
      kind: def.kind,
      sourcePath: def.sourcePath,
      tone: def.tone || 'dim'
    };
    if (overrides) {
      for (var k in overrides) {
        if (Object.prototype.hasOwnProperty.call(overrides, k)) b[k] = overrides[k];
      }
    }
    return b;
  }

  function fact(label, value, sourcePath) {
    return { label: label, value: value, sourcePath: sourcePath, kind: 'official' };
  }

  function line(text, sourcePath) {
    return { text: text, sourcePath: sourcePath, kind: 'official' };
  }

  function buildRow(agent, lex, isSn15, meta, beneficiaryById) {
    var badges = [];
    var notes = [];
    var facts = [];

    if (isSn15) {
      if (agent.role === 'banned') badges.push(mkBadge(lex, 'banned'));
      else if (agent.role === 'discarded') badges.push(mkBadge(lex, 'discarded'));
      else if (agent.role === 'champion') badges.push(mkBadge(lex, 'champion_sn15'));
      else if (agent.role === 'qualifier') badges.push(mkBadge(lex, 'qualifier'));

      if (agent.isCurrentTop && agent.role === 'banned') {
        notes.push(line('官方同时标记 is_current_top=true；按规则封禁优先于冠军', 'entries[].is_current_top'));
      }
      if (agent.isSealed) {
        badges.push(mkBadge(lex, 'sealed'));
        notes.push(
          line(
            agent.codeAvailableAt
              ? '代码解封时间（原样）：' + agent.codeAvailableAt
              : '已封存；未给出 code_available_at',
            'agent-status.code_available_at'
          )
        );
      }

      facts.push(fact('rank', agent.rank === null ? '—' : '#' + agent.rank, 'entries[].rank'));
      facts.push(fact('final_score', fmtScore(agent.finalScore), 'entries[].final_score'));
      facts.push(fact('race_score', fmtScore(agent.raceScore), 'entries[].race_score'));
      facts.push(fact('version_number', fmtNum(agent.version), 'entries[].version_number'));
      facts.push(fact('is_current_top', fmtBool(agent.isCurrentTop), 'entries[].is_current_top'));
      facts.push(fact('is_active_qualifier', fmtBool(agent.isActiveQualifier), 'entries[].is_active_qualifier'));
      facts.push(fact('is_miner_banned', fmtBool(agent.role === 'banned'), 'entries[].is_miner_banned'));
      facts.push(fact('is_discarded', fmtBool(agent.role === 'discarded'), 'entries[].is_discarded'));
      facts.push(
        fact(
          '封存（release_state）',
          agent.isSealed ? 'HIDDEN（封存中）' : '非 HIDDEN 或未抓取 status',
          'agent-status.release_state'
        )
      );
      facts.push(fact('code_available_at', agent.codeAvailableAt || '—', 'agent-status.code_available_at'));
    } else {
      if (agent.role === 'champion') badges.push(mkBadge(lex, 'champion_sn118'));
      var ben = beneficiaryById[agent.id];
      if (ben) {
        badges.push(mkBadge(lex, 'recipient', { label: '受益者 · ' + ben.shareText }));
      }
      if (agent.rank === null) badges.push(mkBadge(lex, 'pending'));
      if (agent.emissionEligible === true) badges.push(mkBadge(lex, 'emission_eligible'));

      var effectiveText =
        agent.effectiveComposite === null
          ? meta.efficiencyActive === false
            ? '不适用（未启用）'
            : '—'
          : fmtScore(agent.effectiveComposite);

      facts.push(fact('rank（官方名次）', agent.rank === null ? '—（未定稿）' : '#' + agent.rank, 'entries[].rank'));
      facts.push(fact('official_composite（官方成绩）', fmtScore(agent.officialComposite), 'entries[].official_composite'));
      facts.push(fact('composite（仅溯源）', fmtScore(agent.compositeMedian), 'entries[].composite'));
      facts.push(fact('effective_composite', effectiveText, 'entries[].effective_composite'));
      facts.push(fact('emission_eligible', fmtBool(agent.emissionEligible), 'entries[].emission_eligible'));
      facts.push(fact('agent_version', fmtNum(agent.version), 'entries[].agent_version'));
      if (ben) {
        facts.push(
          fact(
            '受益者（recipients）',
            'role=' + ben.role + ' · share=' + ben.shareText + ' · raw_rank=' + ben.rawRankText,
            'emissions.recipients[]'
          )
        );
      }
    }

    return {
      id: agent.id,
      name: agent.name || agent.id,
      rank: agent.rank,
      rankText: agent.rank === null ? '—' : '#' + agent.rank,
      version: agent.version,
      role: agent.role,
      roleLabel: (lex.terms.role && lex.terms.role[agent.role]) || agent.role,
      score: agent.finalScore,
      scoreText: fmtScore(agent.finalScore),
      raceScore: agent.raceScore,
      raceScoreText: fmtScore(agent.raceScore),
      compositeText: agent.compositeMedian === undefined ? null : fmtScore(agent.compositeMedian),
      effectiveText: agent.effectiveComposite === undefined ? null : (agent.effectiveComposite === null ? (meta.efficiencyActive === false ? '不适用（未启用）' : '—') : fmtScore(agent.effectiveComposite)),
      emissionEligible: agent.emissionEligible === true,
      isCurrentTop: agent.isCurrentTop === true,
      isActiveQualifier: agent.isActiveQualifier === true,
      isSealed: agent.isSealed === true,
      codeAvailableAt: agent.codeAvailableAt || null,
      isPending: agent.rank === null,
      badges: badges,
      notes: notes,
      facts: facts
    };
  }

  /**
   * @param {object} state ArenaState
   * @param {{lexicon?: object}} [options]
   * @returns {object} BoardModel
   */
  function toBoard(state, options) {
    var opts = options || {};
    var lex = opts.lexicon || (lexicon && lexicon.get ? lexicon.get('arena') : null) || lexicon.ARENA;
    var meta = isObj(state.meta) ? state.meta : {};
    var world = isObj(state.world) ? state.world : {};
    var race = isObj(state.race) ? state.race : {};
    var cap = isObj(state.capabilities) ? state.capabilities : { phase: false, ban: false, seal: false, qualify: false };
    var agents = Array.isArray(state.agents) ? state.agents : [];
    var sourceId = meta.sourceId || 'sn15';
    var isSn15 = sourceId === 'sn15';
    var warnings = Array.isArray(meta.warnings) ? meta.warnings.slice() : [];

    // ---- 受益者（原样；名字从 agents 解析） ----
    var nameById = {};
    for (var i = 0; i < agents.length; i++) nameById[agents[i].id] = agents[i].name || agents[i].id;

    var beneficiaries = [];
    var beneficiaryById = {};
    var rawBens = Array.isArray(state.beneficiaries) ? state.beneficiaries : [];
    for (var b = 0; b < rawBens.length; b++) {
      var rb = rawBens[b] || {};
      var ben = {
        agentId: rb.agentId || null,
        name: rb.agentId ? nameById[rb.agentId] || null : null,
        role: rb.role || null,
        roleLabel: (lex.terms.recipientRole && lex.terms.recipientRole[rb.role]) || rb.role || '—',
        share: rb.share === undefined ? null : rb.share,
        shareText: fmtPct(rb.share),
        rawRank: rb.rawRank === undefined ? null : rb.rawRank,
        rawRankText: typeof rb.rawRank === 'number' ? '#' + rb.rawRank : '—',
        sourcePath: 'emissions.recipients[]',
        kind: 'official'
      };
      beneficiaries.push(ben);
      if (ben.agentId) beneficiaryById[ben.agentId] = ben;
    }

    // ---- 行（确定性排序：有 rank 的在前按 rank 升序，未定稿在后按原始顺序） ----
    var indexed = agents.map(function (a, idx) {
      return { a: a, idx: idx };
    });
    indexed.sort(function (x, y) {
      var rx = typeof x.a.rank === 'number' ? x.a.rank : Infinity;
      var ry = typeof y.a.rank === 'number' ? y.a.rank : Infinity;
      if (rx !== ry) return rx - ry;
      return x.idx - y.idx;
    });

    var rows = indexed.map(function (it) {
      return buildRow(it.a, lex, isSn15, meta, beneficiaryById);
    });

    // ---- 统计 ----
    var rankedCount = 0;
    var unrankedCount = 0;
    var bannedCount = 0;
    var sealedCount = 0;
    var discardedCount = 0;
    var eligibleCount = 0;
    for (var r = 0; r < rows.length; r++) {
      if (rows[r].rank === null) unrankedCount++;
      else rankedCount++;
      var bid = rows[r].badges.map(function (x) { return x.id; });
      if (bid.indexOf('banned') >= 0) bannedCount++;
      if (rows[r].isSealed) sealedCount++;
      if (bid.indexOf('discarded') >= 0) discardedCount++;
      if (rows[r].emissionEligible) eligibleCount++;
    }

    var stats = [];
    if (isSn15) {
      stats.push({ id: 'total', label: '总榜 agent 数', valueText: fmtInt(world.total), sourcePath: 'leaderboard.total', kind: 'official' });
      stats.push({ id: 'unique_miners', label: '独立矿工', valueText: fmtInt(world.uniqueMiners), sourcePath: 'leaderboard.unique_miners', kind: 'official' });
      stats.push({ id: 'submitted_24h', label: '近 24h 提交', valueText: fmtInt(world.submitted24h), sourcePath: 'leaderboard.agents_submitted_24h', kind: 'official' });
      stats.push({ id: 'challenge_threshold', label: '挑战门槛', valueText: fmtScore(world.challengeThreshold), sourcePath: 'leaderboard.challenge_threshold', kind: 'official' });
      stats.push({ id: 'on_page', label: '本页条目', valueText: String(rows.length), sourcePath: 'leaderboard.entries.length', kind: 'official' });
      stats.push({ id: 'banned', label: '本页封禁', valueText: String(bannedCount), sourcePath: 'entries[].is_miner_banned', kind: 'official', tone: 'red' });
      stats.push({ id: 'sealed', label: '本页封存', valueText: String(sealedCount), sourcePath: 'agent-status.release_state', kind: 'official', tone: 'violet' });
      stats.push({ id: 'qualifier_count', label: '资格赛入围', valueText: fmtInt(race.qualifierCount), sourcePath: 'race.qualifier_count', kind: 'official' });
      stats.push({ id: 'scored_count', label: '已评分', valueText: fmtInt(race.scoredCount), sourcePath: 'race.scored_count', kind: 'official' });
      stats.push({ id: 'qualifying_threshold', label: '晋级门槛', valueText: fmtScore(race.qualifyingThreshold), sourcePath: 'race.qualifying_threshold', kind: 'official' });
      stats.push({ id: 'closes_at', label: '关口时间（原样）', valueText: race.closesAt || '—', sourcePath: 'race.qualifying_closes_at', kind: 'official', wide: true });
      stats.push({
        id: 'phase',
        label: '赛段',
        valueText: race.status ? String(race.status) + ' → ' + race.phase : '—',
        sourcePath: 'race.status',
        kind: 'official',
        wide: true
      });
    } else {
      stats.push({ id: 'count', label: '榜单条目', valueText: fmtInt(world.total), sourcePath: 'leaderboard.count', kind: 'official' });
      stats.push({ id: 'ranked', label: '已定稿（有名次）', valueText: String(rankedCount), sourcePath: 'entries[].rank', kind: 'official' });
      stats.push({ id: 'unranked', label: '未定稿（不排名）', valueText: String(unrankedCount), sourcePath: 'entries[].rank === null', kind: 'official', tone: 'dim' });
      stats.push({ id: 'bench', label: '当前 bench 版本', valueText: fmtNum(meta.benchVersion), sourcePath: 'current_bench_version', kind: 'official' });
      stats.push({
        id: 'efficiency',
        label: '效率折叠（effective_composite）',
        valueText: meta.efficiencyActive === true ? '启用' : meta.efficiencyActive === false ? '未启用 → 不适用' : '—',
        sourcePath: 'efficiency.active',
        kind: 'official'
      });
      stats.push({
        id: 'generated_at',
        label: '源数据生成时间（原样）',
        valueText: meta.upstreamGeneratedAt || '—',
        sourcePath: 'generated_at',
        kind: 'official',
        wide: true
      });
      stats.push({
        id: 'champion',
        label: '冠军',
        valueText: state.champion ? state.champion.name || state.champion.id : '—',
        sourcePath: 'emissions.champion_agent_id',
        kind: 'official',
        tone: 'gold'
      });
      stats.push({ id: 'recipients', label: '受益者条目', valueText: String(beneficiaries.length), sourcePath: 'emissions.recipients[]', kind: 'official' });
      stats.push({ id: 'eligible', label: '有资格（emission_eligible）', valueText: String(eligibleCount), sourcePath: 'entries[].emission_eligible', kind: 'official' });
    }

    // ---- 聚光灯（冠军 / 空缺 / 冲突） ----
    var spotlight;
    var conflictTop = null;
    for (var c = 0; c < agents.length; c++) {
      if (agents[c].isCurrentTop === true && agents[c].role === 'banned') {
        conflictTop = agents[c];
        break;
      }
    }
    if (isSn15) {
      if (state.champion) {
        var chRow = null;
        for (var cr = 0; cr < rows.length; cr++) {
          if (rows[cr].id === state.champion.id) {
            chRow = rows[cr];
            break;
          }
        }
        spotlight = {
          type: 'champion',
          agentId: state.champion.id,
          title: '当前冠军（is_current_top === true）',
          name: state.champion.name || state.champion.id,
          rankText: typeof state.champion.rank === 'number' ? '#' + state.champion.rank : '—',
          scoreText: chRow ? chRow.scoreText : '—',
          badges: [mkBadge(lex, 'champion_sn15')],
          lines: [
            line('官方标记 is_current_top === true；rank ' + (typeof state.champion.rank === 'number' ? '#' + state.champion.rank : '—'), 'entries[].is_current_top'),
            line('冠军不按 rank 1 推断；若封禁与冠军标记同时为 true，封禁优先', 'entries[].is_miner_banned')
          ]
        };
      } else {
        var vacantLines = [];
        if (conflictTop) {
          vacantLines.push(
            line(
              '注意：' + (conflictTop.name || conflictTop.id) + ' 同时被标记 is_current_top=true 与 is_miner_banned=true；按规则封禁优先 → 不产出冠军',
              'entries[].is_miner_banned'
            )
          );
        }
        vacantLines.push(line('本页条目中没有 is_current_top === true 的行；按规则不按 rank 1 推断。', 'entries[].is_current_top'));
        vacantLines.push(line('当前 race 状态：' + (race.status || '—') + ' → ' + (race.phase || '—'), 'race.status'));
        spotlight = {
          type: 'vacant',
          agentId: null,
          title: '冠军不在当前页',
          name: null,
          rankText: null,
          scoreText: null,
          badges: [],
          lines: vacantLines
        };
      }
    } else if (state.champion) {
      var crown = isObj(state.crown) ? state.crown : {};
      var championAgentObj = null;
      for (var ca = 0; ca < agents.length; ca++) {
        if (agents[ca].id === state.champion.id) championAgentObj = agents[ca];
      }
      var lines = [];
      lines.push(
        line(
          '官方 rank ' + (typeof state.champion.rank === 'number' ? '#' + state.champion.rank : '—') +
            ' · official_composite ' + fmtScore(championAgentObj ? championAgentObj.finalScore : null),
          'entries[].official_composite'
        )
      );
      lines.push(line('冠军由共享种子对决（crown test）决定，不由分数列决定', 'emissions.champion_agent_id'));
      if (isObj(crown.rules)) {
        lines.push(
          line(
            'crown_rules：在任名次门槛 ≤ ' + fmtNum(crown.rules.champion_standing_rank) +
              ' · 需 ' + fmtNum(crown.rules.min_dethrone_confirmations) + ' 次确认' +
              (crown.rules.required_protocol !== undefined ? ' · protocol ' + fmtNum(crown.rules.required_protocol) : ''),
            'emissions.crown_rules'
          )
        );
      }
      if (isObj(crown.defense)) {
        lines.push(
          line(
            'champion_defense：dethrones=' + fmtBool(crown.defense.dethrones) +
              ' · challenger_lead=' + fmtNum(crown.defense.challenger_lead) +
              ' · required_lead=' + fmtNum(crown.defense.required_lead) +
              ' · shared_seed_count=' + fmtNum(crown.defense.shared_seed_count),
            'emissions.champion_defense'
          )
        );
      }
      lines.push(
        line(
          'champion_reward_eligible=' + fmtBool(crown.championRewardEligible) + ' · provisional_champion=' + fmtBool(crown.provisionalChampion),
          'emissions.champion_reward_eligible'
        )
      );
      spotlight = {
        type: 'champion',
        agentId: state.champion.id,
        title: '冠军 · 共享种子对决（crown test）',
        name: state.champion.name || state.champion.id,
        rankText: typeof state.champion.rank === 'number' ? '#' + state.champion.rank : '—',
        scoreText: fmtScore(championAgentObj ? championAgentObj.finalScore : null),
        badges: [mkBadge(lex, 'champion_sn118')],
        lines: lines
      };
    } else {
      spotlight = {
        type: 'vacant',
        agentId: null,
        title: '冠军未给出',
        name: null,
        rankText: null,
        scoreText: null,
        badges: [],
        lines: [line('源数据未提供 emissions.champion_agent_id；不猜测冠军。', 'emissions.champion_agent_id')]
      };
    }

    // ---- 顶部钩子（3 秒内可读的事实） ----
    var hooks = [];
    if (isSn15) {
      var rank1 = null;
      for (var q = 0; q < rows.length; q++) {
        if (rows[q].rank === 1) rank1 = rows[q];
      }
      if (bannedCount > 0) {
        hooks.push({
          tone: 'red',
          text: bannedCount + ' 名 agent 被封禁' + (rank1 && rank1.badges.some(function (x) { return x.id === 'banned'; }) ? '（含榜首 #1 ' + rank1.name + '）' : ''),
          sourcePath: 'entries[].is_miner_banned'
        });
      }
      if (!state.champion) {
        hooks.push({ tone: 'amber', text: '冠军不在当前页：无 is_current_top 条目，不按 rank 1 推断', sourcePath: 'entries[].is_current_top' });
      } else if (typeof state.champion.rank === 'number' && state.champion.rank !== 1) {
        hooks.push({ tone: 'cyan', text: '冠军另有其人：' + (state.champion.name || state.champion.id) + ' 位于 #' + state.champion.rank, sourcePath: 'entries[].is_current_top' });
      }
      if (sealedCount > 0) {
        var sealedNames = rows.filter(function (x) { return x.isSealed; }).slice(0, 3).map(function (x) { return x.name; });
        hooks.push({
          tone: 'violet',
          text: sealedCount + ' 名封存中（HIDDEN）' + (sealedNames.length ? '：' + sealedNames.join('、') : '') + '，代码解封时间原样展示',
          sourcePath: 'agent-status.release_state'
        });
      }
      if (race.status) {
        hooks.push({
          tone: race.phase === 'qualifying' ? 'fog' : 'dim',
          text: 'race #' + fmtNum(race.raceNumber) + ' · ' + race.status + ' → ' + race.phase,
          sourcePath: 'race.status'
        });
      }
    } else {
      if (state.champion) {
        hooks.push({
          tone: 'gold',
          text: '冠军 ' + (state.champion.name || state.champion.id) + ' 由共享种子对决（crown test）决定，不由分数列决定',
          sourcePath: 'emissions.champion_agent_id'
        });
      }
      if (unrankedCount > 0) {
        hooks.push({
          tone: 'amber',
          text: unrankedCount + ' 行未定稿（rank:null）：分数再高也不进名次序列',
          sourcePath: 'entries[].rank'
        });
      }
      hooks.push({
        tone: 'cyan',
        text: '已定稿 ' + rankedCount + ' 行：名次只认官方 rank（official_composite 为官方成绩）',
        sourcePath: 'entries[].official_composite'
      });
      if (meta.efficiencyActive === false) {
        hooks.push({ tone: 'dim', text: '效率折叠未启用：effective_composite 不适用（不是 0）', sourcePath: 'efficiency.active' });
      }
    }

    // ---- 跑马灯（事实句） ----
    var ticker = [];
    if (isSn15) {
      ticker.push({ text: 'race #' + fmtNum(race.raceNumber) + ' · ' + (race.status || '—') + ' → ' + (race.phase || '—'), sourcePath: 'race.status', kind: 'official' });
      ticker.push({ text: '关口时间 ' + (race.closesAt || '—') + '（原样时间，不换算时区）', sourcePath: 'race.qualifying_closes_at', kind: 'official' });
      ticker.push({ text: '本页 ' + rows.length + ' / 总榜 ' + fmtInt(world.total) + ' · 封禁 ' + bannedCount + ' · 封存 ' + sealedCount, sourcePath: 'leaderboard.total', kind: 'official' });
      ticker.push({
        text: '冠军 ' + (state.champion ? state.champion.name || state.champion.id : '不在当前页'),
        sourcePath: 'entries[].is_current_top',
        kind: 'official'
      });
    } else {
      ticker.push({ text: 'generated_at ' + (meta.upstreamGeneratedAt || '—') + '（原样）', sourcePath: 'generated_at', kind: 'official' });
      ticker.push({ text: '已定稿 ' + rankedCount + ' · 未定稿 ' + unrankedCount + '（不排名）', sourcePath: 'entries[].rank', kind: 'official' });
      ticker.push({ text: '冠军 ' + (state.champion ? state.champion.name || state.champion.id : '—') + '（crown test）', sourcePath: 'emissions.champion_agent_id', kind: 'official' });
      ticker.push({ text: '受益者 ' + beneficiaries.length + ' 条 · 份额原样不改写', sourcePath: 'emissions.recipients[]', kind: 'official' });
    }

    // ---- 来源面板 ----
    var provenance = [];
    provenance.push({ group: '快照', label: '快照抓取时间（captured_at）', value: meta.capturedAt || '—', sourcePath: 'manifest.captured_at', kind: 'official' });
    if (isSn15) {
      provenance.push({ group: '快照', label: '套件', value: (meta.suiteName || '—') + ' #' + fmtNum(meta.benchmarkNumber), sourcePath: 'leaderboard.suite.benchmark_name / benchmark_number', kind: 'official' });
      provenance.push({ group: '快照', label: '契约 / 运行时', value: (meta.contractVersion || '—') + ' / ' + (meta.runtimeVersion || '—'), sourcePath: 'leaderboard.suite.environment.contract_version / runtime_version', kind: 'official' });
      provenance.push({ group: '赛段', label: 'race.status → phase', value: (race.status || '—') + ' → ' + (race.phase || '—'), sourcePath: 'race.status', kind: 'official' });
      provenance.push({ group: '赛段', label: 'qualifying_closes_at（原样）', value: race.closesAt || '—', sourcePath: 'race.qualifying_closes_at', kind: 'official' });
      provenance.push({ group: '赛段', label: 'qualifier_count / scored_count', value: fmtInt(race.qualifierCount) + ' / ' + fmtInt(race.scoredCount), sourcePath: 'race.qualifier_count / race.scored_count', kind: 'official' });
      provenance.push({ group: '角色', label: 'is_current_top → champion', value: state.champion ? (state.champion.name || state.champion.id) + ' (rank ' + (typeof state.champion.rank === 'number' ? '#' + state.champion.rank : '—') + ')' : '本页无 → champion=null', sourcePath: 'entries[].is_current_top', kind: 'official' });
      provenance.push({ group: '角色', label: 'is_miner_banned / is_discarded', value: '封禁 ' + bannedCount + ' · 作废 ' + discardedCount, sourcePath: 'entries[].is_miner_banned / is_discarded', kind: 'official' });
      provenance.push({ group: '角色', label: 'release_state === "HIDDEN" → isSealed', value: '封存 ' + sealedCount + '（已抓取 status 的 agent）', sourcePath: 'agent-status.release_state', kind: 'official' });
      var sealedRow = null;
      for (var sr = 0; sr < rows.length; sr++) if (rows[sr].isSealed) { sealedRow = rows[sr]; break; }
      provenance.push({ group: '角色', label: 'code_available_at（原样）', value: sealedRow ? sealedRow.codeAvailableAt || '—' : '—', sourcePath: 'agent-status.code_available_at', kind: 'official' });
      provenance.push({ group: '空值', label: 'final_score / race_score 为 null', value: '显示 —（永不变 0）', sourcePath: 'entries[].final_score / race_score', kind: 'official' });
    } else {
      provenance.push({ group: '快照', label: '源数据 generated_at（原样）', value: meta.upstreamGeneratedAt || '—', sourcePath: 'generated_at', kind: 'official' });
      provenance.push({ group: '快照', label: '当前 bench 版本', value: fmtNum(meta.benchVersion), sourcePath: 'current_bench_version', kind: 'official' });
      provenance.push({ group: '规则', label: '名次依据', value: 'rank；主分 official_composite', sourcePath: 'entries[].rank / entries[].official_composite', kind: 'official' });
      provenance.push({ group: '规则', label: 'composite（仅溯源）', value: '不参与排名', sourcePath: 'entries[].composite', kind: 'official' });
      provenance.push({ group: '规则', label: 'efficiency.active / effective_composite', value: (meta.efficiencyActive === true ? '启用' : meta.efficiencyActive === false ? '未启用 → 不适用（未启用）' : '—'), sourcePath: 'efficiency.active / entries[].effective_composite', kind: 'official' });
      provenance.push({ group: '结果', label: 'emissions.champion_agent_id', value: state.champion ? (state.champion.name || state.champion.id) : '—', sourcePath: 'emissions.champion_agent_id', kind: 'official' });
      provenance.push({ group: '结果', label: 'emissions.recipients[]', value: beneficiaries.length + ' 条（原样，含份额与 raw_rank）', sourcePath: 'emissions.recipients[]', kind: 'official' });
      provenance.push({ group: '结果', label: 'crown_rules / champion_defense', value: '见冠军卡（原样展示）', sourcePath: 'emissions.crown_rules / emissions.champion_defense', kind: 'official' });
      provenance.push({ group: '不适用', label: 'phase / ban / seal / qualify', value: 'capabilities 全 false（不画阶段条 / 封条 / 雾）', sourcePath: 'capabilities', kind: 'official' });
    }

    // ---- 标题 ----
    var phaseLabel = (lex.terms.phase && lex.terms.phase[race.phase || 'unknown']) || race.phase || '';
    var stageLabel = 'Arena · ' + String(sourceId).toUpperCase();
    var title;
    if (isSn15) {
      title = (meta.suiteName || 'ORO-Bench') + ' #' + fmtNum(meta.benchmarkNumber) + ' · ' + phaseLabel;
    } else {
      title = (meta.suiteName || 'Ditto Bench') + ' · 公开擂台';
    }

    var legend = [];
    var rawLegend = (lex.legend && lex.legend[isSn15 ? 'sn15' : 'sn118']) || [];
    for (var lg = 0; lg < rawLegend.length; lg++) {
      legend.push({
        term: rawLegend[lg].term,
        explain: rawLegend[lg].explain,
        sourcePath: rawLegend[lg].sourcePath,
        kind: rawLegend[lg].kind
      });
    }

    return {
      kind: 'arena',
      sourceId: sourceId,
      stageLabel: stageLabel,
      title: title,
      capabilities: { phase: cap.phase === true, ban: cap.ban === true, seal: cap.seal === true, qualify: cap.qualify === true },
      frame: {
        mode: meta.mode === 'live' ? 'live' : 'fixture',
        stale: meta.stale === true,
        capturedAt: meta.capturedAt || null,
        upstreamGeneratedAt: meta.upstreamGeneratedAt || null,
        phase: race.phase || 'unknown',
        raceStatus: race.status || null,
        warnings: warnings
      },
      hooks: hooks,
      stats: stats,
      spotlight: spotlight,
      rows: rows,
      beneficiaries: beneficiaries,
      ticker: ticker,
      provenance: provenance,
      legend: legend
    };
  }

  return {
    toBoard: toBoard,
    formatScore: fmtScore,
    formatPercent: fmtPct
  };
});
