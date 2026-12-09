/**
 * MON-120 — records the demo video against the real Aevum testnet.
 *
 * A scripted browser drives the built app. Its wallet is a small EIP-1193
 * shim that signs locally with the demo role keys from .env, so every
 * transaction in the video is real and on chain. The agent scene runs the
 * real agent (agent/index.js) and shows its output.
 *
 *   npm run app:build
 *   node scripts/demo/record.js            # writes demo/paygate-demo.webm
 *
 * Needs playwright-core and a Chromium: PLAYWRIGHT_CORE=<path> CHROME=<path>.
 */
require('dotenv').config();
const path = require('path');
const fs = require('fs');
const http = require('http');
const { execFile } = require('child_process');
const { parseUnits } = require('viem');
const {
  PAYGATE, accountFor, publicClient, walletFor, loadPayGateAbi, txUrl,
} = require('../../agent/chain');

const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core');
const ROOT = path.join(__dirname, '../..');
const DIST = path.join(ROOT, 'app/dist');
const OUT = path.join(ROOT, 'demo');
const PORT = 4173;
const BASE = `http://127.0.0.1:${PORT}/`;

const role = { name: 'MERCHANT' };
const accounts = Object.fromEntries(['MERCHANT', 'CUSTOMER', 'SUBSCRIBER'].map((r) => [r, accountFor(r)]));
const platform = accountFor('PLATFORM');
const log = [];
const t0 = Date.now();
const mark = (scene) => { log.push({ at: ((Date.now() - t0) / 1000).toFixed(1), scene }); console.log(`[${log.at(-1).at}s] ${scene}`); };

/* ---- static server for app/dist ---------------------------------------- */
function serve() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
  return http.createServer((req, res) => {
    let f = path.join(DIST, decodeURIComponent(req.url.split('?')[0]));
    if (f.endsWith('/')) f += 'index.html';
    if (!f.startsWith(DIST) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  }).listen(PORT, '127.0.0.1');
}

/* ---- the wallet shim ---------------------------------------------------- */
async function walletRequest(method, params) {
  const account = accounts[role.name];
  switch (method) {
    case 'eth_requestAccounts':
    case 'eth_accounts': return [account.address];
    case 'eth_chainId': return '0xabe5';
    case 'net_version': return '44005';
    case 'wallet_switchEthereumChain':
    case 'wallet_addEthereumChain': return null;
    case 'eth_sendTransaction': {
      const tx = params[0];
      const hash = await walletFor(account).sendTransaction({
        account, to: tx.to, data: tx.data, value: tx.value ? BigInt(tx.value) : 0n,
        gas: tx.gas ? BigInt(tx.gas) : undefined,
      });
      return hash;
    }
    default: return publicClient.request({ method, params });
  }
}

const INIT = `
(() => {
  const listeners = {};
  window.ethereum = {
    isDemoWallet: true,
    request: ({ method, params }) => window.__wallet(method, params || []),
    on: (e, f) => { (listeners[e] = listeners[e] || []).push(f); },
    removeListener: (e, f) => { listeners[e] = (listeners[e] || []).filter((x) => x !== f); },
  };
  window.__emit = (e, v) => (listeners[e] || []).forEach((f) => f(v));
  const info = { uuid: 'demo-wallet', name: 'Demo wallet', icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>', rdns: 'demo.paygate' };
  const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: Object.freeze({ info, provider: window.ethereum }) }));
  window.addEventListener('eip6963:requestProvider', announce);
  announce();

  // Overlay: cursor dot, caption bar, terminal panel.
  addEventListener('DOMContentLoaded', () => {
    const css = document.createElement('style');
    css.textContent = \`
      #demo-cursor { position: fixed; z-index: 99999; width: 18px; height: 18px; margin: -9px 0 0 -9px; border-radius: 50%;
        background: rgba(255,255,255,.85); box-shadow: 0 0 0 3px rgba(0,0,0,.35); pointer-events: none; transition: transform .08s; }
      #demo-cursor.down { transform: scale(.7); }
      #demo-caption { position: fixed; z-index: 99998; left: 50%; bottom: 28px; transform: translateX(-50%); max-width: 900px;
        padding: 12px 20px; border-radius: 10px; background: rgba(10,10,12,.92); color: #f4f4f5; font: 500 19px/1.4 Inter, system-ui, sans-serif;
        border: 1px solid rgba(212,255,0,.45); text-align: center; pointer-events: none; opacity: 0; transition: opacity .3s; }
      #demo-caption.on { opacity: 1; }
      #demo-term { position: fixed; z-index: 99997; left: 20px; top: 76px; width: 600px; max-height: 70vh; overflow: hidden;
        padding: 14px 16px; border-radius: 10px; background: rgba(8,8,10,.95); border: 1px solid #333; color: #d4d4d8;
        font: 12.5px/1.5 ui-monospace, 'Geist Mono', monospace; white-space: pre-wrap; display: none; pointer-events: none; }
      #demo-term .t-head { color: #a1a1aa; margin-bottom: 6px; }
      #demo-term .ok { color: #c6f432; } #demo-term .no { color: #fb923c; } #demo-term .bad { color: #f87171; }\`;
    document.head.appendChild(css);
    for (const id of ['demo-cursor', 'demo-caption', 'demo-term']) {
      const d = document.createElement('div'); d.id = id; document.body.appendChild(d);
    }
    addEventListener('mousemove', (e) => { const c = document.getElementById('demo-cursor'); c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => document.getElementById('demo-cursor').classList.add('down'), true);
    addEventListener('mouseup', () => document.getElementById('demo-cursor').classList.remove('down'), true);
  });
})();`;

/* ---- helpers ----------------------------------------------------------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function caption(page, text, hold = 0) {
  await page.evaluate((t) => {
    const c = document.getElementById('demo-caption');
    if (!t) { c.classList.remove('on'); return; }
    c.textContent = t; c.classList.add('on');
  }, text);
  if (hold) await sleep(hold);
}

async function term(page, lines, title) {
  await page.evaluate(({ lines, title }) => {
    const t = document.getElementById('demo-term');
    if (!lines) { t.style.display = 'none'; return; }
    t.style.display = 'block';
    t.innerHTML = '';
    const h = document.createElement('div'); h.className = 't-head'; h.textContent = title || ''; t.appendChild(h);
    for (const l of lines.slice(-26)) {
      const d = document.createElement('div');
      d.className = /PAID/.test(l) ? 'ok' : /REFUSE/.test(l) ? 'no' : /CHAIN REFUSED|Mandate[A-Z][a-zA-Z]+[(]/.test(l) ? 'bad' : '';
      d.textContent = l; t.appendChild(d);
    }
  }, { lines, title });
}

async function go(page, hash) {
  await caption(page, null);
  await page.evaluate((h) => { location.hash = h; window.scrollTo({ top: 0 }); }, hash);
  await sleep(1800);
}

async function asRole(page, name) {
  role.name = name;
  await page.evaluate((a) => window.__emit && window.__emit('accountsChanged', [a]), accounts[name].address);
  await sleep(400);
}

async function click(page, locator, pause = 700) {
  await locator.scrollIntoViewIfNeeded();
  await locator.hover();
  await sleep(350);
  await locator.click();
  await sleep(pause);
}

async function type(page, locator, text) {
  await locator.scrollIntoViewIfNeeded();
  await locator.click();
  await locator.fill('');
  await locator.pressSequentially(text, { delay: 45 });
  await sleep(300);
}

async function connect(page) {
  const btn = page.getByRole('button', { name: /^Connect wallet$/ }).last();
  if (await btn.count()) {
    await click(page, btn, 900);
    const pick = page.getByRole('button', { name: /Demo wallet/ });
    if (await pick.count()) await click(page, pick.first(), 900);
  }
  await page.getByText(/Disconnect/).first().waitFor({ timeout: 15000 }).catch(() => {});
}

async function smoothScroll(page, to, ms = 2500) {
  await page.evaluate(async ({ to, ms }) => {
    const from = scrollY; const start = performance.now();
    await new Promise((done) => {
      const step = (now) => { const k = Math.min(1, (now - start) / ms); scrollTo(0, from + (to - from) * (0.5 - Math.cos(Math.PI * k) / 2)); k < 1 ? requestAnimationFrame(step) : done(); };
      requestAnimationFrame(step);
    });
  }, { to, ms });
}

function runAgent(args, onLine) {
  return new Promise((resolve) => {
    const p = execFile('node', [path.join(ROOT, 'agent/index.js'), ...args], { cwd: ROOT, env: process.env });
    let buf = '';
    p.stdout.on('data', (d) => { buf += d; const parts = buf.split('\n'); buf = parts.pop(); parts.forEach(onLine); });
    p.stderr.on('data', (d) => String(d).split('\n').filter(Boolean).forEach(onLine));
    p.on('close', () => { if (buf) onLine(buf); resolve(); });
  });
}

async function merchantIntent(amount, ref) {
  const abi = loadPayGateAbi();
  const m = accounts.MERCHANT;
  const { request, result } = await publicClient.simulateContract({
    account: m, address: PAYGATE, abi, functionName: 'createIntent',
    args: [m.address, parseUnits(amount, 6), BigInt(Math.floor(Date.now() / 1000) + 3600), 0n, [], [], ref],
  });
  const hash = await walletFor(m).writeContract(request);
  await publicClient.waitForTransactionReceipt({ hash });
  return result;
}

/* ---- the film ---------------------------------------------------------- */
async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const server = serve();
  const browser = await chromium.launch({ executablePath: process.env.CHROME });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1,
    recordVideo: { dir: OUT, size: { width: 1280, height: 800 } },
  });
  await context.exposeFunction('__wallet', (m, p) => walletRequest(m, p).catch((e) => { throw new Error(e.shortMessage || e.message); }));
  await context.addInitScript(INIT);
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('pageerror', e.message));

  try {
    /* 1. What it is */
    mark('overview');
    await page.goto(BASE, { waitUntil: 'networkidle' });
    await sleep(800);
    await caption(page, 'PayGate: a payment becomes an object on chain — amount, recipient, expiry, refund window, split.', 4500);
    await smoothScroll(page, 650, 3000);
    await caption(page, 'Live on QDay Aevum testnet (chain 44005), settling in tUSD8. Every transaction in this video is real.', 4000);
    await smoothScroll(page, 0, 1200);

    /* 2. Merchant creates two intents */
    mark('merchant');
    await go(page, '#/merchant');
    await caption(page, 'The merchant connects and creates a payment intent.');
    await asRole(page, 'MERCHANT');
    await connect(page);
    const paidTo = page.getByLabel(/Paid to/i);
    await type(page, paidTo, accounts.MERCHANT.address);
    await type(page, page.getByLabel(/Amount/i), '0.01');
    await caption(page, 'Settlement is split 70/30 between the shop and a partner — enforced by the contract, not a promise.');
    await click(page, page.getByRole('button', { name: /Add recipient/ }));
    await type(page, page.getByLabel('Recipient 1 address'), accounts.MERCHANT.address);
    await type(page, page.getByLabel('Recipient 1 basis points'), '7000');
    await click(page, page.getByRole('button', { name: /Add recipient/ }));
    await type(page, page.getByLabel('Recipient 2 address'), platform.address);
    await type(page, page.getByLabel('Recipient 2 basis points'), '3000');
    await type(page, page.getByLabel(/Reference/i), 'Riso print A2');
    await caption(page, 'A 60-second refund window for the demo. Until it closes, the payer can take the money back.');
    await click(page, page.getByRole('button', { name: /^Create intent$/ }), 500);
    const linkField = page.getByLabel(/Pay link/i);
    await linkField.waitFor({ timeout: 60000 });
    const linkA = await linkField.inputValue();
    const idA = linkA.split('/pay/')[1];
    await caption(page, 'The intent is on chain. The merchant sends this link.', 2500);

    // A second, plain intent for the refund scene.
    await type(page, page.getByLabel(/Reference/i), 'Tote bag');
    for (const n of [2, 1]) await click(page, page.getByRole('button', { name: `Remove recipient ${n}` }), 300);
    await click(page, page.getByRole('button', { name: /^Create intent$/ }), 500);
    await page.waitForFunction((prev) => {
      const el = document.querySelector('input[aria-label*="Pay link" i], #f-pay-link');
      return el && el.value && !el.value.endsWith(prev);
    }, idA, { timeout: 60000 }).catch(() => {});
    const idB = (await page.getByLabel(/Pay link/i).inputValue()).split('/pay/')[1];
    await smoothScroll(page, 900, 1500);
    await caption(page, 'Both intents show as PENDING in the merchant desk.', 2500);

    /* 3. Customer pays A */
    mark('pay A');
    await asRole(page, 'CUSTOMER');
    await go(page, `#/pay/${idA}`);
    await caption(page, 'The customer opens the link and sees exactly what they are paying and who gets it.', 3000);
    await connect(page);
    const approve = page.getByRole('button', { name: /Approve tUSD8/ });
    if (await approve.count()) {
      await caption(page, 'Step one: approve exactly 0.01 tUSD8 — not an unlimited allowance.');
      await click(page, approve, 500);
      await page.getByRole('button', { name: /^Pay / }).waitFor({ timeout: 60000 });
    }
    await caption(page, 'Step two: pay. The contract checks it received exactly the amount.');
    await click(page, page.getByRole('button', { name: /^Pay / }), 500);
    await page.getByText('PAID', { exact: true }).first().waitFor({ timeout: 60000 });
    await caption(page, 'PAID. The money now sits in the contract while the 60-second refund window runs.', 3500);
    const paidAAt = Date.now();

    /* 4. Customer pays B and refunds it */
    mark('pay + refund B');
    await go(page, `#/pay/${idB}`);
    await caption(page, 'A second order. The customer pays, then changes their mind.');
    const approveB = page.getByRole('button', { name: /Approve tUSD8/ });
    if (await approveB.count()) { await click(page, approveB, 500); await page.getByRole('button', { name: /^Pay / }).waitFor({ timeout: 60000 }); }
    await click(page, page.getByRole('button', { name: /^Pay / }), 500);
    await page.getByRole('button', { name: /^Refund / }).waitFor({ timeout: 60000 });
    await sleep(1200);
    await caption(page, 'Inside the window, one click returns the full amount. No support ticket, no merchant approval.');
    await click(page, page.getByRole('button', { name: /^Refund / }), 500);
    await page.getByText('REFUNDED', { exact: true }).first().waitFor({ timeout: 60000 });
    await caption(page, 'REFUNDED, on chain.', 2500);

    /* 5. Agent with a budget */
    mark('agent');
    await go(page, '#/agent');
    await caption(page, 'Now an AI agent. The customer gives it a budget — not their key.');
    await connect(page);
    const capField = page.getByLabel(/Cap per period/i);
    await type(page, capField, '0.02');
    await caption(page, '0.02 tUSD8 per hour, for one day, only to this merchant. PayGate enforces all three.');
    await sleep(1500);
    await click(page, page.getByRole('button', { name: /^Grant / }), 500);
    await page.getByText(/Left this period/).waitFor({ timeout: 90000 });
    await sleep(1500);
    const abi = loadPayGateAbi();
    const ids = await publicClient.readContract({ address: PAYGATE, abi, functionName: 'mandatesOfPayer', args: [accounts.CUSTOMER.address] });
    const mandateId = ids[ids.length - 1];

    await caption(page, 'The merchant bills the agent three times, 0.01 each. The agent runs with its own key.');
    const agentIntents = [];
    for (const r of ['api-call-1', 'api-call-2', 'api-call-3']) agentIntents.push(await merchantIntent('0.01', r));
    const lines = [];
    const show = () => term(page, lines, '$ node agent/index.js --intent <id> --yes');
    const short = (h) => `${h.slice(0, 10)}…${h.slice(-6)}`;
    // The agent's real stdout, trimmed to the lines a viewer needs.
    const compact = (l) => {
      let m;
      if ((m = l.match(/left now\s+(.*)/))) return `budget left   ${m[1]}`;
      if ((m = l.match(/^\s*PAID\s+(0x[0-9a-f]+)/i))) return `PAID          intent ${short(m[1])}`;
      if ((m = l.match(/^\s*REFUSE\s+(0x[0-9a-f]+)/i))) return `REFUSE        intent ${short(m[1])}`;
      if ((m = l.match(/^\s*FORCE\s+(0x[0-9a-f]+)/i))) return `FORCE         intent ${short(m[1])} (sending anyway)`;
      if ((m = l.match(/CHAIN REFUSED\s+(0x[0-9a-f]+)/i))) return `CHAIN REFUSED intent ${short(m[1])}`;
      if ((m = l.match(/(\d[\d.]* tUSD8) — https?:\S+\/tx\/(0x[0-9a-f]+)/i))) return `              ${m[1]} · tx ${short(m[2])}`;
      if ((m = l.match(/^\s+(\d[\d.]* tUSD8 — .*)/))) return `              ${m[1]}`;
      if ((m = l.match(/^\s+(Mandate[A-Z]\w+\(.*)/))) return `              ${m[1].replace(/0x[0-9a-f]{64}/gi, (h) => short(h))}`;
      return null;
    };
    const feed = (l) => { const c = compact(l); if (c) { lines.push(c); show(); } };
    process.env.AGENT_MANDATE_ID = mandateId;
    for (const id of agentIntents) {
      lines.push('');
      await runAgent(['--intent', id, '--yes'], feed);
      await sleep(2500);
    }
    await caption(page, 'Two payments go through. The third is refused: the budget for this hour is spent.', 5000);

    await caption(page, 'The customer revokes the budget. It takes effect in the same block.');
    await term(page, null);
    await click(page, page.getByRole('button', { name: /Revoke now/ }), 500);
    await page.getByText(/revoked or expired budget/).waitFor({ timeout: 60000 });
    await sleep(1500);
    const last = await merchantIntent('0.01', 'api-call-4');
    lines.length = 0;
    lines.push('# --force skips the agent\'s own check', '');
    const showForce = () => term(page, lines, '$ node agent/index.js --intent <id> --yes --force');
    await runAgent(['--intent', last, '--yes', '--force'], (l) => { const c = compact(l); if (c) { lines.push(c); showForce(); } });
    await caption(page, 'Even if the agent ignores its own rules, the contract refuses: MandateIsRevoked.', 5500);
    await term(page, null);

    /* 6. Subscription */
    mark('subscribe');
    await asRole(page, 'SUBSCRIBER');
    await go(page, '#/subscribe');
    await caption(page, 'Subscriptions: 0.01 tUSD8 every 60 seconds, pulled by the merchant on schedule.');
    await connect(page);
    await sleep(1200);
    await click(page, page.getByRole('button', { name: /^Subscribe/ }), 500);
    await page.getByRole('button', { name: /Cancel subscription/ }).waitFor({ timeout: 120000 });
    await sleep(1000);
    await caption(page, 'Subscribed: the first charge is taken now, and the next one is scheduled.', 3500);
    await caption(page, 'A failed charge is recorded and retried, never reverted. After three it lapses. Cancel any time:');
    await sleep(1500);
    await click(page, page.getByRole('button', { name: /Cancel subscription/ }), 500);
    await page.getByText(/Cancelled\./).first().waitFor({ timeout: 120000 }).catch(() => {});
    await sleep(2500);

    /* 7. Settle A */
    mark('settle A');
    await asRole(page, 'CUSTOMER');
    const wait = 65_000 - (Date.now() - paidAAt);
    if (wait > 0) await sleep(wait);
    await go(page, `#/pay/${idA}`);
    await caption(page, 'Back to the first order. The refund window has closed, so anyone can settle it.');
    const settle = page.getByRole('button', { name: /^Settle/ });
    await settle.waitFor({ timeout: 60000 });
    await click(page, settle, 500);
    await page.getByText('FINALIZED', { exact: true }).first().waitFor({ timeout: 60000 });
    await caption(page, 'FINALIZED: 3% platform fee, then 70% to the shop and 30% to the partner, in one transaction.', 4500);

    /* 8. Close */
    mark('close');
    await go(page, '#/');
    await smoothScroll(page, 99999, 2500);
    await caption(page, 'PayGate — open source, contracts verified on the Aevum explorer. paygate.brimble.app', 5000);
    await caption(page, null, 800);
  } catch (e) {
    console.error('\n[record] failed:', e.message);
    await page.screenshot({ path: path.join(OUT, 'failure.png') });
    process.exitCode = 1;
  } finally {
    const video = page.video();
    await context.close();
    await browser.close();
    server.close();
    if (video) {
      const src = await video.path();
      const dst = path.join(OUT, 'paygate-demo.webm');
      fs.renameSync(src, dst);
      console.log('video:', dst);
    }
    fs.writeFileSync(path.join(OUT, 'scenes.json'), JSON.stringify(log, null, 2));
  }
}

main();
