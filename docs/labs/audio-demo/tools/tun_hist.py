import sys, numpy as np, subprocess
names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']
def load(p, sr=22050):
    raw = subprocess.run(["ffmpeg","-v","error","-i",p,"-ac","1","-ar",str(sr),"-f","f32le","-"],capture_output=True).stdout
    return np.frombuffer(raw,dtype=np.float32), sr
p = sys.argv[1]; x, sr = load(p)
N=32768; w=np.hanning(N)
S = np.mean([np.abs(np.fft.rfft(x[s:s+N]*w)) for s in range(0,len(x)-N,N//2)],axis=0)
f = np.fft.rfftfreq(N,1/sr)
m=(f>80)&(f<1200); ff=f[m]; Sm=S[m]
pk=[i for i in range(3,len(Sm)-3) if Sm[i]==Sm[i-3:i+4].max() and Sm[i]>np.percentile(Sm,85)]
# parabolic interpolation
rows=[]
for i in pk:
    a,b,c=np.log(Sm[i-1]+1e-9),np.log(Sm[i]+1e-9),np.log(Sm[i+1]+1e-9)
    d=0.5*(a-c)/(a-2*b+c); fr=ff[i]+d*(ff[1]-ff[0])
    n=12*np.log2(fr/440)+69; rows.append((fr,n,Sm[i]))
rows.sort(key=lambda r:-r[2])
print("strongest peaks (Hz, note, cents off nearest 12-TET):")
for fr,n,a in rows[:14]:
    r=round(n); print(f"  {fr:7.1f} Hz  {names[r%12]}{r//12-1}  {100*(n-r):+4.0f}c  amp={a:.1f}")
dev=np.array([ (n-round(n)) for _,n,_ in rows[:60]]); wt=np.array([a for _,_,a in rows[:60]])
h,_=np.histogram(dev,bins=10,range=(-0.5,0.5),weights=wt); print("hist of cents dev (-50..+50, 10 bins):",np.round(h/h.sum()*100).astype(int))
