import subprocess, numpy as np, glob, os, re, json, sys
SR = 44100
names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']
def load(p, sr=SR):
    raw = subprocess.run(["ffmpeg","-v","error","-i",p,"-ac","1","-ar",str(sr),"-f","f32le","-"],capture_output=True).stdout
    return np.frombuffer(raw,dtype=np.float32).astype(np.float64)
def onset(x, db=-40):
    pk=np.abs(x).max(); return int(np.where(np.abs(x)>pk*10**(db/20))[0][0])
def f0_ac(x, sr=SR, lo=60, hi=2200):
    a=onset(x); i=int(np.abs(x).argmax())
    s0 = max(i, a) + int(0.02*sr)
    seg = x[s0:s0+int(0.25*sr)]
    seg = seg-seg.mean(); N=1<<18
    F=np.fft.rfft(seg*np.hanning(len(seg)),N); ac=np.fft.irfft(np.abs(F)**2)[:N//2]; ac/=ac[0]+1e-12
    lmin,lmax=int(sr/hi),int(sr/lo)
    mx=ac[lmin:lmax].max()
    cand=[l for l in range(lmin+1,lmax-1) if ac[l]>ac[l-1] and ac[l]>=ac[l+1] and ac[l]>0.85*mx]
    k=cand[0]
    a_,b_,c_=ac[k-1],ac[k],ac[k+1]; d=0.5*(a_-c_)/(a_-2*b_+c_)
    return sr/(k+d)
def midi(f): return 69+12*np.log2(f/440)
def label(m): r=round(m); return f"{names[r%12]}{r//12-1} {100*(m-r):+.0f}c"
CANDS = {
 'clavisynth': ("Electrophones/TX81Z/Clavisynth/Clavisynth_*_vl2.wav", (50,92)),
 'fmpiano':    ("Electrophones/TX81Z/FM Piano/FMPiano_*_vl2.wav", (50,92)),
 'vibes':      ("Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/Vibes_soft_*_v2_rr1_Main.wav", (50,92)),
 'piano1':     ("Electrophones/TX81Z/Piano 1/Piano 1_*_vl2.wav", (50,92)),
}
if __name__=="__main__":
    root="/home/claude/work/vcsl/repo/"
    out={}
    for k,(pat,(lo,hi)) in CANDS.items():
        rows=[]
        for p in sorted(glob.glob(root+pat)):
            try:
                x=load(p); m=midi(f0_ac(x))
            except Exception as e:
                print("ERR",p,e); continue
            rows.append((m,p))
        rows.sort()
        out[k]=[(m,os.path.relpath(p,root)) for m,p in rows]
        print("==",k)
        print("  ", "; ".join(f"{label(m)}<-{os.path.basename(p)[:-4].split('_')[1] if 'Vibes' in p or 'Clavi' in p or 'FMP' in p or 'Piano 1' in p else ''}" for m,p in rows))
    json.dump(out,open("/home/claude/work/anchors.json","w"),indent=0)
