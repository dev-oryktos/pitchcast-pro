'use strict';

const { spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = Number(process.env.SMOKE_PORT) || 3199;
const ROUTES = ['/', '/?obs=1', '/?mode=phone', '/phone.html', '/studio', '/healthz'];
const ROOT = path.resolve(__dirname, '..');
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pitchcast-smoke-'));

function get(route) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: route, timeout: 2000 }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('timeout', () => req.destroy(new Error('request timed out')));
    req.on('error', reject);
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForHealthz(child) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited early with code ${child.exitCode}`);
    try { if (await get('/healthz') === 200) return; } catch (_) { /* not ready yet */ }
    await sleep(100);
  }
  throw new Error('timed out waiting for /healthz');
}

async function stop(child) {
  if (child.exitCode !== null) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) { /* ignore */ } resolve(); }, 3000);
    child.once('exit', () => { clearTimeout(timer); resolve(); });
    try { child.kill('SIGTERM'); } catch (_) { clearTimeout(timer); resolve(); }
  });
}

(async () => {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), PITCHCAST_USER_DATA_DIR: DATA_DIR },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let logs = '';
  child.stdout.on('data', (chunk) => { logs += chunk; });
  child.stderr.on('data', (chunk) => { logs += chunk; });

  try {
    await waitForHealthz(child);
    for (const route of ROUTES) {
      const status = await get(route);
      if (status !== 200) throw new Error(`${route} returned HTTP ${status}`);
      console.log(`  OK ${status} ${route}`);
    }
    console.log('Smoke test passed.');
  } catch (err) {
    console.error('Smoke test failed:', err.message);
    if (logs.trim()) console.error(logs.trim());
    process.exitCode = 1;
  } finally {
    await stop(child);
    try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) { /* ignore */ }
  }
})();
