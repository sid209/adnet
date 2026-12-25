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

  // Register an advertiser on its own device first.
  const advContext = await prepareContext(browser, {viewport:{width:1440,height:1000}});
  const adv = await advContext.newPage();
  adv.on('pageerror', e => errors.push('advertiser: ' + e.message));
  adv.on('console', m => { if(m.type() === 'error') errors.push('advertiser console: ' + m.text()); });
  await adv.goto(BASE + '/adnet.html', {waitUntil:'domcontentloaded'});
  await adv.waitForFunction(() => localStorage.getItem('adnet.deviceId'), null, {timeout:8000});
  const accountId = await adv.evaluate(() => localStorage.getItem('adnet.deviceId'));
  await adv.waitForTimeout(1200);

  const adminContext = await prepareContext(browser, {viewport:{width:1440,height:1000}});
  const admin = await adminContext.newPage();
  admin.on('pageerror', e => errors.push('admin: ' + e.message));
  admin.on('console', m => { if(m.type() === 'error') errors.push('admin console: ' + m.text()); });
  await admin.goto(BASE + '/admin.html', {waitUntil:'domcontentloaded'});
  await admin.waitForSelector('#accountsCard .acct-row', {timeout:8000});

  const before = await admin.evaluate(id => {
    const r = Array.from(document.querySelectorAll('#accountsCard .acct-row')).find(x =>
      (x.querySelector('[data-acct-action="open"]') || {}).dataset.accountId === id);
    return r ? { id: r.querySelector('.acct-id').textContent, bal: r.querySelector('.acct-bal').textContent } : null;
  }, accountId);

  const btn = admin.locator(`#accountsCard [data-acct-action="open"][data-account-id="${accountId}"]`);
  if(await btn.count()){
    await btn.first().click();
    await admin.selectOption('#acctAction', 'add');
    await admin.fill('#acctAmount', '123');
    await admin.click('#btnApplyAcct');
    await admin.waitForTimeout(1200);
  }

  const afterRow = await admin.evaluate(id => {
    const r = Array.from(document.querySelectorAll('#accountsCard .acct-row')).find(x =>
      (x.querySelector('[data-acct-action="open"]') || {}).dataset.accountId === id);
    return r ? { id: r.querySelector('.acct-id').textContent, bal: r.querySelector('.acct-bal').textContent } : null;
  }, accountId);
  const accounts = await (await fetch(BASE + '/api/accounts')).json();
  const serverAcct = (accounts.accounts || []).find(a => a.id === accountId);
  const accountRows = await admin.locator('#accountsCard .acct-row').count();

  // Block / restore flow
  const toggle = admin.locator(`#accountsCard [data-acct-action="toggle"][data-account-id="${accountId}"]`);
  let blockedRow = null, restoredRow = null, blockedServer = null, restoredServer = null;
  if(await toggle.count()){
    await toggle.first().click();
    await admin.waitForTimeout(900);
    const a1 = await (await fetch(BASE + '/api/accounts')).json();
    blockedServer = (a1.accounts || []).find(a => a.id === accountId);
    blockedRow = await admin.evaluate(id => {
      const r = Array.from(document.querySelectorAll('#accountsCard .acct-row')).find(x =>
        (x.querySelector('[data-acct-action="toggle"]') || {}).dataset.accountId === id);
      return r ? { pill: !!r.querySelector('.pill.blocked'), btn: r.querySelector('[data-acct-action="toggle"]').textContent.trim() } : null;
    }, accountId);

    // Advertiser gets the blocked banner via polling.
    let advBanner = false;
    try{
      await adv.waitForSelector('#acctBlockedBanner', { timeout: 13000 });
      advBanner = true;
    }catch(e){}

    const toggleRestore = admin.locator(`#accountsCard [data-acct-action="toggle"][data-account-id="${accountId}"]`);
    await toggleRestore.first().click();
    await admin.waitForTimeout(900);
    const a2 = await (await fetch(BASE + '/api/accounts')).json();
    restoredServer = (a2.accounts || []).find(a => a.id === accountId);
    restoredRow = await admin.evaluate(id => {
      const r = Array.from(document.querySelectorAll('#accountsCard .acct-row')).find(x =>
        (x.querySelector('[data-acct-action="toggle"]') || {}).dataset.accountId === id);
      return r ? { pill: !!r.querySelector('.pill.blocked'), btn: r.querySelector('[data-acct-action="toggle"]').textContent.trim() } : null;
    }, accountId);

    // Banner disappears after restore.
    let advBannerGone = false;
    try{
      await adv.waitForFunction(() => !document.getElementById('acctBlockedBanner'), null, { timeout: 13000 });
      advBannerGone = true;
    }catch(e){}
    var blockResult = {
      blockedDb: blockedServer && blockedServer.blocked,
      blockedRow,
      advBanner,
      restoredDb: restoredServer && restoredServer.blocked,
      restoredRow,
      advBannerGone
    };
  }

  const pass = !!before && before.bal === '$5,000' && !!afterRow && afterRow.bal === '$5,123'
    && !!serverAcct && serverAcct.balance === 5123 && errors.length === 0
    && blockResult && blockResult.blockedDb === 1 && blockResult.blockedRow && blockResult.blockedRow.pill && blockResult.blockedRow.btn === 'Restore'
    && blockResult.advBanner && blockResult.restoredDb === 0 && blockResult.restoredRow && !blockResult.restoredRow.pill && blockResult.restoredRow.btn === 'Block'
    && blockResult.advBannerGone;
  if(!pass) failed = true;

  console.log(JSON.stringify({
    accountId,
    beforeRow: before,
    afterRow,
    serverBalance: serverAcct && serverAcct.balance,
    accountRows,
    blockResult,
    errors,
    pass
  }, null, 2));

  await advContext.close();
  await adminContext.close();
  await browser.close();
  if(failed) process.exit(1);
})().catch(e=>{console.error(e);process.exit(1)});
