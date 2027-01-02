const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const REPO = __dirname;
const { chromium } = require(REPO + '\\node_modules\\playwright');

const PORT = 8093;
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'adnet-ih-'));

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

  // in-house campaign (defaults: in-house offer, app_trial)
  await page.click('#btnNewAd');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'Inhouse Burst');
  await page.click('#btnSaveCampaign');
  await wait(700);

  const atLaunch = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || []).find(x => x.name === 'Inhouse Burst');
    return { c: c ? { offer: c.offer, conv: c.conversions, payout: c.payout, clicks: c.clicks, impr: c.impr, spend: c.spend } : null, credited: s.credited || 0, balance: s.balance };
  });
  ok('in-house campaign exists', !!atLaunch.c, atLaunch);
  // Minimal seed (1 impression/click/conversion) so every in-house offer
  // gets at least one conversion at launch; the delivery simulation then
  // produces additional conversions naturally (every 5s tickAll).
  // Conv = 0 at launch; conversions accumulate from natural delivery (tickAll, 5s interval)
  ok('in-house campaign starts from zero conversions', !!(atLaunch.c && atLaunch.c.conv === 0 && atLaunch.c.clicks === 0 && atLaunch.c.impr === 0 && atLaunch.c.payout === 0), atLaunch.c);

  // Age the campaign and cheapen CPM so real delivery simulation produces conversions.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || []).find(x => x.name === 'Inhouse Burst');
    if(c){ c.createdAt = Date.now() - 3600000; c.cpm = 0.001; }
    localStorage.setItem('adnet.v12', JSON.stringify(s));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await wait(8500);

  const inhouse = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || []).find(x => x.name === 'Inhouse Burst');
    return { c: c ? { offer: c.offer, conv: c.conversions, payout: c.payout, clicks: c.clicks, impr: c.impr } : null, credited: s.credited || 0, balance: s.balance };
  });
  ok('in-house campaign converts through delivery', !!(inhouse.c && inhouse.c.conv > 0), inhouse.c);
  ok('in-house campaign payout = conv * offer payout', !!(inhouse.c && Math.abs(inhouse.c.payout - inhouse.c.conv * 18.00) < 0.05), inhouse.c);
  ok('in-house campaign has clicks and impressions', !!(inhouse.c && inhouse.c.clicks > 0 && inhouse.c.impr > 0), inhouse.c);
  ok('in-house payout credited to wallet', !!(inhouse.c && Math.abs(inhouse.credited - inhouse.c.payout) < 0.05 && inhouse.balance > 500), { credited: inhouse.credited, payout: inhouse.c && inhouse.c.payout, balance: inhouse.balance });

  // custom offer campaign: no immediate conversions
  await page.click('#btnNewAd');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'Custom Burst');
  await page.click('#campTabs .tab[data-tab="creative"]');
  await page.click('#offerModeRow .offer-mode-btn[data-offer-mode="custom"]');
  await wait(200);
  await page.fill('#fOfferUrl', 'https://track.example.com/custom');
  await page.click('#btnSaveCampaign');
  await wait(700);
  const custom = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || []).find(x => x.name === 'Custom Burst');
    return { c: c ? { offer: c.offer, conv: c.conversions, payout: c.payout } : null };
  });
  ok('custom offer campaign has no immediate conversions', !!(custom.c && custom.c.conv === 0 && !(custom.c.payout > 0)), custom);

  ok('no console/page errors', errors.length === 0, errors);
  await ctx.close();
  await browser.close();
  srv.kill();
  const failed = results.filter(r => !r.pass);
  console.log('\nIN-HOUSE CONV SUMMARY: ' + (results.length - failed.length) + '/' + results.length + ' passed');
  if (failed.length) process.exitCode = 1;
})().catch(e => { console.error('CRASH', e); process.exit(1); });
