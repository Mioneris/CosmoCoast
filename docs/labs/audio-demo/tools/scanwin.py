import sys, subprocess, re, numpy as np
M='/home/claude/cosmocoast/assets/audio/music/'
def lufs(x):
    p=subprocess.run(['ffmpeg','-v','info','-nostats','-f','f32le','-ar','44100','-ac','2','-i','-','-af','ebur128','-f','null','-'],input=x.astype(np.float32).tobytes(),capture_output=True).stderr.decode()
    return float(re.findall(r'I:\s+(-?\d+\.\d+) LUFS',p)[-1])
for tr in sys.argv[1:]:
    raw=subprocess.run(['ffmpeg','-v','error','-i',M+tr+'.mp3','-f','f32le','-ac','2','-ar','44100','-'],capture_output=True).stdout
    x=np.frombuffer(raw,dtype=np.float32).reshape(-1,2); dur=len(x)/44100
    res=[]
    for s in range(20,int(dur-30),5):
        w=x[s*44100:int((s+26.4)*44100)]; res.append((abs(lufs(w)+18.4),s,lufs(w)))
    res.sort(); print(tr,[(s,round(l,1)) for _,s,l in res[:4]])
