"""Troca as falas do jogo pelas gravações de "Baixar gravações". Uso: python instalar.py vozes-do-bingo.zip"""
import json, os, re, subprocess, sys, tempfile, zipfile

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOZ, APP = RAIZ + '/public/voz/', RAIZ + '/public/app.js'
falas = json.load(open(VOZ + 'falas.json', encoding='utf-8'))
trocadas = []
RISOS = ('risada', 'gargalhada', 'deboche')  # opcionais: só tocam se existirem
with zipfile.ZipFile(sys.argv[1]) as z, tempfile.TemporaryDirectory() as tmp:
    for k, f in json.loads(z.read('falas.json')).items():
        if k not in falas and k not in RISOS or not re.fullmatch(re.escape(k) + r'\.(webm|m4a|ogg)', f['arquivo']): continue
        orig = os.path.join(tmp, f['arquivo'])
        with open(orig, 'wb') as s: s.write(z.read(f['arquivo']))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', orig, '-ss', str(float(f['ini'])), '-to', str(float(f['fim'])), '-af',
                        'highpass=f=70,acompressor=threshold=-20dB:ratio=2.5:attack=10:release=150,loudnorm=I=-16:TP=-1.5',
                        '-ar', '44100', '-ac', '1', '-b:a', '64k', VOZ + k + '.mp3'], check=True)
        falas[k] = str(f['texto']).strip()[:140] or falas.get(k, k); trocadas.append(k)
if trocadas:
    json.dump(falas, open(VOZ + 'falas.json', 'w', encoding='utf-8'), ensure_ascii=False)
    app = open(APP, encoding='utf-8').read()
    open(APP, 'w', encoding='utf-8').write(re.sub(r"VERSAO = '(\d+)'", lambda m: f"VERSAO = '{int(m[1]) + 1}'", app))
print(len(trocadas), 'frases trocadas; faltam', [k for k in falas if k not in trocadas])
