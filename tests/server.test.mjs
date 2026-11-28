/*
 * Local server integration test.
 *
 * Covers the two failure modes that mattered most in this project:
 *  1. state persistence always writes the exact state back;
 *  2. a page refresh / reopened window cannot be killed by a late
 *     window-closing beacon (the bug that made the UI show "save failed"
 *     while the page was still open).
 *
 * Run with: node tests/server.test.mjs
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const NODE = process.execPath;
const EXIT_MS = 1500;
const dataDir = mkdtempSync(join(tmpdir(), 'life-workbench-test-'));
let server = null;
let failures = 0;

function check(name, condition, extra) {
  if (condition) {
    console.log('  ok  ' + name);
  } else {
    failures += 1;
    console.log('  FAIL ' + name + (extra === undefined ? '' : ' -> ' + JSON.stringify(extra)));
  }
}

async function freePort() {
  return await new Promise((resolve, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

function startServer(port) {
  server = spawn(NODE, [join(ROOT, 'server.mjs')], {
    cwd: ROOT,
    env: Object.assign({}, process.env, {
      WORKBENCH_PORT: String(port),
      WORKBENCH_DATA_DIR: dataDir,
      WORKBENCH_EXIT_MS: String(EXIT_MS)
    }),
    stdio: 'ignore'
  });
}

async function get(port, path) {
  const res = await fetch('http://127.0.0.1:' + port + path, {
    signal: AbortSignal.timeout(1500)
  });
  return res;
}

async function health(port) {
  try {
    return (await get(port, '/api/health')).ok;
  } catch {
    return false;
  }
}

async function waitForHealth(port) {
  for (let i = 0; i < 50; i++) {
    if (await health(port)) return true;
    await sleep(150);
  }
  return false;
}

async function post(port, path) {
  try {
    const res = await fetch('http://127.0.0.1:' + port + path, {
      method: 'POST',
      signal: AbortSignal.timeout(1500)
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function main() {
  const port = await freePort();
  startServer(port);
  check('server starts and answers /api/health', await waitForHealth(port));

  const index = await get(port, '/');
  check('index.html is served', index.ok && (await index.text()).includes('我的工作台'));

  const config = await get(port, '/app-config.js');
  const configText = await config.text();
  check('file mode config injected by server', configText.includes('__WORKBENCH_FILE_MODE__ = true'));

  const sample = {
    version: 7,
    tasks: [{ id: 'task-1', title: 'round-trip', date: '2026-01-01', status: 'todo' }],
    settings: {},
    meta: {}
  };
  const put = await fetch('http://127.0.0.1:' + port + '/api/state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(sample)
  });
  check('PUT /api/state succeeds', put.ok);

  const saved = await (await get(port, '/api/state')).json();
  check('GET /api/state returns the same task', saved.tasks && saved.tasks[0] && saved.tasks[0].title === 'round-trip');
  const onDisk = JSON.parse(readFileSync(join(dataDir, 'workbench.json'), 'utf8'));
  check('state is persisted to workbench.json', onDisk.tasks[0].title === 'round-trip');

  // Simulate a page refresh: the old page sends "closing", the new page
  // sends "open" a moment later. The server must not exit afterwards.
  check('window-closing accepted', await post(port, '/api/window-closing'));
  await sleep(250);
  check('window-open accepted', await post(port, '/api/window-open'));
  await sleep(EXIT_MS + 900);
  check('reopened page keeps the server alive', await health(port));

  // With no page left, the server should exit after the grace period.
  check('window-closing accepted again', await post(port, '/api/window-closing'));
  await sleep(EXIT_MS + 1200);
  check('server exits after the page is really gone', !(await health(port)));

  server = null;
}

try {
  await main();
} catch (error) {
  failures += 1;
  console.error('FAILED:', error);
} finally {
  try { if (server) server.kill(); } catch { /* already gone */ }
  await sleep(250);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* ignore */ }
  console.log(failures === 0 ? '\nALL SERVER TESTS PASSED' : '\n' + failures + ' TEST(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
}
