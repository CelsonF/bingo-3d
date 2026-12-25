const test = require('node:test');
const assert = require('node:assert');
const { Game, makeCard, missing, letterOf } = require('../public/engine.js');

test('cartela tem 24 números únicos, cada um na coluna certa, e centro livre', () => {
  for (let i = 0; i < 500; i++) {
    const c = makeCard('s' + i, 'p', 0);
    assert.equal(c[12], 0);
    assert.equal(new Set(c).size, 25);
    c.forEach((n, k) => n && assert.equal(letterOf(n), 'BINGO'[k % 5]));
  }
  assert.deepEqual(makeCard('a', 'p', 1), makeCard('a', 'p', 1));
  assert.notDeepEqual(makeCard('a', 'p', 1), makeCard('a', 'p', 2));
});

test('quina aceita linha, coluna e diagonal; bingo exige tudo', () => {
  const c = makeCard('x', 'p', 0);
  const pick = idx => new Set(idx.map(i => c[i]));
  assert.equal(missing(c, pick([0, 1, 2, 3, 4]), 'quina'), 0);
  assert.equal(missing(c, pick([1, 6, 11, 16, 21]), 'quina'), 0);
  assert.equal(missing(c, pick([4, 8, 16, 20]), 'quina'), 0);
  assert.equal(missing(c, pick([0, 1, 2, 3]), 'quina'), 1);
  assert.equal(missing(c, pick([0, 1, 2, 3, 4]), 'bingo'), 19);
  assert.equal(missing(c, new Set(c), 'bingo'), 0);
});

test('rodada completa: alarme falso, quina, bingo, pontos', () => {
  const g = new Game({ code: 'TESTE' });
  g.join('a', 'Ana', 2); g.join('b', 'Bia', 1);
  g.act('b', { t: 'start' });
  assert.equal(g.phase, 'lobby', 'só o anfitrião começa');
  g.act('a', { t: 'start' });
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
  g.stop();
});

test('anfitrião sai e outro assume; estado cabe na presença da sala (4 KiB)', () => {
  const g = new Game({ code: 'TESTE' });
  g.join('a', 'Ana', 2); g.join('b', 'Bia', 1);
  g.leave('a');
  assert.equal(g.host, 'b');
  for (let i = 0; i < 30; i++) g.join('abcdefghijklmn' + (10 + i), 'çãéõüçãéõüçãéõü', 4);
  assert.equal(g.players.length, 20);
  g.act('b', { t: 'start' });
  while (g.bag.length) g.tick();
  g.act('b', { t: 'claim' });
  assert.ok(Buffer.byteLength(JSON.stringify({ h: 1, s: g.state() })) < 3900);
  g.stop();
});

test('mesa vazia com placar antigo volta para a espera; com gente, mostra o placar', () => {
  const g = new Game({ code: 'TESTE', open: true });
  g.join('a', 'Ana', 1); g.setBots(3); g.phase = 'end';
  g.join('b', 'Bia', 1);
  assert.equal(g.phase, 'end');
  g.act('b', { t: 'lobby' }); assert.equal(g.phase, 'lobby');
  g.act('b', { t: 'cards', n: 4 }); assert.equal(g.get('b').c, 4);
  g.phase = 'end'; g.leave('a'); g.leave('b'); g.join('c', 'Caio', 1);
  assert.equal(g.phase, 'lobby');
});
