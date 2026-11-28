/* =========================================================
   我的工作台 · 应用入口
   路由（hash）+ 顶部导航 + 全局快捷键 + 保存状态
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  const U = WB.util;

  const ROUTES = [
    { id: 'today', name: '今日' },
    { id: 'week', name: '本周' },
    { id: 'month', name: '月历' },
    { id: 'long', name: '长期' },
    { id: 'tasks', name: '清单' },
    { id: 'stats', name: '统计' },
    { id: 'settings', name: '设置' }
  ];

  const app = {
    ROUTES: ROUTES,
    pendingFocus: '',
    go: go,
    render: render,
    ensureAudio: ensureAudio,
    onStorageChange: updateSaveState
  };
  WB.app = app;

  /* ---------- 学习计时的提示音 / 标题 / 每秒刷新 ---------- */
  let audioCtx = null;
  function ensureAudio() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch (e) {
      audioCtx = null;
      return null;
    }
  }

  function playBeep() {
    const ctx = ensureAudio();
    if (!ctx) return;
    try {
      const now = ctx.currentTime;
      [880, 1175].forEach(function (freq, i) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, now + i * 0.2);
        gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.2 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.2 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.2);
        osc.stop(now + i * 0.2 + 0.2);
      });
    } catch (e) { /* 静音失败不影响功能 */ }
  }

  function clockText(sec, mode) {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const p = function (n) { return n < 10 ? '0' + n : String(n); };
    if (h > 0) return h + ':' + p(m) + ':' + p(s);
    return p(m) + ':' + p(s);
  }

  function startTicker() {
    let lastDay = U.todayISO();
    setInterval(function () {
      if (!WB.store) return;
      // 跨天（按设定时区）时自动刷新当前视图
      const today = U.todayISO();
      if (today !== lastDay) {
        lastDay = today;
        render();
        updateSaveState();
        if (WB.integrations && WB.integrations.autoSummarizeIfEnabled) {
          WB.integrations.autoSummarizeIfEnabled().catch(function () { /* ignore */ });
        }
      }
      const snap = WB.store.timerSnapshot();
      if (WB.pet) {
        WB.pet.onTimer(snap);
        WB.pet.onTick(snap);
      }
      if (snap.running && snap.done) {
        const res = WB.store.completeTimer();
        playBeep();
        if (WB.pet) WB.pet.reactComplete(res.minutes);
        WB.ui.toast(res.minutes + ' 分钟到！专注已记录');
        return;
      }
      const timeEl = document.getElementById('focus-time');
      if (timeEl) {
        timeEl.textContent = clockText(snap.displaySec, snap.mode);
        if (snap.running) timeEl.classList.add('running');
        else timeEl.classList.remove('running');
      }
      const bar = document.getElementById('focus-bar');
      if (bar) {
        const limit = snap.minutes * 60000;
        const pct = snap.mode === 'countdown'
          ? (limit ? Math.min(100, snap.elapsedMs / limit * 100) : 0)
          : Math.min(100, snap.elapsedMs / 3600000 * 100);
        bar.style.width = pct + '%';
      }
      document.title = snap.running
        ? clockText(snap.displaySec, snap.mode) + ' · 学习计时'
        : '我的工作台';
    }, 1000);
  }

  function parseHash() {
    const raw = (location.hash || '').replace(/^#\/?/, '');
    const parts = raw.split('/').filter(Boolean);
    const routeId = ROUTES.some(function (r) { return r.id === parts[0]; }) ? parts[0] : 'today';
    const params = {};
    if (parts[1]) {
      if (routeId === 'today') params.date = parts[1];
      if (routeId === 'week') params.start = parts[1];
      if (routeId === 'long') params.line = parts[1];
      if (routeId === 'plugin') params.id = parts[1];
    }
    return { route: routeId, params: params };
  }

  function go(route, params) {
    params = params || {};
    let hash = '#/' + route;
    const today = U.todayISO();
    if (route === 'today' && params.date && params.date !== today) hash += '/' + params.date;
    if (route === 'week' && params.start && params.start !== U.weekStartISO(today)) hash += '/' + params.start;
    if (route === 'long' && params.line) hash += '/' + params.line;
    if (location.hash === hash) {
      render();
    } else {
      location.hash = hash;
    }
  }

  /* ---------------------------------------------------------
     左侧栏与扩展入口全部由扩展宿主渲染（js/host.js）。
     本体对「扩展」这件事的耦合，就下面这一行。
     --------------------------------------------------------- */
  function renderTabs(current) {
    if (WB.host) WB.host.renderNav(current);
  }

  function renderSub() {
    const sub = document.getElementById('topbar-sub');
    if (!sub) return;
    const day = WB.store.daySummary(U.todayISO());
    sub.textContent = U.fmtDateLong(U.todayISO())
      + ' · 今日 ' + day.done + '/' + day.total + ' 项'
      + ' · 计划 ' + U.minutesText(day.plannedMinutes);
  }

  function renderPinnedQuote() {
    const bar = document.getElementById('pinned-quote');
    if (!bar) return;
    const state = WB.store.get();
    const idx = state.settings.pinnedQuote;
    if (typeof idx !== 'number' || idx < 0 || !state.quotes[idx]) {
      bar.classList.remove('show');
      bar.textContent = '';
      return;
    }
    bar.classList.add('show');
    bar.textContent = state.quotes[idx];
    bar.title = '点击去设置里换一条常驻语录';
  }

  function updateSaveState() {
    const el = document.getElementById('save-state');
    if (!el) return;
    if (!WB.store.storageOK()) {
      el.textContent = '⚠ 保存失败，点此重试';
      el.className = 'save-state warn';
      el.title = '本地服务断开了：页面每 10 秒会自动重连并补保存，也可以点这里立即重试；先别关窗口';
      return;
    }
    const saved = WB.store.savedAt();
    el.className = 'save-state';
    el.title = '数据已写入本地文件';
    el.textContent = saved ? '已保存 ' + U.stampText(saved).slice(-5) : '已保存';
  }

  function applyTheme() {
    const theme = WB.store.get().settings.theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? 'dark' : 'light');
    const btn = document.getElementById('btn-theme');
    if (btn) {
      btn.textContent = theme === 'dark' ? '日间' : '夜间';
      btn.title = theme === 'dark' ? '切换到浅色' : '切换到深色';
    }
  }

  function render() {
    const current = parseHash();
    app.current = current;
    applyTheme();
    renderTabs(current);
    renderSub();
    renderPinnedQuote();

    const view = document.getElementById('view');
    if (!view) return;
    const renderer = WB.views[current.route];
    if (renderer && typeof renderer.render === 'function') {
      try {
        renderer.render(view, current.params);
      } catch (err) {
        console.error(err);
        view.replaceChildren(WB.ui.el('div', { class: 'card' }, [
          WB.ui.el('div', { class: 'card-body' }, '这个视图渲染出错了：' + (err && err.message ? err.message : String(err)))
        ]));
      }
    } else {
      view.textContent = '未找到视图：' + current.route;
    }

    if (app.pendingFocus) {
      const target = view.querySelector(app.pendingFocus);
      app.pendingFocus = '';
      if (target) target.focus();
    }
  }

  async function init() {
    if (WB.store.isFileMode && WB.store.isFileMode()) {
      try {
        await WB.store.initFile();
      } catch (e) {
        if (typeof console !== 'undefined') console.error(e);
      }
      // 页面心跳：既告诉服务“窗口还开着”（避免刷新时旧的 window-closing 误让服务退出），
      // 也在服务恢复后自动把失败的保存补交上去。
      function pingServer() {
        fetch('/api/window-open', { method: 'POST', cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) return;
            if (WB.store && WB.store.storageOK && !WB.store.storageOK() && WB.store.retrySave) {
              WB.store.retrySave();
            }
          })
          .catch(function () { /* ignore */ });
      }
      setInterval(pingServer, 10000);
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) pingServer();
      });
      window.addEventListener('focus', pingServer);
      window.addEventListener('pageshow', pingServer);
      pingServer();
      window.addEventListener('pagehide', function () {
        if (WB.store.flushNow) WB.store.flushNow();
        try { navigator.sendBeacon('/api/window-closing', '1'); } catch (e) { /* ignore */ }
      });
    } else {
      WB.store.init();
    }

    if (WB.integrations && WB.integrations.load) {
      try { await WB.integrations.load(); } catch (e) { /* ignore */ }
    }

    /* 插件清单：拿不到就当作没有插件，不影响工作台本身 */
    if (WB.plugins) {
      try { await WB.plugins.load(); } catch (e) { /* ignore */ }
    }

    const quick = document.getElementById('btn-quick');
    if (quick) {
      quick.addEventListener('click', function () {
        WB.ui.taskEditor(null, { date: U.todayISO() });
      });
    }

    const themeBtn = document.getElementById('btn-theme');
    if (themeBtn) {
      themeBtn.addEventListener('click', function () {
        const theme = WB.store.get().settings.theme === 'dark' ? 'dark' : 'light';
        WB.store.updateSettings({ theme: theme === 'dark' ? 'light' : 'dark' });
      });
    }

    const saveStateEl = document.getElementById('save-state');
    if (saveStateEl) {
      saveStateEl.addEventListener('click', function () {
        if (!WB.store.storageOK() && typeof WB.store.retrySave === 'function') {
          WB.ui.toast('正在重试保存…');
          WB.store.retrySave();
        }
      });
    }

    if (WB.pet) {
      // 桌面版先按“桌面桌宠存在”隐藏页面内页宠，等 /api/pet/desktop 回来再决定是否显示，
      // 避免打开工作台时页面右下角先闪一下再消失。
      if (WB.store.isFileMode && WB.store.isFileMode()) WB.pet.suppress(true);
      WB.pet.init();
    }

    async function desktopPetInfo() {
      try {
        const r = await fetch('/api/pet/desktop', { cache: 'no-store' });
        if (!r.ok) return null;
        return await r.json();
      } catch (e) {
        return null;
      }
    }
    let petCheckBusy = false;
    let firstPetCheck = true;
    async function syncDesktopPet() {
      if (!WB.pet || !WB.pet.suppress || petCheckBusy) return;
      petCheckBusy = true;
      try {
        let data = await desktopPetInfo();
        /* 第一次没看到桌宠时再多等 1 秒：手开页面时桌宠进程可能刚好晚一步写 pid */
        if (firstPetCheck && data && !data.alive && !data.starting) {
          await new Promise(function (resolve) { setTimeout(resolve, 1000); });
          data = await desktopPetInfo();
        }
        firstPetCheck = false;
        /* 桌面桌宠可能刚被启动、alive 心跳还没写：继续藏页面内页宠，
           等它 1–2 秒把心跳写出来，别在窗口右下角先闪一只再消失。 */
        for (let i = 0; data && !data.alive && data.starting && i < 10; i++) {
          await new Promise(function (resolve) { setTimeout(resolve, 400); });
          data = await desktopPetInfo();
        }
        if (!data) return;
        WB.pet.suppress(!!(data.alive || data.starting));
      } finally {
        petCheckBusy = false;
      }
    }
    syncDesktopPet();
    setInterval(syncDesktopPet, 12000);

    const pinned = document.getElementById('pinned-quote');
    if (pinned) {
      pinned.addEventListener('click', function () { go('settings'); });
    }

    document.addEventListener('keydown', function (e) {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        WB.ui.taskEditor(null, { date: U.todayISO() });
      }
    });

    window.addEventListener('hashchange', render);
    WB.store.subscribe(function () {
      render();
      updateSaveState();
    });

    render();
    updateSaveState();
    startTicker();
    if (WB.integrations) {
      setTimeout(function () {
        const I = WB.integrations;
        Promise.resolve(I.autoSummarizeIfEnabled ? I.autoSummarizeIfEnabled() : null)
          .catch(function () { /* ignore */ })
          .then(function () {
            try { I.maybeAutoPopup(); } catch (e) { /* ignore */ }
          });
      }, 600);
      // 白天保持检查新邮件：每 10 分钟 / 回到窗口时各试一次（内部还有 10 分钟节流）
      setInterval(function () {
        if (document.hidden) return;
        try { WB.integrations.autoSummarizeIfEnabled().catch(function () { /* ignore */ }); } catch (e) { /* ignore */ }
      }, 10 * 60 * 1000);
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) return;
        try { WB.integrations.autoSummarizeIfEnabled().catch(function () { /* ignore */ }); } catch (e) { /* ignore */ }
      });
    }
    if (!WB.store.storageOK()) {
      WB.ui.toast('浏览器禁止了本地存储：数据只在本次会话有效，请到设置里导出备份');
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();