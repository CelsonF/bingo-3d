/* Regras do bingo. O mesmo arquivo roda no navegador (window.Bingo) e no servidor (require). */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Bingo = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const LETTERS = 'BINGO';
  const MAX_PLAYERS = 20;
  const SPEEDS = { calma: 6500, normal: 4500, rapida: 2800 };
  const POINTS = { quina: 50, bingo: 200 };
  const BOTS = ['Dona Cida', 'Seu Zé', 'Tia Neide', 'Padre Beto', 'Marlene', 'Tonho', 'Vó Lurdes', 'Chiquinho', 'Rosa'];

  const LINES = [];
  for (let i = 0; i < 5; i++) {
    LINES.push([0, 1, 2, 3, 4].map(c => i * 5 + c));
    LINES.push([0, 1, 2, 3, 4].map(r => r * 5 + i));
  }
  LINES.push([0, 6, 12, 18, 24], [4, 8, 12, 16, 20]);

  function random() {
    const a = new Uint32Array(1);
    globalThis.crypto.getRandomValues(a);
    return a[0] / 4294967296;
  }
  function shuffle(list, rnd) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }
  function seeded(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return () => {
      h = (h + 0x6d2b79f5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function newCode() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return Array.from({ length: 5 }, () => abc[Math.floor(random() * abc.length)]).join('');
  }

  /* Cartela 5x5 por linhas; a casa 12 (centro) é livre e vale 0. */
  function makeCard(seed, id, index) {
    const rnd = seeded(seed + '|' + id + '|' + index);
    const card = new Array(25);
    for (let c = 0; c < 5; c++) {
      const col = shuffle(Array.from({ length: 15 }, (_, i) => c * 15 + i + 1), rnd).slice(0, 5).sort((a, b) => a - b);
      for (let r = 0; r < 5; r++) card[r * 5 + c] = col[r];
    }
    card[12] = 0;
    return card;
  }
  const cardsOf = (seed, player) => Array.from({ length: player.c }, (_, i) => makeCard(seed, player.id, i));
  /* Quantas casas faltam nesta cartela para o prêmio. */
  function missing(card, has, prize) {
    const open = i => (card[i] === 0 || has.has(card[i]) ? 0 : 1);
    if (prize === 'bingo') return card.reduce((n, _, i) => n + open(i), 0);
    return Math.min(...LINES.map(l => l.reduce((n, i) => n + open(i), 0)));
  }
  const letterOf = n => LETTERS[Math.floor((n - 1) / 15)];
  const cleanName = s => String(s == null ? '' : s).replace(/[\p{C}<>]/gu, '').trim().slice(0, 14) || 'Visitante';
  const clampCards = n => Math.min(4, Math.max(1, Math.floor(Number(n)) || 1));

  class Game {
    constructor({ code, onChange, saved, max = MAX_PLAYERS, open = false }) {
      this.max = max;
      this.open = open; // no salão aberto, qualquer pessoa pode começar a rodada
      this.onChange = onChange || (() => {});
      this.timers = new Set();
      Object.assign(this, {
        code, phase: 'lobby', round: 0, seed: newCode(), speed: 'normal', bots: 0,
        host: null, players: [], bag: [], drawn: [], prize: 'quina', wins: [], note: null, k: 0,
      }, saved);
      if (this.phase === 'play') this.later(() => this.tick(), 2500);
    }
    dump() {
      const { code, phase, round, seed, speed, bots, host, players, bag, drawn, prize, wins, k } = this;
      return JSON.parse(JSON.stringify({ code, phase, round, seed, speed, bots, host, players, bag, drawn, prize, wins, k }));
    }
    later(fn, ms) {
      const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms);
      this.timers.add(t);
    }
    stop() { this.timers.forEach(clearTimeout); this.timers.clear(); }
    get(id) { return this.players.find(p => p.id === id); }
    changed() { this.onChange(this.state()); }

    join(id, name, cards, bot) {
      let p = this.get(id);
      if (p) { p.off = false; p.n = cleanName(name); this.changed(); return p; }
      if (this.players.length >= this.max) {
        const i = this.players.findIndex(x => x.bot);
        if (i < 0 || this.phase === 'play') return null;
        this.players.splice(i, 1);
      }
      // mesa vazia com placar antigo: quem chega encontra a espera, não o resultado dos outros
      if (this.phase === 'end' && !this.players.some(x => !x.bot && !x.off)) this.phase = 'lobby';
      p = { id, n: cleanName(name), c: clampCards(cards), p: 0, bot: !!bot, off: false, lock: 0 };
      this.players.push(p);
      if (!this.host && !bot) this.host = id;
      this.changed();
      return p;
    }
    leave(id) {
      const p = this.get(id);
      if (!p) return;
      p.off = true;
      if (this.phase !== 'play') this.players = this.players.filter(x => x !== p);
      if (this.host === id) {
        const next = this.players.find(x => !x.bot && !x.off);
        if (next) this.host = next.id;
      }
      this.changed();
    }
    setBots(n) {
      this.bots = Math.min(BOTS.length, Math.max(0, Math.floor(Number(n)) || 0));
      this.players = this.players.filter(p => !p.bot || Number(p.id.slice(3)) < this.bots);
      for (let i = 0; i < this.bots; i++) {
        if (!this.get('bot' + i) && this.players.length < this.max)
          this.players.push({ id: 'bot' + i, n: BOTS[i], c: 1 + (i % 3), p: 0, bot: true, off: false, lock: 0 });
      }
    }

    act(id, a) {
      const p = this.get(id);
      if (!p || !a) return;
      const idle = this.phase !== 'play';
      if (a.t === 'claim') return this.claim(p);
      if (a.t === 'cards' && idle) { p.c = clampCards(a.n); return this.changed(); }
      if (!idle || (id !== this.host && !this.open)) return;
      if (a.t === 'speed' && Object.hasOwn(SPEEDS, a.v)) { this.speed = a.v; this.changed(); }
      if (a.t === 'bots') { this.setBots(a.n); this.changed(); }
      if (a.t === 'lobby') { this.phase = 'lobby'; this.changed(); }
      if (a.t === 'start') this.start();
    }
    start() {
      this.stop();
      this.players = this.players.filter(p => !p.off);
      this.players.forEach(p => { p.lock = 0; });
      Object.assign(this, {
        phase: 'play', round: this.round + 1, seed: newCode() + newCode(), drawn: [], prize: 'quina', wins: [], note: null,
        bag: shuffle(Array.from({ length: 75 }, (_, i) => i + 1), random),
      });
      this.later(() => this.tick(), 3500);
      this.changed();
    }
    tick() {
      if (this.phase !== 'play') return;
      if (!this.bag.length) { this.phase = 'end'; return this.changed(); }
      this.drawn.push(this.bag.pop());
      this.wakeBots();
      this.later(() => this.tick(), this.bag.length ? SPEEDS[this.speed] : 15000);
      this.changed();
    }
    left(p) {
      const has = new Set(this.drawn);
      return cardsOf(this.seed, p).map(c => missing(c, has, this.prize));
    }
    /* Os vizinhos de mesa demoram um pouco para perceber que ganharam. */
    wakeBots() {
      const { round, prize } = this;
      for (const p of this.players) {
        if (!p.bot || p.awake === round + prize || Math.min(...this.left(p)) > 0) continue;
        p.awake = round + prize;
        this.later(() => { if (this.round === round && this.prize === prize) this.claim(p); }, 2600 + random() * 3200);
      }
    }
    claim(p) {
      if (this.phase !== 'play' || Date.now() < p.lock) return;
      const card = this.left(p).indexOf(0);
      if (card < 0) {
        p.lock = Date.now() + 6000;
        this.note = { k: ++this.k, id: p.id, n: p.n };
        return this.changed();
      }
      const t = this.prize;
      p.p += POINTS[t];
      this.wins.push({ t, id: p.id, n: p.n, card, ball: this.drawn[this.drawn.length - 1], at: this.drawn.length });
      this.stop();
      if (t === 'quina') {
        this.prize = 'bingo';
        this.wakeBots();
        this.later(() => this.tick(), 6500);
      } else this.phase = 'end';
      this.changed();
    }
    /* Tudo o que os jogadores podem ver. A ordem das próximas bolas fica de fora. */
    state() {
      const { code, phase, round, seed, speed, bots, host, prize, note } = this;
      return {
        code, phase, round, seed, speed, bots, host, prize, note, open: this.open ? 1 : 0,
        drawn: this.drawn.slice(), wins: this.wins.slice(),
        players: this.players.map(p => ({
          id: p.id, n: p.n, c: p.c, p: p.p, bot: p.bot ? 1 : 0, off: p.off ? 1 : 0,
          m: phase === 'play' ? Math.min(...this.left(p)) : 0,
        })),
      };
    }
  }

  return { Game, LETTERS, LINES, SPEEDS, POINTS, MAX_PLAYERS, makeCard, cardsOf, missing, letterOf, cleanName, clampCards, newCode };
});
