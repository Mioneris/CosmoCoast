import sys, json, subprocess, re, numpy as np
sys.path.insert(0,'/home/claude/work/scripts')
import build_demo as B
OUT='/home/claude/work/demo/'
ev=B.timeline()
KEYS={'calm-ambient':('C major',45),'soft-tide':('C major',80),'moon-dust':('G major',35),'galactic-temple':('C minor',105)}
names={0:'C',1:'C#',2:'D',3:'D#',4:'E',5:'F',6:'F#',7:'G',8:'G#',9:'A',10:'A#',11:'B'}
nn=lambda m: f"{names[m%12]}{m//12-1}"
plan=[]
n=1
for cand in ('clavisynth','fmpiano','vibes'):
    for v in ('C','A'):
        plan.append((n,'calm-ambient',cand,v)); n+=1
for tr in ('soft-tide','moon-dust','galactic-temple'):
    for cand in ('clavisynth','fmpiano','vibes'):
        plan.append((n,tr,cand,'C')); n+=1
dur=26.4
rep=[]
def lufs(x_stereo):
    raw=x_stereo.astype(np.float32).tobytes()
    p=subprocess.run(['ffmpeg','-v','info','-nostats','-f','f32le','-ar','44100','-ac','2','-i','-','-af','ebur128=peak=true','-f','null','-'],input=raw,capture_output=True).stderr.decode()
    I=float(re.findall(r'I:\s+(-?\d+\.\d+) LUFS',p)[-1]); tp=float(re.findall(r'Peak:\s+(-?\d+\.\d+) dBFS',p)[-1])
    return I,tp
for n,tr,cand,v in plan:
    key,start=KEYS[tr]
    fn=f"{n:02d}-{tr}_{v}_{cand}.mp3"
    r=B.render(cand,key,v,tr,start,dur,ev,OUT+fn)
    mI,_=lufs(np.repeat(r['music'][:,:1]*0,2,axis=1)+r['music'])
    sI,_=lufs(np.repeat(r['stem'][:,None],2,axis=1))
    # проверка готового mp3: декодируем и меряем
    dec=subprocess.run(['ffmpeg','-v','error','-i',OUT+fn,'-f','f32le','-ac','2','-ar','44100','-'],capture_output=True).stdout
    d=np.frombuffer(dec,dtype=np.float32).reshape(-1,2)
    fI,ftp=lufs(d)
    rep.append(dict(file=fn,track=tr,key=key,cand=cand,variant=v,start=start,notes=[nn(m) for m in r['notes']],pitch_err_c=round(float(r['err']),1),music_lufs=round(mI,1),taps_lufs=round(sI,1),mix_lufs=round(fI,1),mix_peak_db=round(ftp,1),mp3_bytes=__import__('os').path.getsize(OUT+fn),len_s=round(len(d)/44100,1)))
    print(rep[-1]['file'],'| err',rep[-1]['pitch_err_c'],'c | music',mI,'taps',sI,'| mix',fI,'peak',ftp,'|',rep[-1]['mp3_bytes'])
json.dump(rep,open('/home/claude/work/demo_report.json','w'),ensure_ascii=False,indent=1)
