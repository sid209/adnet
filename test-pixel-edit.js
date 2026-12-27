const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const REPO = 'C:\\Users\\Siddharth Office\\Downloads\\ALL UG ADS NETWORK';
const { chromium } = require(REPO + '\\node_modules\\playwright');

const PORT = 8096;
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'adnet-px-'));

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
  await wait(500);

  // add $1000
  await page.click('#btnAddBalance');
  await page.click('#amountPresets [data-amount="1000"]');
  await page.click('#btnConfirmBalance');
  await wait(1000);

  // create a campaign with a pixel id
  await page.click('#btnNewCampaign');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'Pixel Test');
  await page.fill('#fPixel', 'fbq_12345');
  await page.click('#btnSaveCampaign');
  await wait(700);

  const created = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || []).find(x => x.name === 'Pixel Test');
    return { pixel: c ? c.pixel : null, rowShowsPixel: Array.from(document.querySelectorAll('#campTable tbody tr')).some(r => r.innerText.includes('fbq_12345')) };
  });
  ok('campaign created with pixel id', created.pixel === 'fbq_12345', created);

  // edit: prefill check, then change pixel and save
  const baseId = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    return (s.campaigns || []).find(x => x.name === 'Pixel Test').id;
  });
  await page.click('#campTable tr[data-id="' + baseId + '"] button[data-act="edit"]');
  await page.waitForSelector('#campModal.open');
  const prefill = await page.evaluate(() => ({ val: (document.querySelector('#fPixel') || {}).value }));
  ok('edit prefills pixel input', prefill.val === 'fbq_12345', prefill);
  await page.fill('#fPixel', 'fbq_99999');
  await page.click('#btnSaveCampaign');
  await wait(700);
  const edited = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || []).find(x => x.name === 'Pixel Test');
    return { pixel: c ? c.pixel : null, modalOpen: !!document.querySelector('#campModal.open') };
  });
  ok('edit updates pixel id', edited.pixel === 'fbq_99999', edited);

  ok('no console/page errors', errors.length === 0, errors);
  await ctx.close();
  await browser.close();
  srv.kill();
  const failed = results.filter(r => !r.pass);
  console.log('\nPIXEL SUMMARY: ' + (results.length - failed.length) + '/' + results.length + ' passed');
  if (failed.length) process.exitCode = 1;
})().catch(e => { console.error('CRASH', e); process.exit(1); });
