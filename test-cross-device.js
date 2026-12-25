const { chromium } = require('playwright');

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:8080';
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const devices = [
  {name:'iPhone',ua:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',viewport:{width:390,height:844},isMobile:true,hasTouch:true},
  {name:'Android',ua:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36',viewport:{width:412,height:915},isMobile:true,hasTouch:true},
  {name:'Desktop',ua:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36',viewport:{width:1440,height:1000},isMobile:false,hasTouch:false}
];

async function prepareContext(browser, opts){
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
  const results = [];
  const errors = [];
  const ids = [];
  let failed = false;

  for(const d of devices){
    const context = await prepareContext(browser, {userAgent:d.ua, viewport:d.viewport, isMobile:d.isMobile, hasTouch:d.hasTouch});
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(d.name + ': ' + e.message));
    page.on('console', m => { if(m.type() === 'error') errors.push(d.name + ' console: ' + m.text()); });
    await page.goto(BASE + '/adnet.html', {waitUntil:'domcontentloaded', timeout:30000});
    await page.waitForFunction(() => localStorage.getItem('adnet.deviceId'), null, {timeout:8000});
    const deviceId = await page.evaluate(() => localStorage.getItem('adnet.deviceId'));
    ids.push(deviceId);
    await page.waitForTimeout(1200);
    const accounts = await (await fetch(BASE + '/api/accounts')).json();
    const acct = (accounts.accounts || []).find(a => a.id === deviceId);
    const ok = /^DEV-/.test(deviceId || '') && !!acct && acct.balance === 5000;
    results.push({device:d.name, deviceId, registered:!!acct, balance:acct && acct.balance, pass:ok});
    if(!ok) failed = true;
    await context.close();
  }

  const unique = new Set(ids).size === ids.length;
  if(!unique) failed = true;

  const repeatContext = await prepareContext(browser, {userAgent:devices[0].ua, viewport:devices[0].viewport, isMobile:true, hasTouch:true});
  const repeatPage = await repeatContext.newPage();
  await repeatPage.goto(BASE + '/adnet.html', {waitUntil:'domcontentloaded'});
  await repeatPage.waitForFunction(() => localStorage.getItem('adnet.deviceId'), null, {timeout:8000});
  const firstId = await repeatPage.evaluate(() => localStorage.getItem('adnet.deviceId'));
  await repeatPage.reload({waitUntil:'domcontentloaded'});
  await repeatPage.waitForFunction(() => localStorage.getItem('adnet.deviceId'), null, {timeout:8000});
  const secondId = await repeatPage.evaluate(() => localStorage.getItem('adnet.deviceId'));
  const stable = firstId === secondId;
  if(!stable) failed = true;
  await repeatContext.close();

  if(errors.length) failed = true;
  console.log(JSON.stringify({results, unique, repeat:{firstId, secondId, stable}, errors}, null, 2));
  await browser.close();
  if(failed) process.exit(1);
})().catch(e=>{console.error(e);process.exit(1)});
