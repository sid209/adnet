const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const REPO = 'C:\\Users\\Siddharth Office\\Downloads\\ALL UG ADS NETWORK';
const { chromium } = require(REPO + '\\node_modules\\playwright');

const PORT = 8127;
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'adnet-bug-'));
const srv = spawn(process.execPath, ['server.js'], { cwd: REPO, env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR }), stdio: ['ignore', 'pipe', 'pipe'] });
const wait = ms => new Promise(r => setTimeout(r, ms));
function ok(n, c, d) { console.log((c ? 'PASS ' : 'BUG  ') + n + (d !== undefined ? ' :: ' + JSON.stringify(d) : '')); }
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
  await wait(1000);

  // create ad campaign with pixel
  await page.click('#btnNewAd');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'Pixel One');
  await page.fill('#fPixel', 'fbq_12345');
  await page.click('#btnSaveCampaign');
  await wait(700);

  // open new email create flow -> check pixel leftover
  await page.click('#btnNewEmail');
  await page.waitForSelector('#campModal.open');
  const leftover = await page.evaluate(() => document.querySelector('#fPixel').value);
  ok('pixel field is cleared for a new campaign', leftover === '', { leftover });
  await page.click('#campModal [data-close]');

  // now click Edit on the ad campaign -> check modal title
  await page.evaluate(() => {
    const tr = Array.from(document.querySelectorAll('#campTable tbody tr')).find(r => r.innerText.includes('Pixel One'));
    tr.querySelector('button[data-act="edit"]').click();
  });
  await page.waitForSelector('#campModal.open');
  const title = await page.evaluate(() => document.querySelector('#campModal .modal-head h3').textContent);
  ok('edit modal title is not a stale create-type title', title.toLowerCase().includes('edit'), { title });

  // empty state message mentions current buttons
  const emptyMsg = await page.evaluate(() => document.querySelector('#campTable tbody').innerText);
  // delete all campaigns first to see empty state
  await page.click('#campModal [data-close]');
  await page.evaluate(() => {
    const tr = Array.from(document.querySelectorAll('#campTable tbody tr')).find(r => r.innerText.includes('Pixel One'));
    tr.querySelector('button[data-act="delete"]').click();
  });
  await wait(500);
  const emptyText = await page.evaluate(() => document.querySelector('#campTable tbody').innerText);
  ok('empty state does not reference removed New Campaign button', !emptyText.includes('New Campaign'), { emptyText });

  await browser.close();
  srv.kill();
})().catch(e => { console.error('CRASH', e); srv.kill(); process.exit(1); });
