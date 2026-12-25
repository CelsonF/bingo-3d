"""Gera as falas do locutor a partir de falas.json. Veja o LEIAME.md desta pasta.
Uso: python gerar.py <parte> <partes> [chaves...]   ex.: python gerar.py 0 1 33 71"""
import difflib, json, os, re, subprocess, sys, unicodedata
import numpy as np, sherpa_onnx as so, soundfile as sf

AQUI = os.path.dirname(os.path.abspath(__file__))
MODELOS = os.environ.get('MODELOS', AQUI)
TTS = MODELOS + '/sherpa-onnx-supertonic-3-tts-int8-2026-05-11/'
ASR = MODELOS + '/sherpa-onnx-whisper-small/small-'
SAIDA = os.environ.get('SAIDA', AQUI + '/out')
VOZ = int(os.environ.get('VOZ', 6))  # 0 a 4 femininas, 5 a 9 masculinas
RITMO = 0.95
RISO = {'3', '8', '13', '19', '21', '31', '42', '43', '51', '56', '59', '67', '73', 'falso', 'ganhou'}  # termina rindo

tts = so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(num_threads=1, supertonic=so.OfflineTtsSupertonicModelConfig(
    TTS + 'duration_predictor.int8.onnx', TTS + 'text_encoder.int8.onnx', TTS + 'vector_estimator.int8.onnx',
    TTS + 'vocoder.int8.onnx', TTS + 'tts.json', TTS + 'unicode_indexer.bin', TTS + 'voice.bin'))))
asr = so.OfflineRecognizer.from_whisper(encoder=ASR + 'encoder.int8.onnx', decoder=ASR + 'decoder.int8.onnx',
                                        tokens=ASR + 'tokens.txt', language='pt', task='transcribe', num_threads=1)
SR = tts.sample_rate

def falar(texto):
    g = so.GenerationConfig(); g.sid = VOZ; g.speed = RITMO; g.num_steps = 16; g.extra = {'lang': 'pt'}
    x = np.array(tts.generate(texto, g).samples, dtype=np.float32)
    p = np.where(np.abs(x) > 0.012 * np.abs(x).max())[0]
    return x[max(0, p[0] - 900):p[-1] + 3500]

def ouvir(x):
    s = asr.create_stream(); s.accept_waveform(SR, np.concatenate([np.zeros(SR // 4), x / np.abs(x).max() * .9, np.zeros(SR // 2)]).astype(np.float32))
    asr.decode_stream(s); return s.result.text.strip()

U = 'zero um dois três quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezesseis dezessete dezoito dezenove'.split()
D = '_ _ vinte trinta quarenta cinquenta sessenta setenta oitenta noventa'.split()
ext = lambda i: U[i] if i < 20 else D[i // 10] + (' e ' + U[i % 10] if i % 10 else '') if i < 100 else str(i)
def norm(t):
    t = re.sub(r'\d+', lambda m: ' ' + ext(int(m[0])) + ' ', t.lower())
    t = ''.join(c for c in unicodedata.normalize('NFD', t) if not unicodedata.combining(c))
    return ' '.join(re.sub(r'[^a-z ]', ' ', t).split())
igual = lambda a, b: difflib.SequenceMatcher(None, norm(a), norm(b)).ratio()

def pausas(x):
    """Pausas da fala, da maior para a menor: uma delas separa o número da zoeira."""
    q = SR // 100; e = np.array([np.abs(x[i:i + q]).max() for i in range(0, len(x) - q, q)]) / np.abs(x).max()
    L, ini = [], None
    for i, v in enumerate(e):
        if v < .05: ini = i if ini is None else ini
        elif ini is not None:
            if 55 < i < 330 and i - ini >= 10: L.append((i - ini, (i + ini) // 2 * q))
            ini = None
    return [c for _, c in sorted(L, reverse=True)[:4]]

if __name__ == '__main__':
    os.makedirs(SAIDA, exist_ok=True)
    F = json.load(open(AQUI + '/falas.json')); parte, partes, so_estas = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3:]
    for q, (k, txt) in enumerate(F.items()):
        if (so_estas and k not in so_estas) or q % partes != parte: continue
        num = f"{dict(B='Bê', I='I', N='Ene', G='Gê', O='Ó')['BINGO'[(int(k) - 1) // 15]]}, {ext(int(k))}!" if k.isdigit() else ''
        best = None
        for _ in range(5):
            x = falar(f'{num} {txt}'.strip() + (' <laugh>' if k in RISO else ''))
            c, a, b, certo = 0, '', '', not num
            for c in pausas(x) if num else []:
                a = norm(ouvir(x[:c])); certo = a.endswith(norm(ext(int(k)))) or (k == '10' and a.endswith('des'))
                if certo: break
            b = ouvir(x[c:])
            nota = igual(b, txt) + (1 if certo else 0)
            if best is None or nota > best[0]: best = (nota, x, c, a, b, certo)
            if certo and igual(b, txt) > .9: break
        nota, x, c, a, b, certo = best
        sf.write(f'{SAIDA}/{k}.wav', x / np.abs(x).max() * .9, SR)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f'{SAIDA}/{k}.wav', '-af', 'highpass=f=70,acompressor=threshold=-18dB:ratio=2:attack=12:release=160,loudnorm=I=-16:TP=-1.5',
                        '-ar', '44100', '-ac', '1', '-b:a', '64k', f'{SAIDA}/{k}.mp3'], check=True)
        print(json.dumps(dict(k=k, t=txt, certo=certo, nota=round(igual(b, txt), 2), a=a, b=b, c=round(c / SR, 2), d=round(len(x) / SR, 2)), ensure_ascii=False), flush=True)
