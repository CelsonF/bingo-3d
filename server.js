/* Servidor do Bingo 3D: entrega a página e sorteia as bolas das salas online. */
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { randomUUID } = require('node:crypto');
const { WebSocketServer } = require('ws');
const { Game, TIRADO, REACAO_MS, isReacao, newCode } = require('./public/engine.js');

const PORT = Number(process.env.PORT) || 3000;
const MAX_ROOMS = 500;
const MAX_PLAYERS = 200;
const MAX_SOCKETS = 1000;
const MAX_PER_IP = 60; // uma escola ou empresa inteira pode sair pelo mesmo IP
const MAX_ROOMS_PER_IP = 10;
const HALL = 'SALAO'; // a partida aberta, onde cai todo mundo que está na rede
const FILES = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'text/json'],
  '/icone-180.png': ['icone-180.png', 'image/png'],
  '/icone-192.png': ['icone-192.png', 'image/png'],
  '/icone-512.png': ['icone-512.png', 'image/png'],
  '/convite.jpg': ['convite.jpg', 'image/jpeg'],
  '/fisica.js': ['fisica.js', 'text/javascript'],
  '/gravador.js': ['gravador.js', 'text/javascript'],
  '/engine.js': ['engine.js', 'text/javascript'],
  '/scene.js': ['scene.js', 'text/javascript'],
  '/app.js': ['app.js', 'text/javascript'],
  '/vendor/three.min.js': ['vendor/three.min.js', 'text/javascript'],
  '/vendor/lilita.woff2': ['vendor/lilita.woff2', 'font/woff2'],
  '/vendor/nunito.woff2': ['vendor/nunito.woff2', 'font/woff2'],
};

// o locutor: public/voz/*.mp3 e o texto das falas
for (const f of fs.readdirSync(path.join(__dirname, 'public', 'voz'))) {
  FILES['/voz/' + f] = ['voz/' + f, f.endsWith('.mp3') ? 'audio/mpeg' : 'text/json'];
}

/* Endereços desta máquina na rede local, para os outros aparelhos abrirem. */
const lan = () => Object.values(os.networkInterfaces()).flat()
  .filter(i => i.family === 'IPv4' && !i.internal)
  .map(i => `http://${i.address}:${PORT}`);

const PRIVATE = /^(::1$|::ffff:|f[cd]|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
/* Atrás de um túnel ou hospedagem, o IP de verdade vem no cabeçalho. */
function ipOf(req) {
  const direct = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (!PRIVATE.test(direct)) return direct;
  return String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || direct).split(',')[0].trim().slice(0, 45);
}

const HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
};
const cache = {};
for (const [url, [name, type]] of Object.entries(FILES)) {
  const body = fs.readFileSync(path.join(__dirname, 'public', name));
  cache[url] = { body, gz: type.startsWith('text') ? zlib.gzipSync(body) : null, type: type + (type.startsWith('text') ? '; charset=utf-8' : '') };
}

cache['/manifest.webmanifest'].type = 'application/manifest+json; charset=utf-8';

/* O que o WhatsApp mostra ao receber o link e o que o celular usa para instalar. O endereço precisa ser completo. */
function pagina(req) {
  const host = String(req.headers.host || ''), local = /^[\w.-]+(:\d+)?$|^\[[\da-f:]+\](:\d+)?$/i.test(host) ? host : 'localhost';
  const base = process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || `${req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http'}://${local}`;
  const sala = (/[?&]sala=([A-Za-z0-9]{5})(?:&|$)/.exec(req.url) || [])[1];
  const titulo = sala ? `Bingo 3D: te chamaram para a sala ${sala.toUpperCase()}` : 'Bingo 3D: vem jogar com a gente';
  const og = { 'og:type': 'website', 'og:site_name': 'Bingo 3D', 'og:locale': 'pt_BR', 'og:title': titulo,
    'og:description': 'Bingo online com globo em 3D e locutor mineiro. É só abrir, pôr seu nome e pegar uma cartela.',
    'og:url': base + (sala ? `/?sala=${sala.toUpperCase()}` : '/'), 'og:image': base + '/convite.jpg', 'og:image:width': 1200, 'og:image:height': 630 };
  const tags = Object.entries(og).map(([k, v]) => `<meta property="${k}" content="${String(v).replace(/[&"<>]/g, c => `&#${c.charCodeAt(0)};`)}">`);
  tags.push('<meta name="twitter:card" content="summary_large_image">', '<meta name="theme-color" content="#0c2a3b">', '<link rel="manifest" href="manifest.webmanifest">',
    '<link rel="icon" href="icone-192.png">', '<link rel="apple-touch-icon" href="icone-180.png">', '<meta name="apple-mobile-web-app-title" content="Bingo 3D">');
  return Buffer.from(cache['/'].body.toString().replace('</head>', () => tags.join('\n') + '\n</head>'));
}

const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/ping') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
    bingo: 1, url: process.env.PUBLIC_URL || null,
    // o endereço interno só interessa a quem já está na rede local
    lan: /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(req.headers.host || '') ? lan() : [],
  }));
  if (url === '/salas') return res.writeHead(200, { ...HEADERS, 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(salas()));
  const file = Object.hasOwn(cache, url) && cache[url];
  if (!file) return res.writeHead(404, HEADERS).end();
  const body = url === '/' ? pagina(req) : file.body;
  const gz = file.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  res.writeHead(200, {
    ...HEADERS, 'content-type': file.type, vary: 'accept-encoding', ...(gz && { 'content-encoding': 'gzip' }),
    'cache-control': /^\/vendor\/|\.(mp3|png|jpg)$/.test(url) ? 'public, max-age=604800' : 'no-cache',
  }).end(req.method === 'HEAD' ? undefined : !gz ? body : url === '/' ? zlib.gzipSync(body) : file.gz);
});

/* código -> { game, seats: Map(chave secreta -> { id, ws }), idle } */
const rooms = new Map();
/* Para a página inicial: gente no salão e as salas abertas. As fechadas não aparecem. */
function salas() {
  const hall = rooms.get(HALL), L = [];
  for (const { game } of rooms.values()) if (game.pub && L.length < 30) { const c = game.card(); if (c.n) L.push(c); }
  return { salao: hall ? hall.game.card().n : 0, salas: L.sort((a, b) => a.f - b.f || b.n - a.n) };
}

function openRoom(code, per, pub) {
  while (!code || rooms.has(code)) code = newCode();
  const room = { seats: new Map(), idle: null };
  room.game = new Game({
    code, per, pub,
    max: MAX_PLAYERS,
    open: code === HALL,
    onKick(id) {
      for (const [key, seat] of room.seats) if (seat.id === id) {
        room.seats.delete(key);
        if (seat.ws) { seat.ws.send(JSON.stringify({ t: 'error', text: TIRADO })); seat.ws.close(); }
      }
    },
    onChange() { // junta mudanças seguidas em um envio só
      if (room.flush) return;
      room.flush = setTimeout(() => {
        room.flush = null;
        const msg = JSON.stringify({ t: 'state', s: room.game.state() });
        for (const { ws } of room.seats.values()) if (ws && ws.readyState === 1 && ws.bufferedAmount < 1e6) ws.send(msg);
      }, 40);
    },
  });
  /* Reações: vão à parte do estado, juntas e no máximo 12 por vez. */
  let fila = [];
  room.reagir = (seat, v) => {
    const p = room.game.get(seat.id), now = Date.now();
    if (!p || p.off || !isReacao(v) || now < (seat.reage || 0)) return;
    seat.reage = now + REACAO_MS - 200;
    if (fila.push([seat.id, v]) > 1) return;
    setTimeout(() => {
      const msg = JSON.stringify({ t: 'reac', L: fila.slice(0, 12) }); fila = [];
      for (const { ws } of room.seats.values()) if (ws && ws.readyState === 1 && ws.bufferedAmount < 1e5) ws.send(msg);
    }, 150);
  };
  rooms.set(code, room);
  return room;
}

const perIp = new Map();
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2048 });
wss.on('connection', (ws, req) => {
  const ip = ipOf(req);
  ws.on('error', () => {});
  if (wss.clients.size > MAX_SOCKETS || (perIp.get(ip) || 0) >= MAX_PER_IP) {
    ws.send(JSON.stringify({ t: 'error', text: 'Muita gente chegando ao mesmo tempo. Tente daqui a pouco.' }));
    return ws.close();
  }
  perIp.set(ip, (perIp.get(ip) || 0) + 1);
  const hello = setTimeout(() => ws.close(), 10000); // quem conecta e não entra em sala nenhuma
  let room, seat, key;
  let budget = 20;
  const refill = setInterval(() => { budget = 20; }, 2000);
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  const fail = text => { room = null; ws.send(JSON.stringify({ t: 'error', text })); ws.close(); };

  ws.on('message', raw => {
    if (--budget < 0) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;

    if (!room) {
      if (m.t === 'create') {
        if ([...rooms.values()].filter(r => r.ip === ip).length >= MAX_ROOMS_PER_IP) return fail('Você já abriu salas demais. Use uma delas ou espere um minuto.');
        if (rooms.size >= MAX_ROOMS) return fail('O salão está lotado. Tente daqui a pouco.');
        room = openRoom(null, m.per, m.pub === true);
        room.ip = ip;
      } else if (m.t === 'join') {
        const code = String(m.code).toUpperCase();
        room = rooms.get(code) || (code === HALL ? openRoom(HALL) : null);
        if (!room) return fail('Não achei essa sala. Confira o código.');
      } else return;
      clearTimeout(hello);
      clearTimeout(room.idle);
      key = String(m.key || '');
      seat = room.seats.get(key);
      if (seat) { const old = seat.ws; seat.ws = ws; if (old && old !== ws) old.close(); }
      else {
        key = randomUUID();
        seat = { id: randomUUID().slice(0, 8), ws };
        room.seats.set(key, seat);
      }
      ws.send(JSON.stringify({ t: 'you', id: seat.id, key, code: room.game.code }));
      if (!room.game.join(seat.id, m.name)) {
        room.seats.delete(key);
        return fail('Essa sala já está cheia.');
      }
      return;
    }
    if (m.t === 'act') room.game.act(seat.id, m.a);
    if (m.t === 'reac') room.reagir(seat, m.v);
  });

  ws.on('close', () => {
    clearInterval(refill);
    clearTimeout(hello);
    if (perIp.get(ip) > 1) perIp.set(ip, perIp.get(ip) - 1); else perIp.delete(ip);
    if (!room || seat.ws !== ws) return;
    const mine = room;
    seat.ws = null;
    mine.game.leave(seat.id);
    if (![...mine.seats.values()].some(s => s.ws)) {
      mine.idle = setTimeout(() => { mine.game.stop(); rooms.delete(mine.game.code); }, 60000);
    }
  });
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 20000).unref();

server.listen(PORT, '0.0.0.0', () => {
  console.log('Bingo 3D no ar!');
  console.log(`  Neste computador:   http://localhost:${PORT}`);
  lan().forEach(url => console.log(`  Celulares e outros: ${url}`));
});
