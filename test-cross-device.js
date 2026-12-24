const { chromium } = require('playwright');

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:8080';
const devices = [
  {name:'iPhone',ua:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',viewport:{width:390,height:844},isMobile:true,hasTouch:true},
  {name:'Android',ua:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36',viewport:{width:412,height:915},isMobile:true,hasTouch:true},
  {name:'Desktop',ua:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36',viewport:{width:1440,height:1000},isMobile:false,hasTouch:false}
];

(async()=>{
  const browser = await chromium.launch({headless:true,executablePath:'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',args:['--no-sandbox']});
  const results=[];
  for(const d of devices){
    const context=await browser.newContext({userAgent:d.ua,viewport:d.viewport,isMobile:d.isMobile,hasTouch:d.hasTouch});
    const page=await context.newPage();
    await page.goto(BASE+'/adnet.html',{waitUntil:'domcontentloaded',timeout:30000});
    await page.waitForTimeout(4000);
    const local=await page.evaluate(()=>({
      deviceId:localStorage.getItem('adnet.deviceId'),
      accounts:JSON.parse(localStorage.getItem('adnet.accounts')||'[]'),
      sync:JSON.parse(localStorage.getItem('adnet.accountSync')||'null')
    }));
    const server=await page.evaluate(async()=>{
      const r=await fetch('/api/accounts',{headers:{Accept:'application/json'}});
      return r.ok?r.json():null;
    });
    results.push({device:d.name,local,serverCount:server?.accounts?.length||0,serverIds:(server?.accounts||[]).map(a=>a.id)});
    await context.close();
  }

  const repeatContext=await browser.newContext({userAgent:devices[0].ua,viewport:devices[0].viewport,isMobile:true,hasTouch:true});
  const repeatPage=await repeatContext.newPage();
  await repeatPage.goto(BASE+'/adnet.html',{waitUntil:'domcontentloaded'});
  await repeatPage.waitForTimeout(3000);
  const firstId=await repeatPage.evaluate(()=>localStorage.getItem('adnet.deviceId'));
  await repeatPage.reload({waitUntil:'domcontentloaded'});
  await repeatPage.waitForTimeout(3000);
  const secondId=await repeatPage.evaluate(()=>localStorage.getItem('adnet.deviceId'));
  await repeatContext.close();

  console.log(JSON.stringify({results,repeat:{firstId,secondId,stable:firstId===secondId}},null,2));
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
