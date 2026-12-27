const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const REPO = 'C:\\Users\\Siddharth Office\\Downloads\\ALL UG ADS NETWORK';
const { chromium } = require(REPO + '\\node_modules\\playwright');

const PORT = 8095;
const BASE = 'http://127.0.0.1:' + PORT;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'adnet-mv-'));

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

  const dom = await page.evaluate(() => ({
    topTableGone: !document.querySelector('#topTable'),
    campTableInOverview: !!document.getElementById('view-overview').contains(document.getElementById('campTable')),
    campCardsInOverview: !!document.getElementById('view-overview').contains(document.getElementById('campCards')),
    noCampaignsNav: !document.querySelector('[data-view="campaigns"]'),
    noViewCampaigns: !document.getElementById('view-campaigns'),
    recentCardGone: !Array.from(document.querySelectorAll('.card-h h3')).some(h => h.textContent.includes('Recent campaigns'))
  }));
  ok('recent campaigns table removed', dom.topTableGone, dom);
  ok('campaign table moved into overview', dom.campTableInOverview, dom);
  ok('campaign cards moved into overview', dom.campCardsInOverview, dom);
  ok('campaigns nav item removed', dom.noCampaignsNav, dom);
  ok('view-campaigns section removed', dom.noViewCampaigns, dom);

  // add funds and create a campaign; it should appear in the merged overview table
  await page.click('#btnAddBalance');
  await page.click('#amountPresets [data-amount="1000"]');
  await page.click('#btnConfirmBalance');
  await wait(1000);
  await page.click('#btnNewAd');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'Merge Test');
  await page.click('#btnSaveCampaign');
  await wait(700);
  const rowCheck = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('#campTable tbody tr'));
    return { rowCount: rows.length, rowText: rows.length ? rows[0].innerText.replace(/\s+/g, ' ').slice(0, 220) : '' };
  });
  ok('created campaign appears in merged overview table', rowCheck.rowCount > 0, rowCheck);
  ok('campaign row shows mandatory prelander check', rowCheck.rowText.includes('Auto Prelander attached'), rowCheck);
  ok('created campaign shows testing label (spend < $10)', rowCheck.rowText.includes('Testing'), rowCheck);

  // action buttons moved below on the left (inside the campaign cell, under the meta line)
  const actionsCheck = await page.evaluate(() => {
    const tr = document.querySelector('#campTable tbody tr');
    if(!tr) return null;
    const firstTd = tr.querySelector('td:first-child');
    const acts = firstTd ? firstTd.querySelector('.row-actions') : null;
    const meta = firstTd ? firstTd.querySelector('.muted') : null;
    return {
      cells: tr.children.length,
      headerCells: document.querySelectorAll('#campTable thead th').length,
      inFirstCell: !!acts,
      actionBtns: acts ? acts.querySelectorAll('button[data-act]').length : 0,
      belowMeta: !!(acts && meta && (meta.compareDocumentPosition(acts) & Node.DOCUMENT_POSITION_FOLLOWING)),
      lastCellHasActions: !!tr.querySelector('td:last-child button[data-act]')
    };
  });
  ok('campaign row actions moved below-left in the campaign cell', actionsCheck && actionsCheck.inFirstCell && actionsCheck.actionBtns === 6 && actionsCheck.belowMeta && !actionsCheck.lastCellHasActions && actionsCheck.cells === 10 && actionsCheck.headerCells === 10, actionsCheck);

  // Ad Campaigns nav item exists
  const adNavCheck = await page.evaluate(() => {
    const el = document.querySelector('.nav-item[data-view="ad"]');
    return { exists: !!el, text: el ? el.innerText.replace(/\s+/g, ' ').trim() : null };
  });
  ok('Ad Campaigns nav item exists', adNavCheck.exists && adNavCheck.text && adNavCheck.text.includes('Ad Campaigns'), adNavCheck);

  // separate create buttons per type; no in-modal type picker
  const createBtns = await page.evaluate(() => ({
    ad: !!document.getElementById('btnNewAd'),
    email: !!document.getElementById('btnNewEmail'),
    comment: !!document.getElementById('btnNewComment'),
    noTypePicker: !document.querySelector('#ctypeRow')
  }));
  ok('separate create buttons for each campaign type', createBtns.ad && createBtns.email && createBtns.comment && createBtns.noTypePicker, createBtns);

  // opening the email create flow fixes the type as email
  await page.click('#btnNewEmail');
  await page.waitForSelector('#campModal.open');
  const emailModal = await page.evaluate(() => ({
    title: document.querySelector('#campModal .modal-head h3').textContent,
    emailTopicFieldVisible: getComputedStyle(document.querySelector('#emailTopicField')).display !== 'none',
    networkFieldHidden: getComputedStyle(document.querySelector('#networkField')).display === 'none'
  }));
  ok('email create flow opens with email topic field', emailModal.title === 'New Email Marketing' && emailModal.emailTopicFieldVisible && emailModal.networkFieldHidden, emailModal);
  await page.click('#campModal [data-close]');

  // clicking Ad nav keeps the ad campaign visible (type filter = ad)
  await page.click('.nav-item[data-view="ad"]');
  await page.waitForTimeout(400);
  const adNavRows = await page.evaluate(() => Array.from(document.querySelectorAll('#campTable tbody tr')).map(r => r.innerText.replace(/\s+/g, ' ').slice(0, 40)));
  ok('ad nav shows the ad campaign', adNavRows.length === 1 && adNavRows[0].includes('Merge Test'), adNavRows);

  // email/comment nav still works: filters the merged campaign list, overview stays active
  await page.click('.nav-item[data-view="email"]');
  await page.waitForTimeout(400);
  const emailNav = await page.evaluate(() => ({
    activeView: document.querySelector('.view.active') ? document.querySelector('.view.active').id : null,
    rowTexts: Array.from(document.querySelectorAll('#campTable tbody tr')).map(r => r.innerText.replace(/\s+/g, ' ').slice(0, 60))
  }));
  ok('email nav filters merged campaign table', emailNav.activeView === 'view-overview' && !emailNav.rowTexts.some(t => t.includes('Merge Test')), emailNav);

  await page.click('.nav-item[data-view="overview"]');
  await page.waitForTimeout(400);
  const backNav = await page.evaluate(() => ({
    activeView: document.querySelector('.view.active') ? document.querySelector('.view.active').id : null,
    rowCount: document.querySelectorAll('#campTable tbody tr').length
  }));
  ok('back to overview shows all campaigns', backNav.activeView === 'view-overview' && backNav.rowCount === 1, backNav);

  ok('no console/page errors', errors.length === 0, errors);
  await ctx.close();
  await browser.close();
  srv.kill();
  const failed = results.filter(r => !r.pass);
  console.log('\nMERGE SUMMARY: ' + (results.length - failed.length) + '/' + results.length + ' passed');
  if (failed.length) process.exitCode = 1;
})().catch(e => { console.error('CRASH', e); process.exit(1); });
