const { chromium } = require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 const page=await context.newPage();
 await page.goto('http://127.0.0.1:8080/admin.html',{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(1200);
 const before=await page.evaluate(()=>({accounts:JSON.parse(localStorage.getItem('adnet.accounts')||'[]'),state:JSON.parse(localStorage.getItem('adnet.v12')||'{}')}));
 const firstAccount=await page.locator('#accountsCard [data-acct-action="open"]').count();
 if(firstAccount){
   await page.locator('#accountsCard [data-acct-action="open"]').first().click();
   await page.locator('#acctAction').selectOption('add');
   await page.locator('#acctAmount').fill('123');
   await page.locator('#btnApplyAcct').click();
   await page.waitForTimeout(800);
 }
 const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('adnet.v12')||'{}'));
 const accountRows=await page.locator('#accountsCard .acct-row').count();
 console.log(JSON.stringify({beforeBalance:before.state.balance||5000,afterBalance:after.balance,accountRows,txCount:(after.tx||[]).length},null,2));
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
