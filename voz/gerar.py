"""Gera as falas do locutor a partir de falas.json. Veja o LEIAME.md desta pasta."""
import sherpa_onnx as so, numpy as np, glob, soundfile as sf
from piper import PiperVoice, SynthesisConfig
class Piper:
    def __init__(s,n):
        f=f'vits-piper-pt_BR-{n}-medium/pt_BR-{n}-medium.onnx';s.v=PiperVoice.load(f,f+'.json');s.sr=22050
    def say(s,t,speed=1.0,ns=.667,nw=.8):
        c=SynthesisConfig(length_scale=1/speed,noise_scale=ns,noise_w_scale=nw)
        return np.concatenate([x.audio_float_array for x in s.v.synthesize(t,c)])
def asr(th=2):
    d='sherpa-onnx-whisper-small/small-'
    r=so.OfflineRecognizer.from_whisper(encoder=d+'encoder.int8.onnx',decoder=d+'decoder.int8.onnx',tokens=d+'tokens.txt',language='pt',task='transcribe',num_threads=th)
    def f(x,sr):
        s=r.create_stream();s.accept_waveform(sr,np.asarray(np.concatenate([np.zeros(sr//4),x,np.zeros(sr//2)]),dtype=np.float32));r.decode_stream(s);return s.result.text.strip()
    return f

import json,re,sys,unicodedata,difflib,os,subprocess,warnings;warnings.filterwarnings('ignore')
import numpy as np,pyworld as pw,soundfile as sf
OUT='out';os.makedirs(OUT,exist_ok=True)
F=json.load(open('falas.json'));k,n=int(sys.argv[1]),int(sys.argv[2]);only=sys.argv[3:]
V=Piper('cadu');A=asr(1);SR=V.sr
U='zero um dois três quatro cinco seis sete oito nove dez onze doze treze catorze quinze dezesseis dezessete dezoito dezenove'.split();D='_ _ vinte trinta quarenta cinquenta sessenta setenta'.split()
ext=lambda i:U[i] if i<20 else D[i//10]+(' e '+U[i%10] if i%10 else '')
def norm(t):
    t=re.sub(r'\d+',lambda m:' '+ext(int(m[0]))+' ' if int(m[0])<80 else m[0],t.lower())
    t=''.join(c for c in unicodedata.normalize('NFD',t) if not unicodedata.combining(c));return ' '.join(re.sub(r'[^a-z ]',' ',t).split())
sim=lambda a,b:difflib.SequenceMatcher(None,norm(a),norm(b)).ratio()
GRITO={'33':750,'10':600,'22':250,'45':250,'51':400,'70':450,'58':350,'1':300,'55':250,'71':300,'64':350,'49':350,'7':300,'43':300,'69':350}
FALA={}
def anima(x,st,last,exp=1.28):
    x=x.astype(np.float64);f0,t=pw.harvest(x,SR,f0_floor=60,f0_ceil=420);sp=pw.cheaptrick(x,f0,t,SR);ap=pw.d4c(x,f0,t,SR)
    v=f0>0;m=np.exp(np.mean(np.log(f0[v])));f=f0.copy();f[v]=np.clip(m*(f0[v]/m)**exp*2**(st/12),70,480)
    if last>0: # estica a última vogal forte por "last" milissegundos
        E=np.array([np.sqrt(np.mean(x[int(max(0,(i*.005-.012)*SR)):int((i*.005+.012)*SR)+1]**2)) if i*.005*SR<len(x) else 0 for i in range(len(f))])
        e=np.max(np.where(v&(E>.22*E.max()))[0]);s=e
        while s>0 and v[s-1] and e-s<44:s-=1
        c=s+int(np.argmax(E[s:e+1])) if e-s<20 else max(s,e-24)+int(np.argmax(E[max(s,e-24):e+1]))
        a,b=max(s,c-3),min(e,c+4);L=int(last/5)
        # passa bem devagar pelo miolo da vogal, misturando quadros vizinhos
        q=np.concatenate([np.arange(a),np.linspace(a,b,L),np.arange(b,len(f))]);i0=np.floor(q).astype(int);i1=np.minimum(i0+1,len(f)-1);g=(q-i0)[:,None]
        f=f[np.round(q).astype(int)];sp=np.exp((1-g)*np.log(sp[i0])+g*np.log(sp[i1]));ap=(1-g)*ap[i0]+g*ap[i1]
        f[a:a+L]=np.where(f[a:a+L]>0,f[a:a+L],m);w=np.zeros(len(f));w[a:a+L]=np.sin(np.linspace(0,np.pi*.75,L))*2.5+.25*np.sin(np.arange(L)*.005*2*np.pi*5.5)*np.linspace(0,1,L);w[a+L:]=np.linspace(w[a+L-1],-1,len(f)-a-L);f=np.where(f>0,f*2**(w/12),0)
    return pw.synthesize(np.ascontiguousarray(f),np.ascontiguousarray(sp),np.ascontiguousarray(ap),SR)
def trim(x,g=.015):
    p=np.where(np.abs(x)>g*np.max(np.abs(x)))[0];return x[max(0,p[0]-300):p[-1]+1200]
def melhor(txt,ok,st,last,speed):
    b=(-1,)
    for j in range(9): # escolhe a leitura mais clara, antes e depois dos efeitos
        x=trim(V.say(txt,speed,.5+.04*j,.6+.03*j).astype(np.float64));h=A(x/np.max(np.abs(x))*.9,SR);p=ok(h)
        if p<=b[0]:continue
        y=trim(anima(x,st,last));z=A(y/np.max(np.abs(y))*.9,SR);p=min(p,ok(z))
        if p>b[0]:b=(p,y,h,z)
        if p>=.93:break
    return b
L={'B':'Bê','I':'I','N':'Ene','G':'Gê','O':'Ó'}
for q,(key,txt) in enumerate(F.items()):
    if (only and key not in only) or (not only and q%n!=k):continue
    r=dict(k=key,t=txt)
    s,x,h,z=melhor(FALA.get(key,txt),lambda h:sim(h,txt),1.5,GRITO.get(key,60),1.12);r.update(s=round(s,2),h=h,z=z,sz=round(sim(z,txt),2));cut=0
    if key in('bingo','quina'): # o grito vai separado, bem esticado
        p,rest=txt.split('! ',1);_,y1,h1,z1=melhor(p+'!',lambda h:sim(h,p),2.5,700,1.05);_,y2,h2,z2=melhor(rest,lambda h:sim(h,rest),1.5,60,1.12)
        x=np.concatenate([y1/np.max(np.abs(y1)),np.zeros(int(.12*SR)),y2/np.max(np.abs(y2))]);z=z1+' / '+z2;r.update(z=z,sz=round(sim(z,txt),2))
    if key.isdigit():
        i=int(key);l=L['BINGO'[(i-1)//15]]
        s1,y,h1,z1=melhor(f'{l}, {ext(i)}!',lambda h:1 if (' '+norm(h)+' ').find(' '+norm(ext(i))+' ')>=0 and norm(h).endswith(norm(ext(i))) else sim(h,ext(i))*.8,.8,0,1.05)
        r.update(sn=round(s1,2),hn=h1,zn=z1);cut=len(y)/SR+.06;x=np.concatenate([y/np.max(np.abs(y)),np.zeros(int(.16*SR)),x/np.max(np.abs(x))])
    d=len(x)/SR;tp=min(1.25,max(1,d/4.1)) if key.isdigit() else 1
    sf.write(f'{OUT}/{key}.wav',x/np.max(np.abs(x))*.9,SR)
    subprocess.run(['ffmpeg','-v','error','-y','-i',f'{OUT}/{key}.wav','-af',f'atempo={tp:.3f},highpass=f=130,acompressor=threshold=-20dB:ratio=3:attack=5:release=90:makeup=3,aecho=0.9:0.5:55|95:0.16|0.09,loudnorm=I=-15:TP=-1.5,aresample=24000','-ac','1','-b:a','48k',f'{OUT}/{key}.mp3'],check=True)
    r.update(d=round(d/tp,2),c=round(cut/tp,2));print(json.dumps(r,ensure_ascii=False),flush=True)
