/* Estúdio: grava a voz de uma pessoa, frase por frase. As gravações ficam neste aparelho e tocam no jogo;
   "Baixar gravações" junta tudo em um .zip para virar a voz de todo mundo (veja voz/LEIAME.md). */
{
const $ = id => document.getElementById(id);
const AVISOS = { comeco: 'Começo da partida', quina: 'Alguém fez a quina', bingo: 'Alguém fez bingo', ganhou: 'Depois do bingo', falso: 'Alarme falso', fim: 'Acabaram as bolas' };
const RISOS = { risada: 'Risada curta', gargalhada: 'Gargalhada, toca no bingo', deboche: 'Risada de deboche, toca no alarme falso' };
const CHAVES = [...Object.keys(AVISOS), ...Object.keys(RISOS), ...Array.from({ length: 75 }, (_, i) => String(i + 1))];
const U = 'zero um dois três quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezesseis dezessete dezoito dezenove'.split(' ');
const D = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta'];
const extenso = n => n < 20 ? U[n] : D[Math.floor(n / 10)] + (n % 10 ? ' e ' + U[n % 10] : '');
const feitas = new Map(); // chave -> { blob, texto, ini, fim, ganho }
let textos = {}, i = 0, ac = null, fluxo = null, rec = null, tocando = null, guarda = true, salvar = null;

/* Guarda no aparelho. Se o navegador não deixar, vale só enquanto a página estiver aberta. */
const banco = new Promise((ok, no) => { try { const r = indexedDB.open('bingo-voz', 1); r.onupgradeneeded = () => r.result.createObjectStore('falas'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); } catch (e) { no(e); } });
const tx = (modo, fn) => banco.then(b => new Promise((ok, no) => { const t = b.transaction('falas', modo), r = fn(t.objectStore('falas')); t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => no(t.error); }));
const pronto = (async () => {
  try {
    const [k, v] = await Promise.all([tx('readonly', s => s.getAllKeys()), tx('readonly', s => s.getAll())]);
    k.forEach((c, n) => CHAVES.includes(c) && feitas.set(c, v[n]));
  } catch { guarda = false; }
})();
window.Vozes = { get: k => feitas.get(k) };

function pintar(aviso) {
  const k = CHAVES[i], n = Number(k), f = feitas.get(k), vivo = !!rec;
  $('estudioP').textContent = aviso || `${feitas.size} de ${CHAVES.length} gravações feitas.` + (guarda ? '' : ' Este navegador não guarda as gravações: baixe antes de fechar a página.');
  $('diga').textContent = n ? `Diga: "${{ B: 'Bê', I: 'I', N: 'Ene', G: 'Gê', O: 'Ó' }['BINGO'[Math.floor((n - 1) / 15)]]}, ${extenso(n)}!" e a frase` : RISOS[k] ? `${RISOS[k]}: só ria, sem falar` : `${AVISOS[k]}: diga a frase`;
  $('frase').parentElement.hidden = k in RISOS;
  $('rec').textContent = vivo ? 'Parar' : f ? 'Gravar de novo' : 'Gravar'; $('rec').classList.toggle('vivo', vivo);
  for (const id of ['ouvir', 'apagar']) $(id).disabled = vivo || !f;
  for (const id of ['volta', 'vai', 'frase']) $(id).disabled = vivo;
  $('baixar').disabled = vivo || !feitas.size;
}
function ir(d) { calar(); i = (i + d + CHAVES.length) % CHAVES.length; const k = CHAVES[i], f = feitas.get(k); $('frase').value = f ? f.texto : textos[k] || RISOS[k] || ''; pintar(); }
function calar() { try { tocando && tocando.stop(); } catch {} tocando = null; }
const erro = e => pintar(e && e.name === 'NotFoundError' ? 'Não achei microfone neste aparelho.' : 'O microfone não está liberado aqui. Libere nas permissões do navegador, ou abra o jogo no navegador do celular ou do computador.');

/* Tira o silêncio das pontas e iguala o volume. */
async function medir(blob) {
  const b = await ac.decodeAudioData(await blob.arrayBuffer()), d = b.getChannelData(0), q = Math.floor(b.sampleRate / 100), e = [];
  for (let p = 0; p + q <= d.length; p += q) { let s = 0; for (let j = p; j < p + q; j++) s += d[j] * d[j]; e.push(Math.sqrt(s / q)); }
  const alto = Math.max(0, ...e); if (alto < 0.008) return null;
  const ouve = v => v > Math.max(0.004, alto * 0.07), a = e.findIndex(ouve), z = e.findLastIndex(ouve);
  return { ini: Math.max(0, a / 100 - 0.08), fim: Math.min(b.duration, z / 100 + 0.2), ganho: Math.min(8, 0.24 / alto) };
}
async function gravar() {
  if (rec) return rec.stop();
  calar();
  if (!navigator.mediaDevices || !window.MediaRecorder) return erro();
  try {
    ac = ac || new AudioContext(); ac.resume();
    fluxo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: false } });
  } catch (e) { return erro(e); }
  const k = CHAVES[i], partes = [], ouvido = ac.createAnalyser(), amostra = new Float32Array(1024); ouvido.fftSize = 1024;
  const fonte = ac.createMediaStreamSource(fluxo); fonte.connect(ouvido);
  const r = rec = new MediaRecorder(fluxo, { audioBitsPerSecond: 96000 });
  const nivel = setInterval(() => { ouvido.getFloatTimeDomainData(amostra); $('nivel').firstElementChild.style.width = Math.min(100, Math.max(...amostra) * 220) + '%'; }, 80), fim = setTimeout(() => r.state === 'recording' && r.stop(), 12000);
  r.ondataavailable = e => partes.push(e.data);
  r.onstop = async () => {
    clearInterval(nivel); clearTimeout(fim); $('nivel').firstElementChild.style.width = 0; fonte.disconnect(); fluxo.getTracks().forEach(t => t.stop()); rec = null;
    try {
      const blob = new Blob(partes, { type: r.mimeType }), m = await medir(blob);
      if (!m) return pintar('Não ouvi nada. Chegue mais perto do microfone e tente de novo.');
      feitas.set(k, { blob, texto: $('frase').value.trim() || textos[k] || '', ...m });
      tx('readwrite', s => s.put(feitas.get(k), k)).catch(() => { guarda = false; }).then(() => pintar());
      pintar(); ouvir();
    } catch { pintar('Não consegui ler a gravação. Tente de novo.'); }
  };
  r.start(); pintar('Gravando. Fale e toque em Parar.');
}
async function ouvir() {
  const f = feitas.get(CHAVES[i]); if (!f) return; calar();
  ac = ac || new AudioContext(); ac.resume();
  const s = tocando = ac.createBufferSource(), g = ac.createGain(); s.buffer = await ac.decodeAudioData(await f.blob.arrayBuffer()); if (tocando !== s) return;
  g.gain.value = f.ganho; s.connect(g).connect(ac.destination); s.start(0, f.ini, f.fim - f.ini);
}

/* .zip simples, sem compressão: o áudio já vem comprimido. */
const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = d => { let c = ~0; for (const b of d) c = T[(c ^ b) & 255] ^ (c >>> 8); return ~c >>> 0; };
function zip(arquivos) {
  const corpo = [], indice = []; let pos = 0;
  for (const [nome, d] of arquivos) {
    const n = new TextEncoder().encode(nome), c = crc(d);
    const h = (sig, extra) => { const v = new DataView(new ArrayBuffer(extra ? 46 : 30)), o = extra ? 2 : 0; v.setUint32(0, sig, true); if (extra) v.setUint16(4, 20, true); v.setUint16(4 + o, 20, true); v.setUint16(12 + o, 0x5c21, true); v.setUint32(14 + o, c, true); v.setUint32(18 + o, d.length, true); v.setUint32(22 + o, d.length, true); v.setUint16(26 + o, n.length, true); if (extra) v.setUint32(42, pos, true); return new Uint8Array(v.buffer); };
    indice.push(h(0x02014b50, true), n); corpo.push(h(0x04034b50), n, d); pos += 30 + n.length + d.length;
  }
  const tam = indice.reduce((s, x) => s + x.length, 0), f = new DataView(new ArrayBuffer(22));
  f.setUint32(0, 0x06054b50, true); f.setUint16(8, arquivos.length, true); f.setUint16(10, arquivos.length, true); f.setUint32(12, tam, true); f.setUint32(16, pos, true);
  return new Blob([...corpo, ...indice, new Uint8Array(f.buffer)], { type: 'application/zip' });
}
async function baixar() {
  const L = [], info = {};
  for (const [k, f] of feitas) {
    const nome = `${k}.${/mp4|aac/.test(f.blob.type) ? 'm4a' : /ogg/.test(f.blob.type) ? 'ogg' : 'webm'}`;
    L.push([nome, new Uint8Array(await f.blob.arrayBuffer())]); info[k] = { arquivo: nome, texto: f.texto, ini: +f.ini.toFixed(2), fim: +f.fim.toFixed(2) };
  }
  L.push(['falas.json', new TextEncoder().encode(JSON.stringify(info, null, 1))]);
  const data = zip(L), filename = 'vozes-do-bingo.zip';
  try {
    if (salvar) await salvar.save({ filename, data });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    pintar(`Arquivo com ${feitas.size} ${feitas.size > 1 ? 'frases' : 'frase'} pronto.`);
  } catch { pintar('O arquivo não foi salvo. Tente de novo.'); }
}

$('gravar').onclick = async () => {
  await pronto; textos = await fetch('voz/falas.json').then(r => r.json()).catch(() => ({}));
  i = Math.max(0, CHAVES.findIndex(k => !feitas.has(k))); ir(0); $('estudio').showModal();
};
$('rec').onclick = gravar; $('ouvir').onclick = ouvir; $('volta').onclick = () => ir(-1); $('vai').onclick = () => ir(1); $('baixar').onclick = baixar;
$('apagar').onclick = () => { const k = CHAVES[i]; calar(); feitas.delete(k); tx('readwrite', s => s.delete(k)).catch(() => {}); ir(0); };
$('frase').onchange = () => { const k = CHAVES[i], f = feitas.get(k); if (f) { f.texto = $('frase').value.trim(); tx('readwrite', s => s.put(f, k)).catch(() => {}); } };
$('fechar').onclick = () => $('estudio').close();
$('estudio').onclose = () => { calar(); if (rec) rec.stop(); };
if (window.claude && window.claude.use) window.claude.use('downloads').then(d => { salvar = d; if (!d) $('baixar').hidden = true; });
}
