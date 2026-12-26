const { chromium } = require('playwright');

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:8080';
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function prepareContext(browser, opts = {}){
  const context = await browser.newContext(opts);
  await context.addInitScript(base => {
    window.ADNET_ACCOUNT_API = base + '/api/accounts/upsert';
    window.ADNET_ACCOUNTS_API = base + '/api/accounts';
    window.ADNET_STATE_API = base + '/api/state';
    window.ADNET_BALANCE_API = base + '/api/accounts/balance';
    window.ADNET_BLOCK_API = base + '/api/accounts/block';
  }, BASE);
  await context.route('**/cloudflare.js', route => route.fulfill({status:200, contentType:'application/javascript', body:'/* test override */'}));
  await context.route('https://api.ipify.org/**', route => route.fulfill({status:200, contentType:'application/json', body:JSON.stringify({ip:'127.0.0.1'})}));
  await context.route('https://ipwho.is/**', route => route.fulfill({status:200, contentType:'application/json', body:JSON.stringify({success:true, city:'Test', region:'Test', country:'Test'})}));
  return context;
}

(async()=>{
  const browser = await chromium.launch({headless:true, executablePath:CHROME, args:['--no-sandbox']});
  const errors = [];
  let failed = false;
  const context = await prepareContext(browser, {viewport:{width:1440,height:1000}});
  const page = await context.newPage();
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if(m.type() === 'error') errors.push('console: ' + m.text()); });

  await page.goto(BASE + '/adnet.html', {waitUntil:'domcontentloaded'});
  await page.waitForFunction(() => localStorage.getItem('adnet.deviceId'), null, {timeout:8000});
  const deviceId = await page.evaluate(() => localStorage.getItem('adnet.deviceId'));
  await page.waitForTimeout(1200);

  // Add $1,000 funds
  await page.click('#btnAddBalance');
  await page.click('#amountPresets [data-amount="1000"]');
  await page.click('#btnConfirmBalance');
  await page.waitForTimeout(1500);

  // Minimum budget $30 enforcement
  await page.click('#btnNewCampaign');
  await page.waitForSelector('#campModal.open');
  await page.fill('#fName', 'Too Small Budget');
  await page.fill('#fBudget', '29');
  await page.click('#btnSaveCampaign');
  await page.waitForTimeout(500);
  const minCheck = await page.evaluate(() => ({
    modalOpen: document.querySelector('#campModal').classList.contains('open'),
    campaigns: (JSON.parse(localStorage.getItem('adnet.v12') || '{}').campaigns || []).length,
    toast: Array.from(document.querySelectorAll('.toast')).map(t => t.textContent).join(' | ')
  }));

  // Launch campaign with $100 budget and $50 revenue per conversion
  await page.fill('#fName', 'Simulation Test');
  await page.fill('#fBudget', '100');
  await page.fill('#fRevPerConv', '50');
  await page.click('#btnSaveCampaign');
  await page.waitForTimeout(1200);

  const readCampaign = () => page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || []).find(x => x.name === 'Simulation Test');
    const row = Array.from(document.querySelectorAll('#campTable tbody tr')).find(tr => tr.innerText.includes('Simulation Test'));
    const cells = row ? Array.from(row.querySelectorAll('td')).map(td => td.textContent.trim()) : [];
    return {
      balance: s.balance,
      credited: s.credited || 0,
      campaigns: (s.campaigns || []).length,
      c: c && { id:c.id, budget:c.budget, spend:c.spend, impr:c.impr, clicks:c.clicks, conv:c.conversions, payout:c.payout, revPerConv:c.revPerConv, status:c.status },
      row: cells.length ? { budget:cells[3], spend:cells[4], impr:cells[5], clicks:cells[6] } : null,
      meta: row ? row.innerText : ''
    };
  });

  const launch = await readCampaign();
  const samples = [launch];
  for(let i = 0; i < 3; i++){
    await page.waitForTimeout(6000);
    samples.push(await readCampaign());
  }

  const c0 = launch.c;
  const cN = samples[samples.length - 1].c;
  const persisted = samples.every(s => s.c && s.c.id === c0.id && s.campaigns === 1 && Math.abs(s.balance - (900 + (s.credited || 0))) < 0.01);
  const increasing = samples.every((s, i) => i === 0 || (s.c.spend >= samples[i-1].c.spend && s.c.impr >= samples[i-1].c.impr));
  const progressed = cN && cN.spend > 0 && cN.impr > 0;
  const domShowsProgress = samples[samples.length - 1].row && samples[samples.length - 1].row.impr !== '0' && samples[samples.length - 1].row.spend !== '$0.00';

  const server = await (await fetch(BASE + '/api/accounts')).json();
  const acct = (server.accounts || []).find(a => a.id === deviceId);
  const walletSynced = acct && Math.abs(acct.balance - launch.balance) < 0.05;

  // Force a conversion quickly by aging the campaign and lowering CPM, then reload.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || []).find(x => x.name === 'Simulation Test');
    if(c){ c.createdAt = Date.now() - 3600000; c.cpm = 0.01; }
    localStorage.setItem('adnet.v12', JSON.stringify(s));
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(7500);
  const convState = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('adnet.v12') || '{}');
    const c = (s.campaigns || []).find(x => x.name === 'Simulation Test');
    return {
      balance: s.balance,
      credited: s.credited || 0,
      conv: c && c.conversions,
      payout: c && c.payout,
      revPerConv: c && c.revPerConv,
      impr: c && c.impr
    };
  });
  await page.waitForTimeout(2200);
  const serverAfter = await (await fetch(BASE + '/api/accounts')).json();
  const acctAfter = (serverAfter.accounts || []).find(a => a.id === deviceId);
  const revenueCredited = convState.conv > 0 && convState.payout > 0 && convState.credited >= convState.payout - 0.01
    && Math.abs(convState.payout - convState.conv * 50) < 0.05
    && Math.abs(convState.balance - (900 + convState.credited)) < 0.05
    && acctAfter && Math.abs(acctAfter.balance - convState.balance) < 0.05;
  const minBudgetEnforced = minCheck.modalOpen && minCheck.campaigns === 0 && /Minimum campaign budget is \$30/.test(minCheck.toast);
  const revFieldSaved = launch.c && launch.c.revPerConv === 50 && /\/ conv/.test(launch.meta);

  const pass = minBudgetEnforced && revFieldSaved && persisted && increasing && progressed && domShowsProgress && walletSynced && revenueCredited && errors.length === 0;
  if(!pass) failed = true;
  console.log(JSON.stringify({
    deviceId,
    minCheck,
    launchRevPerConv: launch.c && launch.c.revPerConv,
    samples: samples.map(s => ({ balance:s.balance, campaigns:s.campaigns, spend:s.c && s.c.spend, impr:s.c && s.c.impr, clicks:s.c && s.c.clicks, row:s.row })),
    convState,
    serverBalanceAfterPayout: acctAfter && acctAfter.balance,
    checks: { minBudgetEnforced, revFieldSaved, persisted, increasing, progressed, domShowsProgress, walletSynced, revenueCredited },
    errors,
    pass
  }, null, 2));

  await context.close();
  await browser.close();
  if(failed) process.exit(1);
})().catch(e=>{console.error(e);process.exit(1)});
