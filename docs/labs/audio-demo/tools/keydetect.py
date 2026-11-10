import sys, subprocess, json, numpy as np
names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']
KK_MAJ = np.array([6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88])
KK_MIN = np.array([6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17])
def load(p, sr=22050):
    raw = subprocess.run(["ffmpeg","-v","error","-i",p,"-ac","1","-ar",str(sr),"-f","f32le","-"],capture_output=True).stdout
    return np.frombuffer(raw,dtype=np.float32), sr
def spec_frames(x, sr, N=16384, hop=8192):
    w = np.hanning(N); fr=[]
    for s in range(0, len(x)-N, hop):
        fr.append(np.abs(np.fft.rfft(x[s:s+N]*w)))
    return np.array(fr), np.fft.rfftfreq(N,1/sr)
def tuning(S, f):
    m = (f>100)&(f<1500); Sm = S[:, m].mean(0); ff = f[m]
    # local maxima
    pk = [i for i in range(2,len(Sm)-2) if Sm[i]>Sm[i-1] and Sm[i]>Sm[i+1] and Sm[i]>np.percentile(Sm,90)]
    dev = []; wt=[]
    for i in pk:
        n = 12*np.log2(ff[i]/440); dev.append(n-round(n)); wt.append(Sm[i])
    ang = np.angle(np.sum(np.array(wt)*np.exp(2j*np.pi*np.array(dev))))/(2*np.pi)
    return ang  # semitones offset
def chroma(S, f, lo, hi, tun, pw=0.5):
    m = (f>=lo)&(f<=hi); ff=f[m]
    midi = 69+12*np.log2(ff/440)-tun
    pc = np.round(midi).astype(int)%12
    C = np.zeros(12)
    mag = (S[:, m]**pw).mean(0)
    for k in range(12): C[k]=mag[pc==k].sum()
    return C/C.sum()
def kk(C):
    res=[]
    for t in range(12):
        res.append((np.corrcoef(C, np.roll(KK_MAJ,t))[0,1], f"{names[t]} major"))
        res.append((np.corrcoef(C, np.roll(KK_MIN,t))[0,1], f"{names[t]} minor"))
    res.sort(reverse=True); return res
MAJ_PENT = [0,2,4,7,9]
def pent_scores(C):
    out=[]
    for t in range(12):
        out.append((sum(C[(t+d)%12] for d in MAJ_PENT), t))
    out.sort(reverse=True); return out
for p in sys.argv[1:]:
    x, sr = load(p); S, f = spec_frames(x, sr)
    tun = tuning(S, f)
    C = chroma(S, f, 60, 2000, tun); B = chroma(S, f, 35, 170, tun, pw=1.0)
    r = kk(C)
    ps = pent_scores(C)
    print(f"== {p.split('/')[-1]}  dur={len(x)/sr:.0f}s tuning={tun*100:+.0f}c")
    print("   chroma:", " ".join(f"{names[i]}:{C[i]*100:.0f}" for i in np.argsort(-C)[:7]))
    print("   bass  :", " ".join(f"{names[i]}:{B[i]*100:.0f}" for i in np.argsort(-B)[:4]))
    print("   KK top:", "; ".join(f"{n} {s:.2f}" for s,n in r[:3]))
    print("   pent  :", "; ".join(f"{names[t]}-maj-pent {s*100:.0f}%" for s,t in ps[:3]))
    # consistency across 3 thirds
    n=len(S)//3; seg=[]
    for k in range(3):
        Ck = chroma(S[k*n:(k+1)*n], f, 60,2000,tun); seg.append(kk(Ck)[0][1])
    print("   thirds:", seg)
