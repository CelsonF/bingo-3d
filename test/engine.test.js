const test = require('node:test');
const assert = require('node:assert');
const { Game, cardNo, missing, letterOf, pack, unpack } = require('../public/engine.js');

test('cartela tem 24 números únicos, cada um na coluna certa, e centro livre', () => {
  for (let i = 0; i < 500; i++) {
    const c = cardNo('s' + i, 1);
    assert.equal(c[12], 0);
    assert.equal(new Set(c).size, 25);
    c.forEach((n, k) => n && assert.equal(letterOf(n), 'BINGO'[k % 5]));
  }
  assert.deepEqual(cardNo('a', 1), cardNo('a', 1));
  assert.notDeepEqual(cardNo('a', 1), cardNo('a', 2));
});

test('quina aceita linha, coluna e diagonal; bingo exige tudo', () => {
  const c = cardNo('x', 7);
  const pick = idx => new Set(idx.map(i => c[i]));
  assert.equal(missing(c, pick([0, 1, 2, 3, 4]), 'quina'), 0);
  assert.equal(missing(c, pick([1, 6, 11, 16, 21]), 'quina'), 0);
  assert.equal(missing(c, pick([4, 8, 16, 20]), 'quina'), 0);
  assert.equal(missing(c, pick([0, 1, 2, 3]), 'quina'), 1);
  assert.equal(missing(c, pick([0, 1, 2, 3, 4]), 'bingo'), 19);
  assert.equal(missing(c, new Set(c), 'bingo'), 0);
});

const ana = { n: 'Ana', f: 'Ana Lima', u: 'chave-da-ana' }, bia = { n: 'Bia', f: 'Bia Reis', u: 'chave-da-bia' };
const pick = (g, id, c, on = true) => g.act(id, { t: 'pick', c, on });
const ready = (g, id, v = true) => g.act(id, { t: 'ready', v });

test('quem criou inicia, só com duas pessoas ou mais e todas prontas', () => {
  const g = new Game({ code: 'TESTE' }), vai = id => { g.act(id, { t: 'start' }); return g.phase; };
  g.join('a', ana); pick(g, 'a', 3);
  assert.equal(vai('a'), 'lobby', 'uma pessoa sozinha não começa');
  g.join('b', bia); ready(g, 'b'); assert.ok(!g.get('b').rd, 'sem cartela não dá para ficar pronto');
  pick(g, 'b', 4); assert.equal(vai('a'), 'lobby', 'falta a Bia');
  ready(g, 'b'); assert.ok(g.state().ok); assert.equal(vai('b'), 'lobby', 'a Bia não criou a mesa');
  g.join('c', { n: 'Caio' }); assert.equal(vai('a'), 'lobby', 'quem chega também precisa ficar pronto');
  g.leave('c'); g.act('b', { t: 'speed', v: 'rapida' }); assert.equal(g.speed, 'normal');
  assert.equal(vai('a'), 'play'); assert.ok(g.players.every(p => p.in));
  g.stop();
});

test('quem criou a mesa volta a mandar nela, também no salão', () => {
  const g = new Game({ code: 'SALAO', open: true });
  g.join('a', ana); g.join('b', bia); g.leave('a'); assert.equal(g.host, 'b');
  g.join('a2', ana); assert.equal(g.host, 'a2');
});

test('cada cartela tem um dono só; o limite é 4 e números inválidos não entram', () => {
  const g = new Game({ code: 'TESTE' });
  g.join('a', ana); g.join('b', bia);
  for (const c of [1, 2, 3, 4, 5, 0, -1, 1.5, '6', 101]) pick(g, 'a', c);
  assert.deepEqual(g.get('a').c, [1, 2, 3, 4]);
  for (const c of [1, 101, 1000, null, 100]) pick(g, 'b', c);
  assert.deepEqual(g.get('b').c, [100]);
  pick(g, 'a', 1, false); pick(g, 'b', 1);
  assert.deepEqual(g.get('b').c, [100, 1]);
});

test('quem cai volta com pontos e cartelas ainda livres', () => {
  const g = new Game({ code: 'TESTE' });
  g.join('a', ana); g.join('b', bia); pick(g, 'a', 8); pick(g, 'a', 9); g.get('a').p = 50;
  g.leave('a'); pick(g, 'b', 9); g.join('a2', ana);
  assert.equal(g.get('a2').p, 50); assert.deepEqual(g.get('a2').c, [8]);
  for (const quem of [undefined, null, 'x', 5, { n: {}, f: [], u: 1 }]) assert.ok(g.join('z' + g.players.length, quem));
});

test('rodada completa: alarme falso, quina, bingo, pontos', () => {
  const g = new Game({ code: 'TESTE' });
  g.join('a', ana); g.join('b', bia); pick(g, 'a', 1); pick(g, 'a', 2); pick(g, 'b', 3); ready(g, 'a'); ready(g, 'b');
  g.start();
  g.act('b', { t: 'claim' });
  assert.equal(g.note.id, 'b');
  assert.equal(g.wins.length, 0);
  const until = () => { while (g.phase === 'play' && Math.min(...g.left(g.get('a'))) > 0) g.tick(); };
  until(); g.act('a', { t: 'claim' });
  assert.equal(g.wins[0].t, 'quina'); assert.equal(g.prize, 'bingo'); assert.equal(g.phase, 'play');
  until(); g.act('a', { t: 'claim' });
  assert.equal(g.phase, 'end'); assert.equal(g.get('a').p, 250);
  assert.equal(new Set(g.drawn).size, g.drawn.length);
  assert.ok(!('bag' in g.state()), 'a ordem do sorteio não vaza');
  assert.ok(!JSON.stringify(g.state()).includes('chave-da-ana'), 'a chave de volta não vaza');
  g.stop();
});

test('anfitrião sai e outro assume; estado cabe na presença da sala (4 KiB)', () => {
  const g = new Game({ code: 'TESTE' });
  g.join('a', ana); g.join('b', bia); g.leave('a');
  assert.equal(g.host, 'b');
  for (let i = 0; i < 30; i++) g.join('abcdefghijklmn' + (10 + i), { n: 'çãéõüçãéõüçãéõ', f: 'çãéõüçãéõüçãéõüçãéõüçãéõ', u: 'k' + i });
  assert.equal(g.players.length, 20);
  g.players.forEach((p, i) => { for (let k = 1; k < 5; k++) pick(g, p.id, i * 5 + k); ready(g, p.id); });
  g.start(); while (g.bag.length) g.tick();
  g.act('b', { t: 'claim' });
  const s = g.state();
  assert.ok(Buffer.byteLength(JSON.stringify({ n: 'çãéõüçãéõüçãéõ', f: 'çãéõüçãéõüçãéõüçãéõüçãéõ', u: 'ABCDE12345', h: 1, s: pack(s) })) < 4000);
  assert.deepEqual(unpack(pack(s)).players.map(p => [p.id, p.c, !!p.in, !!p.off]), s.players.map(p => [p.id, p.c, !!p.in, !!p.off]));
  g.stop();
});

test('outra pessoa continua o sorteio de onde parou', () => {
  const g = new Game({ code: 'TESTE' });
  g.join('a', ana); g.join('b', bia); pick(g, 'a', 1); pick(g, 'b', 2); ready(g, 'a'); ready(g, 'b'); g.start();
  for (let i = 0; i < 10; i++) g.tick();
  const r = new Game({ code: 'TESTE', saved: Game.resume(unpack(pack(g.state()))) }); g.stop();
  while (r.bag.length) r.tick();
  assert.equal(new Set(r.drawn).size, 75); assert.deepEqual(r.drawn.slice(0, 10), g.drawn);
  r.stop();
});

test('rodada em que todos saíram termina sozinha; se alguém volta a tempo, continua', () => {
  const g = new Game({ code: 'TESTE', open: true });
  const vence = () => { for (const t of g.timers) if (t.at > Date.now() + 15000) t.at = 0; g.run(); };
  g.join('a', ana); g.join('b', bia); pick(g, 'a', 1); pick(g, 'b', 2); ready(g, 'a'); ready(g, 'b'); g.start();
  g.leave('a'); g.leave('b'); g.join('a', ana); vence();
  assert.equal(g.phase, 'play');
  g.leave('a'); g.join('c', { n: 'Caio' }); vence();
  assert.equal(g.phase, 'end');
  pick(g, 'c', 1); assert.deepEqual(g.get('c').c, [1], 'a cartela de quem saiu fica livre');
  g.stop();
});

test('salão aberto não tem prazo: sem todos prontos, ninguém inicia', () => {
  const g = new Game({ code: 'SALAO', open: true });
  ['a', 'b', 'c'].forEach((id, i) => { g.join(id, { n: id }); pick(g, id, i + 1); });
  ready(g, 'b'); assert.equal(g.timers.size, 0);
  for (const id of ['a', 'b', 'c']) { g.act(id, { t: 'start' }); assert.equal(g.phase, 'lobby'); }
  ready(g, 'c'); g.act('c', { t: 'start' }); assert.equal(g.phase, 'lobby');
  g.act('a', { t: 'start' }); assert.equal(g.phase, 'play');
  g.stop();
});

test('só quem criou tira alguém, fora da rodada; a pessoa pode voltar', () => {
  const saiu = [], g = new Game({ code: 'SALAO', open: true, onKick: id => saiu.push(id) });
  g.join('a', ana); g.join('b', bia); g.join('c', { n: 'Caio' }); pick(g, 'a', 1); pick(g, 'b', 2); ready(g, 'b'); pick(g, 'c', 3);
  g.act('b', { t: 'kick', id: 'c' }); assert.equal(g.players.length, 3);
  for (const id of ['a', 'zzz', null, {}]) g.act('a', { t: 'kick', id });
  assert.equal(g.players.length, 3); assert.deepEqual(saiu, []);
  g.act('a', { t: 'kick', id: 'c' }); assert.deepEqual(saiu, ['c']); assert.ok(!g.get('c')); assert.ok(g.state().ok);
  assert.ok(g.join('c', { n: 'Caio' })); assert.ok(!g.state().ok);
  pick(g, 'c', 3); ready(g, 'c'); g.act('a', { t: 'start' }); g.act('a', { t: 'kick', id: 'b' });
  assert.equal(g.phase, 'play'); assert.ok(g.get('b'), 'no meio da rodada, ninguém é tirado');
  g.stop();
});

test('tipo de jogo limita as cartelas por pessoa e só quem criou muda', () => {
  const g = new Game({ code: 'X', per: 2 });
  g.join('a', ana); g.join('b', bia);
  for (const n of [1, 2, 3]) pick(g, 'a', n);
  assert.deepEqual(g.get('a').c, [1, 2]);
  pick(g, 'a', 1, false); pick(g, 'a', 3);
  assert.deepEqual(g.get('a').c, [2, 3], 'desmarcar abre lugar para outra');
  pick(g, 'b', 4); pick(g, 'b', 5); ready(g, 'b');
  g.act('b', { t: 'per', v: 4 }); assert.equal(g.per, 2, 'quem não criou não muda');
  for (const v of [0, 5, '3', null, 1.5]) g.act('a', { t: 'per', v });
  assert.equal(g.per, 2);
  g.act('a', { t: 'per', v: 1 });
  assert.deepEqual([g.get('a').c, g.get('b').c, g.get('b').rd], [[2], [4], false]);
  pick(g, 'a', 4); assert.deepEqual(g.get('a').c, [2], 'cartela de outra pessoa não troca');
  pick(g, 'a', 9); assert.deepEqual(g.get('a').c, [9], 'com uma só, escolher outra troca');
  assert.equal(g.state().per, 1);
  assert.equal(new Game({ code: 'Y', per: 99 }).per, 4);
  g.stop();
});

test('a lista de salas mostra só o necessário', () => {
  const g = new Game({ code: 'ABCDE', per: 2, pub: true });
  g.join('a', ana); g.join('b', bia); g.leave('b');
  assert.deepEqual(g.card(), { c: 'ABCDE', d: 'Ana', n: 1, p: 2, f: 0 });
  assert.equal(g.state().pub, 1); assert.equal(new Game({ code: 'X' }).state().pub, 0);
});

test('física: as bolas ficam dentro do globo, não se atravessam e param quando ele para', () => {
  const { criar } = require('../public/fisica.js'), r = 0.132, f = criar(0.985, r), L = [];
  for (let i = 0; i < 75; i++) { const a = i * 2.4, h = 0.75 * Math.sqrt(i / 75), b = f.nova([Math.cos(a) * h, (i % 5) * 0.12 - 0.3, Math.sin(a) * h], [0, 0, 0, 1]); f.bolas.add(b); L.push(b); }
  const conferir = quando => {
    let perto = 1;
    L.forEach((a, i) => { assert.ok(Math.hypot(...a.p) <= 0.985 - r + 1e-6, quando); for (const b of L.slice(i + 1)) perto = Math.min(perto, Math.hypot(...a.p.map((x, k) => x - b.p[k])) / (2 * r)); });
    assert.ok(perto > 0.95, `${quando}: sobreposição ${perto}`);
  };
  for (let i = 0; i < 600; i++) f.passo(2.1);
  conferir('girando'); assert.ok(L.reduce((s, b) => s + Math.hypot(...b.w), 0) / 75 > 2, 'as bolas rolam');
  for (let i = 0; i < 720; i++) f.passo(0);
  conferir('parado'); assert.ok(L.reduce((s, b) => s + Math.hypot(...b.v), 0) / 75 < 0.03, 'sem tremer');
});

test('reações: só as da lista', () => {
  const { isReacao, REACOES } = require('../public/engine.js');
  assert.ok(isReacao(0) && isReacao(REACOES.length - 1));
  for (const v of [-1, REACOES.length, 1.5, '0', null, undefined, '<b>', {}]) assert.ok(!isReacao(v), String(v));
});

test('voz: toda frase tem o seu áudio', () => {
  const fs = require('node:fs'), dir = require('node:path').join(__dirname, '../public/voz/'), falas = JSON.parse(fs.readFileSync(dir + 'falas.json', 'utf8'));
  for (let n = 1; n <= 75; n++) assert.ok(falas[n], `falta a frase ${n}`);
  for (const k of ['comeco', 'quina', 'bingo', 'ganhou', 'falso', 'fim', ...Object.keys(falas)]) assert.ok(fs.statSync(dir + k + '.mp3').size > 2000, k);
});

test('a quina para o sorteio até a festa acabar', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const { Game: G, FESTA, LINES, cardNo } = require('../public/engine.js'), g = new G({ code: 'Q' });
  g.join('a', ana); g.join('b', bia); pick(g, 'a', 1); pick(g, 'b', 2); g.act('b', { t: 'ready', v: true }); g.act('a', { t: 'start' });
  const c = cardNo(g.seed, 1), linha = LINES[0].map(i => c[i]).filter(Boolean);
  g.drawn = linha.slice(); g.saiu = Date.now(); g.act('a', { t: 'claim' });
  assert.equal(g.wins[0].t, 'quina'); const n = g.drawn.length;
  t.mock.timers.tick(FESTA + 9000); assert.equal(g.drawn.length, n, 'nenhuma bola na festa nem enquanto a guardada termina');
  t.mock.timers.tick(1500); assert.equal(g.drawn.length, n + 1); g.stop();
});
