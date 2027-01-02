const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const REPO = __dirname;
const { chromium } = require(REPO + '\\node_modules\\playwright');

const PORT = 8125;
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'adnet-e2ex-'));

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

  // 0) minimum deposit $80
  await page.click('#btnAddBalance');
  await page.fill('#fBalanceAmount', '50');
  await page.click('#btnConfirmBalance');
  await wait(400);
  const lowDeposit = await page.evaluate(() => ({
    modalOpen: document.querySelector('#balanceModal').classList.contains('open'),
    balance: (JSON.parse(localStorage.getItem('adnet.v12') || '{}').balance) || 0,
    toast: document.querySelector('#toasts') ? document.querySelector('#toasts').innerText : ''
  }));
  ok('min deposit $80 enforced', lowDeposit.modalOpen && lowDeposit.balance === 0 && /Minimum deposit is \$80/.test(lowDeposit.toast), lowDeposit);
  await page.fill('#fBalanceAmount', '80');
  await page.click('#btnConfirmBalance');
  await wait(600);
  const atDeposit = await page.evaluate(() => ({
    modalOpen: document.querySelector('#balanceModal').classList.contains('open'),
    balance: (JSON.parse(localStorage.getItem('adnet.v12') || '{}').balance) || 0
  }));
  ok('deposit of $80 accepted', !atDeposit.modalOpen && atDeposit.balance === 80, atDeposit);

  // add another $1000
  await page.click('#btnAddBalance');
  await page.click('#amountPresets [data-amount="1000"]');
  await page.click('#btnConfirmBalance');
  await wait(1000);

  // 1) min budget validation (minimum is $10)
  await page.click('#btnNewAd');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'Low Budget');
  await page.fill('#fBudget', '9');
  await page.click('#btnSaveCampaign');
  await wait(400);
  const lowBudget = await page.evaluate(() => ({
    modalOpen: !!document.querySelector('#campModal.open'),
    toast: document.querySelector('#toasts') ? document.querySelector('#toasts').innerText : ''
  }));
  ok('min budget $10 enforced', lowBudget.modalOpen && lowBudget.toast.includes('Minimum campaign budget'), lowBudget);
  await page.fill('#fBudget', '500');

  // 2) modal tabs: creative / targeting / zones
  await page.click('#campTabs .tab[data-tab="creative"]');
  await wait(200);
  const creativePane = await page.evaluate(() => document.querySelector('#campModal .tab-pane.on').dataset.pane);
  ok('creative tab opens', creativePane === 'creative', creativePane);
  // custom offer mode
  await page.click('#offerModeRow [data-offer-mode="custom"]');
  await wait(200);
  await page.fill('#fOfferUrl', 'https://track.example.com/offer1');
  await page.fill('#fHeadline', 'Big Savings');
  await page.fill('#fBody', 'Limited time offer');
  // targeting tab
  await page.click('#campTabs .tab[data-tab="targeting"]');
  await wait(200);
  const targetingPane = await page.evaluate(() => document.querySelector('#campModal .tab-pane.on').dataset.pane);
  ok('targeting tab opens', targetingPane === 'targeting', targetingPane);
  // zone picking tab
  await page.click('#campTabs .tab[data-tab="zones"]');
  await wait(200);
  const zonePickBefore = await page.evaluate(() => ({
    pane: document.querySelector('#campModal .tab-pane.on').dataset.pane,
    count: document.querySelectorAll('#zonePickList .zone-pick').length,
    summary: document.querySelector('#zonePickSummary').innerText
  }));
  ok('zones tab renders zone picker', zonePickBefore.pane === 'zones' && zonePickBefore.count > 0, { pane: zonePickBefore.pane, count: zonePickBefore.count });
  // allow one zone, block one zone
  await page.click('#zonePickList .zone-pick:first-child [data-zone-act="allow"]');
  await page.click('#zonePickList .zone-pick:nth-child(2) [data-zone-act="block"]');
  await wait(200);
  const zonePickAfter = await page.evaluate(() => document.querySelector('#zonePickSummary').innerText);
  ok('zone picker allow/block updates summary', zonePickAfter.replace(/\s+/g, ' ').includes('Whitelist: 1') && zonePickAfter.replace(/\s+/g, ' ').includes('Blocked: 1'), zonePickAfter);
  // search zones
  const firstName = await page.evaluate(() => document.querySelector('#zonePickList .zone-pick:first-child .zp-name').textContent);
  await page.fill('#zoneSearch', firstName);
  await wait(200);
  const zoneSearchCount = await page.evaluate(() => document.querySelectorAll('#zonePickList .zone-pick').length);
  ok('zone picker search filters zones', zoneSearchCount >= 1 && zoneSearchCount < zonePickBefore.count, { firstName, zoneSearchCount });
  await page.fill('#zoneSearch', '');
  // CPC bid model + rev per conv
  await page.click('#campTabs .tab[data-tab="settings"]');
  await wait(200);
  await page.click('#bidRow .bid-btn[data-bid="cpc"]');
  await wait(200);
  const cpcVisible = await page.evaluate(() => getComputedStyle(document.querySelector('#fCpcWrap')).display !== 'none');
  ok('CPC bid model shows CPC input', cpcVisible, cpcVisible);
  await page.fill('#fRevPerConv', '25');
  await page.click('#btnSaveCampaign');
  await wait(700);
  const customCamp = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12'));
    return s.campaigns[0] || null;
  });
  ok('custom-offer CPC campaign saved with revPerConv/zone prefs', customCamp && customCamp.offer === 'custom' && customCamp.offerUrl === 'https://track.example.com/offer1' && customCamp.bidModel === 'cpc' && customCamp.revPerConv === 25 && (customCamp.whitelist || []).length === 1 && (customCamp.blacklist || []).length === 1, customCamp && { name: customCamp.name, offer: customCamp.offer, bidModel: customCamp.bidModel, revPerConv: customCamp.revPerConv, wl: customCamp.whitelist, bl: customCamp.blacklist });

  // 3) email without topic validation
  await page.click('#btnNewEmail');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'No Topic Email');
  await page.click('#btnSaveCampaign');
  await wait(400);
  const emailVal = await page.evaluate(() => ({
    modalOpen: !!document.querySelector('#campModal.open'),
    toast: document.querySelector('#toasts') ? document.querySelector('#toasts').innerText : ''
  }));
  ok('email campaign requires a topic', emailVal.modalOpen && emailVal.toast.includes('Select an email topic'), emailVal);
  await page.click('#campModal [data-close]');

  // 4) auto-optimize toggle in row
  const optBefore = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12'));
    return s.campaigns.find(c => c.name === 'Low Budget').autoOptimize;
  });
  await page.evaluate(() => {
    const tr = Array.from(document.querySelectorAll('#campTable tbody tr')).find(r => r.innerText.includes('Low Budget'));
    tr.querySelector('button[data-act="optimize"]').click();
  });
  await wait(500);
  const optAfter = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12'));
    return s.campaigns.find(c => c.name === 'Low Budget').autoOptimize;
  });
  ok('auto-optimize toggle flips campaign setting', optBefore !== optAfter, { optBefore, optAfter });

  // 5) status filter persists across nav switch? (potential bug check)
  await page.click('.chip[data-filter="paused"]');
  await wait(300);
  const pausedRows = await page.evaluate(() => Array.from(document.querySelectorAll('#campTable tbody tr')).map(r => r.innerText.slice(0, 40)));
  await page.click('.nav-item[data-view="ad"]');
  await wait(300);
  const adNavRows = await page.evaluate(() => Array.from(document.querySelectorAll('#campTable tbody tr')).map(r => r.innerText.slice(0, 40)));
  ok('switching nav does not leave stale status filter', adNavRows.length >= 1 && !(pausedRows.length === 0 && adNavRows[0].includes('No campaigns')), { pausedRows, adNavRows });
  await page.click('.chip[data-filter="all"]');
  await page.click('.nav-item[data-view="overview"]');
  await wait(300);

  // 6) delete campaign + refund
  const beforeDel = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12'));
    return { balance: s.balance, budget: s.campaigns.find(c => c.name === 'Low Budget').budget, count: s.campaigns.length };
  });
  await page.evaluate(() => {
    const tr = Array.from(document.querySelectorAll('#campTable tbody tr')).find(r => r.innerText.includes('Low Budget'));
    tr.querySelector('button[data-act="delete"]').click();
  });
  await wait(1600);
  const afterDel = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12'));
    return { balance: s.balance, count: s.campaigns.length, rows: document.querySelectorAll('#campTable tbody tr').length };
  });
  ok('delete campaign removes it and refunds unused budget', afterDel.count === beforeDel.count - 1 && afterDel.balance >= beforeDel.balance + beforeDel.budget - 1, { beforeDel, afterDel });

  // 7) theme toggle
  const themeBefore = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  await page.click('#btnTheme');
  await wait(200);
  const themeAfter = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  ok('theme toggle changes theme', themeBefore !== themeAfter, { themeBefore, themeAfter });

  // 8) bell & profile menus
  await page.click('#btnBell');
  await wait(200);
  const bellOpen = await page.evaluate(() => document.querySelector('#bellMenu').classList.contains('open'));
  ok('notifications bell opens', bellOpen, bellOpen);
  await page.click('#btnBell');
  await page.click('#btnProfile');
  await wait(200);
  const profileOpen = await page.evaluate(() => document.querySelector('#profileMenu').classList.contains('open'));
  ok('profile menu opens', profileOpen, profileOpen);
  await page.click('#btnProfile');

  // 9) mobile UA/viewport cards (fresh context)
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  await mctx.addInitScript(base => {
    window.ADNET_ACCOUNT_API = base + '/api/accounts/upsert';
    window.ADNET_ACCOUNTS_API = base + '/api/accounts';
    window.ADNET_STATE_API = base + '/api/state';
    window.ADNET_BALANCE_API = base + '/api/accounts/balance';
    window.ADNET_BLOCK_API = base + '/api/accounts/block';
  }, BASE);
  await mctx.route('**/cloudflare.js', route => route.fulfill({ status: 200, contentType: 'application/javascript', body: '/* test override */' }));
  await mctx.route('https://api.ipify.org/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ip: '127.0.0.1' }) }));
  await mctx.route('https://ipwho.is/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, city: 'Test', region: 'Test', country: 'Test' }) }));
  const mpage = await mctx.newPage();
  mpage.on('pageerror', e => errors.push('mobile pageerror: ' + e.message));
  await mpage.goto(BASE + '/adnet.html', { waitUntil: 'domcontentloaded' });
  await mpage.waitForFunction(() => localStorage.getItem('adnet.deviceId'), null, { timeout: 8000 });
  await wait(800);
  const mobile = await mpage.evaluate(() => ({
    isMobileClass: document.documentElement.classList.contains('is-mobile'),
    mobileTabs: getComputedStyle(document.querySelector('.mobile-tabs')).display,
    tableHidden: getComputedStyle(document.querySelector('#campTableCard')).display === 'none',
    campCardsWrap: getComputedStyle(document.querySelector('#campCards')).display
  }));
  ok('mobile shell activates with mobile UA', mobile.isMobileClass && mobile.mobileTabs !== 'none' && mobile.tableHidden && mobile.campCardsWrap !== 'none', mobile);
  await mctx.close();

  ok('no console/page errors', errors.length === 0, errors);
  await ctx.close();
  await browser.close();
  srv.kill();
  const failed = results.filter(r => !r.pass);
  console.log('\nE2E EXTRA SUMMARY: ' + (results.length - failed.length) + '/' + results.length + ' passed');
  if (failed.length) process.exitCode = 1;
})().catch(e => { console.error('CRASH', e); srv.kill(); process.exit(1); });
