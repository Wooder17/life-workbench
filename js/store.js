/* =========================================================
   我的工作台 · 数据层
   - 所有读写都走这里；视图只调用 store 的 API
   - 数据保存在 localStorage；同时支持 JSON 导出 / 导入
   - 以后换后端（SQLite / 文件）只需要替换这一层
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const U = WB.util;
  const KEY = 'life-workbench-state-v1';
  const FILE_MODE = !!(typeof window !== 'undefined' && window.__WORKBENCH_FILE_MODE__);

  let state = null;
  const listeners = [];
  let storageOK = true;
  let saveTimer = null;
  let saving = false;
  let saveAgain = false;
  let saveWarned = false;
  let saveFailures = 0;
  let retryTimer = null;

  /* ---------- 初始化 / 规范化 ---------- */
  const BLOCK_IDS = ['morning', 'noon', 'evening', 'any'];
  function normBlock(id) {
    if (id === 'am') return 'morning';
    if (id === 'pm') return 'noon';
    return BLOCK_IDS.indexOf(id) >= 0 ? id : 'any';
  }

  function normTask(t) {
    const base = {
      id: U.uid('task'),
      title: '',
      domainId: 'chore',
      categoryId: null,
      stageId: null,
      date: null,
      energy: 3,
      minutes: 30,
      actualMinutes: null,
      block: 'any',
      quadrant: 'q3',
      status: 'todo',
      note: '',
      createdAt: new Date().toISOString(),
      doneAt: null
    };
    const out = Object.assign(base, t || {});
    out.energy = U.clamp(out.energy, 1, 5);
    out.minutes = Math.max(0, Number(out.minutes) || 0);
    if (out.actualMinutes === null || out.actualMinutes === undefined || out.actualMinutes === '') {
      out.actualMinutes = null;
    } else {
      const am = Math.round(Number(out.actualMinutes));
      out.actualMinutes = isFinite(am) ? Math.max(0, Math.min(6000, am)) : null;
    }
    out.block = normBlock(out.block);
    if (['todo', 'doing', 'done', 'hold', 'optional'].indexOf(out.status) < 0) out.status = 'todo';
    if (out.status === 'done' && !out.doneAt) out.doneAt = new Date().toISOString();
    if (out.status !== 'done') out.doneAt = null;
    if (!out.date) out.date = null;
    return out;
  }

  /* 循环任务：every = day / week；times = 每个周期要做几次 */
  function normRoutine(r) {
    const base = {
      id: U.uid('routine'),
      title: '',
      domainId: 'chore',
      stageId: null,
      energy: 2,
      minutes: 10,
      block: 'any',
      quadrant: 'q3',
      every: 'day',
      times: 1,
      note: '',
      active: true,
      createdAt: new Date().toISOString()
    };
    const out = Object.assign(base, r || {});
    out.energy = U.clamp(out.energy, 1, 5);
    out.minutes = Math.max(0, Number(out.minutes) || 0);
    out.block = normBlock(out.block);
    out.every = out.every === 'week' ? 'week' : 'day';
    out.times = Math.max(1, Math.min(30, Math.round(Number(out.times) || 1)));
    if (out.every === 'day') out.times = 1;
    out.active = out.active !== false;
    return out;
  }

  /* 习惯记录：三态字符串 done / pending / missed（保护/失败按周自动判定） */
  function normHabitLogValue(v) {
    if (v === 'done' || v === 'pending' || v === 'missed') return v;
    if (v && typeof v === 'object') {
      if (v.kind === 'done') return 'done';
      if (v.kind === 'external') return 'pending';
      if (v.kind === 'fail') return 'missed';
    }
    return null;
  }

  function normalize(raw) {
    const base = WB.data.blank();
    raw = (raw && typeof raw === 'object') ? raw : {};
    const s = {
      version: 7,
      settings: Object.assign({}, base.settings, raw.settings || {}),
      quotes: (Array.isArray(raw.quotes) && raw.quotes.length)
        ? raw.quotes.map(function (q) { return String(q); }).filter(function (q) { return q.trim(); })
        : base.quotes,
      habits: (Array.isArray(raw.habits) ? raw.habits : base.habits).map(function (h, i) {
        return {
          id: h.id || U.uid('habit'),
          name: String(h.name || ''),
          order: typeof h.order === 'number' ? h.order : i,
          note: String(h.note || '')
        };
      }),
      stages: (Array.isArray(raw.stages) ? raw.stages : []).map(function (st) {
        const out = Object.assign({}, st);
        out.certainty = st && st.certainty === 'planned' ? 'planned'
          : (st && st.certainty === 'possible' ? 'possible' : 'confirmed');
        return out;
      }),
      categories: Array.isArray(raw.categories) ? raw.categories : [],
      reviews: (raw.reviews && typeof raw.reviews === 'object') ? raw.reviews : {},
      timer: Object.assign({
        mode: 'countdown', minutes: 25, taskId: null,
        running: false, startEpoch: null, accumulatedMs: 0
      }, raw.timer || {}),
      focusSessions: Array.isArray(raw.focusSessions) ? raw.focusSessions : [],
      tasks: Array.isArray(raw.tasks) ? raw.tasks.map(normTask) : [],
      routines: Array.isArray(raw.routines) ? raw.routines.map(normRoutine) : [],
      routineLogs: (raw.routineLogs && typeof raw.routineLogs === 'object') ? raw.routineLogs : {},
      habitLogs: (raw.habitLogs && typeof raw.habitLogs === 'object') ? raw.habitLogs : {},
      meta: Object.assign({ createdAt: new Date().toISOString() }, raw.meta || {})
    };
    if (!Array.isArray(s.settings.domains) || !s.settings.domains.length) s.settings.domains = base.settings.domains;
    if (s.settings.theme !== 'dark') s.settings.theme = 'light';
    s.settings.timezone = (typeof s.settings.timezone === 'string' && s.settings.timezone) ? s.settings.timezone : 'auto';
    if (typeof s.settings.pinnedQuote !== 'number') s.settings.pinnedQuote = 0;
    if (s.settings.pinnedQuote >= s.quotes.length) s.settings.pinnedQuote = 0;
    if (s.settings.pinnedQuote < -1) s.settings.pinnedQuote = 0;
    s.settings.pet = Object.assign({ show: true, x: null, y: null, locked: false, customText: '', lines: {} }, s.settings.pet || {});
    s.settings.pet.customText = typeof s.settings.pet.customText === 'string'
      ? s.settings.pet.customText.slice(0, 2000)
      : '';
    if (!s.settings.pet.lines || typeof s.settings.pet.lines !== 'object' || Array.isArray(s.settings.pet.lines)) {
      s.settings.pet.lines = {};
    }
    s.settings.weekBudgetHours = Number(s.settings.weekBudgetHours) || 40;
    s.settings.focusHoursPerDay = Number(s.settings.focusHoursPerDay) || 3.5;
    /* 计时器字段清洗 */
    s.timer.mode = s.timer.mode === 'countup' ? 'countup' : 'countdown';
    s.timer.minutes = Math.max(1, Math.min(600, Number(s.timer.minutes) || 25));
    s.timer.taskId = s.timer.taskId || null;
    s.timer.accumulatedMs = Math.max(0, Number(s.timer.accumulatedMs) || 0);
    s.timer.running = !!s.timer.running && !!Number(s.timer.startEpoch);
    s.timer.startEpoch = s.timer.running ? Number(s.timer.startEpoch) : null;
    s.focusSessions = s.focusSessions.filter(function (x) { return x && typeof x === 'object'; });
    /* 从 v1 升级：补上循环任务骨架（德语每日主线 / 每周任务），不补历史打卡 */
    if (Number(raw.version || 1) < 2 && !Array.isArray(raw.routines)) {
      s.routines = WB.data.seed().routines;
    }
    /* 从旧版升级：领域配色换成低饱和版（只改内置领域） */
    if (Number(raw.version || 1) < 3) {
      const defs = WB.data.DOMAINS;
      s.settings.domains = s.settings.domains.map(function (d) {
        const def = defs.find(function (x) { return x.id === d.id; });
        return def ? Object.assign({}, d, { color: def.color, soft: def.soft }) : d;
      });
    }
    /* 从 v3 升级：补上默认子分类骨架（学业科目、德语技能等） */
    if (Number(raw.version || 1) < 4 && !Array.isArray(raw.categories)) {
      s.categories = WB.data.seed().categories;
    }
    /* 习惯记录统一成三态字符串（兼容旧版 {kind, fails}） */
    Object.keys(s.habitLogs).forEach(function (date) {
      const rec = s.habitLogs[date];
      Object.keys(rec).forEach(function (hid) {
        const v = normHabitLogValue(rec[hid]);
        if (v) rec[hid] = v;
        else delete rec[hid];
      });
      if (!Object.keys(rec).length) delete s.habitLogs[date];
    });
    return s;
  }

  /* 清理悬空引用：任务指向不存在的领域 / 阶段 */
  function ensureRefs() {
    if (!state) return;
    const domainIds = state.settings.domains.map(function (d) { return d.id; });
    const stageIds = state.stages.map(function (s) { return s.id; });
    const habitIds = state.habits.map(function (h) { return h.id; });
    const routineIds = state.routines.map(function (r) { return r.id; });
    state.categories = state.categories.filter(function (c) { return domainIds.indexOf(c.lineId) >= 0; });
    const catMap = {};
    state.categories.forEach(function (c) { catMap[c.id] = c; });
    state.tasks.forEach(function (t) {
      if (domainIds.indexOf(t.domainId) < 0) t.domainId = domainIds[domainIds.length - 1];
      if (t.stageId && stageIds.indexOf(t.stageId) < 0) t.stageId = null;
      if (t.categoryId) {
        const c = catMap[t.categoryId];
        if (!c || c.lineId !== t.domainId) t.categoryId = null;
      }
    });
    state.routines.forEach(function (r) {
      if (domainIds.indexOf(r.domainId) < 0) r.domainId = domainIds[domainIds.length - 1];
    });
    if (state.timer && state.timer.taskId) {
      const exists = state.tasks.some(function (t) { return t.id === state.timer.taskId; });
      if (!exists) state.timer.taskId = null;
    }
    Object.keys(state.habitLogs).forEach(function (date) {
      const rec = state.habitLogs[date];
      Object.keys(rec).forEach(function (hid) {
        if (habitIds.indexOf(hid) < 0) delete rec[hid];
      });
      if (!Object.keys(rec).length) delete state.habitLogs[date];
    });
    Object.keys(state.routineLogs).forEach(function (key) {
      const rec = state.routineLogs[key];
      Object.keys(rec).forEach(function (rid) {
        if (routineIds.indexOf(rid) < 0) delete rec[rid];
      });
      if (!Object.keys(rec).length) delete state.routineLogs[key];
    });
  }

  function applyTimeZone() {
    U.setTimeZone(state && state.settings ? state.settings.timezone : 'auto');
  }

  function init() {
    let raw = null;
    try {
      if (typeof localStorage !== 'undefined') raw = localStorage.getItem(KEY);
      else storageOK = false;
    } catch (e) {
      storageOK = false;
    }
    if (raw) {
      try {
        state = normalize(JSON.parse(raw));
      } catch (e) {
        state = WB.data.seed();
      }
    } else {
      state = WB.data.seed();
    }
    ensureRefs();
    applyTimeZone();
    if (storageOK) save();
    return state;
  }

  /* ---------- 持久化 ---------- */
  function queueRemoteSave() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(flushRemote, 200);
  }
  function flushRemote() {
    saveTimer = null;
    if (saving) { saveAgain = true; return; }
    saving = true;
    fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state)
    }).then(function (r) {
      storageOK = r.ok;
    }).catch(function () {
      storageOK = false;
    }).finally(function () {
      saving = false;
      if (storageOK) {
        saveFailures = 0;
        saveWarned = false;
        if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      } else {
        saveFailures += 1;
        // 服务可能只是暂时断开（比如电脑睡眠后进程被结束）：自动退避重试
        if (!retryTimer) {
          const delay = Math.min(30000, 3000 * saveFailures);
          retryTimer = setTimeout(function () { retryTimer = null; flushRemote(); }, delay);
        }
        if (saveFailures >= 2 && !saveWarned) {
          saveWarned = true;
          try {
            if (WB.ui && WB.ui.toast) {
              WB.ui.toast('保存失败：本地服务断开了，正在自动重试。如果 1 分钟还没恢复，再双击桌面图标启动服务（先别关这个窗口）');
            }
          } catch (e) { /* ignore */ }
        }
      }
      if (WB.app && WB.app.onStorageChange) {
        try { WB.app.onStorageChange(); } catch (e) { /* ignore */ }
      }
      if (saveAgain) { saveAgain = false; flushRemote(); }
    });
  }

  function retrySave() {
    if (!FILE_MODE) return;
    saveWarned = false;
    flushRemote();
  }

  /* 页面关闭 / 切走时尽量把未写盘的数据送出去 */
  function flushNow() {
    if (!FILE_MODE || !state) return;
    try {
      const data = JSON.stringify(state);
      if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
        const blob = new Blob([data], { type: 'application/json' });
        navigator.sendBeacon('/api/state', blob);
      } else {
        fetch('/api/state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: data,
          keepalive: true
        }).catch(function () { /* ignore */ });
      }
    } catch (e) { /* ignore */ }
  }

  function save() {
    if (!state) return;
    state.meta.lastSavedAt = new Date().toISOString();
    if (FILE_MODE) {
      queueRemoteSave();
      return;
    }
    try {
      if (typeof localStorage === 'undefined') throw new Error('no localStorage');
      localStorage.setItem(KEY, JSON.stringify(state));
      storageOK = true;
    } catch (e) {
      storageOK = false;
    }
  }

  /* 桌面版（本地文件）启动：从服务读取 state，没有就初始化并写入 */
  function initFile() {
    return fetch('/api/state', { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('no-state');
      return r.json();
    }).then(function (raw) {
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) throw new Error('bad-state');
      state = normalize(raw);
      ensureRefs();
      applyTimeZone();
      storageOK = true;
      return state;
    }).catch(function () {
      state = WB.data.seed();
      ensureRefs();
      applyTimeZone();
      save();
      return state;
    });
  }
  function notify() {
    listeners.forEach(function (fn) {
      try { fn(state); } catch (e) { if (typeof console !== 'undefined') console.error(e); }
    });
  }
  function commit() {
    applyTimeZone();
    save();
    notify();
  }
  function subscribe(fn) { listeners.push(fn); return function () { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; }
  function get() { return state; }
  function storageOK_() { return storageOK; }
  function savedAt() { return state && state.meta ? state.meta.lastSavedAt : null; }
  function storageInfo() {
    let bytes = 0;
    try { bytes = JSON.stringify(state).length; } catch (e) { bytes = 0; }
    if (FILE_MODE) {
      return {
        mode: 'file',
        bytes: bytes,
        path: (typeof window !== 'undefined' && window.__WORKBENCH_FILE_PATH__) || 'data/workbench.json'
      };
    }
    return { mode: storageOK ? 'localStorage' : 'memory', bytes: bytes };
  }

  /* ---------- 查询 ---------- */
  function taskById(id) { return state.tasks.find(function (t) { return t.id === id; }) || null; }
  function domainById(id) {
    return state.settings.domains.find(function (d) { return d.id === id; })
      || state.settings.domains[state.settings.domains.length - 1];
  }
  function stageById(id) { return state.stages.find(function (s) { return s.id === id; }) || null; }
  function habitById(id) { return state.habits.find(function (h) { return h.id === id; }) || null; }
  function blockOrder(id) {
    const i = WB.data.BLOCKS.findIndex(function (b) { return b.id === id; });
    return i < 0 ? 99 : i;
  }
  function sortTasks(a, b) {
    const da = a.status === 'done' ? 1 : 0;
    const db = b.status === 'done' ? 1 : 0;
    if (da !== db) return da - db;
    const bo = blockOrder(a.block) - blockOrder(b.block);
    if (bo) return bo;
    if (b.energy !== a.energy) return b.energy - a.energy;
    return String(a.createdAt).localeCompare(String(b.createdAt));
  }
  function tasksOn(date) {
    return state.tasks.filter(function (t) { return t.date === date; }).sort(sortTasks);
  }
  function backlog() {
    return state.tasks
      .filter(function (t) { return !t.date && t.status !== 'done'; })
      .sort(function (a, b) { return b.energy - a.energy || String(a.createdAt).localeCompare(String(b.createdAt)); });
  }
  function daySummary(date) {
    const list = tasksOn(date);
    const done = list.filter(function (t) { return t.status === 'done'; });
    return {
      date: date,
      tasks: list,
      total: list.length,
      done: done.length,
      plannedMinutes: U.sum(list, function (t) { return t.minutes; }),
      doneMinutes: U.sum(done, function (t) { return t.minutes; }),
      actualMinutes: U.sum(done, function (t) { return t.actualMinutes || 0; }),
      actualCount: done.filter(function (t) { return t.actualMinutes !== null && t.actualMinutes !== undefined; }).length,
      energyPlanned: U.sum(list, function (t) { return t.energy; }),
      energyDone: U.sum(done, function (t) { return t.energy; })
    };
  }
  function statsRange(startISO, endISO) {
    const list = state.tasks.filter(function (t) { return t.date && t.date >= startISO && t.date <= endISO; });
    const done = list.filter(function (t) { return t.status === 'done'; });
    const byDay = {};
    list.forEach(function (t) {
      const d = byDay[t.date] || (byDay[t.date] = { total: 0, done: 0, plannedMinutes: 0, doneMinutes: 0 });
      d.total += 1;
      d.plannedMinutes += t.minutes;
      if (t.status === 'done') { d.done += 1; d.doneMinutes += t.minutes; }
    });
    const byDomain = {};
    done.forEach(function (t) { byDomain[t.domainId] = (byDomain[t.domainId] || 0) + t.minutes; });
    return {
      start: startISO,
      end: endISO,
      total: list.length,
      done: done.length,
      rate: list.length ? done.length / list.length : 0,
      plannedMinutes: U.sum(list, function (t) { return t.minutes; }),
      doneMinutes: U.sum(done, function (t) { return t.minutes; }),
      actualMinutes: U.sum(done, function (t) { return t.actualMinutes || 0; }),
      actualCount: done.filter(function (t) { return t.actualMinutes !== null && t.actualMinutes !== undefined; }).length,
      estimatedForActual: U.sum(done.filter(function (t) {
        return t.actualMinutes !== null && t.actualMinutes !== undefined;
      }), function (t) { return t.minutes; }),
      avgEnergy: done.length ? U.sum(done, function (t) { return t.energy; }) / done.length : 0,
      byDay: byDay,
      byDomain: byDomain
    };
  }
  /* ---------- 阶段 ↔ 任务 ---------- */
  function tasksForStage(stageId) {
    return state.tasks.filter(function (t) { return t.stageId === stageId; }).sort(sortTasks);
  }
  function stageStats(stageId) {
    const list = tasksForStage(stageId);
    const done = list.filter(function (t) { return t.status === 'done'; });
    return {
      total: list.length,
      done: done.length,
      minutes: U.sum(list, function (t) { return t.minutes; }),
      doneMinutes: U.sum(done, function (t) { return t.minutes; })
    };
  }

  /* ---------- 每周审计（含本周计划） ---------- */
  function getReview(weekStart) {
    const r = state.reviews[weekStart] || {};
    return {
      plan: String(r.plan || ''),
      good: String(r.good || ''),
      stuck: String(r.stuck || ''),
      next: String(r.next || ''),
      rating: Number(r.rating) || 0,
      updatedAt: r.updatedAt || null
    };
  }
  function setReview(weekStart, patch) {
    const next = Object.assign({}, getReview(weekStart), patch || {}, {
      updatedAt: new Date().toISOString()
    });
    state.reviews[weekStart] = next;
    commit();
    return next;
  }

  /* ---------- 学习计时（番茄钟） ---------- */
  function timerDefault() {
    return {
      mode: 'countdown', minutes: 25, taskId: null,
      running: false, startEpoch: null, accumulatedMs: 0
    };
  }
  function getTimer() {
    const t = Object.assign(timerDefault(), state.timer || {});
    return {
      mode: t.mode === 'countup' ? 'countup' : 'countdown',
      minutes: Math.max(1, Math.min(600, Number(t.minutes) || 25)),
      taskId: t.taskId || null,
      running: !!t.running && !!Number(t.startEpoch),
      startEpoch: Number(t.startEpoch) || null,
      accumulatedMs: Math.max(0, Number(t.accumulatedMs) || 0)
    };
  }
  function timerElapsedMs() {
    const t = getTimer();
    if (t.running && t.startEpoch) {
      return t.accumulatedMs + Math.max(0, Date.now() - t.startEpoch);
    }
    return t.accumulatedMs;
  }
  function timerSnapshot() {
    const t = getTimer();
    const elapsedMs = timerElapsedMs();
    const limitMs = t.minutes * 60000;
    const countdown = t.mode === 'countdown';
    const remainMs = countdown ? Math.max(0, limitMs - elapsedMs) : 0;
    const displayMs = countdown ? remainMs : elapsedMs;
    return {
      mode: t.mode,
      minutes: t.minutes,
      taskId: t.taskId,
      running: t.running,
      elapsedMs: elapsedMs,
      remainMs: remainMs,
      done: countdown && elapsedMs > 0 && remainMs <= 0,
      displaySec: Math.ceil(displayMs / 1000)
    };
  }
  function configureTimer(patch) {
    const cur = getTimer();
    const next = Object.assign({}, cur, patch || {});
    next.mode = next.mode === 'countup' ? 'countup' : 'countdown';
    next.minutes = Math.max(1, Math.min(600, Number(next.minutes) || 25));
    next.taskId = next.taskId || null;
    next.running = false;
    next.startEpoch = null;
    next.accumulatedMs = 0;
    state.timer = next;
    commit();
    return next;
  }
  function startTimer(opts) {
    opts = opts || {};
    const cur = getTimer();
    const resets = opts.reset === true || opts.mode !== undefined || opts.minutes !== undefined || opts.taskId !== undefined;
    const next = Object.assign({}, cur);
    if (opts.mode !== undefined) next.mode = opts.mode === 'countup' ? 'countup' : 'countdown';
    if (opts.minutes !== undefined) next.minutes = Math.max(1, Math.min(600, Math.round(Number(opts.minutes)) || 25));
    if (opts.taskId !== undefined) next.taskId = opts.taskId || null;
    if (resets) next.accumulatedMs = 0;
    next.running = true;
    next.startEpoch = Date.now();
    state.timer = next;
    if (next.taskId) {
      const task = taskById(next.taskId);
      if (task && task.status !== 'done') task.status = 'doing';
    }
    commit();
    return next;
  }
  function pauseTimer() {
    const cur = getTimer();
    if (!cur.running) return cur;
    state.timer = Object.assign({}, cur, {
      running: false,
      startEpoch: null,
      accumulatedMs: timerElapsedMs()
    });
    commit();
    return state.timer;
  }
  function resetTimer() {
    const cur = getTimer();
    state.timer = Object.assign({}, cur, { running: false, startEpoch: null, accumulatedMs: 0 });
    commit();
    return state.timer;
  }
  function pushFocusSession(minutes, taskId, mode, startedAt) {
    const session = {
      id: U.uid('focus'),
      date: U.todayISO(),
      minutes: Math.max(1, Math.round(minutes)),
      taskId: taskId || null,
      mode: mode,
      startedAt: startedAt || null,
      endedAt: new Date().toISOString()
    };
    state.focusSessions.push(session);
    // 防止数据文件无限膨胀：只保留最近 4000 段
    if (state.focusSessions.length > 4000) {
      state.focusSessions = state.focusSessions.slice(-4000);
    }
    return session;
  }
  function stopTimer() {
    const cur = getTimer();
    const elapsed = timerElapsedMs();
    const minutes = elapsed / 60000;
    let recorded = false;
    if (minutes >= 1) {
      pushFocusSession(minutes, cur.taskId, cur.mode,
        cur.running ? new Date(cur.startEpoch).toISOString() : null);
      recorded = true;
    }
    resetTimer();
    return { recorded: recorded, minutes: Math.round(minutes) };
  }
  function completeTimer() {
    const cur = getTimer();
    const minutes = cur.mode === 'countdown'
      ? cur.minutes
      : Math.max(1, Math.round(timerElapsedMs() / 60000));
    pushFocusSession(minutes, cur.taskId, cur.mode,
      cur.running ? new Date(cur.startEpoch).toISOString() : null);
    resetTimer();
    return { minutes: minutes, taskId: cur.taskId };
  }
  function focusSessionsOn(date) {
    return state.focusSessions
      .filter(function (s) { return s.date === date; })
      .sort(function (a, b) { return String(b.endedAt).localeCompare(String(a.endedAt)); });
  }
  function focusMinutesOn(date) {
    return U.sum(focusSessionsOn(date), function (s) { return s.minutes; });
  }
  function focusSessionsInRange(start, end) {
    return state.focusSessions
      .filter(function (s) { return s.date >= start && s.date <= end; })
      .sort(function (a, b) { return String(b.endedAt).localeCompare(String(a.endedAt)); });
  }
  function focusMinutesInRange(start, end) {
    return U.sum(focusSessionsInRange(start, end), function (s) { return s.minutes; });
  }
  function focusMinutesForTask(taskId) {
    if (!taskId) return 0;
    return U.sum((state.focusSessions || []).filter(function (s) { return s.taskId === taskId; }), function (s) {
      return s.minutes;
    });
  }

  /* ---------- 习惯：三态 + 每周前 5 次「没有完成」自动算保护 ---------- */
  const HABIT_VALUES = ['done', 'pending', 'missed'];
  function habitState(date, habitId) {
    const rec = state.habitLogs[date];
    const v = rec && rec[habitId];
    return HABIT_VALUES.indexOf(v) >= 0 ? v : null;
  }
  function habitMissesInWeek(dateISO, habitId) {
    const start = U.weekStartISO(dateISO);
    const out = [];
    for (let i = 0; i < 7; i++) {
      const d = U.addDays(start, i);
      if (habitState(d, habitId) === 'missed') out.push(d);
    }
    return out;
  }
  function habitDisplay(dateISO, habitId) {
    const v = habitState(dateISO, habitId);
    if (!v) return { kind: 'empty', value: null, label: '未记录', protectIndex: 0 };
    if (v === 'done') return { kind: 'done', value: v, label: '完成', protectIndex: 0 };
    if (v === 'pending') return { kind: 'pending', value: v, label: '尚未完成', protectIndex: 0 };
    const misses = habitMissesInWeek(dateISO, habitId);
    const idx = misses.indexOf(dateISO) + 1;
    if (idx >= 1 && idx <= 5) return { kind: 'protected', value: v, label: '保护 ' + idx + '/5', protectIndex: idx };
    return { kind: 'failed', value: v, label: '失败', protectIndex: idx };
  }
  function habitWeekSummary(dateISO, habitId) {
    const start = U.weekStartISO(dateISO);
    let done = 0;
    let pending = 0;
    let missed = 0;
    for (let i = 0; i < 7; i++) {
      const v = habitState(U.addDays(start, i), habitId);
      if (v === 'done') done += 1;
      else if (v === 'pending') pending += 1;
      else if (v === 'missed') missed += 1;
    }
    return {
      done: done,
      pending: pending,
      missed: missed,
      protected: Math.min(5, missed),
      failed: Math.max(0, missed - 5)
    };
  }
  function habitLabel(v) {
    if (!v) return '';
    if (typeof v === 'string') {
      if (v === 'done') return '完成';
      if (v === 'pending') return '尚未完成';
      if (v === 'missed') return '没有完成';
      return '';
    }
    if (v.kind === 'done') return '完成';
    if (v.kind === 'external') return '尚未完成';
    return v.fails > 5 ? '失败' : ('保护 ' + v.fails + '/5');
  }
  function habitStats(startISO, endISO) {
    const dates = [];
    let cur = startISO;
    let guard = 0;
    while (cur <= endISO && guard++ < 2000) { dates.push(cur); cur = U.addDays(cur, 1); }
    const perHabit = {};
    state.habits.forEach(function (h) {
      perHabit[h.id] = { done: 0, pending: 0, protected: 0, failed: 0, recorded: 0 };
    });
    dates.forEach(function (d) {
      state.habits.forEach(function (h) {
        const disp = habitDisplay(d, h.id);
        if (disp.kind === 'empty') return;
        const p = perHabit[h.id];
        p.recorded += 1;
        if (disp.kind === 'done') p.done += 1;
        else if (disp.kind === 'pending') p.pending += 1;
        else if (disp.kind === 'protected') p.protected += 1;
        else if (disp.kind === 'failed') p.failed += 1;
      });
    });
    return perHabit;
  }

  /* ---------- 任务写操作 ---------- */
  function addTask(patch) {
    const t = normTask(Object.assign({}, patch));
    t.title = String(t.title || '').trim();
    if (!t.title) return null;
    state.tasks.push(t);
    commit();
    return t;
  }
  function updateTask(id, patch) {
    const t = taskById(id);
    if (!t) return null;
    const wasDone = t.status === 'done';
    Object.assign(t, patch);
    if (patch && patch.title !== undefined) t.title = String(t.title || '').trim();
    if (patch && patch.status !== undefined) {
      if (t.status === 'done' && !wasDone) {
        t.doneAt = new Date().toISOString();
        if (t.actualMinutes === null || t.actualMinutes === undefined) {
          const tracked = focusMinutesForTask(t.id);
          if (tracked >= 1) t.actualMinutes = tracked;
        }
      }
      if (t.status !== 'done') t.doneAt = null;
    }
    if (patch && patch.minutes !== undefined) t.minutes = Math.max(0, Number(t.minutes) || 0);
  if (patch && patch.actualMinutes !== undefined) {
    if (patch.actualMinutes === null || patch.actualMinutes === '') {
      t.actualMinutes = null;
    } else {
      const am = Math.round(Number(patch.actualMinutes));
      t.actualMinutes = isFinite(am) ? Math.max(0, Math.min(6000, am)) : null;
    }
  }
    if (patch && patch.energy !== undefined) t.energy = U.clamp(t.energy, 1, 5);
    if (patch && (patch.domainId !== undefined || patch.categoryId !== undefined)) {
      if (t.categoryId) {
        const c = categoryById(t.categoryId);
        if (!c || c.lineId !== t.domainId) t.categoryId = null;
      }
    }
    commit();
    return t;
  }
  function removeTask(id) {
    const i = state.tasks.findIndex(function (t) { return t.id === id; });
    if (i < 0) return false;
    state.tasks.splice(i, 1);
    commit();
    return true;
  }
  function toggleDone(id) {
    const t = taskById(id);
    if (!t) return null;
    const done = t.status === 'done';
    t.status = done ? 'todo' : 'done';
    t.doneAt = done ? null : new Date().toISOString();
    if (!done && (t.actualMinutes === null || t.actualMinutes === undefined)) {
      const tracked = focusMinutesForTask(t.id);
      if (tracked >= 1) t.actualMinutes = tracked;
    }
    commit();
    return t;
  }
  function scheduleTask(id, dateISO) { return updateTask(id, { date: dateISO || null }); }
  function unscheduleTask(id) { return updateTask(id, { date: null }); }

  /* ---------- 习惯写操作 ---------- */
  function setHabit(date, habitId, value) {
    if (!state.habitLogs[date]) state.habitLogs[date] = {};
    const rec = state.habitLogs[date];
    if (!value) {
      delete rec[habitId];
    } else if (HABIT_VALUES.indexOf(value) >= 0) {
      rec[habitId] = value;
    } else {
      return;
    }
    if (!Object.keys(rec).length) delete state.habitLogs[date];
    commit();
  }

  /* ---------- 循环任务（每日主线 / 每周任务） ---------- */
  function routineById(id) { return state.routines.find(function (r) { return r.id === id; }) || null; }
  function routinesAll() { return state.routines.filter(function (r) { return r.active !== false; }); }
  function routineTarget(r) { return Math.max(1, Number(r.times) || 1); }
  function routinePeriodKey(r, dateISO) {
    return r.every === 'week' ? 'W' + U.weekStartISO(dateISO) : dateISO;
  }
  function routineCount(id, dateISO) {
    const r = routineById(id);
    if (!r) return 0;
    const rec = state.routineLogs[routinePeriodKey(r, dateISO)];
    return (rec && rec[id]) || 0;
  }
  function setRoutineCount(id, dateISO, count) {
    const r = routineById(id);
    if (!r) return 0;
    const key = routinePeriodKey(r, dateISO);
    let rec = state.routineLogs[key];
    if (!rec) rec = state.routineLogs[key] = {};
    const n = U.clamp(Math.round(Number(count) || 0), 0, 99);
    if (n === 0) {
      delete rec[id];
      if (!Object.keys(rec).length) delete state.routineLogs[key];
    } else {
      rec[id] = n;
    }
    commit();
    return n;
  }
  function bumpRoutine(id, dateISO) {
    const r = routineById(id);
    if (!r) return 0;
    const cur = routineCount(id, dateISO);
    const target = routineTarget(r);
    if (cur >= target) return cur;
    return setRoutineCount(id, dateISO, cur + 1);
  }
  function dailyRoutineWeekCount(id, dateISO) {
    const start = U.weekStartISO(dateISO);
    let n = 0;
    for (let i = 0; i < 7; i++) {
      if (routineCount(id, U.addDays(start, i)) > 0) n += 1;
    }
    return n;
  }
  function addRoutine(patch) {
    const r = normRoutine(patch || {});
    r.title = String(r.title || '').trim();
    if (!r.title) return null;
    state.routines.push(r);
    commit();
    return r;
  }
  function updateRoutine(id, patch) {
    const r = routineById(id);
    if (!r) return null;
    Object.assign(r, patch || {});
    if (patch && patch.title !== undefined) r.title = String(r.title || '').trim() || r.title;
    r.energy = U.clamp(r.energy, 1, 5);
    r.minutes = Math.max(0, Number(r.minutes) || 0);
    r.every = r.every === 'week' ? 'week' : 'day';
    r.times = Math.max(1, Math.min(30, Math.round(Number(r.times) || 1)));
    if (r.every === 'day') r.times = 1;
    commit();
    return r;
  }
  function removeRoutine(id) {
    const i = state.routines.findIndex(function (r) { return r.id === id; });
    if (i < 0) return false;
    state.routines.splice(i, 1);
    Object.keys(state.routineLogs).forEach(function (key) {
      delete state.routineLogs[key][id];
      if (!Object.keys(state.routineLogs[key]).length) delete state.routineLogs[key];
    });
    commit();
    return true;
  }

  /* ---------- 习惯 / 阶段 / 领域 / 设置 ---------- */
  function addHabit(name) {
    name = String(name || '').trim();
    if (!name) return null;
    const h = { id: U.uid('habit'), name: name, order: state.habits.length, note: '' };
    state.habits.push(h);
    commit();
    return h;
  }
  function updateHabit(id, patch) {
    const h = habitById(id);
    if (!h) return null;
    Object.assign(h, patch);
    commit();
    return h;
  }
  function removeHabit(id) {
    const i = state.habits.findIndex(function (h) { return h.id === id; });
    if (i < 0) return false;
    state.habits.splice(i, 1);
    Object.keys(state.habitLogs).forEach(function (date) {
      delete state.habitLogs[date][id];
      if (!Object.keys(state.habitLogs[date]).length) delete state.habitLogs[date];
    });
    commit();
    return true;
  }

  function addStage(patch) {
    const st = Object.assign({
      id: U.uid('stage'), domainId: state.settings.domains[0].id,
      title: '', start: U.monthKey(U.todayISO()), end: U.monthKey(U.todayISO()),
      goal: '', output: '', notDo: '', certainty: 'confirmed'
    }, patch || {});
    st.title = String(st.title || '').trim();
    st.certainty = st.certainty === 'planned' ? 'planned' : (st.certainty === 'possible' ? 'possible' : 'confirmed');
    if (!st.title) return null;
    state.stages.push(st);
    commit();
    return st;
  }
  function updateStage(id, patch) {
    const st = stageById(id);
    if (!st) return null;
    Object.assign(st, patch);
    if (patch && patch.title !== undefined) st.title = String(st.title || '').trim();
    if (patch && patch.certainty !== undefined) {
      st.certainty = patch.certainty === 'planned' ? 'planned' : (patch.certainty === 'possible' ? 'possible' : 'confirmed');
    }
    commit();
    return st;
  }
  function removeStage(id) {
    const i = state.stages.findIndex(function (s) { return s.id === id; });
    if (i < 0) return false;
    state.stages.splice(i, 1);
    state.tasks.forEach(function (t) { if (t.stageId === id) t.stageId = null; });
    commit();
    return true;
  }

  function addDomain(name, color) {
    name = String(name || '').trim();
    if (!name) return null;
    const d = {
      id: U.uid('domain'),
      name: name,
      color: color || '#6b7484',
      soft: hexSoft(color || '#6b7484')
    };
    state.settings.domains.push(d);
    commit();
    return d;
  }
  function updateDomain(id, patch) {
    const d = state.settings.domains.find(function (x) { return x.id === id; });
    if (!d) return null;
    Object.assign(d, patch);
    if (patch && patch.name !== undefined) d.name = String(d.name || '').trim() || d.name;
    if (patch && patch.color) d.soft = hexSoft(patch.color);
    commit();
    return d;
  }
  function domainUsage(id) {
    return state.tasks.filter(function (t) { return t.domainId === id; }).length;
  }
  /* 删除一条主线：任务移到另一条主线，阶段 / 子分类一起清掉 */
  function deleteLine(id) {
    const idx = state.settings.domains.findIndex(function (d) { return d.id === id; });
    if (idx < 0) return { ok: false, reason: 'not-found' };
    if (state.settings.domains.length <= 1) return { ok: false, reason: 'last' };
    const fallback = state.settings.domains.filter(function (d) { return d.id !== id; })[0];
    let moved = 0;
    state.tasks.forEach(function (t) {
      if (t.domainId === id) {
        t.domainId = fallback.id;
        t.categoryId = null;
        moved += 1;
      }
    });
    state.routines.forEach(function (r) {
      if (r.domainId === id) r.domainId = fallback.id;
    });
    state.stages = state.stages.filter(function (st) { return st.domainId !== id; });
    state.categories = state.categories.filter(function (c) { return c.lineId !== id; });
    // 被删主线的阶段已不存在，清理任务上残留的 stageId
    const stageIds = state.stages.map(function (st) { return st.id; });
    state.tasks.forEach(function (t) {
      if (t.stageId && stageIds.indexOf(t.stageId) < 0) t.stageId = null;
    });
    state.settings.domains.splice(idx, 1);
    commit();
    return { ok: true, moved: moved, fallback: fallback.name };
  }
  function removeDomain(id) {
    const i = state.settings.domains.findIndex(function (d) { return d.id === id; });
    if (i < 0) return { ok: false, reason: 'not-found' };
    if (state.settings.domains.length <= 1) return { ok: false, reason: 'last' };
    if (domainUsage(id) > 0) return { ok: false, reason: 'used', count: domainUsage(id) };
    state.settings.domains.splice(i, 1);
    commit();
    return { ok: true };
  }
  function hexSoft(hex) {
    const h = String(hex).replace('#', '');
    if (h.length !== 6) return '#eef0f4';
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const mix = function (c) { return Math.round(c + (255 - c) * 0.88); };
    return 'rgb(' + mix(r) + ',' + mix(g) + ',' + mix(b) + ')';
  }

  /* ---------- 子分类（主线下面的一层，例如学业里的科目） ---------- */
  function categoryById(id) {
    return state.categories.find(function (c) { return c.id === id; }) || null;
  }
  function categoriesForLine(lineId) {
    return state.categories
      .filter(function (c) { return c.lineId === lineId; })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
  }
  function addCategory(lineId, name) {
    name = String(name || '').trim();
    if (!name) return null;
    const list = categoriesForLine(lineId);
    const order = list.length ? Math.max.apply(null, list.map(function (c) { return c.order || 0; })) + 1 : 0;
    const cat = { id: U.uid('cat'), lineId: lineId, name: name, order: order };
    state.categories.push(cat);
    commit();
    return cat;
  }
  function updateCategory(id, patch) {
    const cat = categoryById(id);
    if (!cat) return null;
    Object.assign(cat, patch || {});
    if (patch && patch.name !== undefined) cat.name = String(cat.name || '').trim() || cat.name;
    commit();
    return cat;
  }
  function removeCategory(id) {
    const i = state.categories.findIndex(function (c) { return c.id === id; });
    if (i < 0) return false;
    state.categories.splice(i, 1);
    state.tasks.forEach(function (t) { if (t.categoryId === id) t.categoryId = null; });
    commit();
    return true;
  }

  function updateSettings(patch) {
    Object.assign(state.settings, patch || {});
    state.settings.weekBudgetHours = Number(state.settings.weekBudgetHours) || 40;
    state.settings.focusHoursPerDay = Number(state.settings.focusHoursPerDay) || 3.5;
    commit();
    return state.settings;
  }
  function setQuotes(list) {
    const arr = (list || []).map(function (q) { return String(q).trim(); }).filter(Boolean);
    if (!arr.length) return false;
    state.quotes = arr;
    if (state.settings.pinnedQuote >= arr.length) state.settings.pinnedQuote = arr.length - 1;
    commit();
    return true;
  }

  /* ---------- 导入 / 导出 / 重置 ---------- */
  function exportJSON() { return JSON.stringify(state, null, 2); }
  function importJSON(text) {
    let raw;
    try { raw = JSON.parse(text); } catch (e) { return { ok: false, error: '不是合法的 JSON 文件' }; }
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) {
      return { ok: false, error: '文件结构不对：缺少 tasks 数组' };
    }
    state = normalize(raw);
    ensureRefs();
    commit();
    return { ok: true };
  }
  function clearData() {
    state = WB.data.blank();
    applyTimeZone();
    save();
    notify();
  }
  function resetDemo() {
    state = WB.data.seed();
    applyTimeZone();
    save();
    notify();
  }

  WB.store = {
    init: init,
    initFile: initFile,
    flushNow: flushNow,
    retrySave: retrySave,
    isFileMode: function () { return FILE_MODE; },
    get: get,
    subscribe: subscribe,
    storageOK: storageOK_,
    savedAt: savedAt,
    storageInfo: storageInfo,
    domainById: domainById,
    stageById: stageById,
    habitById: habitById,
    taskById: taskById,
    tasksOn: tasksOn,
    backlog: backlog,
    daySummary: daySummary,
    statsRange: statsRange,
    tasksForStage: tasksForStage,
    stageStats: stageStats,
    getReview: getReview,
    setReview: setReview,
    getTimer: getTimer,
    timerSnapshot: timerSnapshot,
    configureTimer: configureTimer,
    startTimer: startTimer,
    pauseTimer: pauseTimer,
    resetTimer: resetTimer,
    stopTimer: stopTimer,
    completeTimer: completeTimer,
    focusSessionsOn: focusSessionsOn,
    focusMinutesOn: focusMinutesOn,
    focusSessionsInRange: focusSessionsInRange,
    focusMinutesInRange: focusMinutesInRange,
    focusMinutesForTask: focusMinutesForTask,
    habitState: habitState,
    habitDisplay: habitDisplay,
    habitMissesInWeek: habitMissesInWeek,
    habitWeekSummary: habitWeekSummary,
    habitLabel: habitLabel,
    habitStats: habitStats,
    addTask: addTask,
    updateTask: updateTask,
    removeTask: removeTask,
    toggleDone: toggleDone,
    scheduleTask: scheduleTask,
    unscheduleTask: unscheduleTask,
    setHabit: setHabit,
    addHabit: addHabit,
    updateHabit: updateHabit,
    removeHabit: removeHabit,
    routineById: routineById,
    routinesAll: routinesAll,
    routineTarget: routineTarget,
    routineCount: routineCount,
    setRoutineCount: setRoutineCount,
    bumpRoutine: bumpRoutine,
    dailyRoutineWeekCount: dailyRoutineWeekCount,
    addRoutine: addRoutine,
    updateRoutine: updateRoutine,
    removeRoutine: removeRoutine,
    addStage: addStage,
    updateStage: updateStage,
    removeStage: removeStage,
    addDomain: addDomain,
    updateDomain: updateDomain,
    removeDomain: removeDomain,
    domainUsage: domainUsage,
    deleteLine: deleteLine,
    categoryById: categoryById,
    categoriesForLine: categoriesForLine,
    addCategory: addCategory,
    updateCategory: updateCategory,
    removeCategory: removeCategory,
    updateSettings: updateSettings,
    setQuotes: setQuotes,
    exportJSON: exportJSON,
    importJSON: importJSON,
    clearData: clearData,
    resetDemo: resetDemo,
    /* 测试用 */
    _normalize: normalize
  };
})();
