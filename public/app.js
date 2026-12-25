/* Telas, sons e conexão. As regras estão em engine.js e o 3D em scene.js. */
{
const $ = id => document.getElementById(id);
const { Game, SPEEDS, LINES, POINTS, cardsOf, makeCard, letterOf, cleanName, clampCards, newCode } = Bingo;
const store = { get(k) { try { return localStorage.getItem('bingo.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('bingo.' + k, v); } catch {} } };
const APELIDOS = { 1: 'Começou o jogo', 7: 'Conta de mentiroso', 10: 'Camisa do Pelé', 11: 'Um atrás do outro', 13: 'Número da sorte', 15: 'Fecha a letra B', 20: 'Vinte redondo', 22: 'Dois patinhos na lagoa', 31: 'Preparado para o Ano-Novo', 33: 'Idade de Cristo', 45: 'Fim do primeiro tempo', 50: 'Meio século', 51: 'Uma boa ideia', 55: 'Dois cachorros do padre', 60: 'Entrou nos sessenta', 66: 'Um tapa atrás da orelha', 75: 'A última da gaiola' };
let scene, net = null, online = null, S = null, view = 'menu', auto = store.get('auto') === '1', voz = store.get('voz') !== '0', lockUntil = 0, inviteText = '', lanUrls = [];

/* ---------- som e voz ---------- */
let ac;
function tone(freqs, len = 0.12, type = 'triangle', vol = 0.12) {
  if (!voz) return;
  try {
    ac = ac || new AudioContext(); if (ac.state === 'suspended') ac.resume();
    freqs.forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * len;
      o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len * 1.6);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len * 1.7);
    });
  } catch {}
}
function say(text) {
  if (!voz) return;
  try { const u = new SpeechSynthesisUtterance(text); u.lang = 'pt-BR'; u.rate = 1.05; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {}
}

/* ---------- conexões: todas entregam o mesmo estado e aceitam as mesmas ações ---------- */
/* Treino: o jogo inteiro roda nesta página. */
function playLocal(name, cards, saved) {
  const game = new Game({ code: '', onChange: s => net === me && onState(s), saved });
  const me = net = { kind: 'local', me: 'eu', send: a => game.act('eu', a), close: () => game.stop(), dump: () => game.dump() };
  if (saved) return game.changed();
  game.setBots(5); game.join('eu', name, cards); game.start();
}

/* Servidor próprio: ele sorteia e confere tudo. */
function playSocket(first) {
  // sinal de vida: algumas hospedagens gratuitas dormem se ninguém manda nada
  const beat = setInterval(() => ws.readyState === 1 && ws.send('{"t":"oi"}'), 60000);
  let ws, tries = 0, closed = false, code = first.code;
  const me = net = { kind: 'ws', me: null, code, send: a => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'act', a })), close() { closed = true; clearInterval(beat); ws.close(); } };
  const seat = c => { try { return sessionStorage.getItem('bingo.' + c) || ''; } catch { return ''; } };
  (function open() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    ws.onopen = () => ws.send(JSON.stringify(code ? { ...first, t: 'join', code, key: seat(code) } : first));
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.t === 'error') { closed = true; leave(m.text); }
      if (m.t === 'you') { tries = 0; me.me = m.id; code = me.code = m.code; try { sessionStorage.setItem('bingo.' + code, m.key); } catch {} }
      if (m.t === 'state' && net === me) onState(m.s);
    };
    ws.onclose = () => {
      if (closed || net !== me) return;
      if (++tries > 8) return leave('A conexão com o salão caiu.');
      toast('Reconectando…'); setTimeout(() => net === me && open(), 1500);
    };
  })();
}

/* Página publicada no Claude: quem abre a mesa vira o anfitrião e sorteia; os outros falam com ele pela presença. */
function clock() { // continua batendo mesmo com a aba em segundo plano
  try {
    const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),500)'], { type: 'text/javascript' })));
    return () => w.terminate();
  } catch { return () => {}; }
}
async function hostRoom(room, name, cards, hall) {
  const code = newCode(), r = await room.join('mesa-' + code.toLowerCase());
  const stopClock = clock(), seen = {};
  const game = new Game({ code, open: hall, onChange: s => {
    if (net !== me) return;
    r.presence({ h: 1, s }).catch(() => toast('A mesa ficou grande demais para esta sala.')); onState(s);
  } });
  const me = net = { kind: 'room', me: 'dono', code, hall, send: a => game.act('dono', a), close() { game.stop(); stopClock(); if (hall) room.presence({ hall: null }); r.leave(); } };
  game.join('dono', name, cards);
  if (hall) room.presence({ hall: code });
  r.onPeers(({ peers, left }) => {
    for (const p of peers) {
      const q = p.presence;
      if (p.sameTab || p.kind !== 'viewer' || !q.n) continue;
      const known = game.get(p.peer);
      if (!known || known.off) { if (!game.join(p.peer, q.n, q.c)) continue; }
      const a = q.a;
      if (a && typeof a === 'object' && a.k !== seen[p.peer]) { seen[p.peer] = a.k; game.act(p.peer, a); }
    }
    left.forEach(p => game.leave(p.peer));
  }, () => net === me && leave('A sala fechou.'));
}
async function joinRoom(room, code, name, cards, hall) {
  const r = await room.join('mesa-' + code.toLowerCase());
  let k = 0, dono = null;
  const me = net = { kind: 'room', me: null, code, hall, send: a => r.presence({ a: { ...a, k: ++k } }), close: () => r.leave() };
  const wait = setTimeout(() => !dono && net === me && leave('Não achei essa sala. Confira o código.'), 7000);
  r.onPeers(({ peers, left }) => {
    if (net !== me) return;
    const mine = peers.find(p => p.sameTab); if (mine) me.me = mine.peer;
    if (!dono) { const h = peers.find(p => !p.sameTab && p.presence.h && p.presence.s); if (h) { dono = h.peer; clearTimeout(wait); } }
    if (dono && left.some(p => p.peer === dono)) return leave('Quem abriu a mesa saiu. Entre de novo para abrir outra.');
    const h = peers.find(p => p.peer === dono);
    if (h && me.me && h.presence.s && h.presence.s !== me.last) { me.last = h.presence.s; onState(me.last); }
  }, () => net === me && leave('A sala fechou.'));
  r.presence({ n: name, c: cards });
}
const openHall = room => { const p = room.peers().find(p => !p.sameTab && typeof p.presence.hall === 'string' && /^[A-Z2-9]{5}$/.test(p.presence.hall)); return p && p.presence.hall; };

async function connect() {
  const ready = o => { online = o; for (const id of ['salao', 'criar', 'entrar']) $(id).disabled = false; };
  if (window.claude && window.claude.use) {
    $('rede').textContent = 'Procurando o salão…';
    const room = await window.claude.use('room');
    if (!room) { $('rede').textContent = 'O salão online só abre para quem está conectado ao Claude e foi convidado para esta página. O treino funciona para todos.'; return; }
    ready({ room });
    const count = () => {
      const n = room.peers().length;
      $('rede').textContent = openHall(room) ? 'Tem mesa aberta agora, é só entrar.' : n > 1 ? `${n} pessoas nesta página. Abra o salão para jogarem juntas.` : 'Só você por aqui. Abra o salão e compartilhe a página.';
    };
    room.onPeers(count, () => { $('rede').textContent = 'O salão online não está disponível para você. O treino funciona.'; for (const id of ['salao', 'criar', 'entrar']) $(id).disabled = true; });
    return;
  }
  try {
    const j = await (await fetch('ping')).json(); if (!j.bingo) throw 0;
    lanUrls = [j.url, ...(j.lan || [])].filter(u => /^https?:\/\//.test(u));
    ready({ ws: true });
    $('rede').textContent = 'Todo mundo que abrir este endereço cai na mesma mesa.';
    const c = location.hash.match(/^#sala-([A-Za-z0-9]{5})$/); if (c) $('codigo').value = c[1].toUpperCase();
  } catch { $('rede').textContent = 'Sem servidor por perto: só o treino está disponível.'; }
}

/* ---------- estado que chega ---------- */
function clean(s) {
  const num = n => Number(n) || 0, balls = Array.isArray(s.drawn) ? s.drawn.filter(n => Number.isInteger(n) && n > 0 && n < 76) : [];
  return {
    code: String(s.code || '').slice(0, 5), phase: ['lobby', 'play', 'end'].includes(s.phase) ? s.phase : 'lobby', round: num(s.round), seed: String(s.seed).slice(0, 20),
    speed: Object.hasOwn(SPEEDS, s.speed) ? s.speed : 'normal', bots: num(s.bots), host: String(s.host), prize: s.prize === 'bingo' ? 'bingo' : 'quina', open: !!s.open,
    drawn: [...new Set(balls)], note: s.note ? { k: num(s.note.k), id: String(s.note.id), n: cleanName(s.note.n) } : null,
    wins: (s.wins || []).slice(0, 2).map(w => ({ t: w.t === 'bingo' ? 'bingo' : 'quina', id: String(w.id), n: cleanName(w.n), card: num(w.card), ball: num(w.ball), at: num(w.at) })),
    players: (s.players || []).slice(0, 200).map(p => ({ id: String(p.id), n: cleanName(p.n), c: clampCards(p.c), p: num(p.p), bot: !!p.bot, off: !!p.off, m: num(p.m) })),
  };
}
let myCards = [], endTimer;
function onState(raw) {
  const old = S; S = clean(raw);
  const me = S.players.find(p => p.id === net.me);
  if (!me) { S = old; return; }
  const fresh = !old || old.seed !== S.seed || old.phase === 'lobby';
  if (S.phase === 'play' && (fresh || view !== 'play')) {
    clearTimeout(endTimer);
    show('play');
    if (fresh || !myCards.length) {
      myCards = cardsOf(S.seed, me); lockUntil = 0;
      scene.setDrawn([]); scene.setCards(myCards);
      $('bola').textContent = ''; $('apelido').textContent = S.drawn.length ? '' : 'Lá vem a primeira bola…';
      scene.setDrawn(S.drawn, S.drawn.length > 0);
      if (!S.drawn.length) { say('Vai começar o bingo! Valendo a quina.'); if (!auto && S.round === 1) toast('Toque no número sorteado para pôr o feijão.'); }
      else announce(true);
    }
  }
  if (!fresh && S.drawn.length > old.drawn.length) { scene.setDrawn(S.drawn); announce(); }
  if (auto) markAll();
  if (!fresh && S.wins.length > old.wins.length) won(S.wins[S.wins.length - 1]);
  if (S.note && (!old || !old.note || old.note.k !== S.note.k) && !fresh) {
    if (S.note.id === net.me) { lockUntil = Date.now() + 6000; setTimeout(paintPlay, 6050); toast(`Alarme falso! Ainda falta${me.m > 1 ? 'm' : ''} ${me.m}.`); tone([200, 140], 0.2, 'sawtooth', 0.07); }
    else toast(`${S.note.n} gritou à toa.`);
  }
  if (S.phase === 'lobby') { clearTimeout(endTimer); if (view !== 'sala') show('sala'); }
  if (S.phase === 'end' && view !== 'fim') { clearTimeout(endTimer); endTimer = setTimeout(() => { if (S && S.phase === 'end') { show('fim'); paint(); } }, fresh ? 0 : 3600); }
  paint();
}
function announce(quiet) {
  const n = S.drawn[S.drawn.length - 1], L = letterOf(n);
  $('bola').textContent = `${L} ${n}`; $('apelido').textContent = APELIDOS[n] || `${S.drawn.length}ª bola`;
  if (quiet) return;
  tone([520, 780], 0.09);
  say(`${{ B: 'Bê', I: 'I', N: 'Ene', G: 'Gê', O: 'Ó' }[L]}, ${n}. ${APELIDOS[n] || ''}`);
}
function markAll() {
  if (S.phase !== 'play') return;
  const has = new Set(S.drawn);
  myCards.forEach((c, k) => c.forEach((n, i) => n && has.has(n) && scene.mark(k, i, true)));
}
function winningCells(card, has, t) {
  const on = i => card[i] === 0 || has.has(card[i]);
  return t === 'bingo' ? card.map((_, i) => i) : LINES.filter(l => l.every(on)).flat();
}
function won(w) {
  const mine = w.id === net.me, word = w.t === 'quina' ? 'Quina' : 'Bingo';
  const f = $('faixa'); f.textContent = mine ? `${word}! É sua!` : `${word} de ${w.n}!`;
  f.classList.add('vai'); setTimeout(() => f.classList.remove('vai'), 3300);
  say(mine ? `${word}! Você ganhou!` : `${word}! ${w.n} levou.` + (w.t === 'quina' ? ' Agora vale a cartela cheia.' : ''));
  tone(mine ? [523, 659, 784, 1047, 1319] : [440, 554, 659], 0.14, 'triangle', 0.15);
  if (mine) { scene.celebrate(); const c = myCards[w.card]; if (c) scene.glow(w.card, winningCells(c, new Set(S.drawn), w.t)); }
}
/* Meus feijões já fecham o prêmio? */
function ready() {
  return myCards.some((c, k) => {
    const m = scene.marks(k), on = i => c[i] === 0 || m.has(i);
    return S.prize === 'bingo' ? c.every((_, i) => on(i)) : LINES.some(l => l.every(on));
  });
}

/* ---------- telas ---------- */
function show(v) {
  view = v; document.body.dataset.view = v;
  scene.setMode(v === 'play' ? 'play' : 'menu');
  if (v === 'sala' || v === 'menu') scene.clear();
  $('sair').hidden = v === 'menu'; if (v === 'menu') $('chip').hidden = true;
}
const li = (text, mine, extra) => { const e = document.createElement('li'); const a = document.createElement('span'); a.textContent = text; e.append(a); if (extra != null) { const b = document.createElement('b'); b.textContent = extra; e.append(b); } if (mine) e.classList.add('eu'); return e; };
const canRun = () => S.open || S.host === net.me;
function paint() {
  if (!S) return;
  const hall = S.open, people = S.players.filter(p => !p.off);
  $('chip').hidden = false;
  $('chip').textContent = net.kind === 'local' ? 'Treino' : hall ? `Salão: ${people.length}` : `Sala ${S.code}`;
  if (view === 'play') paintPlay();
  if (view === 'sala') {
    $('salaNome').textContent = hall ? 'Salão aberto' : `Sala ${S.code}`;
    if (net.kind === 'ws') {
      const local = /^(localhost|127\.|\[::1\])/.test(location.hostname), base = local && lanUrls[0] || location.origin;
      inviteText = hall ? base : `${base}/#sala-${S.code}`;
      $('convite').textContent = (local && !lanUrls[0] ? 'Neste computador: ' : 'Quem quiser jogar é só abrir ') + inviteText;
    } else {
      inviteText = hall ? 'Vem jogar bingo comigo! Abra a página e toque em Entrar no salão.' : `Vem jogar bingo comigo! O código da sala é ${S.code}.`;
      $('convite').textContent = hall ? 'Quem abrir esta página e tocar em Entrar no salão cai nesta mesa.' : `Passe o código ${S.code} para quem você quer na mesa.`;
    }
    $('gente').textContent = people.length === 1 ? 'Na mesa, por enquanto só você' : `Na mesa, ${people.length} jogadores`;
    $('lista').replaceChildren(...people.map(p => li(`${p.n}, ${p.c} ${p.c > 1 ? 'cartelas' : 'cartela'}`, p.id === net.me)));
    $('regras').hidden = $('comecar').hidden = !canRun();
    if (document.activeElement !== $('minhas')) $('minhas').value = String(S.players.find(p => p.id === net.me).c);
    if (document.activeElement !== $('vizinhos')) $('vizinhos').value = String(S.bots);
    if (document.activeElement !== $('ritmo')) $('ritmo').value = S.speed;
    const host = S.players.find(p => p.id === S.host);
    $('espera').textContent = canRun() ? '' : `Esperando ${host ? host.n : 'o anfitrião'} começar.`;
  }
  if (view === 'fim') {
    const w = S.wins.find(x => x.t === 'bingo'), q = S.wins.find(x => x.t === 'quina');
    $('fimTitulo').textContent = !w ? 'Acabaram as bolas' : w.id === net.me ? 'Bingo! Você ganhou' : `Bingo de ${w.n}`;
    $('fimTexto').textContent = (w ? `Fechou a cartela com ${letterOf(w.ball)} ${w.ball}, na ${w.at}ª bola. ` : 'Ninguém gritou bingo a tempo. ') + (q ? `A quina foi ${q.id === net.me ? 'sua' : 'de ' + q.n}. ` : '') + `Pontos: quina ${POINTS.quina}, bingo ${POINTS.bingo}.`;
    const has = new Set(S.drawn);
    $('fimCartela').hidden = !w;
    if (w) $('fimCartela').replaceChildren(...makeCard(S.seed, w.id, w.card).map(n => { const b = document.createElement('b'); b.textContent = n || '★'; if (!n || has.has(n)) b.className = 'on'; return b; }));
    $('placar').replaceChildren(...people.sort((a, b) => b.p - a.p).filter((p, i) => i < 5 || p.id === net.me).map(p => li(p.n, p.id === net.me, String(p.p))));
    $('denovo').hidden = $('mudar').hidden = !canRun();
    $('fimEspera').textContent = canRun() ? '' : 'Esperando o anfitrião puxar a próxima.';
  }
}
function paintPlay() {
  if (!S || S.phase !== 'play' || view !== 'play') return;
  const locked = Date.now() < lockUntil, g = $('grito');
  g.textContent = S.prize === 'quina' ? 'Quina!' : 'Bingo!';
  g.disabled = locked; g.classList.toggle('vale', !locked && ready());
  const top = S.players.filter(p => !p.off).sort((a, b) => a.m - b.m || (b.id === net.me) - (a.id === net.me)), list = top.slice(0, rows);
  const me = S.players.find(p => p.id === net.me); if (rows && !list.includes(me)) list[list.length - 1] = me;
  $('perto').replaceChildren(...list.map(p => { const e = li(p.n, p.id === net.me, p.m ? `falta${p.m > 1 ? 'm' : ''} ${p.m}` : 'fechou'); if (p.m <= 1) e.classList.add('quase'); return e; }));
}
let rows = 4;
function placeCall(r) {
  const c = $('canto'), p = $('perto'), step = innerWidth <= 520 ? 26 : 31;
  c.style.left = r.call.x + r.ball + 14 + 'px'; c.style.top = r.call.y + 10 + 'px'; c.style.width = r.call.w - r.ball - 14 + 'px';
  p.style.left = -(r.ball + 8) + 'px'; p.style.top = r.ball + 8 + 'px'; p.style.width = Math.min(r.call.w - 8, 330) + 'px';
  rows = Math.max(0, Math.min(6, Math.floor((r.call.h - r.ball - 16) / step)));
  paintPlay();
}
let toastT;
function toast(text) { const a = $('aviso'); a.textContent = text; a.classList.add('vai'); clearTimeout(toastT); toastT = setTimeout(() => a.classList.remove('vai'), 3200); }
function leave(text) {
  const n = net; net = null; S = null; myCards = []; clearTimeout(endTimer);
  if (n) try { n.close(); } catch {}
  show('menu'); if (text) toast(text);
}

/* ---------- controles ---------- */
const who = () => { const name = cleanName($('nome').value), cards = Number(document.querySelector('[name=c]:checked').value); store.set('nome', $('nome').value); store.set('c', cards); return [name, cards]; };
const busy = async fn => { try { await fn(); } catch { leave('Não consegui abrir a sala. Tente de novo.'); } };
$('nome').value = store.get('nome') || '';
{ const c = $('c' + store.get('c')); if (c) c.checked = true; }
$('treino').onclick = () => { tone([400], 0.05); playLocal(...who()); };
$('salao').onclick = () => busy(async () => {
  const [name, cards] = who(); tone([400], 0.05);
  if (online.ws) return playSocket({ t: 'join', code: 'SALAO', name, cards });
  const code = openHall(online.room);
  await (code ? joinRoom(online.room, code, name, cards, true) : hostRoom(online.room, name, cards, true));
});
$('criar').onclick = () => busy(async () => { const [name, cards] = who(); if (online.ws) playSocket({ t: 'create', name, cards }); else await hostRoom(online.room, name, cards, false); });
$('fechada').onsubmit = e => {
  e.preventDefault(); if (!online) return;
  const code = $('codigo').value.trim().toUpperCase(), [name, cards] = who();
  if (!/^[A-Z0-9]{5}$/.test(code)) return toast('O código tem 5 letras ou números.');
  busy(async () => { if (online.ws) playSocket({ t: 'join', code, name, cards }); else await joinRoom(online.room, code, name, cards, false); });
};
$('comecar').onclick = $('denovo').onclick = () => net.send({ t: 'start' });
$('mudar').onclick = () => net.send({ t: 'lobby' });
$('minhas').onchange = e => { net.send({ t: 'cards', n: Number(e.target.value) }); e.target.blur(); };
$('vizinhos').onchange = e => { net.send({ t: 'bots', n: Number(e.target.value) }); e.target.blur(); };
$('ritmo').onchange = e => { net.send({ t: 'speed', v: e.target.value }); e.target.blur(); };
$('copiar').onclick = async () => { try { await navigator.clipboard.writeText(inviteText); toast('Convite copiado.'); } catch { toast(inviteText); } };
$('sair').onclick = () => leave();
const setVoz = () => { $('voz').textContent = voz ? 'Voz ligada' : 'Voz desligada'; $('voz').setAttribute('aria-pressed', voz); };
$('voz').onclick = () => { voz = !voz; store.set('voz', voz ? 1 : 0); setVoz(); if (!voz) try { speechSynthesis.cancel(); } catch {} };
setVoz();
$('auto').checked = auto;
$('auto').onchange = e => { auto = e.target.checked; store.set('auto', auto ? 1 : 0); if (auto && S) { markAll(); paintPlay(); } };
const claim = () => { if (S && S.phase === 'play' && Date.now() >= lockUntil) net.send({ t: 'claim' }); };
$('grito').onclick = claim;
addEventListener('keydown', e => { if (e.code === 'Space' && view === 'play' && !/BUTTON|INPUT|SELECT/.test(e.target.tagName)) { e.preventDefault(); claim(); } });
function onCell(k, i) {
  if (!S || S.phase !== 'play') return;
  const n = myCards[k][i]; if (!n) return;
  if (scene.marks(k).has(i)) return;
  if (!S.drawn.includes(n)) { scene.refuse(k); tone([170], 0.12, 'square', 0.05); return; }
  scene.mark(k, i); tone([900 + Math.random() * 200], 0.05, 'sine', 0.14); paintPlay();
}

/* ---------- começo ---------- */
async function start(kept) {
  try { scene = await makeScene($('cena'), { onCell }); } catch (e) { console.error(e); $('rede').textContent = 'Este navegador não conseguiu abrir o 3D. Tente em outro, com aceleração gráfica ligada.'; return; }
  scene.begin(placeCall);
  $('treino').disabled = false;
  if (kept && kept.game) {
    playLocal('', 1, kept.game);
    (kept.marks || []).forEach(([k, i]) => scene.mark(k, i, true, true));
  }
  connect();
}
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => net && net.kind === 'local' ? { game: net.dump(), marks: myCards.flatMap((_, k) => [...scene.marks(k)].map(i => [k, i])) } : {});
window.jogo = { get S() { return S; }, get cards() { return myCards; }, get scene() { return scene; } };
if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
}
