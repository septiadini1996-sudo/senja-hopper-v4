// Real-browser event-flow runner: serves the repo, drives headless Chrome
// over CDP to the game's ?autotest=1 page, and waits for the in-page suite
// (game/src/flowtest.js) to finish. Run: node tests/run-flow.mjs

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const CHROME = process.env.CHROME_BIN
  || '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';
const PORT = 8901;
const CDP = 9333;

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ts': 'text/plain' };
const server = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const path = join(root, url.pathname);
  if (!path.startsWith(root) || !existsSync(path) || statSync(path).isDirectory()) {
    res.writeHead(404); res.end('nf');
    return;
  }
  res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
  res.end(readFileSync(path));
});
await new Promise((r) => server.listen(PORT, r));

const chrome = spawn(CHROME, [
  '--no-sandbox', '--disable-gpu', `--remote-debugging-port=${CDP}`,
  '--user-data-dir=/tmp/senja-flow-profile', '--window-size=1280,720', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pageWsUrl() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch (err) { /* not up yet */ }
    await sleep(250);
  }
  throw new Error('chrome CDP never came up');
}

const ws = new WebSocket(await pageWsUrl());
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let msgId = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg.result);
    pending.delete(msg.id);
  }
});
function cdp(method, params = {}) {
  return new Promise((resolve) => {
    const id = ++msgId;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await cdp('Page.enable');
await cdp('Runtime.enable');
await cdp('Page.navigate', { url: `http://127.0.0.1:${PORT}/game/index.html?autotest=1` });

const deadline = Date.now() + 620000;
let title = '';
while (Date.now() < deadline) {
  await sleep(2000);
  const res = await cdp('Runtime.evaluate', { expression: 'document.title', returnByValue: true });
  title = (res && res.result && res.result.value) || '';
  if (title.startsWith('FLOWTEST-COMPLETE')) break;
  process.stdout.write(`\r  …running (${title || 'boot'})        `);
}
console.log('');
const res = await cdp('Runtime.evaluate', {
  expression: "document.getElementById('flowresults') ? document.getElementById('flowresults').textContent : 'NO RESULTS'",
  returnByValue: true,
});
console.log(res.result.value);
chrome.kill('SIGKILL');
server.close();
const m = /pass=(\d+) fail=(\d+)/.exec(title);
process.exit(m && Number(m[2]) === 0 ? 0 : 1);
