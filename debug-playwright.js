const { chromium } = require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',args:['--no-sandbox']});
 const page=await browser.newPage();
 page.on('console',m=>console.log('CONSOLE',m.type(),m.text()));
 page.on('pageerror',e=>console.log('PAGEERROR',e.message));
 const r=await page.goto('http://127.0.0.1:8080/adnet.html',{waitUntil:'domcontentloaded',timeout:30000});
 console.log('status',r.status(),'url',page.url(),'title',await page.title());
 await page.waitForTimeout(5000);
 console.log('local',await page.evaluate(()=>({device:localStorage.getItem('adnet.deviceId'),profile:localStorage.getItem('adnet.v12'),accounts:localStorage.getItem('adnet.accounts')})));
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
