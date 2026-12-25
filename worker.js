export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return cors(request, new Response(null, { status: 204 }));
    }

    if (url.pathname === '/api/accounts/upsert' && request.method === 'POST') {
      const body = await request.json().catch(() => null);
      if (!body) return cors(request, json({ error: 'invalid json' }, 400));
      const id = String(body.id || body.deviceId || '').trim();
      if (!/^DEV-.+/.test(id)) return cors(request, json({ error: 'valid device id required' }, 400));
      const now = Date.now();

      await env.DB.prepare(`
        INSERT INTO accounts (id, name, ip, location, device_id, created_at, last_seen, balance, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 5000, ?)
        ON CONFLICT(id) DO UPDATE SET
          name=excluded.name,
          ip=excluded.ip,
          location=excluded.location,
          device_id=excluded.device_id,
          last_seen=excluded.last_seen,
          updated_at=excluded.updated_at
      `).bind(
        id,
        String(body.name || 'Advertiser').slice(0, 80),
        String(body.ip || 'unavailable').slice(0, 80),
        String(body.location || 'unavailable').slice(0, 160),
        id,
        Number(body.createdAt || now),
        now,
        now
      ).run();

      const account = await env.DB.prepare('SELECT * FROM accounts WHERE id=?').bind(id).first();
      return cors(request, json({ ok: true, account }));
    }

    if (url.pathname === '/api/accounts' && request.method === 'GET') {
      const { results } = await env.DB.prepare('SELECT * FROM accounts ORDER BY last_seen DESC').all();
      return cors(request, json({ accounts: results || [], updatedAt: Date.now() }));
    }

    if (url.pathname === '/api/state' && request.method === 'GET') {
      const row = await env.DB.prepare("SELECT value, updated_at FROM platform_state WHERE key='state'").first();
      let state = null;
      try { state = row ? JSON.parse(row.value) : null; } catch (_) {}
      return cors(request, json({ state, updatedAt: row ? row.updated_at : Date.now() }));
    }

    if (url.pathname === '/api/state' && request.method === 'POST') {
      const body = await request.json().catch(() => null);
      if (!body || !body.state || typeof body.state !== 'object') {
        return cors(request, json({ error: 'state required' }, 400));
      }
      const now = Date.now();
      await env.DB.prepare(`
        INSERT INTO platform_state (key, value, updated_at) VALUES ('state', ?, ?)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
      `).bind(JSON.stringify(body.state), now).run();
      return cors(request, json({ ok: true, updatedAt: now }));
    }

    if (url.pathname === '/api/settings' && request.method === 'GET') {
      const row = await env.DB.prepare("SELECT value, updated_at FROM platform_state WHERE key='settings'").first();
      let settings = { minPayout: 80, hardCap: 76 };
      try { if (row) settings = Object.assign(settings, JSON.parse(row.value)); } catch (_) {}
      return cors(request, json({ settings, updatedAt: row ? row.updated_at : Date.now() }));
    }

    if (url.pathname === '/api/settings' && request.method === 'POST') {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object') return cors(request, json({ error: 'invalid json' }, 400));
      const row = await env.DB.prepare("SELECT value FROM platform_state WHERE key='settings'").first();
      let next = { minPayout: 80, hardCap: 76 };
      try { if (row) next = Object.assign(next, JSON.parse(row.value)); } catch (_) {}
      if (body.minPayout != null) {
        const n = Number(body.minPayout);
        if (!Number.isFinite(n) || n < 0) return cors(request, json({ error: 'valid minPayout required' }, 400));
        next.minPayout = n;
      }
      if (body.hardCap != null) {
        const n = Number(body.hardCap);
        if (!Number.isFinite(n) || n < 0) return cors(request, json({ error: 'valid hardCap required' }, 400));
        next.hardCap = n;
      }
      const now = Date.now();
      await env.DB.prepare(`
        INSERT INTO platform_state (key, value, updated_at) VALUES ('settings', ?, ?)
        ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
      `).bind(JSON.stringify(next), now).run();
      return cors(request, json({ ok: true, settings: next, updatedAt: now }));
    }

    if (url.pathname === '/api/accounts/balance' && request.method === 'POST') {
      const body = await request.json().catch(() => null);
      const id = String(body?.id || '').trim();
      const amount = Number(body?.amount || 0);
      const action = body?.action === 'remove' ? 'remove' : 'add';
      if (!id || !Number.isFinite(amount) || amount <= 0) {
        return cors(request, json({ error: 'valid id and amount required' }, 400));
      }
      const account = await env.DB.prepare('SELECT * FROM accounts WHERE id=?').bind(id).first();
      if (!account) return cors(request, json({ error: 'account not found' }, 404));
      const next = action === 'add' ? account.balance + amount : account.balance - amount;
      if (next < 0) return cors(request, json({ error: 'insufficient account balance' }, 400));
      await env.DB.prepare('UPDATE accounts SET balance=?, updated_at=? WHERE id=?')
        .bind(next, Date.now(), id).run();
      return cors(request, json({ ok: true, id, balance: next }));
    }

    return cors(request, json({ error: 'not found' }, 404));
  }
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type':'application/json; charset=utf-8' }
  });
}

function cors(request, response) {
  const origin = request.headers.get('Origin') || '*';
  response.headers.set('Access-Control-Allow-Origin', origin);
  response.headers.set('Vary', 'Origin');
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  response.headers.set('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
