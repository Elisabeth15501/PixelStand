/* app/api.js — 取数层（UMD；允许 fetch，可注入；不含业务规则；Day 3）
 *
 * 契约：
 *   loadArenaSnapshot(source, requestedMode, deps) -> {
 *     source, kind:'arena', mode:'live'|'fixture', stale:boolean,
 *     capturedAt:string|null, data:{...原始 JSON}, warnings:[string]
 *   }
 *   - requestedMode 'fixture'：读 /fixtures/manifest.json + 对应 fixture 文件（离线）
 *   - requestedMode 'live'：走同源只读代理 /api/<source>/<upstream path>（tools/serve.mjs，仅 GET）
 *     SN15：leaderboard / races/current / suites/current + 选定 agent 的 status（尽力而为，失败不影响主数据）
 *     SN118：/api/sn118/api/v1/public/leaderboard
 *   - 每次 fetch 用 AbortController + timeoutMs（默认 5000ms）；live 任一失败 -> 回退 fixture 且 stale=true
 *   - live 与 fixture 都失败 -> 抛 Error
 *   - 不拼 URL 之外不写业务规则；不做归一化（归一化在 adapter.js）
 *   - deps 可注入：{ fetchImpl, timeoutMs, now }
 *   - 不读取/不发送任何凭据；仅 GET
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PixelStandApi = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DEFAULT_TIMEOUT_MS = 5000;

  // 白名单映射：fixture 文件 <-> 同源代理路径（代理只放行这些前缀，见 tools/serve.mjs）
  var SOURCES = {
    sn15: {
      kind: 'arena',
      files: [
        { key: 'leaderboard', fixture: 'leaderboard.json', apiPath: '/api/sn15/v1/public/leaderboard' },
        { key: 'raceCurrent', fixture: 'races-current.json', apiPath: '/api/sn15/v1/public/races/current' },
        { key: 'suiteCurrent', fixture: 'suites-current.json', apiPath: '/api/sn15/v1/public/suites/current' }
      ],
      statusApiPrefix: '/api/sn15/v1/public/agent-versions/'
    },
    sn118: {
      kind: 'arena',
      files: [{ key: 'raw', fixture: 'sn118-leaderboard.json', apiPath: '/api/sn118/api/v1/public/leaderboard' }],
      statusApiPrefix: null
    }
  };

  var MANIFEST_URL = '/fixtures/manifest.json';

  function toError(e) {
    if (e instanceof Error) return e;
    return new Error(e === null || e === undefined ? 'unknown error' : String(e));
  }

  /**
   * GET JSON（带超时；对挂起的 fetch 也会在 timeoutMs 后 reject）
   * @returns {Promise<any>}
   */
  function fetchJsonWithTimeout(fetchImpl, url, timeoutMs) {
    var limit = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS;
    return new Promise(function (resolve, reject) {
      var settled = false;
      var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        if (controller) {
          try {
            controller.abort();
          } catch (e) {
            /* ignore */
          }
        }
        reject(new Error('timeout after ' + limit + 'ms: ' + url));
      }, limit);

      function finish(err, value) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(toError(err));
        else resolve(value);
      }

      var req;
      try {
        var init = { method: 'GET', headers: { Accept: 'application/json' } };
        if (controller) init.signal = controller.signal;
        req = fetchImpl(url, init);
      } catch (e) {
        finish(e);
        return;
      }

      Promise.resolve(req)
        .then(function (res) {
          if (!res || typeof res !== 'object') {
            throw new Error('invalid response for ' + url);
          }
          if (typeof res.status === 'number' && res.status !== 200) {
            throw new Error('HTTP ' + res.status + ' for ' + url);
          }
          if (res.ok === false) {
            throw new Error('request failed for ' + url);
          }
          if (typeof res.json === 'function') {
            return res.json().then(function (body) {
              return { body: body, status: typeof res.status === 'number' ? res.status : 200 };
            });
          }
          return { body: res, status: 200 };
        })
        .then(
          function (out) {
            finish(null, out.body);
          },
          function (err) {
            finish(err);
          }
        );
    });
  }

  /** 与 capture.mjs 相同的确定性选取规则：is_current_top -> rank 1 -> 第一条 */
  function pickSubjectId(leaderboard) {
    var entries = leaderboard && Array.isArray(leaderboard.entries) ? leaderboard.entries : [];
    var i;
    for (i = 0; i < entries.length; i++) {
      if (entries[i] && entries[i].is_current_top === true && entries[i].agent_version_id) return entries[i].agent_version_id;
    }
    for (i = 0; i < entries.length; i++) {
      if (entries[i] && entries[i].rank === 1 && entries[i].agent_version_id) return entries[i].agent_version_id;
    }
    for (i = 0; i < entries.length; i++) {
      if (entries[i] && entries[i].agent_version_id) return entries[i].agent_version_id;
    }
    return null;
  }

  function readJson(fetchImpl, url, timeoutMs) {
    return fetchJsonWithTimeout(fetchImpl, url, timeoutMs).then(function (body) {
      if (body && typeof body === 'object' && typeof body.__rawText === 'string') {
        // 保留给特殊 stub 的扩展点（默认不走）
        return JSON.parse(body.__rawText);
      }
      return body;
    });
  }

  /** 读 fixture 快照（离线） */
  function loadFixtureSnapshot(source, fetchImpl, timeoutMs) {
    var cfg = SOURCES[source];
    if (!cfg) return Promise.reject(new Error('unknown source: ' + source));
    return readJson(fetchImpl, MANIFEST_URL, timeoutMs).then(function (manifest) {
      var capturedAt = manifest && typeof manifest.captured_at === 'string' ? manifest.captured_at : null;
      var warnings = [];
      if (!manifest || !manifest.files) warnings.push('manifest.files: missing');
      return Promise.all(
        cfg.files.map(function (f) {
          return readJson(fetchImpl, '/fixtures/' + f.fixture, timeoutMs).then(function (body) {
            return { key: f.key, body: body };
          });
        })
      ).then(function (parts) {
        var data = {};
        for (var i = 0; i < parts.length; i++) data[parts[i].key] = parts[i].body;
        if (source === 'sn15') {
          // agent-status.json 是 fixture 的一部分；缺失时不阻塞主数据，由 adapter 记 warning
          return readJson(fetchImpl, '/fixtures/agent-status.json', timeoutMs).then(
            function (status) {
              data.agentStatus = status;
              return finishFixture(source, capturedAt, data, warnings);
            },
            function () {
              data.agentStatus = null;
              warnings.push('fixture agent-status.json: unavailable');
              return finishFixture(source, capturedAt, data, warnings);
            }
          );
        }
        return finishFixture(source, capturedAt, data, warnings);
      });
    });
  }

  function finishFixture(source, capturedAt, data, warnings) {
    if (!capturedAt) warnings.push('manifest.captured_at: missing');
    return {
      source: source,
      kind: 'arena',
      mode: 'fixture',
      stale: false,
      capturedAt: capturedAt,
      data: data,
      warnings: warnings
    };
  }

  /** 经同源只读代理读 live 数据 */
  function loadLiveSnapshot(source, fetchImpl, timeoutMs, now) {
    var cfg = SOURCES[source];
    if (!cfg) return Promise.reject(new Error('unknown source: ' + source));
    var warnings = [];
    var jobs = cfg.files.map(function (f) {
      return readJson(fetchImpl, f.apiPath, timeoutMs).then(function (body) {
        return { key: f.key, body: body };
      });
    });
    return Promise.all(jobs)
      .then(function (parts) {
        var data = {};
        for (var i = 0; i < parts.length; i++) data[parts[i].key] = parts[i].body;
        if (source !== 'sn15' || !cfg.statusApiPrefix) {
          return data;
        }
        var subjectId = pickSubjectId(data.leaderboard);
        if (!subjectId) {
          warnings.push('live: no subject agent_version_id; agent status skipped');
          return data;
        }
        var statusUrl = cfg.statusApiPrefix + encodeURIComponent(subjectId) + '/status';
        return readJson(fetchImpl, statusUrl, timeoutMs).then(
          function (status) {
            data.agentStatus = status;
            return data;
          },
          function (err) {
            // 详情 status 是增强项：失败不拖垮主数据
            data.agentStatus = null;
            warnings.push('live agent-status unavailable: ' + err.message);
            return data;
          }
        );
      })
      .then(function (data) {
        return {
          source: source,
          kind: 'arena',
          mode: 'live',
          stale: false,
          capturedAt: typeof now === 'function' ? now() : null,
          data: data,
          warnings: warnings
        };
      });
  }

  /**
   * 加载一个舞台的数据快照。
   * @param {"sn15"|"sn118"} source
   * @param {"live"|"fixture"} requestedMode
   * @param {{fetchImpl?:Function, timeoutMs?:number, now?:Function}} [deps]
   */
  function loadArenaSnapshot(source, requestedMode, deps) {
    var d = deps && typeof deps === 'object' ? deps : {};
    var fetchImpl = d.fetchImpl || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!fetchImpl) return Promise.reject(new Error('no fetch implementation available'));
    var timeoutMs = typeof d.timeoutMs === 'number' ? d.timeoutMs : DEFAULT_TIMEOUT_MS;
    var now = typeof d.now === 'function' ? d.now : function () { return new Date().toISOString(); };

    if (!SOURCES[source]) return Promise.reject(new Error('unknown source: ' + source));

    if (requestedMode === 'fixture') {
      return loadFixtureSnapshot(source, fetchImpl, timeoutMs);
    }

    // live 优先；失败回退 fixture 并标 stale
    return loadLiveSnapshot(source, fetchImpl, timeoutMs, now).catch(function (liveErr) {
      return loadFixtureSnapshot(source, fetchImpl, timeoutMs).then(
        function (fb) {
          fb.stale = true;
          fb.warnings = fb.warnings.concat(['live failed: ' + liveErr.message + ' → fell back to fixture']);
          return fb;
        },
        function (fxErr) {
          throw new Error('live and fixture both failed: live=' + liveErr.message + '; fixture=' + fxErr.message);
        }
      );
    });
  }

  return {
    loadArenaSnapshot: loadArenaSnapshot,
    fetchJsonWithTimeout: fetchJsonWithTimeout,
    pickSubjectId: pickSubjectId,
    SOURCES: SOURCES,
    MANIFEST_URL: MANIFEST_URL,
    DEFAULT_TIMEOUT_MS: DEFAULT_TIMEOUT_MS
  };
});
