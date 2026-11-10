"""Демо тапа-мелодии для Cosmo Coast (запрос «Звуку» №7, шаг 2).

Ноты строятся из CC0-записей VCSL: выбирается ближайший якорь, сдвиг высоты ресэмплингом (до ±3 полутонов),
дальше обрезка, fade, эхо (ffmpeg aecho) и выравнивание громкости (ffmpeg ebur128). Это обработка записи,
не синтез: ни одного отсчёта, рождённого кодом, в нотах нет.
"""
import sys, json, random, re, subprocess, os, wave
from fractions import Fraction
import numpy as np
from scipy.signal import resample_poly

sys.path.insert(0, '/home/claude/work/scripts')
from anchors import load, f0_ac, midi, label, onset, SR

VCSL = '/home/claude/work/vcsl/repo/'
MUSIC = '/home/claude/cosmocoast/assets/audio/music/'
ANCH = json.load(open('/home/claude/work/anchors.json'))

# nat — сколько секунд записи берём после начала, fadeout — спад в конце записи, fadein — мягкая атака
CANDS = {
    'clavisynth': dict(title='TX81Z Clavisynth (FM-щипок)', nat=0.80, fadeout=0.30, fadein=0.004),
    'fmpiano':    dict(title='TX81Z FM Piano (FM-«капля»/колокольчик)', nat=0.80, fadeout=0.30, fadein=0.004),
    'vibes':      dict(title='Вибрафон, мягкие колотушки (стеклянный колокольчик)', nat=0.85, fadeout=0.35, fadein=0.002),
}
ECHO = 'aecho=0.85:0.9:85|170|290:0.38|0.26|0.16,lowpass=f=9000'
TAIL = 0.35
TARGET_MMAX = -26.0   # LUFS momentary max одной ноты (музыка −18 LUFS интегрально)

PENT_MAJ = [0, 2, 4, 7, 9]
PENT_MIN = [0, 3, 5, 7, 10]
PC = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}


def parse_key(k):
    tonic, mode = k.split()
    return PC[tonic], mode


def ladder(key, lo=60, hi=84):
    t, mode = parse_key(key)
    deg = PENT_MAJ if mode == 'major' else PENT_MIN
    pcs = {(t + d) % 12 for d in deg}
    notes = [m for m in range(lo, hi + 1) if m % 12 in pcs]
    tonics = [i for i, m in enumerate(notes) if m % 12 == t]
    home = min(tonics, key=lambda i: (abs(notes[i] - 67), -notes[i]))
    return notes, home


def timeline(seed=11):
    """Одинаковые времена и размеры тел для всех демо (меняются только ноты)."""
    r = random.Random(seed)
    ev, t = [], 0.7
    for burst, pause in ((10, 3.4), (8, 3.2), (6, 0)):
        for i in range(burst):
            ev.append((round(t, 3), r.choices(['S', 'M', 'L'], [0.25, 0.5, 0.25])[0]))
            t += r.uniform(0.3, 1.2)
        t += pause - 0.0 if pause else 0
    return ev


def melody_C(ev, key, seed=5):
    notes, home = ladder(key)
    r = random.Random(seed)
    st, last, out = home, None, []
    for t, size in ev:
        if last is None or t - last >= 3.0:
            st = home
        else:
            step = 1 if r.random() < 0.7 else 2
            d = r.choice((-1, 1))
            nxt = st + d * step
            if not 0 <= nxt < len(notes):
                nxt = st - d * step
            st = min(max(nxt, 0), len(notes) - 1)
        idx = st + {'S': 5, 'M': 0, 'L': -5}[size]
        if not 0 <= idx < len(notes):
            idx = st
        out.append(notes[idx])
        last = t
    return out


def melody_A(ev, key, seed=5):
    notes, home = ladder(key)
    t0, mode = parse_key(key)
    base = notes[home]
    triad = [base, base + (4 if mode == 'major' else 3), base + 7]
    r = random.Random(seed)
    out = []
    for t, size in ev:
        n = r.choice(triad)
        n += {'S': 12, 'M': 0, 'L': -12}[size]
        if not notes[0] <= n <= notes[-1]:
            n = n - {'S': 12, 'M': 0, 'L': -12}[size]
        out.append(n)
    return out


def ffmpeg_fx(x, af):
    p = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', af,
                        '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-'], input=x.astype(np.float32).tobytes(), capture_output=True)
    if p.returncode:
        raise RuntimeError(p.stderr.decode())
    return np.frombuffer(p.stdout, dtype=np.float32).astype(np.float64)


def mmax_lufs(x):
    p = subprocess.run(['ffmpeg', '-v', 'info', '-nostats', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', 'ebur128=peak=true',
                        '-f', 'null', '-'], input=x.astype(np.float32).tobytes(), capture_output=True)
    ms = [float(m) for m in re.findall(r'M:\s*(-?\d+\.\d+)', p.stderr.decode())]
    return max(ms)


_cache = {}


def anchor_wave(cand, target):
    rows = [(m, p) for m, p in ANCH[cand] if 52 <= m <= 96]
    # ближайший по высоте; при равенстве — тот, что выше (сдвиг вниз)
    m, p = min(rows, key=lambda r: (abs(r[0] - target), -r[0]))
    if p not in _cache:
        _cache[p] = load(VCSL + p)
    return m, p, _cache[p]


def make_note(cand, target):
    key = (cand, target)
    if key in _cache:
        return _cache[key]
    c = CANDS[cand]
    am, ap, x = anchor_wave(cand, target)
    d = target - am
    ratio = 2 ** (d / 12)
    f = Fraction(1 / ratio).limit_denominator(300)
    y = resample_poly(x, f.numerator, f.denominator)
    a = max(onset(y, -40) - int(0.002 * SR), 0)
    y = y[a:a + int(c['nat'] * SR)]
    n = len(y)
    fi = int(c['fadein'] * SR)
    if fi:
        y[:fi] *= np.linspace(0, 1, fi) ** 1.0
    fo = int(c['fadeout'] * SR)
    y[-fo:] *= 0.5 * (1 + np.cos(np.linspace(0, np.pi, fo)))
    y = np.concatenate([y, np.zeros(int(0.5 * SR))])
    tot = c['nat'] + TAIL
    y = ffmpeg_fx(y, f"{ECHO},atrim=0:{tot},afade=t=out:st={tot-0.15}:d=0.15")
    g = TARGET_MMAX - mmax_lufs(np.concatenate([np.zeros(int(0.5 * SR)), y, np.zeros(int(0.5 * SR))]))
    y = y * 10 ** (g / 20)
    _cache[key] = (y, am, ap, g)
    return _cache[key]


def check_pitch(y, target, cand=None):
    """Отклонение измеренной высоты от цели, центы. FM: автокорреляция; вибрафон: самый низкий сильный пик FFT."""
    try:
        i = int(np.abs(y).argmax())
        if cand == 'vibes':
            seg = y[i:i + int(0.4 * SR)]
            S = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), 1 << 18)); f = np.fft.rfftfreq(1 << 18, 1 / SR)
            m = (f > 150) & (f < 3000); Sm = S[m]; ff = f[m]
            j = [k for k in range(1, len(Sm) - 1) if Sm[k] > Sm[k - 1] and Sm[k] >= Sm[k + 1] and Sm[k] > 0.3 * Sm.max()][0]
            return 100 * (midi(ff[j]) - target)
        return 100 * (midi(f0_ac(y, lo=200, hi=2400)) - target)
    except Exception:
        return float('nan')


def render(cand, key, variant, track, start, dur, ev, out_mp3, seed=5):
    mel = (melody_C if variant == 'C' else melody_A)(ev, key, seed)
    music = subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(start), '-t', str(dur), '-i', MUSIC + track + '.mp3', '-ac', '2', '-ar', str(SR),
                            '-f', 'f32le', '-'], capture_output=True).stdout
    music = np.frombuffer(music, dtype=np.float32).astype(np.float64).reshape(-1, 2)
    L = len(music)
    stem = np.zeros(L)
    errs = []
    for (t, size), m in zip(ev, mel):
        y, am, ap, g = make_note(cand, m)
        errs.append(check_pitch(y, m, cand))
        i = int(t * SR)
        seg = y[:max(0, L - i)]
        stem[i:i + len(seg)] += seg
    # плавный вход/выход музыки, чтобы кусок не обрывался
    fade = int(0.8 * SR)
    env = np.ones(L); env[:fade] = np.linspace(0, 1, fade); env[-fade:] = np.linspace(1, 0, fade)
    mix = music * env[:, None] + stem[:, None] * np.ones((1, 2))
    mix *= 10 ** (-3.0 / 20)
    peak = 20 * np.log10(np.abs(mix).max())
    raw = mix.astype(np.float32).tobytes()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '96k',
                    out_mp3], input=raw, check=True)
    return dict(notes=mel, err=np.nanmax(np.abs(errs)), peak=peak, stem=stem, music=music, mix=mix)


if __name__ == '__main__':
    ev = timeline()
    print('events', len(ev), 'last', ev[-1])
    for key in ('C major', 'G major', 'C minor'):
        n, h = ladder(key); print(key, 'ladder', n, 'home idx', h, 'home', n[h])
    for cand in CANDS:
        for m in (60, 64, 67, 72, 76, 79, 84):
            y, am, ap, g = make_note(cand, m)
            print(cand, m, 'anchor', label(am), os.path.basename(ap), 'gain %.1f dB' % g, 'len %.2fs' % (len(y) / SR), 'pitch err %+.0fc' % check_pitch(y, m, cand))
