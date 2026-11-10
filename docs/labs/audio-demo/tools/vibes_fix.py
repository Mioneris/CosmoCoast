import sys, glob, os, json, numpy as np
sys.path.insert(0,'/home/claude/work/scripts')
from anchors import load, f0_ac, midi, label, onset, SR
root="/home/claude/work/vcsl/repo/"
rows=[]
for p in sorted(glob.glob(root+"Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/Vibes_soft_*_v2_rr1_Main.wav")):
    x=load(p); a=onset(x); i=int(np.abs(x).argmax())
    seg=x[i:i+int(0.5*SR)]; S=np.abs(np.fft.rfft(seg*np.hanning(len(seg)),1<<18)); f=np.fft.rfftfreq(1<<18,1/SR)
    m=(f>100)&(f<2500); fp=f[m][S[m].argmax()]
    lab=os.path.basename(p).split('_')[2]
    # low partial: look for peak near fp/2, fp/3,... take lowest peak with >30% of max
    cand=[ (f[m][j]) for j in range(1,len(S[m])-1) if S[m][j]>S[m][j-1] and S[m][j]>=S[m][j+1] and S[m][j]>0.3*S[m].max()]
    print(f"{lab:4s} ac={f0_ac(x,lo=100,hi=2500):7.1f}Hz {label(midi(f0_ac(x,lo=100,hi=2500)))}  fftpeak={fp:7.1f}Hz {label(midi(fp))}  lowest strong peak={cand[0]:7.1f}Hz {label(midi(cand[0]))}")
    rows.append((lab, float(midi(cand[0])), os.path.relpath(p,root)))
json.dump(rows,open('/home/claude/work/vibes_raw.json','w'))
