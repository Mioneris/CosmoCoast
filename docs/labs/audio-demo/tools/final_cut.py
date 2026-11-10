"""Финальная нарезка pop-note-<нота> (вибрафон, мягкие колотушки; выбор Ильяса: демо 05).

Ноты строятся тем же make_note(), что и демо. Дальше: общее усиление так, чтобы true peak самой горячей ноты
после кодирования (OGG и MP3, измерено на декодированных файлах) был −1,0…−1,1 dBTP; громкость нот уже выровнена
по моментальному максимуму (ebur128), общий сдвиг её не нарушает.
"""
import sys, os, re, json, subprocess, tempfile, numpy as np

sys.path.insert(0, '/home/claude/work/scripts')
import build_demo as B
from anchors import midi, SR

NOTE = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B']
def nname(m): return f"{NOTE[m % 12]}{m // 12 - 1}"

OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/work/final'
B.CANDS['vibes']['fadein'] = 0.006   # финал: мягче вход, чем в демо (2 мс)
os.makedirs(OUT, exist_ok=True)
MIDIS = list(range(60, 85))

def encode(y, path, ext):
    codec = {'ogg': 'libvorbis', 'mp3': 'libmp3lame'}[ext]
    raw = y.astype(np.float32).tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', codec, '-b:a', '96k', '-ar', str(SR), '-ac', '1', path],
                   input=raw, check=True)

def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)

def ebur(x):
    p = subprocess.run(['ffmpeg', '-v', 'info', '-nostats', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                       input=x.astype(np.float32).tobytes(), capture_output=True).stderr.decode()
    ms = [float(v) for v in re.findall(r'M:\s*(-?\d+\.\d+)', p)]
    I = float(re.findall(r'I:\s+(-?\d+\.\d+) LUFS', p)[-1])
    tp = float(re.findall(r'Peak:\s+(-?\d+\.\d+) dBFS', p)[-1])
    return max(ms), I, tp

def pitch_cents(y, target):
    i = int(np.abs(y).argmax())
    seg = y[i:i + int(0.4 * SR)]
    S = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), 1 << 18)); f = np.fft.rfftfreq(1 << 18, 1 / SR)
    m = (f > 150) & (f < 3000); Sm = S[m]; ff = f[m]
    j = [k for k in range(1, len(Sm) - 1) if Sm[k] > Sm[k - 1] and Sm[k] >= Sm[k + 1] and Sm[k] > 0.3 * Sm.max()][0]
    a, b, c = np.log(Sm[j - 1]), np.log(Sm[j]), np.log(Sm[j + 1])
    d = 0.5 * (a - c) / (a - 2 * b + c)
    return 100 * (midi(ff[j] + d * (ff[1] - ff[0])) - target)


raw = {m: B.make_note('vibes', m) for m in MIDIS}
tmp = tempfile.mkdtemp(prefix='notes_', dir='/home/claude/work')
EXTS = ('ogg', 'mp3')
Ipre = {m: ebur(raw[m][0])[1] for m in MIDIS}
T = -14.15
g = {e: {m: T - Ipre[m] for m in MIDIS} for e in EXTS}

def measure(e, m):
    p = f"{tmp}/t_{m}.{e}"; encode(raw[m][0] * 10 ** (g[e][m] / 20), p, e)
    return ebur(decode(p))

for it in range(8):
    res = {e: {m: measure(e, m) for m in MIDIS} for e in EXTS}
    worst = max(res[e][m][2] for e in EXTS for m in MIDIS)
    errI = max(abs(T - res[e][m][1]) for e in EXTS for m in MIDIS)
    print(f"iter {it}: T={T:+.2f} LUFS, worst TP {worst:+.2f}, max |I-T| {errI:.2f} LU", flush=True)
    if -1.25 <= worst <= -1.05 and errI <= 0.15:
        break
    T += max(-3, min(3, -1.15 - worst)) if not (-1.25 <= worst <= -1.05) else 0
    for e in EXTS:
        for m in MIDIS:
            g[e][m] += T - res[e][m][1]
rows = []
for m in MIDIS:
    y, am, ap, gm = raw[m]
    base = f"pop-note-{nname(m)}"
    r = dict(note=nname(m), midi=m, anchor=os.path.basename(ap), anchor_midi=round(am, 2), shift=round(m - am, 2))
    for e in EXTS:
        p = f"{OUT}/{base}.{e}"; encode(y * 10 ** (g[e][m] / 20), p, e)
        d = decode(p); mm, I, tp = ebur(d)
        r[e] = dict(bytes=os.path.getsize(p), dur_ms=round(1000 * len(d) / SR), mmax=mm, I=I, tp=tp, gain_vs_demo=round(g[e][m] - (0.0), 2),
                    start_db=round(20 * np.log10(np.abs(d[:int(0.002 * SR)]).max() + 1e-9), 1),
                    end_db=round(20 * np.log10(np.abs(d[-int(0.010 * SR):]).max() + 1e-9), 1),
                    cents=round(pitch_cents(d, m), 1), peak_sample_db=round(20*np.log10(np.abs(d).max()),2))
    rows.append(r)
json.dump(dict(T=T, rows=rows), open('/home/claude/work/final_report.json', 'w'), indent=1)
print(f"T={T:+.2f} LUFS")
