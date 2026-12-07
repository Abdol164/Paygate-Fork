/**
 * PayGate embed — MON-117.
 *
 * Drop-in for a merchant's static page. No framework, no build step, no
 * dependency: it renders its own shadow root so the host page's CSS cannot
 * reach in and the widget's CSS cannot leak out.
 *
 *   <script src="https://<host>/paygate-embed.js" defer></script>
 *   <div data-paygate data-intent="0x…" data-amount="100000" data-reference="Order 1042"></div>
 *
 * data-amount is the raw 6-decimal tUSD8 value, the same integer the contract
 * stores — 100000 is 0.10 tUSD8. Formatting a float here would be a rounding
 * bug waiting to happen.
 */
(function () {
  'use strict';

  var APP_ORIGIN = document.currentScript
    ? document.currentScript.src.replace(/\/paygate-embed\.js.*$/, '')
    : '';

  function formatAmount(raw, decimals) {
    var negative = raw < 0n;
    var abs = negative ? -raw : raw;
    var base = BigInt(10) ** BigInt(decimals);
    var whole = abs / base;
    var frac = (abs % base).toString().padStart(decimals, '0').replace(/0+$/, '');
    return (negative ? '-' : '') + whole.toString() + (frac ? '.' + frac : '');
  }

  var CSS = [
    ':host{all:initial}',
    '.pg{display:grid;gap:12px;max-width:340px;padding:24px;',
    'border:1px solid #ddd5c7;border-radius:8px;background:#fff;color:#15181d;',
    "font-family:'Inter Tight',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;",
    'box-shadow:0 1px 2px rgba(21,24,29,.06),0 10px 28px rgba(21,24,29,.07);box-sizing:border-box}',
    '.pg *{box-sizing:border-box}',
    '.hd{display:flex;align-items:center;justify-content:space-between;gap:12px}',
    '.lb{font-size:11px;text-transform:uppercase;letter-spacing:.1em;font-weight:500;color:#6b665e}',
    '.chip{display:inline-flex;align-items:center;gap:6px;padding:3px 10px 3px 8px;border-radius:999px;',
    'font-size:11px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;',
    'color:#9a6a12;background:rgba(232,163,61,.14)}',
    '.chip i{width:6px;height:6px;border-radius:50%;background:currentColor;display:block}',
    ".amt{font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;",
    'font-variant-numeric:tabular-nums;font-size:30px;letter-spacing:-.03em;line-height:1.1}',
    '.unit{font-size:12px;text-transform:uppercase;letter-spacing:.1em;color:#b9761a;margin-left:6px}',
    '.btn{display:flex;align-items:center;justify-content:center;padding:14px 20px;border-radius:5px;',
    'background:#b9761a;color:#fff;font-size:15px;font-weight:600;text-decoration:none;',
    'transition:background 110ms ease;cursor:pointer}',
    '.btn:hover{background:#9c6314}',
    '.ft{margin:0;font-size:11px;line-height:1.5;color:#6b665e}',
  ].join('');

  function mount(host) {
    var intent = host.getAttribute('data-intent') || '';
    var amount = host.getAttribute('data-amount') || '0';
    var reference = host.getAttribute('data-reference') || 'Payment';
    var origin = host.getAttribute('data-origin') || APP_ORIGIN;

    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    var style = document.createElement('style');
    style.textContent = CSS;

    var wrap = document.createElement('div');
    wrap.className = 'pg';
    wrap.innerHTML =
      '<div class="hd"><span class="lb"></span>' +
      '<span class="chip"><i></i>Pending</span></div>' +
      '<div class="amt"><span class="v"></span><span class="unit">tUSD8</span></div>' +
      '<a class="btn" target="_blank" rel="noreferrer">Pay with tUSD8</a>' +
      '<p class="ft">Settled on QDay Aevum. The merchant never holds your keys.</p>';

    wrap.querySelector('.lb').textContent = reference;
    wrap.querySelector('.v').textContent = formatAmount(BigInt(amount), 6);
    wrap.querySelector('.btn').href = origin + '/#/pay/' + encodeURIComponent(intent);

    root.appendChild(style);
    root.appendChild(wrap);
    host.setAttribute('data-paygate-mounted', '');
  }

  function init() {
    var nodes = document.querySelectorAll('[data-paygate]:not([data-paygate-mounted])');
    for (var i = 0; i < nodes.length; i += 1) mount(nodes[i]);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.PayGate = { mount: mount, refresh: init };
})();
