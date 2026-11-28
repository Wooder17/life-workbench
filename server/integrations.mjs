/* =========================================================
   邮箱摘要 + AI 集成（服务端）
   - 读取 Outlook 桌面版收件箱（只读，PowerShell COM）
   - 调用 OpenAI 兼容接口（默认 DeepSeek）生成中文摘要
   - 配置与摘要存在 data/integrations.json
   ========================================================= */
import { readFile, writeFile, copyFile, mkdir, unlink } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const DEFAULTS = {
  ai: {
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    apiKey: '',
    temperature: 0.3,
    maxTokens: 1600
  },
  mail: {
    account: '',
    days: 2,
    maxMessages: 20,
    onlyUnread: true,
    skipSeen: true
  },
  autoPopup: true,
  autoSummarize: true,
  lastAutoDate: '',
  seenMessageIds: [],
  summaries: [],
  lastSummary: null,
  updatedAt: null
};

function clone(v) { return JSON.parse(JSON.stringify(v)); }

function mergeConfig(raw) {
  const base = clone(DEFAULTS);
  if (!raw || typeof raw !== 'object') return base;
  if (raw.ai && typeof raw.ai === 'object') {
    Object.keys(base.ai).forEach(function (k) {
      if (raw.ai[k] !== undefined && raw.ai[k] !== null) base.ai[k] = raw.ai[k];
    });
  }
  if (raw.mail && typeof raw.mail === 'object') {
    Object.keys(base.mail).forEach(function (k) {
      if (raw.mail[k] !== undefined && raw.mail[k] !== null) base.mail[k] = raw.mail[k];
    });
  }
  if (typeof raw.autoPopup === 'boolean') base.autoPopup = raw.autoPopup;
  if (typeof raw.autoSummarize === 'boolean') base.autoSummarize = raw.autoSummarize;
  if (typeof raw.lastAutoDate === 'string') base.lastAutoDate = raw.lastAutoDate;
  if (Array.isArray(raw.seenMessageIds)) base.seenMessageIds = raw.seenMessageIds.filter(function (x) { return typeof x === 'string'; });
  if (Array.isArray(raw.summaries)) base.summaries = raw.summaries.filter(function (x) { return x && typeof x === 'object'; });
  if (raw.lastSummary && typeof raw.lastSummary === 'object') base.lastSummary = raw.lastSummary;
  base.ai.temperature = Number(base.ai.temperature);
  if (!isFinite(base.ai.temperature) || base.ai.temperature < 0 || base.ai.temperature > 2) base.ai.temperature = 0.3;
  base.ai.maxTokens = Math.max(300, Math.min(4000, Number(base.ai.maxTokens) || 1600));
  base.ai.baseUrl = String(base.ai.baseUrl || DEFAULTS.ai.baseUrl).trim();
  base.ai.model = String(base.ai.model || DEFAULTS.ai.model).trim();
  base.mail.account = String(base.mail.account || '').trim();
  base.mail.days = Math.max(1, Math.min(30, Number(base.mail.days) || 2));
  base.mail.maxMessages = Math.max(1, Math.min(50, Number(base.mail.maxMessages) || 20));
  base.mail.onlyUnread = !!base.mail.onlyUnread;
  base.mail.skipSeen = !!base.mail.skipSeen;
  return base;
}

function chatEndpoint(baseUrl) {
  let base = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('AI 接口地址为空');
  if (/\/chat\/completions$/.test(base)) return base;
  return base + '/chat/completions';
}

function stripBody(text, limit) {
  let s = String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (s.length > limit) s = s.slice(0, limit) + '…';
  return s;
}

export function createIntegrations(opts) {
  const dataDir = opts.dataDir;
  const root = opts.root;
  const log = opts.log || function () {};
  const configPath = path.join(dataDir, 'integrations.json');
  const configBak = path.join(dataDir, 'integrations.bak.json');
  const psScript = path.join(root, 'scripts', 'read-outlook.ps1');

  let cache = null;

  async function load() {
    if (cache) return cache;
    let raw = null;
    try {
      raw = JSON.parse(await readFile(configPath, 'utf8'));
    } catch (e) {
      raw = null;
    }
    cache = mergeConfig(raw);
    return cache;
  }

  async function persist(cfg) {
    await mkdir(dataDir, { recursive: true });
    const text = JSON.stringify(cfg, null, 2);
    try { await copyFile(configPath, configBak); } catch (e) { /* first save */ }
    const tmp = configPath + '.tmp';
    await writeFile(tmp, text, 'utf8');
    await copyFile(tmp, configPath);
    try { await unlink(tmp); } catch (e) {}
    cache = cfg;
  }

  function publicConfig(cfg) {
    return {
      ai: {
        baseUrl: cfg.ai.baseUrl,
        model: cfg.ai.model,
        hasKey: !!cfg.ai.apiKey,
        temperature: cfg.ai.temperature,
        maxTokens: cfg.ai.maxTokens
      },
      mail: Object.assign({}, cfg.mail),
      autoPopup: cfg.autoPopup,
      autoSummarize: cfg.autoSummarize,
      lastAutoDate: cfg.lastAutoDate || '',
      lastSummary: cfg.lastSummary || null,
      summariesCount: cfg.summaries.length,
      updatedAt: cfg.updatedAt,
      outlookAvailable: false
    };
  }

  async function updateConfig(patch) {
    const cfg = await load();
    if (patch && patch.ai && typeof patch.ai === 'object') {
      const a = patch.ai;
      if (a.baseUrl !== undefined) cfg.ai.baseUrl = String(a.baseUrl).trim() || cfg.ai.baseUrl;
      if (a.model !== undefined) cfg.ai.model = String(a.model).trim() || cfg.ai.model;
      if (a.apiKey !== undefined) {
        const key = String(a.apiKey).trim();
        if (key) cfg.ai.apiKey = key;
      }
      if (a.clearKey) cfg.ai.apiKey = '';
      if (a.temperature !== undefined) cfg.ai.temperature = a.temperature;
      if (a.maxTokens !== undefined) cfg.ai.maxTokens = a.maxTokens;
    }
    if (patch && patch.mail && typeof patch.mail === 'object') {
      const m = patch.mail;
      ['account', 'days', 'maxMessages', 'onlyUnread', 'skipSeen'].forEach(function (k) {
        if (m[k] !== undefined) cfg.mail[k] = m[k];
      });
    }
    if (patch && typeof patch.autoPopup === 'boolean') cfg.autoPopup = patch.autoPopup;
    if (patch && typeof patch.autoSummarize === 'boolean') cfg.autoSummarize = patch.autoSummarize;
    if (patch && typeof patch.lastAutoDate === 'string') cfg.lastAutoDate = patch.lastAutoDate;
    const merged = mergeConfig(cfg);
    merged.updatedAt = new Date().toISOString();
    await persist(merged);
    return publicConfig(merged);
  }

  function runPowerShell(account, days, maxMessages, onlyUnread, timeoutMs) {
    return new Promise(function (resolve, reject) {
      const exe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const args = [
        '-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass',
        '-File', psScript,
        '-Account', account,
        '-Days', String(days),
        '-Max', String(maxMessages),
        '-OnlyUnread', onlyUnread ? '1' : '0'
      ];
      let child;
      try {
        child = spawn(exe, args, { windowsHide: true });
      } catch (e) {
        reject(new Error('无法启动 PowerShell：' + e.message));
        return;
      }
      const chunks = [];
      const errChunks = [];
      let finished = false;
      const timer = setTimeout(function () {
        if (finished) return;
        finished = true;
        try { child.kill(); } catch (e) {}
        reject(new Error('读取 Outlook 超时：如果 Outlook 弹出“新建配置文件/登录”窗口，请先在 Outlook 桌面版登录 ' + account + '，再重试。'));
      }, timeoutMs || 120000);

      child.stdout.on('data', function (b) { chunks.push(b); });
      child.stderr.on('data', function (b) { errChunks.push(b); });
      child.on('error', function (e) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        reject(new Error('无法启动 PowerShell：' + e.message));
      });
      child.on('close', function (code) {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        const stdout = Buffer.concat(chunks).toString('utf8').trim();
        const stderr = Buffer.concat(errChunks).toString('utf8').trim();
        if (!stdout) {
          reject(new Error('Outlook 没有返回数据' + (stderr ? '：' + stderr.slice(0, 500) : '（退出码 ' + code + '）')));
          return;
        }
        let data = null;
        try {
          data = JSON.parse(stdout);
        } catch (e) {
          const idx = stdout.lastIndexOf('{');
          if (idx >= 0) {
            try { data = JSON.parse(stdout.slice(idx)); } catch (e2) { data = null; }
          }
        }
        if (!data) {
          reject(new Error('无法解析 Outlook 返回：' + stdout.slice(0, 300)));
          return;
        }
        if (!data.ok) {
          let msg = data.error || '读取 Outlook 失败';
          if (/not set up/i.test(msg)) {
            msg = 'Outlook 桌面版还没有完成设置。请先打开 Outlook，登录 ' + account + ' 并等它同步完，再点「测试邮箱读取」。';
          } else if (/was not found in Outlook/i.test(msg)) {
            msg = 'Outlook 里没有找到 ' + account + ' 这个账号。请先在 Outlook 桌面版里添加/登录这个邮箱，再重试。';
          }
          reject(new Error(msg));
          return;
        }
        resolve(data);
      });
    });
  }

  async function readMail(cfg, overrides) {
    const opt = Object.assign({}, cfg.mail, overrides || {});
    const mock = process.env.WORKBENCH_MAIL_MOCK;
    if (mock) {
      const raw = JSON.parse(await readFile(mock, 'utf8'));
      const list = Array.isArray(raw) ? raw : (raw.messages || []);
      return {
        ok: true,
        account: opt.account,
        store: 'mock',
        total: list.length,
        messages: list
          .filter(function (m) { return !opt.onlyUnread || m.unread !== false; })
          .slice(0, opt.maxMessages)
      };
    }
    const result = await runPowerShell(opt.account, opt.days, opt.maxMessages, opt.onlyUnread, 120000);
    return result;
  }

  async function callAI(cfg, messages, maxTokens) {
    if (!cfg.ai.apiKey) throw new Error('还没有填写 AI API Key，请在「设置 → 邮箱摘要」里填写');
    const url = chatEndpoint(cfg.ai.baseUrl);
    const baseMax = Math.max(300, Number(maxTokens) || cfg.ai.maxTokens || 1600);

    async function once(limit) {
      const controller = new AbortController();
      const timer = setTimeout(function () { controller.abort(); }, 120000);
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + cfg.ai.apiKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            model: cfg.ai.model,
            messages: messages,
            temperature: cfg.ai.temperature,
            max_tokens: limit,
            stream: false
          }),
          signal: controller.signal
        });
        const text = await res.text();
        let data = null;
        try { data = JSON.parse(text); } catch (e) { data = null; }
        if (!res.ok) {
          const msg = data && (data.error && (data.error.message || data.error)) || text.slice(0, 500);
          throw new Error('AI 接口返回 ' + res.status + '：' + (typeof msg === 'string' ? msg : JSON.stringify(msg)));
        }
        const msg = data && data.choices && data.choices[0] && data.choices[0].message;
        return {
          content: String(msg && msg.content || '').trim(),
          reasoning: String(msg && msg.reasoning_content || '').trim(),
          finish: data && data.choices && data.choices[0] && data.choices[0].finish_reason
        };
      } catch (e) {
        if (e && e.name === 'AbortError') throw new Error('AI 请求超时');
        throw e;
      } finally {
        clearTimeout(timer);
      }
    }

    let out = await once(baseMax);
    // 有些模型（如 deepseek-flash）会先消耗推理 token；预算太小会导致 content 为空，自动放宽一次
    if (!out.content && out.reasoning) {
      out = await once(Math.min(4000, Math.max(baseMax * 2, 1200)));
    }
    if (!out.content) {
      throw new Error('AI 返回了空内容' + (out.finish === 'length' ? '（token 预算可能太小）' : ''));
    }
    return out.content;
  }

  function buildPrompt(messages) {
    const lines = [];
    lines.push('请阅读下面的邮件，用中文写一段“新闻快讯”风格的摘要，3–6 句话即可，不要求分点。');
    lines.push('重点说明：1) 重要通知；2) 需要我回复或采取行动的；3) 截止日期/时间；4) 课程时间、地点、内容是否有变化。');
    lines.push('不要编造邮件里没有的信息；没有重要内容就直说“没有需要特别处理的邮件”。不要输出 Markdown 标题。');
    lines.push('');
    messages.forEach(function (m, i) {
      lines.push('--- 邮件 ' + (i + 1) + ' ---');
      lines.push('发件人：' + (m.from || '') + (m.fromAddress ? ' <' + m.fromAddress + '>' : ''));
      lines.push('时间：' + (m.received || ''));
      lines.push('主题：' + (m.subject || ''));
      lines.push('正文：' + stripBody(m.body, 1800));
      lines.push('');
    });
    return lines.join('\n');
  }

  async function testAI() {
    const cfg = await load();
    const content = await callAI(cfg, [
      { role: 'system', content: '你是一个连通性测试助手。' },
      { role: 'user', content: '请只回复四个字：连接成功' }
    ], 300);
    return { ok: true, reply: content };
  }

  async function testMail() {
    const cfg = await load();
    const result = await readMail(cfg, { maxMessages: 5, onlyUnread: false });
    const subjects = (result.messages || []).slice(0, 5).map(function (m) {
      return { subject: m.subject, from: m.from, received: m.received };
    });
    return { ok: true, count: (result.messages || []).length, store: result.store, subjects: subjects };
  }

  async function summarize(options) {
    const cfg = await load();
    const force = !!(options && options.force);
    if (!cfg.ai.apiKey) throw new Error('还没有填写 AI API Key，请在「设置 → 邮箱摘要」里填写');
    const result = await readMail(cfg);
    let list = result.messages || [];
    if (cfg.mail.skipSeen && !force) {
      const seen = new Set(cfg.seenMessageIds || []);
      list = list.filter(function (m) { return !seen.has(String(m.id || m.internetId || '')); });
    }
    if (!list.length) {
      return { ok: true, empty: true, summary: null, message: '没有新邮件需要总结' };
    }
    const summaryText = await callAI(cfg, [
      { role: 'system', content: '你是严谨的中文邮件摘要助手。' },
      { role: 'user', content: buildPrompt(list) }
    ]);
    const now = new Date().toISOString();
    const summary = {
      id: 'sum_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
      generatedAt: now,
      model: cfg.ai.model,
      emailCount: list.length,
      summary: summaryText,
      messages: list.map(function (m) {
        return {
          id: String(m.id || m.internetId || ''),
          subject: String(m.subject || ''),
          from: String(m.from || ''),
          received: m.received || '',
          unread: !!m.unread
        };
      })
    };
    cfg.lastSummary = summary;
    cfg.summaries = [summary].concat(cfg.summaries || []).slice(0, 30);
    const ids = list.map(function (m) { return String(m.id || m.internetId || ''); }).filter(Boolean);
    if (ids.length) {
      const seen = new Set(cfg.seenMessageIds || []);
      ids.forEach(function (id) { seen.add(id); });
      cfg.seenMessageIds = Array.from(seen).slice(-1000);
    }
    cfg.updatedAt = now;
    await persist(cfg);
    log('mail summary generated emails=' + list.length + ' model=' + cfg.ai.model);
    return { ok: true, empty: false, summary: summary };
  }

  return {
    load: load,
    getConfig: async function () { return publicConfig(await load()); },
    updateConfig: updateConfig,
    testAI: testAI,
    testMail: testMail,
    summarize: summarize,
    readMail: async function () { return readMail(await load()); },
    lastSummary: async function () { const c = await load(); return { ok: true, summary: c.lastSummary || null }; },
    configPath: function () { return configPath; }
  };
}
