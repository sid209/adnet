const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const REPO = 'C:\\Users\\Siddharth Office\\Downloads\\ALL UG ADS NETWORK';
const { chromium } = require(REPO + '\\node_modules\\playwright');

const PORT = 8123;
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'adnet-e2e-'));

const srv = spawn(process.execPath, ['server.js'], { cwd: REPO, env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR }), stdio: ['ignore', 'pipe', 'pipe'] });
srv.stderr.on('data', d => process.stderr.write('[server] ' + d));

const wait = ms => new Promise(r => setTimeout(r, ms));
const results = [];
function ok(name, cond, detail) { results.push({ name, pass: !!cond }); console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail !== undefined ? ' :: ' + JSON.stringify(detail) : '')); }

(async () => {
  await wait(800);
  const browser = await chromium.launch({ headless: true, executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  await ctx.addInitScript(base => {
    window.ADNET_ACCOUNT_API = base + '/api/accounts/upsert';
    window.ADNET_ACCOUNTS_API = base + '/api/accounts';
    window.ADNET_STATE_API = base + '/api/state';
    window.ADNET_BALANCE_API = base + '/api/accounts/balance';
    window.ADNET_BLOCK_API = base + '/api/accounts/block';
  }, BASE);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await ctx.route('**/cloudflare.js', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: '/* test override */' }));
  await ctx.route('https://api.ipify.org/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ip: '127.0.0.1' }) }));
  await ctx.route('https://ipwho.is/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, city: 'Test', region: 'Test', country: 'Test' }) }));

  await page.goto(BASE + '/adnet.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => localStorage.getItem('adnet.deviceId'), null, { timeout: 8000 });
  await wait(800);

  // 1) nav items
  const nav = await page.evaluate(() => Array.from(document.querySelectorAll('.nav-item')).map(n => n.dataset.view));
  ok('nav items: dashboard/ad/email/comment/zones/wallet/policy', nav.length === 7 && ['overview','ad','email','comment','zones','wallet','policy'].every(v => nav.includes(v)), nav);

  // helpers
  const rowByName = n => page.evaluate(n => {
    const rows = Array.from(document.querySelectorAll('#campTable tbody tr'));
    const r = rows.find(r => r.innerText.includes(n));
    return r ? r.innerText.replace(/\s+/g, ' ') : null;
  }, n);
  const clickRowBtn = (n, act) => page.evaluate(([nm, a]) => {
    const tr = Array.from(document.querySelectorAll('#campTable tbody tr')).find(r => r.innerText.includes(nm));
    if(!tr) return null;
    const b = tr.querySelector('button[data-act="' + a + '"]');
    if(!b) return null;
    b.click();
    return 'clicked';
  }, [n, act]);
  const tableRowTexts = () => page.evaluate(() => Array.from(document.querySelectorAll('#campTable tbody tr')).map(r => r.innerText.replace(/\s+/g, ' ').slice(0, 220)))

  // 2) add balance
  await page.click('#btnAddBalance');
  await page.click('#amountPresets [data-amount="1000"]');
  await page.click('#btnConfirmBalance');
  await wait(1200);

  // 3) create ad campaign via #btnNewAd
  await page.click('#btnNewAd');
  await page.waitForSelector('#campModal.open');
  const adModal = await page.evaluate(() => ({
    title: document.querySelector('#campModal .modal-head h3').textContent,
    noTypePicker: !document.querySelector('#ctypeRow'),
    adFormat: Array.from(document.querySelectorAll('#fFormat option')).some(o => o.value === 'native'),
    networkVisible: getComputedStyle(document.querySelector('#networkField')).display !== 'none'
  }));
  ok('ad create flow: fixed type, ad format, network field', adModal.title === 'New Ad Campaign' && adModal.noTypePicker && adModal.adFormat && adModal.networkVisible, adModal);
  await page.fill('#fName', 'Ad E2E');
  await page.click('#btnSaveCampaign');
  await wait(700);

  // 4) create email campaign via #btnNewEmail
  await page.click('#btnNewEmail');
  await page.waitForSelector('#campModal.open');
  const emailModal = await page.evaluate(() => ({
    title: document.querySelector('#campModal .modal-head h3').textContent,
    topicVisible: getComputedStyle(document.querySelector('#emailTopicField')).display !== 'none',
    networkHidden: getComputedStyle(document.querySelector('#networkField')).display === 'none'
  }));
  ok('email create flow: fixed type, topic field, network hidden', emailModal.title === 'New Email Marketing' && emailModal.topicVisible && emailModal.networkHidden, emailModal);
  const topicSel = await page.$('#topicRow .chip[data-topic]');
  if (topicSel) { await topicSel.click(); await wait(300); } else { ok('email topic chips present', false, 'none'); }
  await page.fill('#fName', 'Email E2E');
  await page.click('#btnSaveCampaign');
  await wait(700);

  // 5) create comment campaign via #btnNewComment
  await page.click('#btnNewComment');
  await page.waitForSelector('#campModal.open');
  const commentModal = await page.evaluate(() => ({
    title: document.querySelector('#campModal .modal-head h3').textContent,
    networkVisible: getComputedStyle(document.querySelector('#networkField')).display !== 'none'
  }));
  ok('comment create flow: fixed type, network field', commentModal.title === 'New Comment Marketing' && commentModal.networkVisible, commentModal);
  const netSel = await page.$('#networkRow .chip[data-network]');
  if (netSel) { await netSel.click(); await wait(300); } else { ok('comment network chips present', false, 'none'); }
  await page.fill('#fName', 'Comment E2E');
  await page.click('#btnSaveCampaign');
  await wait(700);

  // 6) rows on dashboard
  await wait(500);
  let rows = await tableRowTexts();
  ok('three campaigns created', rows.length === 3, rows);
  ok('rows contain the three campaign names', rows.every(t => t.includes('Ad E2E') || t.includes('Email E2E') || t.includes('Comment E2E')), rows);
  ok('each row shows testing label', rows.every(t => t.toLowerCase().includes('testing')), rows);
  ok('each row shows prelander', rows.every(t => t.toLowerCase().includes('auto prelander attached')), rows);

  // 7) nav filtering
  await page.click('.nav-item[data-view="ad"]');
  await wait(400);
  rows = await tableRowTexts();
  ok('ad nav shows only ad campaign', rows.length === 1 && rows[0].includes('Ad E2E'), rows);
  await page.click('.nav-item[data-view="email"]');
  await wait(400);
  rows = await tableRowTexts();
  ok('email nav shows only email campaign', rows.length === 1 && rows[0].includes('Email E2E'), rows);
  await page.click('.nav-item[data-view="comment"]');
  await wait(400);
  rows = await tableRowTexts();
  ok('comment nav shows only comment campaign', rows.length === 1 && rows[0].includes('Comment E2E'), rows);
  await page.click('.nav-item[data-view="overview"]');
  await wait(400);
  rows = await tableRowTexts();
  ok('back to dashboard shows all three again', rows.length === 3, rows);

  // 8) search
  await page.fill('#campSearch', 'E2E');
  await wait(300);
  rows = await tableRowTexts();
  ok('search E2E filters to matching rows', rows.length === 3, rows);
  await page.fill('#campSearch', '');

  // 9) pause ad campaign + status filter
  await clickRowBtn('Ad E2E', 'toggle');
  await wait(500);
  let adRow = await rowByName('Ad E2E');
  ok('ad campaign paused', adRow && adRow.includes('Paused'), adRow);
  await page.click('.chip[data-filter="paused"]');
  await wait(300);
  rows = await tableRowTexts();
  ok('status filter Paused shows only the paused campaign', rows.length === 1, rows);
  await page.click('.chip[data-filter="all"]');
  await wait(300);

  // 10) edit email campaign
  await clickRowBtn('Email E2E', 'edit');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'Email E2E Edited');
  await page.click('#btnSaveCampaign');
  await wait(700);
  const edited = await rowByName('Email E2E Edited');
  ok('email campaign renamed via edit', !!edited, edited);

  // 11) copy comment campaign
  await clickRowBtn('Comment E2E', 'copy');
  await wait(700);
  const copyRow = await rowByName('Comment E2E (Copy)');
  ok('copy campaign created as "Comment E2E (Copy)"', !!copyRow, copyRow);

  // 12) zone breakdown allow/block on the ad campaign
  await clickRowBtn('Ad E2E', 'zones');
  await page.waitForSelector('#zbModal.open');
  const zb = await page.evaluate(() => ({
    title: document.querySelector('#zbTitle').textContent,
    toggles: document.querySelectorAll('#zbModal button[data-act="zone-toggle"]').length,
    zid: document.querySelector('#zbModal button[data-act="zone-toggle"]') ? document.querySelector('#zbModal button[data-act="zone-toggle"]').dataset.id : null
  }));
  ok('zone breakdown opens with per-zone toggles', zb.title.includes('Zone breakdown') && zb.toggles > 0 && !!zb.zid, { title: zb.title, toggles: zb.toggles });
  const zid = zb.zid;
  const firstToggle = await page.$('#zbModal button[data-act="zone-toggle"]');
  if (firstToggle) { await firstToggle.click(); await wait(700); }
  let camp = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12'));
    const c = s.campaigns.find(c => (c.name || '').includes('Ad E2E'));
    return c ? { wl: c.whitelist || [], bl: c.blacklist || [] } : null;
  });
  ok('first toggle added zone to whitelist (allow)', camp && camp.wl.includes(zid), { zid, camp });
  const sameToggle = await page.$('#zbModal button[data-act="zone-toggle"]');
  if (sameToggle) { await sameToggle.click(); await wait(700); }
  camp = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12'));
    const c = s.campaigns.find(c => (c.name || '').includes('Ad E2E'));
    return c ? { wl: c.whitelist || [], bl: c.blacklist || [] } : null;
  });
  ok('second click moved zone to blacklist (block)', camp && camp.bl.includes(zid), { zid, camp });
  await page.click('#zbModal [data-close-zb]');

  // 13) wallet view
  await page.click('.nav-item[data-view="wallet"]');
  await wait(400);
  const wallet = await page.evaluate(() => document.querySelector('#view-wallet').innerText.slice(0, 60));
  ok('wallet view renders', wallet.includes('Wallet'), wallet);

  // 14) zones view
  await page.click('.nav-item[data-view="zones"]');
  await wait(400);
  const zoneCount = await page.evaluate(() => document.querySelectorAll('#zoneGrid > *').length);
  ok('zones view renders zone cards', zoneCount > 0, zoneCount);

  ok('no console/page errors', errors.length === 0, errors);
  await ctx.close();
  await browser.close();
  srv.kill();
  const failed = results.filter(r => !r.pass);
  console.log('\nE2E SUMMARY: ' + (results.length - failed.length) + '/' + results.length + ' passed');
  if (failed.length) process.exitCode = 1;
})().catch(e => { console.error('CRASH', e); srv.kill(); process.exit(1); });
