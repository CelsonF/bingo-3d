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

test('só começa com duas pessoas ou mais, todas prontas e com cartela', () => {
  const g = new Game({ code: 'TESTE' });
  g.join('a', ana); ready(g, 'a');
  assert.ok(!g.get('a').rd, 'sem cartela não dá para ficar pronto');
  pick(g, 'a', 3); ready(g, 'a');
  assert.ok(!g.go, 'uma pessoa sozinha não começa');
  g.join('b', bia); pick(g, 'b', 4);
  assert.ok(!g.go); ready(g, 'b'); assert.ok(g.go, 'todos prontos abre a contagem');
  ready(g, 'b', false); assert.ok(!g.go, 'voltar atrás cancela');
  ready(g, 'b'); g.join('c', { n: 'Caio' }); assert.ok(!g.go, 'quem chega também precisa ficar pronto');
  g.leave('c'); assert.ok(g.go);
  g.go.at = 0; g.run(); assert.equal(g.phase, 'play');
  g.stop();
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

test('salão aberto: com a maioria pronta, os atrasados têm 30 segundos e ficam para a próxima', () => {
  const g = new Game({ code: 'SALAO', open: true });
  ['a', 'b', 'c', 'd'].forEach((id, i) => { g.join(id, { n: id }); pick(g, id, i + 1); });
  ready(g, 'a'); ready(g, 'b'); assert.equal(g.state().go, 0, 'metade não basta');
  ready(g, 'c'); let s = g.state(); assert.ok(s.go > 29000 && s.go <= 30000 && !s.all);
  g.late.at -= 10000; g.join('e', { n: 'e' }); assert.ok(g.state().go <= 20000, 'quem chega não reinicia o prazo');
  ready(g, 'c', false); assert.equal(g.state().go, 0, 'sem maioria, o prazo para');
  ready(g, 'c'); ready(g, 'd'); pick(g, 'e', 9); ready(g, 'e'); s = g.state();
  assert.ok(s.all && s.go <= 5000, 'todos prontos começa logo');
  ready(g, 'e', false); s = g.state(); assert.ok(!s.all && s.go > 5000);
  g.late.at = 0; g.run();
  assert.equal(g.phase, 'play'); assert.deepEqual(g.players.filter(p => p.in).map(p => p.id), ['a', 'b', 'c', 'd']);
  g.act('e', { t: 'claim' }); assert.equal(g.note, null, 'quem ficou de fora não grita');
  ready(g, 'e'); g.end(); assert.ok(g.get('e').rd, 'já pode ficar pronto para a próxima'); assert.equal(g.state().go, 0);
  g.stop();
});

test('sala fechada espera todo mundo, sem prazo', () => {
  const g = new Game({ code: 'TESTE' });
  ['a', 'b', 'c'].forEach((id, i) => { g.join(id, { n: id }); pick(g, id, i + 1); });
  ready(g, 'a'); ready(g, 'b'); assert.equal(g.state().go, 0);
  g.stop();
});
