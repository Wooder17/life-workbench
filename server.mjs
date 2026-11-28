// 我的工作台 · 便携桌面版服务
// 用 Node 自带模块，把工作台以 http://127.0.0.1 的方式打开一个小窗口，
// 数据直接写在本文件夹的 data/workbench.json 里（不依赖浏览器 localStorage）。
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, copyFile, stat, unlink, appendFile } from 'node:fs/promises';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createIntegrations } from './server/integrations.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.WORKBENCH_DATA_DIR || path.join(ROOT, 'data');
const DATA_FILE = path.join(DATA_DIR, 'workbench.json');
const BAK_FILE = path.join(DATA_DIR, 'workbench.bak.json');
const IMPORT_FILE = path.join(DATA_DIR, 'import.json');
const LOG_FILE = path.join(DATA_DIR, 'server.log');
const PLUGINS_FILE = path.join(ROOT, 'plugins.json');
const PORT = Number(process.env.WORKBENCH_PORT) || 47821;
// 关闭窗口后的退出等待时间。测试时可用 WORKBENCH_EXIT_MS 缩短。
const EXIT_MS = Math.max(1000, Number(process.env.WORKBENCH_EXIT_MS) || 25000);
const HOST = '127.0.0.1';
const MAX_BODY = 20 * 1024 * 1024;
const APPDATA = process.env.APPDATA || path.join(process.env.USERPROFILE || 'C:\\Users\\Public', 'AppData', 'Roaming');
const STARTUP_LNK = path.join(APPDATA, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', '小鲸鱼娘.lnk');
let pendingExitAt = 0;

async function isAutostartEnabled() {
  try { const info = await stat(STARTUP_LNK); return info.isFile(); } catch (e) { return false; }
}

function setAutostart(enabled) {
  return new Promise(function (resolve) {
    const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'scripts', 'autostart.ps1')];
    if (!enabled) args.push('-Disable');
    let child;
    try { child = spawn(ps, args, { windowsHide: true, stdio: 'ignore' }); } catch (e) { resolve(false); return; }
    const timer = setTimeout(function () { try { child.kill(); } catch (e) { } resolve(false); }, 15000);
    child.on('close', function () { clearTimeout(timer); resolve(true); });
    child.on('error', function () { clearTimeout(timer); resolve(false); });
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
};

let lastPing = Date.now();

/* ---------------------------------------------------------------- 扩展进程 */
/* 工作台拉起的扩展服务，工作台退出时要一起停掉。否则它们会一直占着端口和
   "库锁"，下次开桌面版会被自己上一次留下的进程挡住。
   记录写进 data/plugin-pids.json，工作台重启后也能认领上一次拉起的扩展。 */
const PLUGIN_PIDS_FILE = path.join(DATA_DIR, 'plugin-pids.json');
const spawnedPlugins = new Map(); // id -> pid
let canOwnPlugins = false;        // 只有真正监听成功的那个实例才有资格停扩展

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e && e.code === 'EPERM'; }
}

function savePluginPids() {
  try { writeFileSync(PLUGIN_PIDS_FILE, JSON.stringify(Object.fromEntries(spawnedPlugins)), 'utf8'); } catch (e) { }
}

function rememberPlugin(id, pid) {
  spawnedPlugins.set(id, pid);
  savePluginPids();
}

function forgetPlugin(id) {
  if (spawnedPlugins.delete(id)) savePluginPids();
}

/* 认领上一次拉起的扩展：进程还活着就接管，下次退出时一起停 */
function adoptPreviousPlugins() {
  try {
    const raw = JSON.parse(readFileSync(PLUGIN_PIDS_FILE, 'utf8'));
    Object.keys(raw || {}).forEach(function (id) {
      const pid = Number(raw[id]);
      if (isPidAlive(pid)) spawnedPlugins.set(id, pid);
    });
    if (spawnedPlugins.size > 0) {
      log('adopted plugins: ' + Array.from(spawnedPlugins.keys()).join(','));
    }
  } catch (e) { /* 没有记录或读不出来：忽略 */ }
}

function stopSpawnedPlugins() {
  if (!canOwnPlugins || spawnedPlugins.size === 0) return;
  const ids = Array.from(spawnedPlugins.keys());
  spawnedPlugins.forEach(function (pid, id) {
    try { process.kill(pid); } catch (e) { }
  });
  spawnedPlugins.clear();
  savePluginPids();
  try { console.log('[工作台] 已停止扩展：' + ids.join(', ')); } catch (e) { }
}

process.on('exit', stopSpawnedPlugins);

/* 简单的文件日志：出问题时可查 data/server.log；超过 512KB 自动清空 */
let logChain = Promise.resolve();
function log(message) {
  const line = '[' + new Date().toISOString() + '] ' + message + '\n';
  logChain = logChain.then(async function () {
    try {
      await ensureDataDir();
      const info = await stat(LOG_FILE).catch(function () { return null; });
      if (info && info.size > 512 * 1024) await writeFile(LOG_FILE, '', 'utf8');
      await appendFile(LOG_FILE, line, 'utf8');
    } catch (e) { /* 日志失败不影响主流程 */ }
  });
  return logChain;
}

/* =========================================================
   插件宿主：读 plugins.json，按需拉起插件自己的本地服务
   - kind=web 的插件在 plugins/<id>\ 里带一个 server.mjs
   - 工作台只在用户真的打开那个标签时才启动它，平时不占内存
   ========================================================= */
async function readPlugins() {
  try {
    const raw = JSON.parse(await readFile(PLUGINS_FILE, 'utf8'));
    return Array.isArray(raw.plugins) ? raw.plugins : [];
  } catch (e) {
    if (e && e.code !== 'ENOENT') log('plugins.json 读取失败: ' + e.message);
    return [];
  }
}

function probePort(port) {
  return new Promise(function (resolve) {
    let done = false;
    const sock = net.connect({ host: '127.0.0.1', port: Number(port) });
    const finish = function (v) {
      if (done) return;
      done = true;
      try { sock.destroy(); } catch (e) { }
      resolve(v);
    };
    sock.setTimeout(700);
    sock.once('connect', function () { finish(true); });
    sock.once('timeout', function () { finish(false); });
    sock.once('error', function () { finish(false); });
  });
}

async function pluginList() {
  const list = await readPlugins();
  const out = [];
  for (const p of list) {
    const port = Number(p.port) || 0;
    const running = p.kind === 'web' && port ? await probePort(port) : false;
    out.push(Object.assign({}, p, {
      running: running,
      url: p.url || (port ? 'http://127.0.0.1:' + port + '/' : null)
    }));
  }
  return out;
}

const INTEGRATIONS = createIntegrations({ dataDir: DATA_DIR, root: ROOT, log: log });

function send(res, status, body, headers) {
  res.writeHead(status, Object.assign({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  }, headers || {}));
  res.end(body);
}

function sendJson(res, status, data) {
  send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8' });
}

async function readJsonFile(file) {
  try {
    const text = await readFile(file, 'utf8');
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

async function ensureDataDir() {
  await mkdir(DATA_DIR, { recursive: true });
}

async function loadState() {
  await ensureDataDir();
  let raw = await readJsonFile(DATA_FILE);
  if (!raw) {
    // 第一次运行：如果放了 import.json（旧数据导出），就用它
    const imported = await readJsonFile(IMPORT_FILE);
    if (imported) {
      await writeJsonAtomic(imported);
      raw = imported;
    }
  }
  return raw;
}

async function writeJsonAtomic(payload) {
  await ensureDataDir();
  const tmp = DATA_FILE + '.tmp';
  await writeFile(tmp, JSON.stringify(payload, null, 2), 'utf8');
  try {
    await copyFile(DATA_FILE, BAK_FILE);
  } catch (e) { /* 第一次没有旧文件，忽略 */ }
  // 先写临时文件再覆盖正式文件，避免出现“正式文件不存在”的窗口
  await copyFile(tmp, DATA_FILE);
  try { await unlink(tmp); } catch (e) { /* ignore */ }
}

function readBody(req) {
  return new Promise(function (resolve, reject) {
    let size = 0;
    const chunks = [];
    req.on('data', function (chunk) {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new Error('body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', function () {
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

async function serveStatic(res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === '/' || rel === '') rel = '/index.html';
  /* 数据、备份、隐藏文件一律不给静态访问。
     注意是"任意一层"叫 data —— 扩展的数据现在也存在 plugins/<id>/data/ 里，
     那里可能有 API Key，不能因为工作台把整个文件夹当静态根就漏出去。 */
  const parts = rel.split('/').filter(function (p) { return p !== ''; });
  const blocked = parts.some(function (p) {
    const low = p.toLowerCase();
    if (low === 'data' || low === 'node_modules' || low === '.git') return true;
    if (low.charAt(0) === '_') return true;          /* _patch / _backup-* / _dev */
    if (low.charAt(0) === '.') return true;          /* 隐藏文件 */
    if (low.indexOf('vault') === 0) return true;     /* 诗词的库 */
    return false;
  });
  if (blocked) {
    send(res, 403, 'Forbidden');
    return;
  }
  const file = path.normalize(path.join(ROOT, rel));
  if (!file.startsWith(ROOT)) {
    send(res, 403, 'Forbidden');
    return;
  }
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('not file');
    const ext = path.extname(file).toLowerCase();
    const data = await readFile(file);
    send(res, 200, data, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  } catch (e) {
    send(res, 404, 'Not Found');
  }
}

const server = http.createServer(async function (req, res) {
  const url = new URL(req.url, 'http://' + (req.headers.host || HOST));
  const pathname = url.pathname;

  // 只接受本机访问，防止 DNS rebinding / 其他站点读数据
  const host = String(req.headers.host || '').toLowerCase();
  const hostName = host.split(':')[0];
  if (hostName !== '127.0.0.1' && hostName !== 'localhost' && hostName !== '[::1]') {
    send(res, 403, 'Forbidden');
    return;
  }

  try {
    if (pathname === '/app-config.js') {
      lastPing = Date.now();
      const js = 'window.__WORKBENCH_FILE_MODE__ = true;\n'
        + 'window.__WORKBENCH_FILE_PATH__ = ' + JSON.stringify('data/workbench.json') + ';\n';
      send(res, 200, js, { 'Content-Type': 'text/javascript; charset=utf-8' });
      return;
    }

    if (pathname === '/api/ping') {
      lastPing = Date.now();
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/health') {
      lastPing = Date.now();
      sendJson(res, 200, {
        ok: true,
        dataFile: DATA_FILE,
        port: PORT
      });
      return;
    }

    if (pathname === '/api/state') {
      lastPing = Date.now();
      if (req.method === 'GET') {
        const raw = await loadState();
        if (!raw) {
          sendJson(res, 404, { ok: false, error: 'no-data' });
          return;
        }
        sendJson(res, 200, raw);
        return;
      }
      if (req.method === 'PUT' || req.method === 'POST') {
        const body = await readBody(req);
        let raw;
        try {
          raw = JSON.parse(body);
        } catch (e) {
          sendJson(res, 400, { ok: false, error: 'invalid-json' });
          return;
        }
        if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks)) {
          sendJson(res, 400, { ok: false, error: 'invalid-shape' });
          return;
        }
        raw.meta = Object.assign({}, raw.meta || {}, { savedAt: new Date().toISOString() });
        await writeJsonAtomic(raw);
        log('saved tasks=' + raw.tasks.length + ' bytes=' + JSON.stringify(raw).length);
        sendJson(res, 200, { ok: true, path: DATA_FILE, savedAt: raw.meta.savedAt });
        return;
      }
      sendJson(res, 405, { ok: false, error: 'method-not-allowed' });
      return;
    }

    if (pathname === '/api/autostart') {
      lastPing = Date.now();
      if (req.method === 'GET') {
        sendJson(res, 200, { ok: true, enabled: await isAutostartEnabled() });
        return;
      }
      if (req.method === 'POST' || req.method === 'PUT') {
        let body = {};
        try { body = JSON.parse((await readBody(req)) || '{}'); } catch (e) { body = {}; }
        const enabled = !!body.enabled;
        await setAutostart(enabled);
        sendJson(res, 200, { ok: true, enabled: await isAutostartEnabled() });
        return;
      }
      sendJson(res, 405, { ok: false, error: 'method-not-allowed' });
      return;
    }

    if (pathname === '/api/window-open') {
      lastPing = Date.now();
      if (pendingExitAt) {
        pendingExitAt = 0;
        log('window reopened: cancel exit');
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    if (pathname === '/api/window-closing') {
      lastPing = Date.now();
      pendingExitAt = Date.now() + EXIT_MS;
      log('window closing: will exit in ' + Math.round(EXIT_MS / 1000) + 's unless a page opens');
      sendJson(res, 200, { ok: true, exitInMs: EXIT_MS });
      return;
    }

    if (pathname === '/api/integrations') {
      lastPing = Date.now();
      if (req.method === 'GET') {
        const cfg = await INTEGRATIONS.getConfig();
        cfg.autostart = await isAutostartEnabled();
        sendJson(res, 200, { ok: true, config: cfg });
        return;
      }
      if (req.method === 'POST' || req.method === 'PUT') {
        const body = await readBody(req);
        let patch = null;
        try { patch = JSON.parse(body || '{}'); } catch (e) {
          sendJson(res, 400, { ok: false, error: 'invalid-json' });
          return;
        }
        try {
          const cfg = await INTEGRATIONS.updateConfig(patch);
          sendJson(res, 200, { ok: true, config: cfg });
        } catch (e) {
          log('integrations save error ' + (e && e.stack || e));
          sendJson(res, 500, { ok: false, error: String(e && e.message || e) });
        }
        return;
      }
    }

    if (pathname === '/api/mail/latest') {
      lastPing = Date.now();
      const out = await INTEGRATIONS.lastSummary();
      sendJson(res, 200, { ok: true, summary: out.summary });
      return;
    }

    if (pathname === '/api/mail/test') {
      lastPing = Date.now();
      try {
        const out = await INTEGRATIONS.testMail();
        sendJson(res, 200, out);
      } catch (e) {
        log('mail test error ' + (e && e.stack || e));
        sendJson(res, 500, { ok: false, error: String(e && e.message || e) });
      }
      return;
    }

    if (pathname === '/api/mail/summarize') {
      lastPing = Date.now();
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method-not-allowed' });
        return;
      }
      let opts = {};
      try { const b = await readBody(req); if (b) opts = JSON.parse(b); } catch (e) { opts = {}; }
      try {
        const out = await INTEGRATIONS.summarize(opts);
        sendJson(res, 200, out);
      } catch (e) {
        log('mail summarize error ' + (e && e.stack || e));
        sendJson(res, 500, { ok: false, error: String(e && e.message || e) });
      }
      return;
    }

    if (pathname === '/api/ai/test') {
      lastPing = Date.now();
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method-not-allowed' });
        return;
      }
      try {
        const out = await INTEGRATIONS.testAI();
        sendJson(res, 200, out);
      } catch (e) {
        log('ai test error ' + (e && e.stack || e));
        sendJson(res, 500, { ok: false, error: String(e && e.message || e) });
      }
      return;
    }

    /* ---------- 插件 ---------- */
    if (pathname === '/api/plugins') {
      lastPing = Date.now();
      sendJson(res, 200, { ok: true, plugins: await pluginList() });
      return;
    }

    if (pathname === '/api/plugins/start') {
      lastPing = Date.now();
      if (req.method !== 'POST') {
        sendJson(res, 405, { ok: false, error: 'method-not-allowed' });
        return;
      }
      const id = url.searchParams.get('id');
      const list = await readPlugins();
      const p = list.find(function (x) { return x.id === id; });
      if (!p) { sendJson(res, 404, { ok: false, error: 'plugin-not-found' }); return; }
      if (p.kind !== 'web' || !Number(p.port)) {
        sendJson(res, 400, { ok: false, error: 'not-a-web-plugin' });
        return;
      }
      if (await probePort(p.port)) {
        sendJson(res, 200, { ok: true, running: true, reused: true, url: p.url || 'http://127.0.0.1:' + p.port + '/' });
        return;
      }
      const dir = path.join(ROOT, p.dir || '');
      const entry = path.join(dir, p.entry || 'server.mjs');
      try {
        const extraArgs = Array.isArray(p.args) ? p.args.map(String) : [];
        const child = spawn(process.execPath, [entry].concat(extraArgs), {
          cwd: dir, windowsHide: true, detached: true, stdio: 'ignore'
        });
        child.unref();
        rememberPlugin(id, child.pid);
        child.on('exit', function () { forgetPlugin(id); });
        log('plugin start: ' + id + ' pid=' + child.pid + ' entry=' + entry);
      } catch (e) {
        log('plugin start failed: ' + (e && e.stack || e));
        sendJson(res, 500, { ok: false, error: String(e && e.message || e) });
        return;
      }
      let up = false;
      for (let i = 0; i < 40; i++) {
        await new Promise(function (r) { setTimeout(r, 250); });
        if (await probePort(p.port)) { up = true; break; }
      }
      sendJson(res, 200, {
        ok: true, running: up,
        url: p.url || 'http://127.0.0.1:' + p.port + '/'
      });
      return;
    }

    if (pathname === '/api/pet/desktop') {
      lastPing = Date.now();
      let alive = false;
      let starting = false;
      try {
        const info = await stat(path.join(DATA_DIR, 'desktop-pet.alive'));
        alive = Date.now() - info.mtimeMs < 15000;
      } catch (e) { alive = false; }
      /* alive 是桌宠显示后每 2 秒写的心跳；pid 在窗口显示前就写好了。
         桌宠刚启动、心跳还没到时，告诉页面「starting」，让页面内页宠先别出来。 */
      if (!alive) {
        try {
          const pidPath = path.join(DATA_DIR, 'desktop-pet.pid');
          const pidInfo = await stat(pidPath);
          const pid = Number(String(await readFile(pidPath, 'utf8')).trim());
          if (pid > 0 && pid !== process.pid && Date.now() - pidInfo.mtimeMs < 30000) {
            try { process.kill(pid, 0); starting = true; } catch (e) { starting = false; }
          }
        } catch (e) { starting = false; }
      }
      sendJson(res, 200, { ok: true, alive: alive, starting: starting });
      return;
    }

    if (pathname === '/api/pet/state') {
      lastPing = Date.now();
      try {
        const raw = await readFile(DATA_FILE, 'utf8').then(JSON.parse).catch(function () { return null; });
        if (!raw) {
          sendJson(res, 200, { ok: true, empty: true });
          return;
        }
        const settings = raw.settings || {};
        let tz = settings.timezone && settings.timezone !== 'auto' ? settings.timezone : null;
        const d = new Date();
        let p = { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate(), hour: d.getHours(), minute: d.getMinutes() };
        if (tz) {
          try {
            const parts = {};
            new Intl.DateTimeFormat('en-CA', {
              timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
              hour: '2-digit', minute: '2-digit', hour12: false
            }).formatToParts(d).forEach(function (x) { if (x.type !== 'literal') parts[x.type] = x.value; });
            p = { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), hour: Number(parts.hour) % 24, minute: Number(parts.minute) };
          } catch (e) { /* fallback local */ }
        }
        const pad = function (n) { return n < 10 ? '0' + n : String(n); };
        const today = p.year + '-' + pad(p.month) + '-' + pad(p.day);
        const tasks = (raw.tasks || []).filter(function (t) { return t.date === today; });
        const done = tasks.filter(function (t) { return t.status === 'done'; });
        const t = raw.timer || {};
        const running = !!t.running && !!Number(t.startEpoch);
        const elapsed = Math.max(0, Number(t.accumulatedMs) || 0) + (running ? Math.max(0, Date.now() - Number(t.startEpoch)) : 0);
        const minutes = Math.max(1, Number(t.minutes) || 25);
        const limit = minutes * 60000;
        const remaining = t.mode === 'countup' ? elapsed : Math.max(0, limit - elapsed);
        const customText = String((raw.settings && raw.settings.pet && raw.settings.pet.customText) || '');
        const rawLines = (raw.settings && raw.settings.pet && raw.settings.pet.lines && typeof raw.settings.pet.lines === 'object') ? raw.settings.pet.lines : {};
        const petLineSets = {};
        ['idle', 'tasks', 'focus', 'pet', 'focusStart', 'focusHalf', 'focusDone', 'hello', 'late'].forEach(function (key) {
          if (Array.isArray(rawLines[key])) {
            const arr = rawLines[key].map(function (s) { return String(s == null ? '' : s).trim(); }).filter(Boolean).slice(0, 50);
            if (arr.length) petLineSets[key] = arr;
          }
        });
        if (!Object.keys(petLineSets).length && customText) {
          petLineSets.idle = customText.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 50);
        }
        const petLines = petLineSets.idle || [];
        sendJson(res, 200, {
          ok: true,
          now: { hour: p.hour, minute: p.minute },
          today: { total: tasks.length, done: done.length, left: tasks.length - done.length },
          petLineSets: petLineSets,
          petLines: petLines,
          timer: {
            running: running,
            mode: t.mode === 'countup' ? 'countup' : 'countdown',
            minutes: minutes,
            elapsedMs: elapsed,
            displaySec: Math.round(remaining / 1000),
            done: t.mode !== 'countup' && elapsed >= limit
          }
        });
      } catch (e) {
        sendJson(res, 500, { ok: false, error: String(e && e.message || e) });
      }
      return;
    }

    await serveStatic(res, pathname);
  } catch (e) {
    log('request error ' + (e && e.stack ? e.stack : String(e)));
    sendJson(res, 500, { ok: false, error: String(e && e.message || e) });
  }
});

server.on('error', function (err) {
  if (err && err.code === 'EADDRINUSE') {
    console.log('[工作台] 端口 ' + PORT + ' 已被占用，可能已经开着一个窗口了。');
    process.exit(0);
  }
  console.error('[工作台] 服务启动失败：', err);
  process.exit(1);
});

server.listen(PORT, HOST, function () {
  /* 只有真正在监听的这个实例才有资格接管/停止扩展 */
  canOwnPlugins = true;
  adoptPreviousPlugins();
  console.log('[工作台] 已启动：http://' + HOST + ':' + PORT + '/');
  console.log('[工作台] 数据文件：' + DATA_FILE);
  log('started port=' + PORT + ' data=' + DATA_FILE);
});

/* 注意：服务常驻，不因为“一段时间没请求”就退出。
   之前 5 分钟自动退出的逻辑会在电脑睡眠/窗口被系统冻结时误杀服务，
   导致页面还开着却保存失败。关闭窗口后想停服务请双击「停止桌面版.cmd」。 */
setInterval(function () {
  if (Date.now() - lastPing > 24 * 60 * 60 * 1000) {
    log('idle 24h, still alive (keep running until manual stop)');
    lastPing = Date.now();
  }
}, 60 * 60 * 1000).unref();

// 窗口关闭后 25 秒内没有页面重新打开就自动退出，释放 Node 服务内存
setInterval(function () {
  if (pendingExitAt && Date.now() >= pendingExitAt) {
    log('page closed for ' + Math.round(EXIT_MS / 1000) + 's, exiting to free memory');
    process.exit(0);
  }
}, 500).unref();

process.on('SIGINT', function () { log('stopped by SIGINT').then(function () { process.exit(0); }); });
process.on('SIGTERM', function () { log('stopped by SIGTERM').then(function () { process.exit(0); }); });
process.on('uncaughtException', function (err) {
  log('uncaught: ' + (err && err.stack ? err.stack : String(err))).then(function () { process.exit(1); });
});
process.on('unhandledRejection', function (err) {
  log('unhandled rejection: ' + (err && err.stack ? err.stack : String(err))).then(function () { process.exit(1); });
});
