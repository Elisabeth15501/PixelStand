/* app/adapter.js — 纯函数：原始 JSON -> ArenaState（v1.1，Day 1）
 *
 * 形态：UMD（浏览器 window.PixelStandAdapter / Node require）。
 *
 * 契约（M1 §3.4 + M2 §4.4）：
 *   - 保留 null 语义（null 永不变 0）；缺失（undefined/字段不存在）与显式 null 分开处理
 *   - SN15 六条规则：
 *       1. phase：status === "QUALIFYING_OPEN" -> qualifying；
 *          race_completed_at != null -> completed；
 *          race_started_at != null && race_completed_at == null -> racing；
 *          其他 -> unknown（race.status 原样保留，不猜）
 *       2. champion 仅由 is_current_top === true 判定；首页没有则 champion=null、championOnPage=false，绝不按 rank 1 推断
 *       3. banned 优先于 champion：同一 agent 两者都为 true 时 role 仍为 banned，isCurrentTop 保留
 *       4. null 永不变 0：所有分数保持 null（展示由 formatScore 输出 "—"）
 *       5. isSealed 仅由 release_state === "HIDDEN" 判定；codeAvailableAt 原样字符串，不做时区换算
 *       6. 字段缺失记录到 meta.warnings，不抛异常
 *   - SN118（Ditto）映射（M2 §4.4）：
 *       rank 可空且绝不本地重排；official_composite 为主分（finalScore）；composite 仅进溯源字段 compositeMedian；
 *       effective_composite null 保持 null；冠军取 emissions.champion_agent_id（不是 emission_eligible、不是 rank 1）；
 *       recipients 原样进 beneficiaries；不适用语义 -> capabilities 对应 false、race.phase = "not_applicable"
 *   - 只增不改：meta.sourceId / upstreamGeneratedAt / benchVersion / efficiencyActive，capabilities，champion，championOnPage，crown，beneficiaries
 *
 * 禁止：Date.now()、Math.random()、DOM、网络访问。同一输入必得同一输出。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PixelStandAdapter = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SOURCE_SN15 = 'sn15';
  var SOURCE_SN118 = 'sn118';

  function isObj(v) {
    return v !== null && typeof v === 'object' && !Array.isArray(v);
  }

  function numOrNull(v) {
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  }

  function strOrNull(v) {
    return typeof v === 'string' ? v : null;
  }

  function has(obj, key) {
    return isObj(obj) && Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined;
  }

  function cloneJson(v) {
    return v === undefined ? null : JSON.parse(JSON.stringify(v));
  }

  /**
   * 展示用：null / undefined / 非有限数 -> "—"；数字原样字符串（不四舍五入猜测精度）。
   * @param {unknown} v
   * @returns {string}
   */
  function formatScore(v) {
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    return '—';
  }

  /**
   * SN15 phase 推导（规则 1）。
   * @param {unknown} status
   * @param {unknown} startedAt
   * @param {unknown} completedAt
   * @returns {"qualifying"|"racing"|"completed"|"unknown"}
   */
  function derivePhase(status, startedAt, completedAt) {
    if (status === 'QUALIFYING_OPEN') return 'qualifying';
    if (completedAt !== null && completedAt !== undefined) return 'completed';
    if (startedAt !== null && startedAt !== undefined && (completedAt === null || completedAt === undefined)) {
      return 'racing';
    }
    return 'unknown';
  }

  function normalizeOptions(options) {
    var o = isObj(options) ? options : {};
    return {
      mode: o.mode === 'live' ? 'live' : 'fixture',
      stale: o.stale === true,
      capturedAt: strOrNull(o.capturedAt)
    };
  }

  /**
   * 把 agentStatusById 归一成 { [agent_version_id]: statusDTO }。
   * 接受：数组（按 agent_version_id 索引）、单个 status 对象、或已有映射对象。
   */
  function toStatusMap(input) {
    if (input === null || input === undefined) return {};
    if (Array.isArray(input)) {
      var arrMap = {};
      for (var i = 0; i < input.length; i++) {
        var s = input[i];
        if (isObj(s) && typeof s.agent_version_id === 'string') arrMap[s.agent_version_id] = s;
      }
      return arrMap;
    }
    if (isObj(input)) {
      if (typeof input.agent_version_id === 'string' && has(input, 'release_state')) {
        var single = {};
        single[input.agent_version_id] = input;
        return single;
      }
      return input;
    }
    return {};
  }

  /**
   * SN15：leaderboard + races/current + suites/current + agent-status -> ArenaState
   * @param {any} leaderboard
   * @param {any} raceCurrent
   * @param {any} suiteCurrent
   * @param {any} agentStatusById 映射 / 数组 / 单个 status 对象（可省略）
   * @param {{mode?: "live"|"fixture", stale?: boolean, capturedAt?: string|null}} [options]
   * @returns {object} ArenaState
   */
  function normalizeSN15(leaderboard, raceCurrent, suiteCurrent, agentStatusById, options) {
    var opts = normalizeOptions(options);
    var warnings = [];

    if (!isObj(leaderboard)) {
      warnings.push('leaderboard: missing or not an object');
      leaderboard = {};
    }
    if (!isObj(raceCurrent)) {
      warnings.push('raceCurrent: missing or not an object');
      raceCurrent = {};
    }

    // ---- suite / meta ----
    var suite = isObj(leaderboard.suite) ? leaderboard.suite : null;
    if (!suite) {
      if (!has(leaderboard, 'suite')) warnings.push('leaderboard.suite: missing');
      if (isObj(suiteCurrent)) suite = suiteCurrent;
    }
    var env = suite && isObj(suite.environment) ? suite.environment : {};
    var suiteName = strOrNull(suite && suite.benchmark_name);
    if (suiteName === null) suiteName = strOrNull(env.display_name);

    // ---- world ----
    var total = has(leaderboard, 'total') ? numOrNull(leaderboard.total) : null;
    if (!has(leaderboard, 'total')) warnings.push('leaderboard.total: missing');
    var uniqueMiners = has(leaderboard, 'unique_miners') ? numOrNull(leaderboard.unique_miners) : null;
    if (!has(leaderboard, 'unique_miners')) warnings.push('leaderboard.unique_miners: missing');
    var submitted24h = has(leaderboard, 'agents_submitted_24h') ? numOrNull(leaderboard.agents_submitted_24h) : null;
    if (!has(leaderboard, 'agents_submitted_24h')) warnings.push('leaderboard.agents_submitted_24h: missing');
    var challengeThreshold = has(leaderboard, 'challenge_threshold')
      ? numOrNull(leaderboard.challenge_threshold)
      : null;
    if (!has(leaderboard, 'challenge_threshold')) warnings.push('leaderboard.challenge_threshold: missing');

    // ---- race ----
    var race = isObj(raceCurrent.race) ? raceCurrent.race : null;
    if (!race) warnings.push('raceCurrent.race: missing');
    var r = race || {};
    if (race && !has(r, 'status')) warnings.push('raceCurrent.race.status: missing');
    if (race && !has(r, 'qualifying_closes_at')) warnings.push('raceCurrent.race.qualifying_closes_at: missing');
    var raceStatus = strOrNull(r.status);
    var raceStartedAt = strOrNull(r.race_started_at);
    var raceCompletedAt = strOrNull(r.race_completed_at);
    var phase = derivePhase(raceStatus, raceStartedAt, raceCompletedAt);

    // ---- agents ----
    var entries = [];
    if (Array.isArray(leaderboard.entries)) {
      entries = leaderboard.entries;
    } else if (!has(leaderboard, 'entries')) {
      warnings.push('leaderboard.entries: missing');
    } else {
      warnings.push('leaderboard.entries: not an array');
    }

    var statusMap = toStatusMap(agentStatusById);
    var agents = [];
    var championAgent = null;

    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (!isObj(e)) {
        warnings.push('leaderboard.entries[' + i + ']: not an object');
        continue;
      }
      var id = strOrNull(e.agent_version_id);
      if (id === null) {
        warnings.push('leaderboard.entries[' + i + '].agent_version_id: missing');
        continue;
      }
      var name = strOrNull(e.agent_name);
      if (name === null) {
        warnings.push('leaderboard.entries[' + i + '].agent_name: missing');
      }
      var isCurrentTop = e.is_current_top === true;
      var isBanned = e.is_miner_banned === true;
      var isDiscarded = e.is_discarded === true;
      var isActiveQualifier = e.is_active_qualifier === true;

      // 规则 3：banned 优先于 champion；banned > discarded > champion > qualifier > contender
      var role;
      if (isBanned) role = 'banned';
      else if (isDiscarded) role = 'discarded';
      else if (isCurrentTop) role = 'champion';
      else if (isActiveQualifier) role = 'qualifier';
      else role = 'contender';

      var status = statusMap[id];
      var isSealed = isObj(status) && status.release_state === 'HIDDEN';
      var codeAvailableAt = isObj(status) ? strOrNull(status.code_available_at) : null;

      var agent = {
        id: id,
        name: name === null ? '' : name,
        rank: numOrNull(e.rank),
        version: numOrNull(e.version_number),
        finalScore: numOrNull(e.final_score),
        raceScore: numOrNull(e.race_score),
        role: role,
        isCurrentTop: isCurrentTop,
        isActiveQualifier: isActiveQualifier,
        isBanned: isBanned,
        isDiscarded: isDiscarded,
        isSealed: isSealed,
        codeAvailableAt: codeAvailableAt
      };
      agents.push(agent);

      // 规则 2 + 3：champion 仅由 is_current_top === true 判定，绝不按 rank 1 推断；
      // 但 banned 优先于 champion —— 同时被 ban 的 agent 角色为 banned，不产出 champion（isCurrentTop 仍保留）。
      if (isCurrentTop && role === 'champion' && championAgent === null) {
        championAgent = { id: agent.id, name: agent.name, rank: agent.rank };
      }
    }

    var meta = {
      mode: opts.mode,
      stale: opts.stale,
      capturedAt: opts.capturedAt,
      sourceId: SOURCE_SN15,
      upstreamGeneratedAt: null,
      suiteName: suiteName,
      benchmarkNumber: suite ? numOrNull(suite.benchmark_number) : null,
      contractVersion: strOrNull(env.contract_version),
      runtimeVersion: strOrNull(env.runtime_version),
      benchVersion: null,
      efficiencyActive: null,
      warnings: warnings
    };

    return {
      meta: meta,
      capabilities: { phase: true, ban: true, seal: true, qualify: true },
      world: {
        total: total,
        uniqueMiners: uniqueMiners,
        submitted24h: submitted24h,
        challengeThreshold: challengeThreshold
      },
      race: {
        raceNumber: numOrNull(r.race_number),
        status: raceStatus,
        phase: phase,
        closesAt: strOrNull(r.qualifying_closes_at),
        qualifierCount: numOrNull(r.qualifier_count),
        scoredCount: numOrNull(r.scored_count),
        qualifyingThreshold: numOrNull(r.qualifying_threshold),
        winnerName: strOrNull(r.winner_agent_name),
        winnerScore: numOrNull(r.winner_score)
      },
      champion: championAgent,
      championOnPage: championAgent !== null,
      crown: null,
      agents: agents,
      beneficiaries: []
    };
  }

  /**
   * SN118（Ditto）：public leaderboard JSON -> ArenaState
   * @param {any} raw
   * @param {{mode?: "live"|"fixture", stale?: boolean, capturedAt?: string|null}} [options]
   * @returns {object} ArenaState
   */
  function normalizeSN118(raw, options) {
    var opts = normalizeOptions(options);
    var warnings = [];

    if (!isObj(raw)) {
      warnings.push('sn118: missing or not an object');
      raw = {};
    }

    // ---- meta ----
    var upstreamGeneratedAt = strOrNull(raw.generated_at);
    if (!has(raw, 'generated_at')) warnings.push('sn118.generated_at: missing');

    var efficiency = isObj(raw.efficiency) ? raw.efficiency : null;
    var efficiencyActive = efficiency ? efficiency.active === true : null;
    if (!efficiency) warnings.push('sn118.efficiency: missing');

    var benchVersion = has(raw, 'current_bench_version') ? numOrNull(raw.current_bench_version) : null;
    if (!has(raw, 'current_bench_version')) warnings.push('sn118.current_bench_version: missing');

    // ---- emissions / champion ----
    var emissions = isObj(raw.emissions) ? raw.emissions : null;
    if (!emissions) warnings.push('sn118.emissions: missing');
    var championId = emissions ? strOrNull(emissions.champion_agent_id) : null;
    var recipients = emissions && Array.isArray(emissions.recipients) ? emissions.recipients : [];
    if (emissions && !Array.isArray(emissions.recipients)) warnings.push('sn118.emissions.recipients: missing');

    // ---- entries ----
    var entries = [];
    if (Array.isArray(raw.entries)) {
      entries = raw.entries;
    } else if (!has(raw, 'entries')) {
      warnings.push('sn118.entries: missing');
    } else {
      warnings.push('sn118.entries: not an array');
    }

    var agents = [];
    var championEntry = null;
    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      if (!isObj(e)) {
        warnings.push('sn118.entries[' + i + ']: not an object');
        continue;
      }
      var id = strOrNull(e.agent_id);
      if (id === null) {
        warnings.push('sn118.entries[' + i + '].agent_id: missing');
        continue;
      }
      var name = strOrNull(e.agent_name);
      if (name === null) warnings.push('sn118.entries[' + i + '].agent_name: missing');

      // rank：显式 null 是官方语义（未定稿/待确认），字段缺失另记 warning
      var rank;
      if (!has(e, 'rank')) {
        warnings.push('sn118.entries[' + i + '].rank: missing (treated as null)');
        rank = null;
      } else {
        rank = numOrNull(e.rank);
      }

      var officialComposite = has(e, 'official_composite') ? numOrNull(e.official_composite) : null;
      if (!has(e, 'official_composite')) {
        warnings.push('sn118.entries[' + i + '].official_composite: missing');
      }
      var compositeMedian = has(e, 'composite') ? numOrNull(e.composite) : null;
      var effectiveComposite = has(e, 'effective_composite') ? numOrNull(e.effective_composite) : null;
      var emissionEligible = e.emission_eligible === true;

      var isChampion = championId !== null && id === championId;
      var agent = {
        id: id,
        name: name === null ? '' : name,
        rank: rank,
        version: numOrNull(e.agent_version),
        finalScore: officialComposite,
        raceScore: null,
        role: isChampion ? 'champion' : 'contender',
        isCurrentTop: isChampion,
        isActiveQualifier: false,
        isSealed: false,
        codeAvailableAt: null,
        officialComposite: officialComposite,
        compositeMedian: compositeMedian,
        effectiveComposite: effectiveComposite,
        emissionEligible: emissionEligible
      };
      agents.push(agent);
      if (isChampion && championEntry === null) {
        championEntry = { id: agent.id, name: agent.name, rank: agent.rank };
      }
    }

    var champion = null;
    var championOnPage = false;
    if (championId !== null) {
      if (championEntry !== null) {
        champion = championEntry;
        championOnPage = true;
      } else {
        // 官方给出了冠军 id 但不在本页条目里：保留 id，不猜名字/名次
        champion = { id: championId, name: null, rank: null };
        championOnPage = false;
        warnings.push('sn118.emissions.champion_agent_id: not found in entries');
      }
    }

    var crown = null;
    if (emissions) {
      crown = {
        rules: isObj(emissions.crown_rules) ? cloneJson(emissions.crown_rules) : null,
        defense: isObj(emissions.champion_defense) ? cloneJson(emissions.champion_defense) : null,
        championRewardEligible: emissions.champion_reward_eligible === true,
        provisionalChampion: emissions.provisional_champion === true
      };
    }

    var beneficiaries = [];
    for (var j = 0; j < recipients.length; j++) {
      var rc = recipients[j];
      if (!isObj(rc)) {
        warnings.push('sn118.emissions.recipients[' + j + ']: not an object');
        continue;
      }
      beneficiaries.push({
        agentId: strOrNull(rc.agent_id),
        role: strOrNull(rc.role),
        share: numOrNull(rc.share_of_miner_pool),
        rawRank: numOrNull(rc.raw_rank)
      });
    }

    return {
      meta: {
        mode: opts.mode,
        stale: opts.stale,
        capturedAt: opts.capturedAt,
        sourceId: SOURCE_SN118,
        upstreamGeneratedAt: upstreamGeneratedAt,
        suiteName: 'Ditto Bench',
        benchmarkNumber: benchVersion,
        contractVersion: null,
        runtimeVersion: null,
        benchVersion: benchVersion,
        efficiencyActive: efficiencyActive,
        warnings: warnings
      },
      // 不适用语义：SN118 没有 qualifying 阶段、封禁、封存、入围概念
      capabilities: { phase: false, ban: false, seal: false, qualify: false },
      world: {
        total: has(raw, 'count') ? numOrNull(raw.count) : null,
        uniqueMiners: null,
        submitted24h: null,
        challengeThreshold: null
      },
      race: {
        raceNumber: null,
        status: 'not_applicable',
        phase: 'not_applicable',
        closesAt: null,
        qualifierCount: null,
        scoredCount: null,
        qualifyingThreshold: null,
        winnerName: null,
        winnerScore: null
      },
      champion: champion,
      championOnPage: championOnPage,
      crown: crown,
      agents: agents,
      beneficiaries: beneficiaries
    };
  }

  // normalize 保持为 normalizeSN15 的别名（保护既有调用与 T02–T10 语义）
  var normalize = normalizeSN15;

  return {
    normalize: normalize,
    normalizeSN15: normalizeSN15,
    normalizeSN118: normalizeSN118,
    formatScore: formatScore,
    derivePhase: derivePhase
  };
});
