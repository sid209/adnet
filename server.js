const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'platform.json');

fs.mkdirSync(DATA_DIR, { recursive: true });

function defaultData(){
  return {
    accounts: [],
    state: {
      balance: 5000,
      credited: 0,
      campaigns: [],
      tx: [],
      zones: []
    },
    updatedAt: Date.now()
  };
}

function readData(){
  try{ return Object.assign(defaultData(), JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))); }
  catch(e){ return defaultData(); }
}

let data = readData();
let writeQueue = Promise.resolve();
function writeData(){
  writeQueue = writeQueue.then(() => new Promise((resolve, reject) => {
    data.updatedAt = Date.now();
    fs.writeFile(DATA_FILE, JSON.stringify(data, null, 2), err => err ? reject(err) : resolve());
  })).catch(() => {});
  return writeQueue;
}

function json(res, status, body){
  const bodyText = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type':'application/json; charset=utf-8',
    'Content-Length':Buffer.byteLength(bodyText),
    'Cache-Control':'no-store',
    'Access-Control-Allow-Origin':'*',
    'Access-Control-Allow-Headers':'Content-Type, X-Admin-Key',
    'Access-Control-Allow-Methods':'GET,POST,OPTIONS'
  });
  res.end(bodyText);
}

function readBody(req){
  return new Promise((resolve, reject) => {
    let buf = '';
    req.on('data', chunk => { buf += chunk; if(buf.length > 10 * 1024 * 1024) { reject(new Error('body too large')); req.destroy(); } });
    req.on('end', () => {
      try{ resolve(buf ? JSON.parse(buf) : {}); }catch(e){ reject(new Error('invalid json')); }
    });
  });
}

const MIME = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8',
  '.png':'image/png', '.jpg':'image/jpeg', '.jpeg':'image/jpeg', '.svg':'image/svg+xml',
  '.ico':'image/x-icon'
};

async function handleApi(req, res, pathname){
  if(req.method === 'OPTIONS') return json(res, 204, {});

  if(req.method === 'GET' && pathname === '/api/accounts'){
    return json(res, 200, { accounts:data.accounts, updatedAt:data.updatedAt });
  }
  if(req.method === 'GET' && pathname === '/api/state'){
    return json(res, 200, { state:data.state, updatedAt:data.updatedAt });
  }

  if(req.method === 'POST' && pathname === '/api/accounts/upsert'){
    const body = await readBody(req);
    const id = String(body.id || body.deviceId || '').trim();
    if(!/^DEV-.+/.test(id)) return json(res, 400, { error:'valid device id required' });
    const now = Date.now();
    const i = data.accounts.findIndex(a => a.id === id);
    const record = {
      id,
      deviceId: id,
      name: String(body.name || 'Advertiser').slice(0, 80),
      ip: String(body.ip || 'unavailable').slice(0, 80),
      location: String(body.location || 'unavailable').slice(0, 160),
      createdAt: i >= 0 ? (data.accounts[i].createdAt || body.createdAt || now) : (body.createdAt || now),
      lastSeen: now,
      balance: i >= 0 && typeof data.accounts[i].balance === 'number' ? data.accounts[i].balance : 5000,
      blocked: i >= 0 && data.accounts[i].blocked ? 1 : 0
    };
    if(i >= 0) data.accounts[i] = Object.assign({}, data.accounts[i], record);
    else data.accounts.push(record);
    await writeData();
    return json(res, 200, { ok:true, account:record, count:data.accounts.length });
  }

  if(req.method === 'POST' && pathname === '/api/accounts/block'){
    const body = await readBody(req);
    const id = String(body.id || '').trim();
    const hasFlag = typeof body.blocked === 'boolean';
    const hasAction = body.action === 'block' || body.action === 'restore';
    if(!id || (!hasFlag && !hasAction)) return json(res, 400, { error:'valid id and blocked state required' });
    const account = data.accounts.find(a => a.id === id);
    if(!account) return json(res, 404, { error:'account not found' });
    account.blocked = (hasFlag ? body.blocked : body.action === 'block') ? 1 : 0;
    account.updatedAt = Date.now();
    await writeData();
    return json(res, 200, { ok:true, id, blocked:account.blocked });
  }

  if(req.method === 'POST' && pathname === '/api/accounts/balance'){
    const body = await readBody(req);
    const id = String(body.id || '').trim();
    const amount = Number(body.amount || 0);
    const action = body.action === 'remove' ? 'remove' : 'add';
    if(!id || !Number.isFinite(amount) || amount <= 0){
      return json(res, 400, { error:'valid id and amount required' });
    }
    const account = data.accounts.find(a => a.id === id);
    if(!account) return json(res, 404, { error:'account not found' });
    const balance = typeof account.balance === 'number' ? account.balance : 5000;
    const next = action === 'add' ? balance + amount : balance - amount;
    if(next < 0) return json(res, 400, { error:'insufficient account balance' });
    account.balance = next;
    account.updatedAt = Date.now();
    await writeData();
    return json(res, 200, { ok:true, id, balance:next });
  }

  if(req.method === 'POST' && pathname === '/api/state'){
    const body = await readBody(req);
    data.state = body.state && typeof body.state === 'object' ? body.state : data.state;
    await writeData();
    return json(res, 200, { ok:true, updatedAt:data.updatedAt });
  }

  if(req.method === 'POST' && pathname === '/api/state/pulse'){
    const body = await readBody(req);
    if(!body.state || typeof body.state !== 'object') return json(res, 400, { error:'state required' });
    data.state = body.state;
    await writeData();
    return json(res, 200, { ok:true, updatedAt:data.updatedAt });
  }

  return json(res, 404, { error:'not found' });
}

function serveStatic(req, res, pathname){
  if(pathname === '/' ) pathname = '/index.html';
  const clean = path.normalize(pathname).replace(/^([.][.][/\\])+/, '').replace(/^[/\\]/, '');
  let file = path.join(__dirname, clean);
  if(!file.startsWith(__dirname)) return json(res, 403, { error:'forbidden' });
  fs.stat(file, (err, stat) => {
    if(err || !stat.isFile()) return json(res, 404, { error:'file not found' });
    res.writeHead(200, {'Content-Type':MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control':'no-cache'});
    fs.createReadStream(file).pipe(res);
  });
}

const server = http.createServer(async (req, res) => {
  let pathname;
  try{ pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); }
  catch(e){ return json(res, 400, { error:'bad url' }); }
  if(pathname.startsWith('/api/')){
    try{ await handleApi(req, res, pathname); }catch(e){ json(res, 500, { error:e.message }); }
  } else {
    serveStatic(req, res, pathname);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`AdNet server listening on http://${HOST}:${PORT}`);
  console.log(`Data file: ${DATA_FILE}`);
});
