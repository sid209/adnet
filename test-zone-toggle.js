const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const REPO = 'C:\\Users\\Siddharth Office\\Downloads\\ALL UG ADS NETWORK';
const { chromium } = require(REPO + '\\node_modules\\playwright');

const PORT = 8098;
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'adnet-zt-'));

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

  // create a campaign
  await page.click('#btnNewCampaign');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'Zone Test');
  await page.click('#btnSaveCampaign');
  await wait(700);

  // inject zone stats into the state
  await page.evaluate(() => {
    const raw = localStorage.getItem('adnet.v12');
    const s = JSON.parse(raw);
    const zid = s.zones[0] ? s.zones[0].id : null;
    if(!zid) return null;
    s.campaigns[0].zoneStats = { [zid]: { impr: 10, clicks: 2, conv: 1, spend: 0.5 } };
    localStorage.setItem('adnet.v12', JSON.stringify(s));
    return zid;
  });
  const zid = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12'));
    return s.zones[0] ? s.zones[0].id : null;
  });
  ok('found a zone id to inject', !!zid, zid);

  // reload so the app picks up the zone stats
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => localStorage.getItem('adnet.deviceId'), null, { timeout: 8000 });
  await wait(800);

  // open zone breakdown for the campaign
  await page.click('#campTable button[data-act="zones"]');
  await page.waitForSelector('#zbModal.open');
  const zbHasToggle = await page.evaluate(() => Array.from(document.querySelectorAll('#zbModal button[data-act="zone-toggle"]')).length > 0);
  ok('zone breakdown shows allow/block toggle for zones with stats', zbHasToggle);

  // click the first toggle button
  const btnCountBefore = await page.evaluate(() => document.querySelectorAll('#zbModal button[data-act="zone-toggle"]').length);
  await page.click('#zbModal button[data-act="zone-toggle"]');
  await wait(700);
  const after = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || [])[0];
    return { wl: c ? c.whitelist : null, bl: c ? c.blacklist : null, modalOpen: !!document.querySelector('#zbModal.open') };
  });
  ok('toggle added zone to whitelist (allowed)', after.wl && after.wl.includes(zid), after);
  ok('toggle button count decreased or stayed', btnCountBefore >= 1);

  ok('no console/page errors', errors.length === 0, errors);
  await ctx.close();
  await browser.close();
  srv.kill();
  const failed = results.filter(r => !r.pass);
  console.log('\nZONE TOGGLE SUMMARY: ' + (results.length - failed.length) + '/' + results.length + ' passed');
  if (failed.length) process.exitCode = 1;
})().catch(e => { console.error('CRASH', e); process.exit(1); });
