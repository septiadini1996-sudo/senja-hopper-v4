// Capture the four staged screenshots in headless Chrome at 1280×720 and
// encode them as JPEGs under the gate's 256 KiB cap.
// Run: node tests/capture-shots.mjs

import { createServer } from 'node:http';
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const CHROME = '/home/hatch/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell';
const FFMPEG = '/home/hatch/.cache/ms-playwright/ffmpeg-1013/ffmpeg-linux';
const PORT = 8903;
const CDP = 9335;

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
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
  '--user-data-dir=/tmp/senja-shots-profile', '--window-size=1280,720', '--force-device-scale-factor=1', 'about:blank',
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl = null;
for (let i = 0; i < 40 && !wsUrl; i++) {
  try { const l = await (await fetch(`http://127.0.0.1:${CDP}/json/list`)).json(); wsUrl = l.find((t) => t.type === 'page').webSocketDebuggerUrl; } catch { await sleep(250); }
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let id = 0; const pend = new Map();
ws.addEventListener('message', (ev) => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m.result); pend.delete(m.id); } });
const cdp = (method, params = {}) => new Promise((res) => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });

await cdp('Page.enable');
mkdirSync(join(root, 'screenshots'), { recursive: true });
const names = ['1-cover.jpg', '2-delivered.jpg', '3-campaign.jpg', '4-controls.jpg'];
for (let n = 1; n <= 4; n++) {
  await cdp('Page.navigate', { url: `http://127.0.0.1:${PORT}/game/index.html?shot=${n}` });
  await sleep(1400);
  const shot = await cdp('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const outPath = join(root, 'screenshots', names[n - 1]);
  // JPEG-encode with the browser's own canvas encoder, stepping quality
  // down until the file fits the gate's 256 KiB cap.
  const convert = await cdp('Runtime.evaluate', {
    expression: `(async () => {
      const img = new Image();
      img.src = 'data:image/png;base64,${shot.data}';
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      let q = 0.92, url = '';
      for (;;) {
        url = c.toDataURL('image/jpeg', q);
        if (url.length * 0.75 <= 262144 || q <= 0.55) break;
        q -= 0.08;
      }
      return { url, q };
    })()`,
    awaitPromise: true,
    returnByValue: true,
  });
  const { url, q } = convert.result.value;
  writeFileSync(outPath, Buffer.from(url.split(',')[1], 'base64'));
  console.log(`${names[n - 1]}: ${statSync(outPath).size} bytes (jpeg q=${q.toFixed(2)})`);
}
chrome.kill('SIGKILL');
server.close();
process.exit(0);
