const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 3000;
const BRIDGE_TOKEN = (process.env.BRIDGE_TOKEN || '').trim();

const GIFT_SIDE_MAP = {
  'floco de neve': 'dragon',
  'coração azul': 'dragon',
  'pimenta': 'dragon',
  'vibes da costa': 'dragon',
  'pantera': 'dragon',
  'rosa': 'dragon',
  'bom jogo': 'kirin',
  'coração em chamas': 'kirin',
  'aroma de amor': 'kirin'
};

function normalizeGiftPayload(raw = {}) {
  const src = raw && raw.payload && typeof raw.payload === 'object' ? raw.payload : raw;
  const giftName = String(src.giftName || src.gift || '').trim();
  const key = giftName.toLowerCase();
  const side = (src.side === 'dragon' || src.side === 'kirin')
    ? src.side
    : (GIFT_SIDE_MAP[key] || 'dragon');

  const coins = Math.max(0, Number(src.coins ?? src.diamondCount ?? 1) || 0);
  const user = String(src.user || src.username || src.sender || src.uniqueId || '')
    .trim()
    .slice(0, 18);

  return {
    type: 'arena:gift',
    payload: {
      user,
      giftName,
      coins,
      side,
      comboKey: String(src.comboKey || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`)
    }
  };
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/health')) {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, clients: wss.clients.size }));
    return;
  }

  if (req.method === 'POST' && req.url === '/gift') {
    if (BRIDGE_TOKEN) {
      const auth = String(req.headers['x-bridge-token'] || '');
      if (auth !== BRIDGE_TOKEN) {
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'unauthorized' }));
        return;
      }
    }

    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) req.destroy();
    });

    req.on('end', () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const msg = normalizeGiftPayload(parsed);
        broadcast(msg);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, sent: msg.payload }));
      } catch (_) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: 'invalid_json' }));
      }
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify({ ok: false, error: 'not_found' }));
});

const wss = new WebSocketServer({ server });

function broadcast(obj) {
  const data = JSON.stringify(obj);
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(data);
    }
  }
}

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'bridge:ready', ts: Date.now() }));

  ws.on('message', (raw) => {
    try {
      const data = JSON.parse(String(raw));
      if (data && data.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        return;
      }
      if (data && (data.type === 'gift' || data.type === 'arena:gift')) {
        broadcast(normalizeGiftPayload(data));
      }
    } catch (_) {}
  });
});

server.listen(PORT, () => {
  console.log(`Bridge listening on port ${PORT}`);
});
