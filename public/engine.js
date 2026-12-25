/* Regras do bingo. O mesmo arquivo roda no navegador (window.Bingo) e no servidor (require). */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.Bingo = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const LETTERS = 'BINGO';
  const MAX_PLAYERS = 20;
  const MAX_CARDS = 4;
  const PER_SEAT = 5; // cartelas numeradas na banca para cada lugar da mesa; cada uma só pode ter um dono
  const SPEEDS = { calma: 6500, normal: 4500, rapida: 2800 };
  const POINTS = { quina: 50, bingo: 200 };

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
  const isCard = n => Number.isInteger(n) && n > 0 && n <= 1000;
  /* Forma curta do estado, para caber na mensagem que cada página transmite. */
  const pack = s => ({ ...s, players: s.players.map(p => [p.id, p.n, p.f, p.c, p.p, (p.off && 1) | (p.rd && 2) | (p.in && 4), p.m]) });
  const unpack = s => ({ ...s, players: (Array.isArray(s.players) ? s.players : []).filter(Array.isArray).map(([id, n, f, c, p, b, m]) => ({ id, n, f, c, p, off: b & 1, rd: b & 2, in: b & 4, m })) });

  class Game {
    constructor({ code, onChange, saved, max = MAX_PLAYERS, open = false, limit = 30000 }) {
      this.max = max;
      this.open = open; // no salão aberto, ninguém parado pode travar a mesa: vale o prazo abaixo
      this.limit = limit;
      this.onChange = onChange || (() => {});
      this.timers = new Set();
      this.past = new Map(); // pontos e cartelas de quem saiu e pode voltar
      Object.assign(this, {
        code, phase: 'lobby', round: 0, seed: newCode(), speed: 'normal', total: max * PER_SEAT,
        host: null, players: [], bag: [], drawn: [], prize: 'quina', wins: [], note: null, k: 0,
      }, saved);
      this.free = false; // já dá para iniciar sem os atrasados
      this.late = this.pass = null; // prazos do salão: dos atrasados e de quem inicia
      if (this.phase === 'play') this.later(() => this.tick(), 2500);
    }
    /* Continua uma mesa a partir do que todos viam, quando quem sorteava foi embora. */
    static resume(s) {
      const out = new Set(s.drawn);
      return { ...s, k: s.note ? s.note.k : 0, players: s.players.map(p => ({ ...p, lock: 0 })), bag: shuffle(Array.from({ length: 75 }, (_, i) => i + 1).filter(n => !out.has(n)), random) };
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
    stop() { this.timers.forEach(t => clearTimeout(t.h)); this.timers.clear(); this.late = this.pass = null; }
    get(id) { return this.players.find(p => p.id === id); }
    get idle() { return this.phase !== 'play'; }
    changed() { this.onChange(this.state()); }
    owner(n) { return this.players.find(p => p.c.includes(n) && !(p.off && this.idle)); }

    /* who = { n: apelido, f: nome, u: chave para voltar ao mesmo lugar } */
    join(id, who) {
      who = who && typeof who === 'object' ? who : {};
      const n = cleanName(who.n), f = cleanFull(who.f), u = tidy(who.u, 24);
      let p = this.get(id) || (u && this.players.find(x => x.off && x.u === u));
      if (p) {
        this.wins.forEach(w => { if (w.id === p.id) w.id = id; });
        if (this.host === p.id) this.host = id;
        Object.assign(p, { id, n, f, u, off: false });
      } else {
        if (this.players.length >= this.max) return null;
        const old = (u && this.past.get(u)) || { p: 0, c: [] };
        p = { id, n, f, u, c: old.c.filter(c => !this.owner(c)), p: old.p, off: false, rd: false, in: false, lock: 0 };
        this.players.push(p);
      }
      const h = this.get(this.host);
      if (!this.boss) this.boss = u; // quem criou a sala fechada volta a mandar nela quando retorna
      if (!h || h.off || (!this.open && u && u === this.boss)) this.host = id;
      this.review();
      return p;
    }
    leave(id) {
      const p = this.get(id);
      if (!p) return;
      p.off = true; p.rd = false;
      if (p.u) {
        this.past.delete(p.u); this.past.set(p.u, { p: p.p, c: p.c });
        if (this.past.size > 500) this.past.delete(this.past.keys().next().value);
      }
      if (this.idle || !p.in) this.players = this.players.filter(x => x !== p);
      // rodada sem ninguém: espera um pouco por quem caiu e encerra, para quem chegar não ficar esperando
      const empty = () => this.phase === 'play' && !this.players.some(x => x.in && !x.off), { round } = this;
      if (empty()) this.later(() => { if (this.round === round && empty()) this.end(); }, 20000);
      if (this.host === id) {
        const next = this.players.find(x => !x.off);
        if (next) this.host = next.id;
      }
      this.review();
    }

    act(id, a) {
      const p = this.get(id);
      if (!p || !a) return;
      if (a.t === 'claim') return this.claim(p);
      if (!this.idle && p.in) return;
      if (a.t === 'pick' && isCard(a.c) && a.c <= this.total) {
        if (!a.on) p.c = p.c.filter(c => c !== a.c);
        else if (p.c.length < MAX_CARDS && !this.owner(a.c)) p.c.push(a.c);
        p.rd = false;
        return this.review();
      }
      if (a.t === 'ready') { p.rd = !!a.v && p.c.length > 0; return this.review(); }
      if (!this.idle || id !== this.host) return; // daqui para baixo, só quem criou a mesa
      if (a.t === 'start' && this.may()) return this.start();
      if (a.t === 'speed' && Object.hasOwn(SPEEDS, a.v)) { this.speed = a.v; this.changed(); }
    }
    /* Quem inicia a partida não precisa apertar Pronto: basta ter cartela. */
    set(p) { return p.c.length > 0 && (p.rd || p.id === this.host); }
    count() {
      const here = this.players.filter(p => !p.off), n = here.filter(p => this.set(p)).length, can = this.idle && n > 1;
      return { all: can && n === here.length, most: can && n * 2 > here.length };
    }
    /* Todos prontos, e pelo menos dois na mesa? No salão, depois do prazo, basta a maioria. */
    may() { const { all, most } = this.count(); return all || (most && this.free); }
    /* Prazos do salão: com a maioria pronta, os atrasados têm 30 segundos; depois, quem inicia tem mais 30
       ou a vez passa para outra pessoa pronta. */
    review() {
      const { most } = this.count();
      if (!most) this.free = false;
      const may = this.may();
      for (const [key, on, fn] of [
        ['late', this.open && most && !may, () => { this.free = true; this.review(); }],
        ['pass', this.open && may, () => this.handOver()],
      ]) {
        if (on && !this[key]) this[key] = this.later(() => { this[key] = null; fn(); }, this.limit);
        if (!on && this[key]) { this.drop(this[key]); this[key] = null; }
      }
      this.changed();
    }
    handOver() {
      const old = this.get(this.host), next = this.players.find(p => !p.off && p !== old && p.rd && p.c.length);
      if (next) { this.host = next.id; if (old) old.rd = false; this.free = true; }
      this.review();
    }
    /* Joga quem está pronto; os outros ficam para a próxima. */
    start() {
      this.stop(); this.free = false;
      this.players = this.players.filter(p => !p.off);
      this.players.forEach(p => { p.lock = 0; p.in = this.set(p); p.rd = false; });
      Object.assign(this, {
        phase: 'play', round: this.round + 1, drawn: [], prize: 'quina', wins: [], note: null,
        bag: shuffle(Array.from({ length: 75 }, (_, i) => i + 1), random),
      });
      this.later(() => this.tick(), 5500);
      this.changed();
    }
    end() { this.stop(); this.phase = 'end'; this.review(); }
    tick() {
      if (this.phase !== 'play') return;
      if (!this.bag.length) return this.end();
      this.drawn.push(this.bag.pop());
      this.later(() => this.tick(), this.bag.length ? SPEEDS[this.speed] : 15000);
      this.changed();
    }
    left(p) {
      if (!p.in) return [99];
      const has = new Set(this.drawn);
      return cardsOf(this.seed, p).map(c => missing(c, has, this.prize));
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
      this.later(() => this.tick(), 8000);
      this.changed();
    }
    /* Tudo o que os jogadores podem ver. A ordem das próximas bolas fica de fora. */
    state() {
      const { code, phase, round, seed, speed, total, host, prize, note } = this;
      const t = this.late || this.pass;
      return {
        code, phase, round, seed, speed, total, host, prize, note, open: this.open ? 1 : 0, 
        ok: this.may() ? 1 : 0, all: this.count().all ? 1 : 0, ms: t ? Math.max(1, t.at - Date.now()) : 0, // ms que faltam no prazo
        drawn: this.drawn.slice(), wins: this.wins.slice(),
        players: this.players.map(p => ({
          id: p.id, n: p.n, f: p.f, c: p.c.slice(), p: p.p, off: p.off ? 1 : 0, rd: this.set(p) ? 1 : 0, in: p.in ? 1 : 0,
          m: phase === 'play' && p.in ? Math.min(...this.left(p)) : 0,
        })),
      };
    }
  }

  return { Game, LETTERS, LINES, SPEEDS, POINTS, MAX_PLAYERS, MAX_CARDS, cardNo, cardsOf, missing, letterOf, cleanName, cleanFull, isCard, pack, unpack, newCode };
});
