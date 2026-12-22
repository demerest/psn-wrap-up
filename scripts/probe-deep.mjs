/**
 * Headless-Chrome probe for the wrap-up + deep-stats pages (dev helper).
 * Serves nothing itself: expects `npx vite preview --port 4173` already running.
 * Usage: node scripts/probe-deep.mjs [http://127.0.0.1:4173]
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE_URL = process.argv[2] || 'http://localhost:4173';
const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];
const profile = mkdtempSync(join(tmpdir(), 'psn-probe-'));
const chromePath = CHROME_CANDIDATES.find((p) => existsSync(p)) || CHROME_CANDIDATES[0];

const port = 9377;
const chrome = spawn(
  chromePath || CHROME_CANDIDATES[0],
  [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-gpu',
    'about:blank',
  ],
  { stdio: 'ignore' }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let targets = [];
for (let i = 0; i < 60; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/json/list`);
    targets = await r.json();
    if (targets.some((t) => t.type === 'page')) break;
  } catch {}
  await sleep(250);
}
const page = targets.find((t) => t.type === 'page');
if (!page) {
  console.error('no CDP page target');
  process.exit(1);
}
const ws = new WebSocket(page.webSocketDebuggerUrl);
let msgId = 0;
const pending = new Map();
const consoleErrors = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    pending.get(m.id)(m.result || {});
    pending.delete(m.id);
  }
  if (m.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(m.params?.exceptionDetails?.exception?.description || m.params?.exceptionDetails?.text);
  }
};
const send = (method, params = {}) =>
  new Promise((res) => {
    const id = ++msgId;
    pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });
await new Promise((r) => {
  ws.onopen = r;
});
await send('Page.enable');
await send('Runtime.enable');

const evalJSON = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return r?.result?.value;
};

async function probe(url, width, height, label, shotPath) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  await send('Page.navigate', { url });
  await sleep(6000);
  const info = await evalJSON(`(() => {
    const de = document.documentElement;
    const overflowing = [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && (r.right > de.clientWidth + 1 || r.left < -1);
    }).slice(0, 6).map((el) => el.className && String(el.className).slice(0, 40) || el.tagName);
    return {
      title: document.title,
      sections: document.querySelectorAll('section.card').length,
      heatCells: document.querySelectorAll('svg.heatmap rect').length,
      shots: document.querySelectorAll('img.shot').length,
      brokenShots: [...document.querySelectorAll('img.shot')].filter((i) => i.complete && i.naturalWidth === 0).length,
      hiddenShots: [...document.querySelectorAll('img.shot')].filter((i) => i.style.display === 'none').length,
      bars: document.querySelectorAll('.bar > span[data-w]').length,
      overflowX: de.scrollWidth - de.clientWidth,
      overflowing,
      hasBackLink: Boolean(document.querySelector('a[href="index.html"]')),
      couplets: document.querySelectorAll('.epic-couplet').length,
      deeds: document.querySelectorAll('.epic-deed').length,
      footLink: Boolean(document.querySelector('footer a[href="deep.html"]')),
      bodyText: document.body.innerText.slice(0, 80),
    };
  })()`);
  const shotInfo = await evalJSON(`(async () => {
    const first = document.querySelector('img.shot');
    if (!first) return null;
    first.scrollIntoView({ block: 'center' });
    await new Promise((r) => setTimeout(r, 5000));
    const imgs = [...document.querySelectorAll('img.shot')];
    return {
      loaded: imgs.filter((i) => i.naturalWidth > 0).length,
      hidden: imgs.filter((i) => i.style.display === 'none').length,
      total: imgs.length,
    };
  })()`);
  console.log(label, JSON.stringify({ ...info, shotInfo }, null, 1));
  if (shotPath) {
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    if (shot?.data) writeFileSync(shotPath, Buffer.from(shot.data, 'base64'));
  }
  return info;
}

await probe(`${BASE_URL}/psn-wrap-up/deep.html`, 1280, 900, 'DEEP@1280', join(process.cwd(), 'probe-deep-desktop.png'));
await probe(`${BASE_URL}/psn-wrap-up/deep.html`, 412, 900, 'DEEP@412', join(process.cwd(), 'probe-deep-mobile.png'));
await probe(`${BASE_URL}/psn-wrap-up/`, 1280, 900, 'MAIN@1280', null);
await probe(`${BASE_URL}/psn-wrap-up/ballad.html`, 1280, 900, 'BALLAD@1280', join(process.cwd(), 'probe-ballad-desktop.png'));
await probe(`${BASE_URL}/psn-wrap-up/ballad.html`, 412, 900, 'BALLAD@412', null);

console.log('consoleErrors:', JSON.stringify(consoleErrors.slice(0, 5)));
ws.close();
chrome.kill();
await sleep(1500);
try {
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
} catch {
  console.warn(`probe profile left behind: ${profile}`);
}
process.exit(0);