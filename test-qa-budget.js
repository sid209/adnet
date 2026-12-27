const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const REPO = 'C:\\Users\\Siddharth Office\\Downloads\\ALL UG ADS NETWORK';
const { chromium } = require(REPO + '\\node_modules\\playwright');
const PORT = 8129;
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'adnet-budget-'));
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
  await ctx.route('https://ipwho.is/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, city: 'Test', region: 'Test', country: 'Test' }) }));
  await page.goto(BASE + '/adnet.html', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => localStorage.getItem('adnet.deviceId'), null, { timeout: 8000 });
  await wait(800);
  await page.click('#btnAddBalance');
  await page.click('#amountPresets [data-amount="5000"]');
  await page.click('#btnConfirmBalance');
  await wait(1200);
  const getState = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('adnet.v12')); return { balance: s.balance, budget: s.campaigns[0] ? s.campaigns[0].budget : null }; });
  await page.click('#btnNewAd');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'Budget Edit Test');
  await page.fill('#fBudget', '500');
  await page.click('#btnSaveCampaign');
  await wait(1200);
  const s1 = await getState();
  ok('launch deducted $500 from $5000 (plus in-house payouts)', s1.balance <= 4518 && s1.balance >= 4500 && s1.budget === 500, s1);

  const openEdit = () => page.evaluate(() => {
    const tr = Array.from(document.querySelectorAll('#campTable tbody tr')).find(r => r.innerText.includes('Budget Edit Test'));
    tr.querySelector('button[data-act="edit"]').click();
  });
  await openEdit();
  await page.waitForSelector('#campModal.open');
  await page.fill('#fBudget', '800');
  await page.click('#btnSaveCampaign');
  await wait(1200);
  const s2 = await getState();
  ok('budget increase $500->$800 deducts $300', s2.balance === s1.balance - 300 && s2.budget === 800, { s1, s2 });

  await openEdit();
  await page.waitForSelector('#campModal.open');
  await page.fill('#fBudget', '600');
  await page.click('#btnSaveCampaign');
  await wait(1200);
  const s3 = await getState();
  ok('budget decrease $800->$600 refunds $200', s3.balance === s2.balance + 200 && s3.budget === 600, { s2, s3 });

  await browser.close();
  srv.kill();
})().catch(e => { console.error('CRASH', e); srv.kill(); process.exit(1); });
