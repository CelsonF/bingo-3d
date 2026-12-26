/* Telas, sons e conexão. As regras estão em engine.js e o 3D em scene.js. */
{
const $ = id => document.getElementById(id);
const { Game, TIRADO, REACOES, REACAO_MS, FESTA, isReacao, SPEEDS, LINES, POINTS, MAX_CARDS, cardNo, cardsOf, letterOf, cleanName, cleanFull, isCard, isPer, pack, unpack, newCode } = Bingo;
const store = { get(k) { try { return localStorage.getItem('bingo.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('bingo.' + k, v); } catch {} } };
let scene, net = null, online = null, S = null, view = 'menu', auto = store.get('auto') === '1', voz = store.get('voz') !== '0', lockUntil = 0, inviteText = '', lanUrls = [];
let done = 0, page = -1; // resultado já visto, página da banca

/* ---------- som e voz ---------- */
let ac;
function audio() { ac = ac || new AudioContext(); if (ac.state === 'suspended') ac.resume(); return ac; }
addEventListener('pointerdown', () => { try { audio(); } catch {} }); // o navegador só libera som depois de um toque
function tone(freqs, len = 0.12, type = 'triangle', vol = 0.12) {
  if (!voz) return;
  try {
    audio();
    freqs.forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + i * len;
      o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + len * 1.6);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + len * 1.7);
    });
  } catch {}
}

/* Sons da bola: portinhola, queda no trilho e batida no batente. */
function clique(tipo) {
  if (!voz || !ac || ac.state !== 'running') return;
  const [freq, vol, len] = { abre: [1500, 0.05, 0.05], cai: [900, 0.16, 0.09], bate: [650, 0.22, 0.12] }[tipo];
  const n = Math.ceil(ac.sampleRate * len), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 4;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 3; g.gain.value = vol * 3;
  s.connect(f).connect(g).connect(ac.destination); s.start();
}

/* O locutor: gravações em voz/, uma por número, mais as falas de começo e fim. falas.json traz o texto de cada uma. */
const VERSAO = '4', clipes = new Map();
let falas = {}, tocando = null, falando = false, vez = 0;
const lerFalas = fetch('voz/falas.json').then(r => r.json()).then(j => { falas = j; }).catch(() => {});
const zoeira = n => { const meu = window.Vozes && Vozes.get(String(n)); return meu ? meu.texto : falas[n] ? String(falas[n]) : ''; };
function clipe(k) {
  if (!clipes.has(k)) clipes.set(k, fetch(`voz/${k}.mp3?v=${VERSAO}`).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).catch(e => { clipes.delete(k); throw e; }));
  return clipes.get(k);
}
window.vozDoJogo = clipe; // para a tela de ajustar a voz
let baixou = false;
async function baixarVoz() { // aos poucos, para não atrasar a entrada no salão
  if (baixou || !voz) return; baixou = true; await lerFalas;
  const fila = Object.keys(falas).sort((a, b) => isNaN(b) - isNaN(a));
  await Promise.all([1, 2, 3, 4].map(async () => { while (fila.length) await clipe(fila.shift()).catch(() => {}); }));
}
function calar() { vez++; falando = false; try { tocando && tocando.stop(); } catch {} tocando = null; try { speechSynthesis.cancel(); } catch {} }
/* Fala uma ou mais gravações em sequência; se não der, usa a voz do aparelho. */
async function say(chaves, reserva) {
  if (!voz) return;
  calar(); falando = true; const minha = vez, inicio = performance.now();
  try {
    audio();
    for (const k of chaves) {
      const meu = window.Vozes && Vozes.get(k); // gravação feita neste aparelho
      const buf = await ac.decodeAudioData(meu ? await meu.blob.arrayBuffer() : (await clipe(k)).slice(0));
      if (vez !== minha || performance.now() - inicio > 9000) return;
      const f = tocando = ac.createBufferSource(); f.buffer = buf;
      if (meu) { const g = ac.createGain(); g.gain.value = meu.ganho; f.connect(g).connect(ac.destination); } else f.connect(ac.destination);
      const fim = new Promise(r => { f.onended = r; });
      if (meu) f.start(0, meu.ini, meu.fim - meu.ini); else f.start();
      await fim; if (vez !== minha) return;
    }
    falando = false;
  } catch {
    if (vez !== minha) return;
    falando = false;
    try { const u = new SpeechSynthesisUtterance(reserva); u.lang = 'pt-BR'; speechSynthesis.speak(u); } catch {}
  }
}

/* ---------- conexões: todas entregam o mesmo estado e aceitam as mesmas ações ---------- */
/* Servidor próprio: ele sorteia e confere tudo. */
function playSocket(first) {
  // sinal de vida: algumas hospedagens gratuitas dormem se ninguém manda nada
  const beat = setInterval(() => ws.readyState === 1 && ws.send('{"t":"oi"}'), 60000);
  let ws, tries = 0, closed = false, code = first.code;
  const me = net = { kind: 'ws', me: null, code, send: a => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'act', a })), reage: v => ws.readyState === 1 && ws.send(JSON.stringify({ t: 'reac', v })), close() { closed = true; clearInterval(beat); ws.close(); } };
  const seat = c => { try { return sessionStorage.getItem('bingo.' + c) || ''; } catch { return ''; } };
  (function open() {
    ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    ws.onopen = () => ws.send(JSON.stringify(code ? { ...first, t: 'join', code, key: seat(code) } : first));
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.t === 'error') { closed = true; leave(m.text); }
      if (m.t === 'you') { tries = 0; me.me = m.id; code = me.code = m.code; try { sessionStorage.setItem('bingo.' + code, m.key); } catch {} }
      if (m.t === 'state' && net === me) onState(m.s);
      if (m.t === 'reac' && net === me && Array.isArray(m.L)) for (const [id, v] of m.L.slice(0, 12)) if (id !== me.me) balao(id, v);
    };
    ws.onclose = () => {
      if (closed || net !== me) return;
      if (++tries > 8) return leave('A conexão com o salão caiu.');
      toast('Reconectando…'); setTimeout(() => net === me && open(), 1500);
    };
  })();
}

/* Página publicada no Claude: uma das páginas sorteia e as outras falam com ela pela presença.
   Se quem sorteia sair, outra pessoa da mesa assume e o jogo continua de onde estava. */
function clock(fn) { // continua batendo mesmo com a aba em segundo plano
  try {
    const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),500)'], { type: 'text/javascript' })));
    let t; w.onmessage = fn; w.onerror = () => { t = t || setInterval(fn, 500); };
    return () => { w.terminate(); clearInterval(t); };
  } catch { const t = setInterval(fn, 500); return () => clearInterval(t); }
}
async function playRoom(room, code, who, hall, create, tipo = {}) {
  toast('Procurando a mesa…');
  const r = await room.join('mesa-' + code.toLowerCase()), born = Date.now(), seen = {};
  let game = null, epoch = 0, last = null, raw = null, lost = born, q = [], k = Date.now(); // k só cresce, mesmo para quem sai e volta
  const reagiu = new Map(); // última reação vista de cada pessoa
  let fora = new Set(), sentei = false; // quem foi tirado da mesa e ainda não saiu da sala; se eu já apareci na mesa
  const me = net = {
    kind: 'room', me: null, code, hall,
    send(a) { if (game) return game.act(me.me, a); q = [...q, { ...a, k: ++k }].slice(-8); r.presence({ q }).catch(() => {}); },
    reage(v) { r.presence({ z: [Date.now(), v] }).catch(() => {}); },
    close() { stopClock(); if (game) game.stop(); room.presence({ mesa: null, sala: null }).catch(() => {}); r.leave(); },
  };
  let dito = 'null';
  function anunciar() { // sala aberta: quem sorteia conta para a página inicial
    const sala = game && net === me && game.pub ? game.card() : null, j = JSON.stringify(sala);
    if (j !== dito) { dito = j; room.presence({ sala }).catch(() => {}); }
  }
  const stopClock = clock(() => { if (game) game.run(); look(); });
  const newest = p => Array.isArray(p.presence.q) ? p.presence.q.reduce((m, a) => Math.max(m, Number(a && a.k) || 0), 0) : 0;
  function host(others) {
    epoch++; q = []; r.presence({ q: null }).catch(() => {});
    if (last) others.forEach(p => { seen[p.peer] = newest(p); });
    fora = new Set(raw && Array.isArray(raw.x) ? raw.x : []);
    game = new Game({ code, open: hall, ...tipo, saved: last ? Game.resume(last) : null, onKick: id => fora.add(id), onChange: s => {
      if (net !== me) return;
      r.presence({ h: epoch, s: { ...pack(s), x: [...fora] } }).catch(() => toast('A mesa ficou grande demais para esta sala.')); anunciar(); onState(s);
    } });
    if (last) toast('Quem sorteava saiu. A mesa continua por aqui.');
    game.join(me.me, who);
  }
  function look() {
    if (net !== me || !r.connected()) return;
    const here = r.peers().filter(p => p.kind === 'viewer'), mine = here.find(p => p.sameTab), now = Date.now();
    if (!mine) return;
    me.me = mine.peer;
    const others = here.filter(p => !p.sameTab);
    for (const p of others) { // reações vão pela presença de cada um, sem passar por quem sorteia
      const [t, v] = Array.isArray(p.presence.z) ? p.presence.z : [0], antes = reagiu.get(p.peer);
      if (antes === undefined) reagiu.set(p.peer, t);
      else if (t !== antes) { reagiu.set(p.peer, t); balao(p.peer, v); }
    }
    const top = others.filter(p => p.presence.h > 0 && p.presence.s).sort((a, b) => b.presence.h - a.presence.h || (a.peer < b.peer ? -1 : 1))[0];
    if (game && top && (top.presence.h > epoch || (top.presence.h === epoch && top.peer < me.me))) { // já tem outra pessoa sorteando
      game.stop(); game = null; r.presence({ h: null, s: null }).catch(() => {}); anunciar();
    }
    if (game) {
      for (const id of fora) if (!others.some(p => p.peer === id)) { fora.delete(id); game.changed(); }
      for (const p of others) {
        if (fora.has(p.peer)) continue;
        const w = p.presence; if (typeof w.n !== 'string') continue;
        const known = game.get(p.peer);
        if ((!known || known.off) && !game.join(p.peer, w)) continue;
        for (const a of Array.isArray(w.q) ? w.q : []) if (a && a.k > (seen[p.peer] || 0)) { seen[p.peer] = a.k; game.act(p.peer, a); }
      }
      for (const p of game.players.slice()) if (!p.off && p.id !== me.me && !others.some(o => o.peer === p.id)) game.leave(p.id);
      return;
    }
    if (top) {
      lost = now; epoch = top.presence.h;
      if (top.presence.s !== raw) { 
        raw = top.presence.s; last = clean(unpack(raw));
        const aqui = last.players.some(p => p.id === me.me);
        if (sentei && !aqui && Array.isArray(raw.x) && raw.x.includes(me.me)) return leave(TIRADO);
        sentei = sentei || aqui; onState(last);
      }
      if (now - born > 9000 && !last.players.some(p => p.id === me.me)) leave('A mesa está cheia. Tente daqui a pouco.');
      return;
    }
    // ninguém sorteando: assume o primeiro da fila; os seguintes esperam mais um pouco
    if (!last && !hall && !create) { if (now - lost > 8000) leave('Não achei essa sala. Confira o código.'); return; }
    const line = here.filter(p => last ? last.players.some(x => x.id === p.peer) : typeof p.presence.n === 'string').map(p => p.peer).sort();
    const turn = line.indexOf(me.me);
    if (turn >= 0 && now - lost > 2500 + turn * 3500) host(others);
    else if (now - lost > 30000) leave('A mesa fechou.');
  }
  r.presence({ ...who }).catch(() => {});
  if (hall) room.presence({ mesa: 1 }).catch(() => {});
  r.onPeers(look, () => net === me && leave('A sala fechou.'));
}

const chamado = ((location.search + location.hash).match(/(?:[?&]sala=|#sala-)([A-Za-z0-9]{5})(?![A-Za-z0-9])/) || [, ''])[1].toUpperCase(); // veio por um convite
async function connect() {
  const ready = o => { online = o; for (const id of ['salao', 'criar', 'entrar', 'aceitar']) $(id).disabled = false; };
  if (window.claude && window.claude.use) {
    $('rede').textContent = 'Procurando o salão…';
    const room = await window.claude.use('room');
    if (!room) { $('rede').textContent = 'Para jogar com os outros, entre com sua conta do Claude e peça um convite a quem criou a página.'; return; }
    ready({ room });
    const count = () => {
      const all = room.peers().filter(p => p.kind === 'viewer'); paintSalas(all.map(p => p.presence.sala));
      const n = all.length, m = all.filter(p => p.presence.mesa).length;
      $('rede').textContent = m ? `${m} ${m > 1 ? 'pessoas' : 'pessoa'} no salão agora, é só entrar.` : n > 1 ? `${n} pessoas nesta página. Entre no salão para jogarem juntas.` : 'Só você por aqui. Entre no salão e chame o pessoal.';
    };
    room.onPeers(count, () => { $('rede').textContent = 'O salão online não está disponível para você.'; for (const id of ['salao', 'criar', 'entrar']) $(id).disabled = true; });
    return;
  }
  try {
    const j = await (await fetch('ping')).json(); if (!j.bingo) throw 0;
    lanUrls = [j.url, ...(j.lan || [])].filter(u => /^https?:\/\//.test(u));
    ready({ ws: true });
    const ver = async () => {
      if (view !== 'menu' || document.hidden) return;
      try {
        const { salao, salas } = await (await fetch('salas')).json(); paintSalas(salas);
        $('rede').textContent = salao ? `${salao} ${salao > 1 ? 'pessoas' : 'pessoa'} no salão agora, é só entrar.` : 'Todo mundo que entrar no salão cai na mesma mesa.';
      } catch {}
    };
    await ver(); setInterval(ver, 4000); document.addEventListener('visibilitychange', ver); verSalas = ver;
    if (chamado) { $('convidadoP').textContent = `Te chamaram para a sala ${chamado}. Ponha seu nome e entre.`; $('convidado').hidden = false; $('salao').className = 'claro'; }
  } catch { $('rede').textContent = 'Não achei o servidor do bingo. Recarregue a página daqui a pouco.'; }
}

/* Salas abertas na página inicial. O que vem dos outros é só texto. */
let verSalas = () => {}, salasVistas = '';
function paintSalas(L) {
  const ok = new Map();
  for (const s of L) if (s && /^[A-Z0-9]{5}$/.test(s.c) && s.c !== 'SALAO' && Number(s.n) > 0) ok.set(s.c, { c: s.c, d: cleanName(s.d), n: Math.min(200, Math.floor(s.n)), p: isPer(s.p) ? s.p : MAX_CARDS, f: s.f ? 1 : 0 });
  const salas = [...ok.values()].sort((a, b) => a.f - b.f || b.n - a.n).slice(0, 30), key = JSON.stringify(salas);
  if (key === salasVistas) return; // sem mudança, não refaz: um toque em andamento não se perde
  salasVistas = key;
  $('nenhuma').hidden = salas.length > 0;
  $('salas').replaceChildren(...salas.map(s => {
    const e = document.createElement('li'), t = document.createElement('span'), n = document.createElement('b'), d = document.createElement('small'), b = document.createElement('button');
    n.textContent = `Sala de ${s.d}`;
    d.textContent = `${s.n} ${s.n > 1 ? 'pessoas' : 'pessoa'}, ${s.p > 1 ? `até ${s.p} cartelas` : '1 cartela'}${s.f ? ', jogando agora' : ''}`;
    b.type = 'button'; b.className = 'claro'; b.textContent = 'Entrar'; b.setAttribute('aria-label', `Entrar na sala de ${s.d}`); b.onclick = () => enter(s.c, false);
    t.append(n, d); e.append(t, b); return e;
  }));
}

/* ---------- estado que chega ---------- */
function clean(s) {
  const num = n => Number(n) || 0, balls = Array.isArray(s.drawn) ? s.drawn.filter(n => Number.isInteger(n) && n > 0 && n < 76) : [];
  return {
    code: String(s.code || '').slice(0, 5), phase: ['lobby', 'play', 'end'].includes(s.phase) ? s.phase : 'lobby', round: num(s.round), seed: String(s.seed).slice(0, 20),
    speed: Object.hasOwn(SPEEDS, s.speed) ? s.speed : 'normal', per: isPer(s.per) ? s.per : MAX_CARDS, total: Math.min(1000, Math.max(6, num(s.total))), host: String(s.host), prize: s.prize === 'bingo' ? 'bingo' : 'quina', open: !!s.open, pub: !!s.pub, ok: !!s.ok,
    drawn: [...new Set(balls)], note: s.note ? { k: num(s.note.k), id: String(s.note.id), n: cleanName(s.note.n) } : null,
    wins: (s.wins || []).slice(0, 2).map(w => ({ t: w.t === 'bingo' ? 'bingo' : 'quina', id: String(w.id), n: cleanName(w.n), card: num(w.card), no: num(w.no), ball: num(w.ball), at: num(w.at) })),
    players: (s.players || []).slice(0, 200).map(p => ({ id: String(p.id), n: cleanName(p.n), f: cleanFull(p.f), c: (Array.isArray(p.c) ? p.c : []).filter(isCard).slice(0, MAX_CARDS), p: num(p.p), off: !!p.off, rd: !!p.rd, in: !!p.in, m: num(p.m) })),
  };
}
let myCards = [], endTimer, espera = null, porUma = '';
const vibra = p => { try { navigator.vibrate && navigator.vibrate(p); } catch {} }; // iPhone não tem
/* A tela não apaga na mesa nem na partida. O navegador solta a trava quando a aba some; ao voltar, pede de novo. */
let acesa = null, pedindo = false;
async function manterAcesa() {
  const quer = view !== 'menu' && !document.hidden;
  if (!quer) { if (acesa) { acesa.release().catch(() => {}); acesa = null; } return; }
  if (acesa || pedindo || !navigator.wakeLock) return;
  pedindo = true;
  try { const t = acesa = await navigator.wakeLock.request('screen'); t.addEventListener('release', () => { if (acesa === t) acesa = null; }); } catch {}
  pedindo = false; if (view === 'menu') manterAcesa();
}
document.addEventListener('visibilitychange', manterAcesa);

/* ---------- reações ---------- */
const risada = k => falas[k] || (window.Vozes && Vozes.get(k)) ? [k] : []; // só se alguém gravou
let reagi = 0;
function balao(id, v) {
  const p = S && S.players.find(x => x.id === id && !x.off);
  if (!p || !isReacao(v) || (view !== 'play' && view !== 'fim')) return;
  const box = $('baloes'), e = document.createElement('p'), n = document.createElement('small'), t = document.createElement('b');
  n.textContent = id === net.me ? 'Você' : p.n; t.textContent = REACOES[v]; if (v < 4) e.className = 'cara'; e.append(n, t);
  while (box.children.length > 3) box.firstChild.remove();
  box.append(e); setTimeout(() => e.remove(), 3200); tone([700, 940], 0.04, 'sine', 0.06);
  if (v === 0 && !falando && risada('risada').length) say(['risada'], '');
}
function fecharZoeiras() { $('zoeiras').hidden = true; $('reagir').setAttribute('aria-expanded', 'false'); }
function reagir(v) {
  fecharZoeiras(); if (!net || Date.now() - reagi < REACAO_MS) return;
  reagi = Date.now(); net.reage(v); balao(net.me, v);
}
for (const box of [$('zoeiras'), $('zoeiraFim')]) box.append(...REACOES.map((r, v) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = r; if (v < 4) { b.className = 'cara'; b.setAttribute('aria-label', ['Risada', 'Palmas', 'Susto', 'Choro'][v]); } b.onclick = () => reagir(v); return b; }));
$('reagir').onclick = () => { const abrir = $('zoeiras').hidden; $('zoeiras').hidden = !abrir; $('reagir').setAttribute('aria-expanded', abrir); };
addEventListener('pointerdown', e => { if (!e.target.closest('#zoeiras,#reagir')) fecharZoeiras(); });

const vistas = () => espera ? S.drawn.slice(0, -1) : S.drawn;
/* A bola sai do globo antes de ser cantada: a tela só mostra o número quando ela chega. */
function sortear() {
  soltar(); revelar(); scene.setDrawn(S.drawn);
  espera = setTimeout(revelar, scene.drawTime);
}
/* A quina para tudo: globo, bola e número. Uma bola que estava saindo fica guardada e só é cantada depois da festa. */
let festa = null;
function parar(w) {
  const antes = new Set(S.drawn.slice(0, -1)), c = cardNo(S.seed, w.no), semEla = LINES.some(l => l.every(i => !c[i] || antes.has(c[i])));
  if (espera && !semEla) revelar(); // foi justamente esta bola que fechou a quina
  clearTimeout(espera); if (espera) espera = -1;
  scene.pausa(true); clearTimeout(festa); festa = setTimeout(soltar, FESTA);
  $('apelido').textContent = 'Pausa pra festa! Agora vale a cartela cheia.'; placePeople();
}
function soltar() {
  if (!festa) return;
  clearTimeout(festa); festa = null; scene.pausa(false);
  if (espera) espera = setTimeout(revelar, scene.drawTime);
  else if (S && view === 'play') $('apelido').textContent = 'Segue o jogo, valendo a cartela cheia!';
}
function revelar() {
  if (!espera || festa) return;
  clearTimeout(espera); espera = null;
  if (!S || view !== 'play') return;
  announce(); if (auto) markAll(); paintPlay();
  const eu = S.players.find(p => p.id === net.me), minha = myCards.some(c => c.includes(S.drawn[S.drawn.length - 1]));
  if (eu && eu.m === 1 && porUma !== S.round + S.prize) { porUma = S.round + S.prize; vibra([60, 60, 60, 60, 160]); toast('Falta só um!'); }
  else if (minha) vibra([45]);
}
function onState(raw) {
  const old = S; S = clean(raw);
  const me = S.players.find(p => p.id === net.me);
  if (!me) { S = old; return; }
  const fresh = !old || old.round !== S.round, playing = S.phase === 'play' && me.in;
  if (S.ok && !(old && old.ok)) tone([520, 660, 780], 0.12);
  if (old && old.host !== S.host && S.host === net.me && S.phase !== 'play') toast('Agora é você quem inicia a partida.');
  if (old && old.phase !== 'play' && S.phase === 'play' && !me.in) toast('A rodada começou sem você. Fique pronto para a próxima.');
  if (playing && (fresh || view !== 'play')) {
    clearTimeout(endTimer);
    show('play');
    if (fresh || !myCards.length) {
      soltar(); clearTimeout(espera); espera = null;
      myCards = cardsOf(S.seed, me); lockUntil = 0;
      scene.setDrawn([]); scene.setCards(myCards);
      $('bola').textContent = ''; $('ultimas').replaceChildren(); $('apelido').textContent = S.drawn.length ? '' : 'Lá vem a primeira bola…';
      scene.setDrawn(S.drawn, S.drawn.length > 0);
      if (!S.drawn.length) { say(['comeco'], 'Vai começar o bingo! Valendo a quina.'); if (!auto && S.round === 1) toast('Toque no número sorteado para pôr a ficha.'); }
      else announce(true);
    }
  }
  if (playing && !fresh && S.drawn.length > old.drawn.length) { sortear(); }
  if (auto && playing && !espera) markAll();
  if (!fresh && me.in && S.wins.length > old.wins.length) { const w = S.wins[S.wins.length - 1]; if (S.phase === 'play') parar(w); else { soltar(); revelar(); } won(w); }
  if (S.note && (!old || !old.note || old.note.k !== S.note.k) && !fresh) {
    if (S.note.id === net.me) { lockUntil = Date.now() + 6000; setTimeout(paintPlay, 6050); toast(`Alarme falso! Ainda falta${me.m > 1 ? 'm' : ''} ${me.m}.`); tone([200, 140], 0.2, 'sawtooth', 0.07); vibra([200]); say(['falso', ...risada('deboche')], 'Alarme falso!'); }
    else toast(`${S.note.n} gritou à toa.`);
  }
  baixarVoz();
  if (S.phase === 'end' && !fresh && old.phase === 'play' && me.in && !S.wins.some(w => w.t === 'bingo')) say(['fim'], 'Acabaram as bolas.');
  const result = S.phase === 'end' && me.in && done !== S.round;
  if (!playing && !result) { clearTimeout(endTimer); if (view !== 'sala') show('sala'); }
  if (result && view !== 'fim' && !(old && old.phase === 'end' && !fresh)) { clearTimeout(endTimer); endTimer = setTimeout(() => { if (S && S.phase === 'end' && done !== S.round) { show('fim'); paint(); } }, fresh ? 0 : 3600); }
  paint();
}
function announce(quiet) {
  const n = S.drawn[S.drawn.length - 1], L = letterOf(n);
  $('bola').textContent = `${L} ${n}`; $('apelido').textContent = zoeira(n) || `${S.drawn.length}ª bola`;
  $('ultimas').replaceChildren(...S.drawn.slice(-5, -1).reverse().map(v => { const e = document.createElement('i'); e.textContent = v; e.style.borderColor = scene.COLS[Math.floor((v - 1) / 15)]; return e; }));
  placePeople();
  if (quiet) return;
  tone([520, 780], 0.09);
  say([String(n)], `${{ B: 'Bê', I: 'I', N: 'Ene', G: 'Gê', O: 'Ó' }[L]}, ${n}. ${zoeira(n)}`);
}
function markAll() {
  if (S.phase !== 'play') return;
  const has = new Set(vistas());
  myCards.forEach((c, k) => c.forEach((n, i) => n && has.has(n) && scene.mark(k, i, true)));
}
function winningCells(card, has, t) {
  const on = i => card[i] === 0 || has.has(card[i]);
  return t === 'bingo' ? card.map((_, i) => i) : LINES.filter(l => l.every(on)).flat();
}
function won(w) {
  const mine = w.id === net.me, word = w.t === 'quina' ? 'Quina' : 'Bingo';
  const f = $('faixa'), b = document.createElement('b'), n = document.createElement('span'); b.textContent = word + '!'; n.textContent = mine ? 'É sua!' : w.n;
  f.replaceChildren(b, n); f.classList.toggle('eu', mine); f.classList.add('vai'); setTimeout(() => f.classList.remove('vai'), w.t === 'quina' ? 4500 : 3300);
  vibra(mine ? [90, 60, 90, 60, 260] : [90]); fecharZoeiras();
  say([w.t, ...(mine ? ['ganhou'] : []), ...(w.t === 'bingo' ? risada('gargalhada') : [])], mine ? `${word}! Você ganhou!` : `${word}! ${w.n} levou.`);
  tone(mine ? [523, 659, 784, 1047, 1319] : [440, 554, 659], 0.14, 'triangle', 0.15);
  scene.celebrate(); // a festa é da mesa toda
  if (mine) { const c = myCards[w.card]; if (c) scene.glow(w.card, winningCells(c, new Set(S.drawn), w.t)); }
}
/* Minhas fichas já fecham o prêmio? */
function ready() {
  return myCards.some((c, k) => {
    const m = scene.marks(k), on = i => c[i] === 0 || m.has(i);
    return S.prize === 'bingo' ? c.every((_, i) => on(i)) : LINES.some(l => l.every(on));
  });
}

/* ---------- telas ---------- */
function show(v) {
  view = v; document.body.dataset.view = v; fecharZoeiras(); manterAcesa();
  scene.setMode(v === 'play' ? 'play' : 'menu');
  if (v === 'sala' || v === 'menu') scene.clear();
  if (v === 'menu') verSalas();
  $('sair').hidden = v === 'menu'; if (v === 'menu') $('chip').hidden = true;
}
const li = (text, mine, extra) => { const e = document.createElement('li'); const a = document.createElement('span'); a.textContent = text; e.append(a); if (extra != null) { const b = document.createElement('b'); b.textContent = extra; e.append(b); } if (mine) e.classList.add('eu'); return e; };
function paint() {
  if (!S) return;
  const hall = S.open, people = S.players.filter(p => !p.off);
  $('chip').hidden = false;
  $('chip').textContent = hall ? `Salão: ${people.length}` : `Sala ${S.code}`;
  if (view === 'play') paintPlay();
  const eu = S.players.find(p => p.id === net.me);
  if (view === 'sala') {
    $('salaNome').textContent = hall ? 'Salão aberto' : `Sala ${S.code}`;
    if (net.kind === 'ws') {
      const local = /^(localhost|127\.|\[::1\])/.test(location.hostname), base = local && lanUrls[0] || location.origin;
      inviteText = hall ? base : `${base}/?sala=${S.code}`;
      $('convite').textContent = (local && !lanUrls[0] ? 'Neste computador: ' : 'Quem quiser jogar é só abrir ') + inviteText;
    } else {
      inviteText = hall ? 'Vem jogar bingo comigo! Abra a página e toque em Entrar no salão.' : `Vem jogar bingo comigo! O código da sala é ${S.code}.`;
      $('convite').textContent = hall ? 'Quem abrir esta página e tocar em Entrar no salão cai nesta mesa.' : `Passe o código ${S.code} para quem você quer na mesa.`;
    }
    if (S.pub) $('convite').textContent = 'Sala aberta: ela aparece na lista da página inicial. ' + $('convite').textContent;
    const running = S.phase === 'play', dono = S.host === net.me, boss = S.players.find(p => p.id === S.host);
    paintGente(people, running);
    $('regras').hidden = running || !dono;
    if (document.activeElement !== $('ritmo')) $('ritmo').value = S.speed;
    if (document.activeElement !== $('per')) $('per').value = S.per;
    paintBanca(eu);
    const b = $('pronto'), late = people.filter(p => !p.rd), tem = eu.c.length > 0;
    b.dataset.faz = dono ? 'start' : 'ready';
    b.disabled = dono ? running || !S.ok : !tem;
    b.classList.toggle('sim', !dono && eu.rd);
    if (dono) b.removeAttribute('aria-pressed'); else b.setAttribute('aria-pressed', eu.rd);
    b.textContent = dono ? 'Iniciar partida' : eu.rd ? 'Pronto! Tocar desfaz' : 'Estou pronto';
    const names = late.slice(0, 3).map(p => p.id === net.me ? 'você' : p.n).join(', ') + (late.length > 3 ? ` e mais ${late.length - 3}` : '');
    $('espera').textContent = running ? 'Tem rodada em andamento. Escolha sua cartela e entre na próxima.'
      : people.length < 2 ? 'Só tem você na mesa. Convide mais gente para poder iniciar.'
      : dono ? (S.ok ? 'Todo mundo pronto. Pode iniciar!'
        : !tem ? 'Escolha sua cartela. Você inicia quando todos estiverem prontos.'
        : `Falta ficar pronto: ${names}.`)
      : !tem ? 'Escolha sua cartela e aperte "Estou pronto".'
      : !eu.rd ? 'Aperte "Estou pronto" para a partida poder começar.'
      : S.ok ? `Tudo certo! Esperando ${boss ? boss.n : 'quem criou a mesa'} iniciar.`
      : `Falta ficar pronto: ${names}.`;
  }
  if (view === 'fim') {
    const w = S.wins.find(x => x.t === 'bingo'), q = S.wins.find(x => x.t === 'quina');
    $('fimTitulo').textContent = !w ? 'Acabaram as bolas' : w.id === net.me ? 'Bingo! Você ganhou' : `Bingo de ${w.n}`;
    $('fimTexto').textContent = (w ? `Fechou a cartela com ${letterOf(w.ball)} ${w.ball}, na ${w.at}ª bola. ` : 'Ninguém gritou bingo a tempo. ') + (q ? `A quina foi ${q.id === net.me ? 'sua' : 'de ' + q.n}. ` : '') + `Pontos: quina ${POINTS.quina}, bingo ${POINTS.bingo}.`;
    const has = new Set(S.drawn);
    $('fimCartela').hidden = !w;
    if (w) $('fimCartela').replaceChildren(...cardNo(S.seed, w.no).map(n => { const b = document.createElement('b'); b.textContent = n || '★'; if (!n || has.has(n)) b.className = 'on'; return b; }));
    $('placar').replaceChildren(...people.sort((a, b) => b.p - a.p).filter((p, i) => i < 5 || p.id === net.me).map(p => li(p.n, p.id === net.me, String(p.p))));
    $('fimEspera').textContent = 'Você volta para a mesa com a mesma cartela e pode trocar.';
  }
}
/* Quem está conectado: uma bola por pessoa. Você vem primeiro, depois quem falta, depois os prontos. */
let tirando = null, gente = ''; // pessoa que quem criou está para tirar; última lista desenhada
function tirar(id) { // dois toques, para não tirar ninguém sem querer
  if (tirando === id) { tirando = null; net.send({ t: 'kick', id }); return paint(); }
  tirando = id; paint();
  setTimeout(() => { if (tirando === id) { tirando = null; paint(); } }, 6000);
}
function paintGente(people, running) {
  const done = p => running ? p.in : p.rd, n = people.filter(done).length;
  $('gente').textContent = running ? `${n} jogando, ${people.length} na mesa` : `${n} de ${people.length} ${people.length > 1 ? 'prontos' : 'pronto'}`;
  $('barra').firstElementChild.style.width = 100 * n / people.length + '%';
  const dono = S.host === net.me && !running;
  const key = JSON.stringify([net.me, S.host, running, tirando, people.map(p => [p.id, p.n, p.f, done(p), p.c.length > 0])]);
  if (key === gente) return; // sem mudança, não refaz: um toque em andamento não se perde
  gente = key;
  const rank = p => p.id === net.me ? 0 : done(p) ? 2 : 1;
  $('lista').replaceChildren(...people.slice().sort((a, b) => rank(a) - rank(b)).map(p => {
    const e = document.createElement('li'), ball = document.createElement('i'), name = document.createElement('span'), st = document.createElement('b');
    ball.textContent = [...p.n][0].toUpperCase(); ball.setAttribute('aria-hidden', 'true');
    name.textContent = p.id === net.me ? 'Você' : p.n; e.title = p.f && p.f !== p.n ? `${p.n} (${p.f})` : p.n;
    st.textContent = done(p) ? (running ? 'jogando' : 'pronto') : running ? 'próxima' : p.c.length ? 'não pronto' : 'sem cartela';
    if (done(p)) e.classList.add('ok'); if (p.id === net.me) e.classList.add('eu');
    e.append(ball, name, st);
    if (dono && p.id !== net.me && !done(p)) {
      const x = document.createElement('button'); x.type = 'button'; x.textContent = tirando === p.id ? 'Confirmar' : 'Tirar';
      x.className = tirando === p.id ? 'sim' : ''; x.setAttribute('aria-label', `${x.textContent}: tirar ${p.n} da mesa`);
      x.onclick = () => tirar(p.id); e.append(x);
    }
    if (p.id === S.host) { const d = document.createElement('small'); d.textContent = 'inicia'; e.classList.add('dono'); e.append(d); }
    return e;
  }));
}
/* A banca: seis cartelas por vez. Os botões só são refeitos quando a página muda, para não perder o toque. */
let shelf = '', leque = '';
const casas = n => cardNo(S.seed, n).map(v => { const c = document.createElement('i'); c.textContent = v || '★'; return c; });
function paintBanca(eu) {
  const all = Math.ceil(S.total / 6);
  if (page < 0 || page >= all) page = Math.floor(Math.random() * all); // cada pessoa começa em um canto da banca
  const first = page * 6 + 1, key = S.seed + page, box = $('banca');
  if (key !== shelf) {
    shelf = key;
    box.replaceChildren(...Array.from({ length: Math.min(6, S.total - first + 1) }, (_, i) => {
      const n = first + i, b = document.createElement('button'), t = document.createElement('strong'), g = document.createElement('span'), d = document.createElement('small');
      b.type = 'button'; b.dataset.n = n; t.textContent = `Nº ${n}`;
      g.append(...casas(n));
      b.append(t, g, d); b.onclick = () => pick(n); return b;
    }));
    $('faixaN').textContent = `Cartelas ${first} a ${Math.min(S.total, first + 5)} de ${S.total}`;
  }
  for (const b of box.children) {
    const n = Number(b.dataset.n), o = S.players.find(p => p.c.includes(n) && !p.off), mine = o && o.id === net.me;
    b.className = mine ? 'minha' : o ? 'dela' : ''; b.disabled = !!o && !mine; b.setAttribute('aria-pressed', !!mine);
    b.setAttribute('aria-label', `Cartela ${n}, ${mine ? 'sua, toque para desmarcar' : o ? 'de ' + o.n : 'livre'}`);
    b.lastChild.textContent = mine ? 'Desmarcar' : o ? o.n : 'Livre';
  }
  paintMinhas(eu);
}
/* As cartelas de quem está olhando, sempre à vista, cada uma com o seu Desmarcar. */
function paintMinhas(eu) {
  const n = eu.c.length;
  $('tipo').textContent = S.per > 1 ? `Escolha até ${S.per} cartelas` : 'Escolha sua cartela';
  $('quantas').textContent = !n ? (S.per > 1 ? `Este jogo vale até ${S.per} cartelas por pessoa. Toque nas que quiser.` : 'Este jogo é de uma cartela por pessoa. Toque na que quiser.')
    : S.per > 1 ? `Você tem ${n} de ${S.per}.` : 'Esta é a sua. Para trocar, toque em outra.';
  $('sorte').disabled = S.per > 1 && n >= S.per;
  const key = S.seed + eu.c.join() + '/' + S.per;
  if (key === leque) return; // sem mudança, não refaz: um toque em andamento não se perde
  leque = key; $('minhas').hidden = !n; $('minhas').style.setProperty('--n', Math.max(3, S.per));
  $('minhas').replaceChildren(...eu.c.map(c => {
    const e = document.createElement('li'), t = document.createElement('strong'), g = document.createElement('span'), x = document.createElement('button');
    t.textContent = `Nº ${c}`; g.append(...casas(c)); g.setAttribute('aria-hidden', 'true');
    x.type = 'button'; x.textContent = 'Desmarcar'; x.setAttribute('aria-label', `Desmarcar a cartela ${c}`); x.onclick = () => pick(c);
    e.append(t, x, g); return e;
  }));
}
function pick(n) {
  const eu = S && S.players.find(p => p.id === net.me); if (!eu) return;
  const on = !eu.c.includes(n);
  if (on && S.per > 1 && eu.c.length >= S.per) return toast(`Neste jogo o máximo é ${S.per} cartelas. Desmarque uma para pegar outra.`);
  tone([on ? 620 : 380], 0.05); net.send({ t: 'pick', c: n, on });
}
function paintPlay() {
  if (!S || S.phase !== 'play' || view !== 'play') return;
  const locked = Date.now() < lockUntil, g = $('grito');
  g.textContent = S.prize === 'quina' ? 'Quina!' : 'Bingo!';
  g.disabled = locked; g.classList.toggle('vale', !locked && ready());
  if (espera) return; // o "faltam" muda só quando a bola aparece
  const top = S.players.filter(p => !p.off && p.in).sort((a, b) => a.m - b.m || (b.id === net.me) - (a.id === net.me)), list = top.slice(0, rows);
  const me = S.players.find(p => p.id === net.me); if (rows && !list.includes(me)) list[list.length - 1] = me;
  $('perto').replaceChildren(...list.map(p => { const e = li(p.n, p.id === net.me, p.m ? `falta${p.m > 1 ? 'm' : ''} ${p.m}` : 'fechou'); if (p.m <= 1) e.classList.add('quase'); return e; }));
}
let rows = 4, area = null;
function placeCall(r) {
  const c = $('canto'); area = r;
  c.style.left = r.call.x + 'px'; c.style.top = r.call.y + 'px'; c.style.width = r.call.w + 'px';
  $('chamada').style.height = r.ball + 'px'; $('chamada').style.marginLeft = r.ball + 12 + 'px';
  const a = $('aviso').style, q = r.board; a.setProperty('--ax', q.x + q.w / 2 + 'px'); a.setProperty('--ay', q.y + q.h / 2 + 'px'); a.setProperty('--aw', q.w + 'px'); // sobre o tabuleiro: não tapa a bola nem a cartela
  const b = $('baloes').style; b.setProperty('--w', Math.max(120, r.call.x - 20) + 'px'); b.setProperty('--b', innerHeight - r.call.y - r.call.h + 'px');
  placePeople(); paintPlay();
}
function placePeople() { // cabe quem couber embaixo da zoeira
  if (area) rows = Math.max(0, Math.min(6, Math.floor((area.call.h - $('perto').offsetTop - 6) / (innerWidth <= 520 ? 26 : 32))));
}
const SEM_SALA = 'Não achei essa sala. Confira o código.';
let toastT;
// fica = o aviso só some quando a pessoa tocar na tela
function toast(text, fica) { const a = $('aviso'); a.textContent = text; a.classList.add('vai'); clearTimeout(toastT); toastT = fica ? null : setTimeout(() => a.classList.remove('vai'), 3200); }
addEventListener('pointerdown', () => { if (toastT === null) $('aviso').classList.remove('vai'); });
function leave(text) {
  calar(); clearTimeout(festa); festa = null; scene.pausa(false); clearTimeout(espera); espera = null; const n = net; net = null; S = null; myCards = []; done = 0; page = -1; shelf = ''; leque = ''; gente = ''; tirando = null; clearTimeout(endTimer);
  if (n) try { n.close(); } catch {}
  $('baloes').replaceChildren(); if (text === SEM_SALA) { $('convidado').hidden = true; $('salao').className = 'forte'; }
  show('menu'); if (text) toast(text, true);
}

/* ---------- controles ---------- */
const KEY = (() => { let u = null; try { u = sessionStorage.getItem('bingo.eu'); if (!u) sessionStorage.setItem('bingo.eu', u = newCode() + newCode()); } catch {} return u || newCode() + newCode(); })();
/* Cadastro: nome e apelido. */
function who() {
  const f = cleanFull($('nome').value), n = $('apelido0').value.trim();
  for (const [v, id, word] of [[f, 'nome', 'nome'], [n, 'apelido0', 'apelido']]) if (!v) { toast(`Preencha seu ${word} para entrar.`); $(id).focus(); return null; }
  return { n: cleanName(n), f, u: KEY };
}
const busy = async fn => { try { await fn(); } catch { leave('Não consegui abrir a sala. Tente de novo.'); } };
for (const [id, k] of [['nome', 'nomeC'], ['apelido0', 'nome']]) { $(id).value = store.get(k) || ''; $(id).oninput = e => store.set(k, e.target.value); }
const enter = (code, hall, create, tipo) => busy(async () => {
  const w = who(); if (!w) return; tone([400], 0.05);
  if (online.ws) return playSocket({ t: create ? 'create' : 'join', code: create ? undefined : code, ...tipo, name: w });
  await playRoom(online.room, code, w, hall, create, tipo);
});
$('salao').onclick = () => enter('SALAO', true);
$('aceitar').onclick = () => enter(chamado, chamado === 'SALAO');
/* Instalar como aplicativo: o Android oferece; no iPhone é pelo menu Compartilhar. */
let instalar = null;
if (!(window.claude && window.claude.use)) {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalar = e; $('instalar').hidden = false; });
  addEventListener('appinstalled', () => { $('instalar').hidden = true; });
  if (/iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone) $('instalar').hidden = false;
}
$('instalar').onclick = async () => {
  if (!instalar) return toast('Toque no botão Compartilhar do navegador e depois em "Adicionar à Tela de Início".', true);
  const p = instalar; instalar = null; $('instalar').hidden = true; p.prompt();
};
$('criar').onclick = () => { const abrir = $('nova').hidden; $('nova').hidden = !abrir; $('criar').setAttribute('aria-expanded', abrir); if (abrir) { $('nova').scrollIntoView({ block: 'nearest' }); $('nova').querySelector(':checked').focus(); } };
$('nova').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target); if (online) enter(newCode(), false, true, { per: Number(f.get('per')), pub: f.get('pub') === '1' }); };
$('fechada').onsubmit = e => {
  e.preventDefault(); if (!online) return;
  const code = $('codigo').value.trim().toUpperCase();
  if (!/^[A-Z0-9]{5}$/.test(code)) return toast('O código tem 5 letras ou números.');
  enter(code, code === 'SALAO');
};
$('pronto').onclick = e => {
  const eu = S && S.players.find(p => p.id === net.me); if (!eu) return;
  tone([520, 700], 0.06); net.send(e.currentTarget.dataset.faz === 'start' ? { t: 'start' } : { t: 'ready', v: !eu.rd });
};
$('sorte').onclick = () => { // uma cartela livre qualquer
  const eu = S && S.players.find(p => p.id === net.me); if (!eu) return;
  const tomadas = new Set(S.players.flatMap(p => p.off ? [] : p.c)), livres = Array.from({ length: S.total }, (_, i) => i + 1).filter(n => !tomadas.has(n));
  if (livres.length) pick(livres[Math.floor(Math.random() * livres.length)]);
};
$('como').onclick = () => $('ajuda').showModal();
$('denovo').onclick = () => { if (!S) return; done = S.round; show('sala'); paint(); };
const turn = d => { if (!S) return; const all = Math.ceil(S.total / 6); page = (page + d + all) % all; paint(); };
$('antes').onclick = () => turn(-1); $('depois').onclick = () => turn(1);

$('per').onchange = e => { net.send({ t: 'per', v: Number(e.target.value) }); e.target.blur(); };
$('ritmo').onchange = e => { net.send({ t: 'speed', v: e.target.value }); e.target.blur(); };
$('copiar').onclick = async () => {
  const link = /^https?:/.test(inviteText), texto = S && !S.open ? `Vem jogar bingo comigo! Sala ${S.code}.` : 'Vem jogar bingo comigo!';
  if (navigator.share && matchMedia('(pointer:coarse)').matches) {
    try { return await navigator.share(link ? { title: 'Bingo 3D', text: texto, url: inviteText } : { text: inviteText }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(link ? `${texto} ${inviteText}` : inviteText); toast('Convite copiado. É só colar na conversa.'); } catch { toast(inviteText); } };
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
  if (!vistas().includes(n)) { scene.refuse(k); tone([170], 0.12, 'square', 0.05); return; }
  scene.mark(k, i); tone([900 + Math.random() * 200], 0.05, 'sine', 0.14); paintPlay();
}

/* ---------- começo ---------- */
async function start() {
  try { scene = await makeScene($('cena'), { onCell }); } catch (e) { console.error(e); $('rede').textContent = 'Este navegador não conseguiu abrir o 3D. Tente em outro, com aceleração gráfica ligada.'; return; }
  scene.onSom = clique; scene.onChega = () => revelar(); scene.begin(placeCall);
  connect();
}
window.jogo = { get eu() { return net && net.me; }, get S() { return S; }, get cards() { return myCards; }, get scene() { return scene; } };
start();
}
