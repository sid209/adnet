const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const REPO = 'C:\\Users\\Siddharth Office\\Downloads\\ALL UG ADS NETWORK';
const { chromium } = require(REPO + '\\node_modules\\playwright');
const PORT = 8133;
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'adnet-ot-'));
const srv = spawn(process.execPath, ['server.js'], { cwd: REPO, env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR }), stdio: ['ignore', 'pipe', 'pipe'] });
const wait = ms => new Promise(r => setTimeout(r, ms));
function ok(n, c, d) { console.log((c ? 'PASS ' : 'FAIL ') + n + (d !== undefined ? ' :: ' + JSON.stringify(d) : '')); if(!c) process.exitCode = 1; }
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
  await ctx.route('**/cloudflare.js', r => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
  await ctx.route('https://api.ipify.org/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ip: '127.0.0.1' }) }));
  await ctx.route('https://ipwho.is/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, city: 'T', region: 'T', country: 'T' }) }));
  await page.goto(BASE + '/adnet.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => localStorage.getItem('adnet.deviceId'), null, { timeout: 8000 });
  await wait(800);
  await page.click('#btnAddBalance');
  await page.click('#amountPresets [data-amount="1000"]');
  await page.click('#btnConfirmBalance');
  await wait(1000);

  await page.click('#btnNewAd');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'OfferType Test');
  await page.fill('#fBudget', '20');
  await page.click('#campTabs .tab[data-tab="creative"]');
  await wait(200);
  const options = await page.evaluate(() => {
    const sel = document.getElementById('fOfferType');
    if(!sel) return null;
    return Array.from(sel.options).map(o => o.value + '|' + o.textContent);
  });
  ok('offer type dropdown exists with grouped options (Affiliate & OfferVault separate)', options && options.length > 11 && options.some(o => o.includes('affiliate|Affiliate Offer')) && options.some(o => o.includes('offervault|OfferVault Offer')) && options.some(o => o.includes('eCommerce')) && options.some(o => o.includes('Brand Awareness')), options);

  // choose eCommerce product, fill name, save
  await page.selectOption('#fOfferType', 'ecom_product');
  await wait(200);
  const hint = await page.evaluate(() => document.getElementById('offerTypeHint').textContent);
  ok('offer type hint updates on selection', hint.includes('Physical or digital product'), hint);
  await page.click('#btnSaveCampaign');
  await wait(900);
  const camp = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('adnet.v12')); return s.campaigns[0]; });
  ok('campaign stores offerType', camp && camp.offerType === 'ecom_product', camp && { offerType: camp.offerType, name: camp.name });
  const row = await page.evaluate(() => { const r = Array.from(document.querySelectorAll('#campTable tbody tr')).find(t => t.innerText.includes('OfferType Test')); return r ? r.innerText.replace(/\s+/g, ' ') : null; });
  ok('row shows the offer type chip', row && row.includes('eCommerce Product'), row && row.slice(0, 160));

  // edit re-populates the dropdown
  await page.evaluate(() => {
    const tr = Array.from(document.querySelectorAll('#campTable tbody tr')).find(r => r.innerText.includes('OfferType Test'));
    tr.querySelector('button[data-act="edit"]').click();
  });
  await page.waitForSelector('#campModal.open');
  await page.click('#campTabs .tab[data-tab="creative"]');
  await wait(200);
  const editVal = await page.evaluate(() => document.getElementById('fOfferType').value);
  ok('edit prefills offerType', editVal === 'ecom_product', editVal);

  await browser.close();
  srv.kill();
})().catch(e => { console.error('CRASH', e); srv.kill(); process.exit(1); });
