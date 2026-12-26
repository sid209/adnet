const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const REPO = 'C:\\Users\\Siddharth Office\\Downloads\\ALL UG ADS NETWORK';
const { chromium } = require(REPO + '\\node_modules\\playwright');

const PORT = 8094;
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'adnet-ce-'));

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

  // add $2000
  await page.click('#btnAddBalance');
  await page.click('#amountPresets [data-amount="5000"]');
  await page.click('#btnConfirmBalance');
  await wait(1000);

  // create 'Base' campaign (defaults: in-house offer, budget 500)
  await page.click('#btnNewCampaign');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'Base');
  await page.click('#btnSaveCampaign');
  await wait(700);

  const base0 = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || []).find(x => x.name === 'Base');
    return { c: c ? { id: c.id, conv: c.conversions, payout: c.payout, impr: c.impr } : null, balance: s.balance };
  });
  ok('base campaign exists', !!base0.c, base0);
  ok('base campaign has immediate conversions', !!(base0.c && base0.c.conv > 0), base0.c);

  // copy the Base campaign
  await page.click('#campTable button[data-act="copy"]');
  await wait(700);
  const copyRes = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || []).find(x => x.name === 'Base (Copy)');
    const base = (s.campaigns || []).find(x => x.name === 'Base');
    return { copy: c ? { id: c.id, conv: c.conversions, payout: c.payout, budget: c.budget, impr: c.impr, clicks: c.clicks } : null, base: base ? { conv: base.conversions, payout: base.payout } : null, balance: s.balance, count: (s.campaigns || []).length };
  });
  ok('copy campaign created as "Base (Copy)"', !!copyRes.copy, copyRes);
  ok('copy campaign starts from zero data (no launch burst)', !!(copyRes.copy && copyRes.copy.conv === 0 && copyRes.copy.impr === 0 && copyRes.copy.payout === 0 && copyRes.copy.clicks === 0), copyRes.copy);
  ok('copy has a distinct id', !!(copyRes.copy && copyRes.base && copyRes.copy.id !== copyRes.base.id), copyRes);
  ok('copy deducted budget (balance = 5000 - 500 - 500 + base credited)', !!(copyRes.copy && Math.abs(copyRes.balance - (5000 - 500 - 500 + (base0.c.payout || 0))) < 0.05), { balance: copyRes.balance, basePayout: base0.c && base0.c.payout });

  // edit the Base campaign: rename it
  const baseId = base0.c && base0.c.id;
  await page.click('#campTable tr[data-id="' + baseId + '"] button[data-act="edit"]');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'Base Edited');
  await page.click('#btnSaveCampaign');
  await wait(700);
  const editRes = await page.evaluate((id) => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || []).find(x => x.name === 'Base Edited');
    const old = (s.campaigns || []).find(x => x.id === id);
    return { edited: c ? { id: c.id, conv: c.conversions, payout: c.payout, budget: c.budget, name: c.name } : null, old: old ? { id: old.id, name: old.name, conv: old.conversions, payout: old.payout } : null, count: (s.campaigns || []).length };
  }, baseId);
  ok('edit renamed campaign to "Base Edited"', !!editRes.edited, editRes);
  ok('edit kept the same campaign id', !!(editRes.edited && editRes.edited.id === baseId), editRes);
  ok('edit preserved conversion stats', !!(editRes.edited && editRes.old && editRes.edited.conv === editRes.old.conv && Math.abs(editRes.edited.payout - editRes.old.payout) < 0.05), editRes);

  ok('no console/page errors', errors.length === 0, errors);
  await ctx.close();
  await browser.close();
  srv.kill();
  const failed = results.filter(r => !r.pass);
  console.log('\nCOPY/EDIT SUMMARY: ' + (results.length - failed.length) + '/' + results.length + ' passed');
  if (failed.length) process.exitCode = 1;
})().catch(e => { console.error('CRASH', e); process.exit(1); });


