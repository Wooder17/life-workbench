/* =========================================================
   邮箱摘要前端桥接（桌面版本地服务 /api/*）
   ========================================================= */
(function () {
  'use strict';
  const WB = (window.WB = window.WB || {});
  let cache = null;
  let autoBusy = false;

  async function request(url, options) {
    let res;
    try {
      res = await fetch(url, Object.assign({ cache: 'no-store' }, options || {}));
    } catch (e) {
      throw new Error('连不上本地服务：请确认桌面版还在运行');
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) {
      throw new Error((data && data.error) || ('请求失败（' + res.status + '）'));
    }
    return data;
  }

  async function load(force) {
    if (cache && !force) return cache;
    try {
      const data = await request('/api/integrations');
      cache = data.config;
    } catch (e) {
      cache = { error: String(e.message || e), ai: { hasKey: false }, mail: {}, lastSummary: null };
    }
    return cache;
  }

  function get() { return cache; }

  async function save(patch) {
    const data = await request('/api/integrations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch || {})
    });
    cache = data.config;
    return cache;
  }

  async function testMail() {
    WB.ui.toast('正在通过 Outlook 读取收件箱…');
    const out = await request('/api/mail/test', { method: 'POST' });
    return out;
  }

  async function testAI() {
    WB.ui.toast('正在测试 AI 连接…');
    const out = await request('/api/ai/test', { method: 'POST' });
    return out;
  }

  async function setAutostart(enabled) {
    const data = await request('/api/autostart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !!enabled })
    });
    if (cache) cache.autostart = !!data.enabled;
    return data;
  }

  async function summarize(force, silent) {
    if (!silent) WB.ui.toast('正在读取邮件并生成摘要…（Outlook 首次启动可能慢一点）');
    const out = await request('/api/mail/summarize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force: !!force })
    });
    if (!out.summary) {
      if (!silent) WB.ui.toast(out.message || '没有新邮件需要总结');
      return out;
    }
    if (cache) {
      cache.lastSummary = out.summary;
      if (out.summary) cache.summariesCount = (cache.summariesCount || 0) + 1;
    }
    showSummary(out.summary);
    // 自动摘要可能在用户编辑设置时完成，别把正在填的表单重渲染掉
    if (WB.app && WB.app.render && (!WB.app.current || WB.app.current.route === 'today')) {
      WB.app.render();
    }
    return out;
  }

  function fmtTime(iso) {
    if (!iso) return '';
    try {
      const d = new Date(iso);
      return WB.util.stampText(d.toISOString());
    } catch (e) { return ''; }
  }

  function showSummary(summary) {
    if (!summary) {
      WB.ui.toast('还没有摘要，先点「生成摘要」');
      return;
    }
    try {
      sessionStorage.setItem('wb-mail-summary-' + (summary.id || summary.generatedAt), '1');
      localStorage.setItem('wb-mail-auto-' + (summary.id || summary.generatedAt), '1');
    } catch (e) { /* ignore */ }
    const h = WB.ui.el;
    const paras = String(summary.summary || '').split(/\n+/).filter(Boolean);
    const body = h('div', { class: 'mail-summary' }, [
      h('div', { class: 'mail-summary-meta' }, [
        h('span', {}, fmtTime(summary.generatedAt) + ' · ' + (summary.emailCount || 0) + ' 封'),
        summary.model ? h('span', {}, '模型 ' + summary.model) : null
      ]),
      paras.map(function (p) { return h('p', {}, p); }),
      (summary.messages && summary.messages.length)
        ? h('details', { class: 'mail-summary-mails' }, [
            h('summary', {}, '涉及邮件（' + summary.messages.length + '）'),
            h('ul', {}, summary.messages.map(function (m) {
              return h('li', {}, (m.from ? m.from + '：' : '') + (m.subject || '(无主题)'));
            }))
          ])
        : null
    ]);
    const m = WB.ui.modal({
      title: '邮件摘要',
      wide: true,
      body: body,
      actions: [
        h('button', { class: 'btn', onclick: function () { m.close(); } }, '知道了'),
        h('button', {
          class: 'btn ghost',
          onclick: function () {
            try { navigator.clipboard.writeText(summary.summary || ''); WB.ui.toast('已复制摘要'); } catch (e) {}
          }
        }, '复制文字')
      ]
    });
    return m;
  }

  function summaryAgeMs(summary) {
    const t = summary && summary.generatedAt ? new Date(summary.generatedAt).getTime() : NaN;
    if (!isFinite(t)) return Infinity;
    return Date.now() - t;
  }

  function summaryDay(summary) {
    const s = summary && summary.generatedAt ? WB.util.stampText(summary.generatedAt) : '';
    return s.slice(0, 10);
  }

  function maybeAutoPopup() {
    if (!cache || !cache.autoPopup) return;
    const s = cache.lastSummary;
    if (!s) return;
    // 只自动弹“刚生成、且是今天”的摘要；昨天的旧摘要不再每次打开都弹
    if (summaryDay(s) !== WB.util.todayISO()) return;
    if (summaryAgeMs(s) > 2 * 60 * 60 * 1000) return;
    const id = s.id || s.generatedAt;
    try {
      if (sessionStorage.getItem('wb-mail-summary-' + id)) return;
      const storedKey = 'wb-mail-auto-' + id;
      if (localStorage.getItem(storedKey)) return;
      localStorage.setItem(storedKey, '1');
    } catch (e) { /* ignore */ }
    showSummary(s);
  }

  async function autoSummarizeIfEnabled() {
    if (autoBusy) return null;
    if (!cache || !cache.autoSummarize) return null;
    if (!cache.ai || !cache.ai.hasKey) return null;
    if (document && document.hidden) return null;
    const today = WB.util.todayISO();
    try {
      const lastCheck = Number(localStorage.getItem('wb-mail-autocheck') || 0);
      if (Date.now() - lastCheck < 10 * 60 * 1000) return null;
      localStorage.setItem('wb-mail-autocheck', String(Date.now()));
    } catch (e) { /* ignore */ }
    autoBusy = true;
    try {
      const out = await summarize(false, true);
      // 只有真正生成了新摘要才算“今天已处理”；
      // 没有新邮件时留到下次再试，避免白天后来的邮件被整天跳过
      if (out && out.ok && !out.empty && out.summary) {
        cache.lastAutoDate = today;
        try {
          cache = await save({ lastAutoDate: today });
        } catch (e) { /* 摘要已生成，日期没写成也不影响本次 */ }
      }
      return out;
    } catch (e) {
      // 自动生成失败不打扰，保留重试机会
      if (typeof console !== 'undefined') console.warn('auto summarize failed:', e.message || e);
      return null;
    } finally {
      autoBusy = false;
    }
  }

  WB.integrations = {
    load: load,
    get: get,
    save: save,
    testMail: testMail,
    testAI: testAI,
    setAutostart: setAutostart,
    summarize: summarize,
    showSummary: showSummary,
    maybeAutoPopup: maybeAutoPopup,
    autoSummarizeIfEnabled: autoSummarizeIfEnabled
  };
})();
