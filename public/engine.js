/* Regras do bingo. O mesmo arquivo roda no navegador (window.Bingo) e no servidor (require). */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Bingo = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const LETTERS = 'BINGO';
  const MAX_PLAYERS = 20;
  const CARDS = 100; // cartelas numeradas na banca; cada uma só pode ter um dono
  const MAX_CARDS = 4;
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
  const cardNo = (seed, n) => makeCard(seed, 'banca', n);
  const cardsOf = (seed, player) => player.c.map(n => cardNo(seed, n));
  /* Quantas casas faltam nesta cartela para o prêmio. */
  function missing(card, has, prize) {
    const open = i => (card[i] === 0 || has.has(card[i]) ? 0 : 1);
    if (prize === 'bingo') return card.reduce((n, _, i) => n + open(i), 0);
    return Math.min(...LINES.map(l => l.reduce((n, i) => n + open(i), 0)));
  }
  const letterOf = n => LETTERS[Math.floor((n - 1) / 15)];
  const tidy = (s, max) => String(s == null ? '' : s).replace(/[\p{C}<>]/gu, '').trim().slice(0, max);
  const cleanName = s => tidy(s, 14) || 'Visitante';
  const cleanFull = s => tidy(s, 24);
  const isCard = n => Number.isInteger(n) && n > 0 && n <= CARDS;
  /* Forma curta do estado, para caber na mensagem que cada página transmite. */
  const pack = s => ({ ...s, players: s.players.map(p => [p.id, p.n, p.f, p.c, p.p, (p.bot && 1) | (p.off && 2) | (p.rd && 4) | (p.in && 8), p.m]) });
  const unpack = s => ({ ...s, players: (Array.isArray(s.players) ? s.players : []).filter(Array.isArray).map(([id, n, f, c, p, b, m]) => ({ id, n, f, c, p, bot: b & 1, off: b & 2, rd: b & 4, in: b & 8, m })) });

  class Game {
    constructor({ code, onChange, saved, max = MAX_PLAYERS, open = false, wait = 5000 }) {
      this.max = max;
      this.open = open; // no salão aberto, qualquer pessoa pode mudar as regras
      this.wait = wait; // contagem depois que todos ficam prontos
      this.onChange = onChange || (() => {});
      this.timers = new Set();
      this.past = {}; // pontos de quem saiu e pode voltar
      Object.assign(this, {
        code, phase: 'lobby', round: 0, seed: newCode(), speed: 'normal', bots: 0,
        host: null, players: [], bag: [], drawn: [], prize: 'quina', wins: [], note: null, k: 0,
      }, saved);
      this.go = null;
      if (this.phase === 'play') this.later(() => this.tick(), 2500);
    }
    /* Continua uma mesa a partir do que todos viam, quando quem sorteava foi embora. */
    static resume(s) {
      const out = new Set(s.drawn);
      return { ...s, k: s.note ? s.note.k : 0, players: s.players.map(p => ({ ...p, lock: 0 })), bag: shuffle(Array.from({ length: 75 }, (_, i) => i + 1).filter(n => !out.has(n)), random) };
    }
    dump() {
      const { code, phase, round, seed, speed, bots, host, players, bag, drawn, prize, wins, k } = this;
      return JSON.parse(JSON.stringify({ code, phase, round, seed, speed, bots, host, players, bag, drawn, prize, wins, k }));
    }
    later(fn, ms) {
      const t = { at: Date.now() + ms, fn };
      t.h = setTimeout(() => this.run(), ms);
      this.timers.add(t);
      return t;
    }
    /* Dispara o que já venceu. A página também chama isto, porque abas em segundo plano atrasam o setTimeout. */
    run() {
      for (const t of [...this.timers]) if (this.timers.has(t) && t.at <= Date.now() + 20) { this.drop(t); t.fn(); }
    }
    drop(t) { clearTimeout(t.h); this.timers.delete(t); }
    stop() { this.timers.forEach(t => clearTimeout(t.h)); this.timers.clear(); this.go = null; }
    get(id) { return this.players.find(p => p.id === id); }
    get idle() { return this.phase !== 'play'; }
    changed() { this.onChange(this.state()); }
    owner(n) { return this.players.find(p => p.c.includes(n) && !(p.off && this.idle)); }

    /* who = { n: apelido, f: nome, u: chave para voltar ao mesmo lugar } */
    join(id, who, bot) {
      const n = cleanName(who.n), f = cleanFull(who.f), u = tidy(who.u, 24);
      let p = this.get(id) || (u && this.players.find(x => x.off && x.u === u));
      if (p) {
        this.wins.forEach(w => { if (w.id === p.id) w.id = id; });
        if (this.host === p.id) this.host = id;
        Object.assign(p, { id, n, f, u, off: false });
      } else {
        if (this.players.length >= this.max) {
          const i = this.players.findIndex(x => x.bot);
          if (i < 0 || !this.idle) return null;
          this.players.splice(i, 1);
        }
        p = { id, n, f, u, c: [], p: (u && this.past[u]) || 0, bot: !!bot, off: false, rd: false, in: false, lock: 0 };
        this.players.push(p);
      }
      const h = this.get(this.host);
      if (!h || h.off) this.host = id;
      this.review();
      return p;
    }
    leave(id) {
      const p = this.get(id);
      if (!p) return;
      p.off = true; p.rd = false;
      if (p.u) this.past[p.u] = p.p;
      if (this.idle || !p.in) this.players = this.players.filter(x => x !== p);
      if (this.host === id) {
        const next = this.players.find(x => !x.bot && !x.off);
        if (next) this.host = next.id;
      }
      this.review();
    }
    setBots(n) {
      this.bots = Math.min(BOTS.length, Math.max(0, Math.floor(Number(n)) || 0));
      this.players = this.players.filter(p => !p.bot || Number(p.id.slice(3)) < this.bots);
      for (let i = 0; i < this.bots; i++) {
        if (this.get('bot' + i) || this.players.length >= this.max) continue;
        const free = shuffle(Array.from({ length: CARDS }, (_, k) => k + 1).filter(c => !this.owner(c)), random);
        this.players.push({ id: 'bot' + i, n: BOTS[i], f: '', c: free.slice(0, 1 + (i % 3)), p: 0, bot: true, off: false, rd: true, in: false, lock: 0 });
      }
    }

    act(id, a) {
      const p = this.get(id);
      if (!p || !a) return;
      if (a.t === 'claim') return this.claim(p);
      if (!this.idle && p.in) return;
      if (a.t === 'pick' && isCard(a.c)) {
        if (!a.on) p.c = p.c.filter(c => c !== a.c);
        else if (p.c.length < MAX_CARDS && !this.owner(a.c)) p.c.push(a.c);
        p.rd = false;
        return this.review();
      }
      if (a.t === 'ready') { p.rd = !!a.v && p.c.length > 0; return this.review(); }
      if (!this.idle || (id !== this.host && !this.open)) return;
      if (a.t === 'speed' && Object.hasOwn(SPEEDS, a.v)) { this.speed = a.v; this.changed(); }
      if (a.t === 'bots') { this.setBots(a.n); this.review(); }
    }
    /* Todos prontos, e pelo menos dois na mesa? */
    allReady() {
      const here = this.players.filter(p => !p.off);
      return this.idle && here.length > 1 && here.some(p => !p.bot) && here.every(p => p.bot || (p.rd && p.c.length));
    }
    /* Confere os prontos: abre a contagem quando fecha e cancela se alguém voltar atrás ou chegar. */
    review() {
      const ok = this.allReady();
      if (ok && !this.go) this.go = this.later(() => { this.go = null; if (this.allReady()) this.start(); }, this.wait);
      if (!ok && this.go) { this.drop(this.go); this.go = null; }
      this.changed();
    }
    start() {
      this.stop();
      this.players = this.players.filter(p => !p.off);
      this.players.forEach(p => { p.lock = 0; p.in = p.c.length > 0; p.rd = p.bot; p.awake = null; });
      Object.assign(this, {
        phase: 'play', round: this.round + 1, drawn: [], prize: 'quina', wins: [], note: null,
        bag: shuffle(Array.from({ length: 75 }, (_, i) => i + 1), random),
      });
      this.later(() => this.tick(), 3500);
      this.changed();
    }
    end() { this.stop(); this.phase = 'end'; this.review(); }
    tick() {
      if (this.phase !== 'play') return;
      if (!this.bag.length) return this.end();
      this.drawn.push(this.bag.pop());
      this.wakeBots();
      this.later(() => this.tick(), this.bag.length ? SPEEDS[this.speed] : 15000);
      this.changed();
    }
    left(p) {
      if (!p.in) return [99];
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
      if (this.phase !== 'play' || !p.in || Date.now() < p.lock) return;
      const card = this.left(p).indexOf(0);
      if (card < 0) {
        p.lock = Date.now() + 6000;
        this.note = { k: ++this.k, id: p.id, n: p.n };
        return this.changed();
      }
      const t = this.prize;
      p.p += POINTS[t];
      this.wins.push({ t, id: p.id, n: p.n, card, no: p.c[card], ball: this.drawn[this.drawn.length - 1], at: this.drawn.length });
      if (t === 'bingo') return this.end();
      this.stop();
      this.prize = 'bingo';
      this.wakeBots();
      this.later(() => this.tick(), 6500);
      this.changed();
    }
    /* Tudo o que os jogadores podem ver. A ordem das próximas bolas fica de fora. */
    state() {
      const { code, phase, round, seed, speed, bots, host, prize, note } = this;
      return {
        code, phase, round, seed, speed, bots, host, prize, note, open: this.open ? 1 : 0, go: this.go ? 1 : 0,
        drawn: this.drawn.slice(), wins: this.wins.slice(),
        players: this.players.map(p => ({
          id: p.id, n: p.n, f: p.f, c: p.c.slice(), p: p.p, bot: p.bot ? 1 : 0, off: p.off ? 1 : 0, rd: p.rd ? 1 : 0, in: p.in ? 1 : 0,
          m: phase === 'play' && p.in ? Math.min(...this.left(p)) : 0,
        })),
      };
    }
  }

  return { Game, LETTERS, LINES, SPEEDS, POINTS, MAX_PLAYERS, CARDS, MAX_CARDS, cardNo, cardsOf, missing, letterOf, cleanName, cleanFull, isCard, pack, unpack, newCode };
});
