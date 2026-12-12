#!/usr/bin/env python3
"""
DUB/STUDIO — збирач бібліотеки сцен із фільмів.

Для кожного фільму з library-sources.json:
  1. завантажує відео (і доріжку «музика+ефекти без діалогів», якщо вона є);
  2. бере офіційні субтитри (.srt) усіма знайденими мовами, а якщо їх немає — розпізнає мову Whisper;
  3. знаходить відрізки з щільним діалогом (3–8 реплік, 12–35 с);
  4. вирізає їх і замінює звук на доріжку без голосів
     (офіційну M&E або виділену нейромережею Demucs);
  5. додає переклад субтитрів на потрібні мови (машинний, якщо офіційного немає);
  6. записує site/library/clips/*.mp4, *.jpg і site/library/manifest.json.

Запуск: python tools/build_library.py [--force] [--only tos] [--no-translate] [--no-whisper]
"""
import argparse, hashlib, html, json, math, os, re, shutil, subprocess, sys, time, urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = Path(os.environ.get('DUB_SITE', ROOT / 'site'))       # куди писати library/ (у приватному репозиторії — його корінь)
OUT = SITE / 'library' / 'clips'
MANIFEST = SITE / 'library' / 'manifest.json'
WORK = Path(os.environ.get('DUB_WORK', ROOT / '.work'))
SOURCES = ROOT / 'library-sources.json'

REQUIRED_LANGS = ['uk', 'en', 'de', 'pl', 'es']
NLLB = {'uk': 'ukr_Cyrl', 'en': 'eng_Latn', 'de': 'deu_Latn', 'pl': 'pol_Latn', 'es': 'spa_Latn', 'fr': 'fra_Latn', 'it': 'ita_Latn', 'ru': 'rus_Cyrl',
        'nl': 'nld_Latn', 'pt': 'por_Latn', 'cs': 'ces_Latn', 'ja': 'jpn_Jpan', 'zh': 'zho_Hans', 'ko': 'kor_Hang', 'tr': 'tur_Latn', 'sv': 'swe_Latn',
        'ro': 'ron_Latn', 'hu': 'hun_Latn', 'el': 'ell_Grek', 'he': 'heb_Hebr', 'da': 'dan_Latn', 'fi': 'fin_Latn', 'no': 'nob_Latn', 'be': 'bel_Cyrl',
        'lt': 'lit_Latn', 'lv': 'lvs_Latn', 'ka': 'kat_Geor', 'ar': 'arb_Arab', 'bg': 'bul_Cyrl', 'sk': 'slk_Latn', 'hr': 'hrv_Latn', 'sr': 'srp_Cyrl'}
UPLOADS = Path(os.environ.get('DUB_UPLOADS', ROOT / 'uploads'))
ORIGINALS = Path(os.environ['DUB_ORIGINALS']) if os.environ.get('DUB_ORIGINALS') else None  # зберігати оригінали для повторної обробки
CHAR = {'uk': 'Персонаж', 'en': 'Character', 'de': 'Figur', 'pl': 'Postać', 'es': 'Personaje', 'fr': 'Personnage', 'it': 'Personaggio', 'ru': 'Персонаж'}
VIDEO_EXT = ('.mp4', '.mov', '.mkv', '.webm', '.avi', '.m4v')
SCENE = {'uk': 'сцена', 'en': 'scene', 'de': 'Szene', 'pl': 'scena', 'es': 'escena', 'fr': 'scène', 'it': 'scena', 'nl': 'scène', 'ru': 'сцена', 'pt': 'cena'}

# назва файлу субтитрів -> код мови
LANG_WORDS = [
    ('uk', r'\b(uk|ua|ukr|ukrain\w*|україн\w*)\b'), ('en', r'\b(en|eng|english)\b'), ('de', r'\b(de|ger|deu|deutsch|german)\b'),
    ('es', r'\b(es|esp|spa|espa\w*|spanish|castellano)\b'), ('fr', r'\b(fr|fre|fra|french|fran\w*)\b'), ('it', r'\b(it|ita|italian\w*)\b'),
    ('nl', r'\b(nl|dut|nld|dutch|nederlands)\b'), ('ru', r'\b(ru|rus|russian)\b'), ('pl', r'\b(pl|pol|polish|polski)\b'),
    ('pt', r'\b(pt|por|portugu\w*|pt-pt|pt-br|br)\b'), ('no', r'\b(no|nor|norsk|norwegian)\b'), ('cs', r'\b(cz|cs|cze|czech)\b'),
    ('zh', r'\b(ch|zh|chi|chinese)\b'), ('ja', r'\b(jp|ja|jpn|japanese)\b'), ('el', r'\b(gk|el|gre|greek)\b'), ('he', r'\b(he|heb|hebrew)\b'),
    ('hu', r'\b(hu|hun|hungarian)\b'), ('da', r'\b(da|dan|dansk|danish)\b'), ('hr', r'\b(hr|cro|croatian)\b'), ('id', r'\b(id|ind|indonesian)\b'),
    ('sv', r'\b(sv|swe|swedish|svenska)\b'), ('fi', r'\b(fi|fin|finnish|suomi)\b'), ('tr', r'\b(tr|tur|turkish)\b'), ('ro', r'\b(ro|rum|ron|romanian)\b'),
]


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def run(cmd, **kw):
    log('$', ' '.join(str(c) for c in cmd)[:220])
    return subprocess.run([str(c) for c in cmd], check=True, **kw)


def ffprobe_duration(p):
    r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', str(p)], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


# ---------- Завантаження ----------
def http():
    import requests
    s = requests.Session()
    s.headers['User-Agent'] = 'DUB-STUDIO-library-builder/1.0 (+https://github.com)'
    return s


def fetch_text(url):
    if os.path.exists(url):
        return Path(url).read_text(errors='replace')
    for i in range(3):
        try:
            r = http().get(url, timeout=60)
            if r.status_code == 200:
                return r.text
            log('  HTTP', r.status_code, url)
            return ''
        except Exception as e:
            log('  помилка', e); time.sleep(3 * (i + 1))
    return ''


def download(url, dest):
    dest = Path(dest)
    if os.path.exists(url):
        shutil.copy(url, dest); return dest
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    tmp = dest.with_suffix(dest.suffix + '.part')
    for i in range(4):
        try:
            with http().get(url, stream=True, timeout=120) as r:
                r.raise_for_status()
                total = int(r.headers.get('content-length', 0)); got = 0; t0 = time.time()
                with open(tmp, 'wb') as f:
                    for chunk in r.iter_content(1 << 20):
                        f.write(chunk); got += len(chunk)
                        if time.time() - t0 > 20:
                            log(f'  … {got >> 20} / {total >> 20} МБ'); t0 = time.time()
            tmp.rename(dest); log('  завантажено', dest.name, dest.stat().st_size >> 20, 'МБ')
            return dest
        except Exception as e:
            log('  спроба', i + 1, 'не вдалася:', e); time.sleep(5 * (i + 1))
    raise RuntimeError('Не вдалося завантажити ' + url)


def links_on(page_url, pattern):
    text = fetch_text(page_url)
    out = []
    for href in re.findall(r'href=["\']([^"\']+)["\']', text, flags=re.I):
        href = html.unescape(href)
        full = urllib.parse.urljoin(page_url if page_url.endswith('/') or '.' in page_url.rsplit('/', 1)[-1] else page_url + '/', href)
        if re.search(pattern, urllib.parse.unquote(full), flags=re.I) and full not in out:
            out.append(full)
    return out


def content_length(url):
    try:
        r = http().head(url, timeout=30, allow_redirects=True)
        return int(r.headers.get('content-length', 0))
    except Exception:
        return 0


def pick_video(src):
    if src.get('video'):
        return src['video']
    cands = links_on(src['video_index'], r'\.(mp4|mkv|mov|webm|avi|ogv)$')
    cands = [c for c in cands if not re.search(r'trailer|teaser|making|preview|sample|3d|stereo3d|side', c, re.I)]
    for pat in src.get('video_match', [r'.']):
        matched = [c for c in cands if re.search(pat, urllib.parse.unquote(c), re.I)]
        sized = [(content_length(c), c) for c in matched]
        sized = [x for x in sized if 80e6 < x[0] < src.get('max_bytes', 4.5e9)]
        if sized:
            sized.sort()
            log('  відео:', sized[0][1], sized[0][0] >> 20, 'МБ')
            return sized[0][1]
    raise RuntimeError('Не знайдено відео для ' + src['id'] + ': ' + ', '.join(cands[:10]))


# ---------- Субтитри ----------
def decode_bytes(b):
    from charset_normalizer import from_bytes
    for enc in ('utf-8-sig',):
        try:
            return b.decode(enc)
        except UnicodeDecodeError:
            pass
    best = from_bytes(b).best()
    return str(best) if best else b.decode('latin-1')


def ts(s):
    h, m, rest = s.replace(',', '.').split(':')
    return int(h) * 3600 + int(m) * 60 + float(rest)


def clean_text(t):
    t = re.sub(r'<[^>]+>|\{[^}]*\}', '', t)
    t = re.sub(r'^\s*-\s*', '', t, flags=re.M)
    t = re.sub(r'\[[^\]]*\]|\([^)]*\)', '', t)          # описи звуків
    t = re.sub(r'^[A-ZА-ЯІЇЄ][A-ZА-ЯІЇЄ .\'-]{1,20}:\s*', '', t, flags=re.M)  # «ІМ'Я:»
    t = ' '.join(t.split())
    return t.strip(' -')


def parse_srt(text):
    lines = []
    for block in re.split(r'\n\s*\n', text.replace('\r', '')):
        m = re.search(r'(\d+:\d+:\d+[,.]\d+)\s*-->\s*(\d+:\d+:\d+[,.]\d+)', block)
        if not m:
            continue
        body = block[m.end():].strip()
        t = clean_text(body)
        if not t or re.fullmatch(r'[♪#*\s.…]+', t):
            continue
        lines.append({'start': ts(m.group(1)), 'end': ts(m.group(2)), 'text': t})
    lines.sort(key=lambda l: l['start'])
    return lines


def lang_of(url):
    name = urllib.parse.unquote(url.rsplit('/', 1)[-1]).lower()
    name = re.sub(r'\.srt$', '', name)
    name = re.sub(r'[_.\-]+', ' ', name)
    for code, pat in LANG_WORDS:
        if re.search(pat, name):
            return code
    return None


def gather_subs(src, wdir):
    subs = {}
    for page in src.get('subtitle_pages', []):
        for url in links_on(page, r'\.srt$'):
            code = lang_of(url)
            if not code or code in subs:
                continue
            try:
                b = http().get(url, timeout=60).content if not os.path.exists(url) else Path(url).read_bytes()
                lines = parse_srt(decode_bytes(b))
                if len(lines) >= 5:
                    subs[code] = lines
                    log(f'  субтитри {code}: {len(lines)} реплік ({url.rsplit("/", 1)[-1]})')
            except Exception as e:
                log('  субтитри не прочитано', url, e)
    for code, url in (src.get('subtitles') or {}).items():
        try:
            b = Path(url).read_bytes() if os.path.exists(url) else http().get(url, timeout=60).content
            subs[code] = parse_srt(decode_bytes(b)); log(f'  субтитри {code}: {len(subs[code])} реплік')
        except Exception as e:
            log('  субтитри не прочитано', url, e)
    return subs


# ---------- Аудіо-аналіз ----------
def load_mono(path, rate=16000, seconds=None):
    import numpy as np
    cmd = ['ffmpeg', '-v', 'error', '-i', str(path)]
    if seconds:
        cmd += ['-t', str(seconds)]
    cmd += ['-ac', '1', '-ar', str(rate), '-f', 's16le', '-']
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768


def envelope(x, rate=16000, hop=0.02):
    import numpy as np
    n = int(rate * hop)
    m = len(x) // n
    e = np.sqrt((x[:m * n].reshape(m, n) ** 2).mean(1) + 1e-9)
    e = np.log(e)
    d = np.diff(e, prepend=e[0])
    d[d < 0] = 0
    return (d - d.mean()) / (d.std() + 1e-9)


def best_lag(a, b, max_lag, hop=0.02):
    """Зсув b відносно a (сек): b(t + lag) ≈ a(t)."""
    import numpy as np
    n = 1 << int(math.ceil(math.log2(len(a) + len(b))))
    c = np.fft.irfft(np.fft.rfft(a, n) * np.conj(np.fft.rfft(b, n)), n)
    k = int(max_lag / hop)
    cand = np.concatenate([c[-k:], c[:k + 1]])
    lags = np.arange(-k, k + 1)
    i = int(np.argmax(cand))
    peak = cand[i] / (np.median(np.abs(cand)) + 1e-9)
    return -lags[i] * hop, float(peak)


def speech_series(lines, total, hop=0.1):
    import numpy as np
    s = np.zeros(int(total / hop) + 1, dtype=np.float32)
    for l in lines:
        s[int(l['start'] / hop):int(l['end'] / hop) + 1] = 1
    return s - s.mean()


# ---------- Whisper ----------
_whisper = {}
def words_to_lines(words, max_words=9, max_len=4.5, gap=0.45):
    """Слова з таймінгом -> короткі репліки. Розрив на паузі, кінці речення або задовгому рядку."""
    lines, cur = [], []
    def flush():
        if cur:
            ws = [{'w': w['w'], 's': round(w['s'], 2), 'e': round(w['e'], 2)} for w in cur]
            lines.append({'start': ws[0]['s'], 'end': ws[-1]['e'], 'text': ' '.join(w['w'] for w in ws), 'words': ws})
        cur.clear()
    for w in words:
        if cur:
            pause = w['s'] - cur[-1]['e']
            sentence_end = cur[-1]['w'][-1:] in '.?!…'
            if pause > gap or (sentence_end and pause > 0.12) or len(cur) >= max_words or w['e'] - cur[0]['s'] > max_len:
                flush()
        cur.append(w)
    flush()
    return lines


def transcribe(audio16, lang, with_lang=False, model=None):
    from faster_whisper import WhisperModel
    name = model or os.environ.get('WHISPER_MODEL', 'small')
    if name not in _whisper:
        _whisper[name] = WhisperModel(name, device='cpu', compute_type='int8')
    segs, info = _whisper[name].transcribe(str(audio16), language=lang, vad_filter=True, beam_size=5,
                                           word_timestamps=True, condition_on_previous_text=False)
    words = []
    for seg in segs:
        for w in (seg.words or []):
            t = w.word.strip()
            if t and not re.fullmatch(r'[♪#*.…,\s-]+', t):
                words.append({'w': t, 's': float(w.start), 'e': max(float(w.end), float(w.start) + 0.08)})
    out = words_to_lines(words)
    log(f'  Whisper ({name}): {len(words)} слів → {len(out)} реплік, мова {info.language}')
    return (out, info.language) if with_lang else out


# ---------- Вибір сцен ----------
def choose_windows(lines, duration, cfg):
    min_lines, max_lines = cfg.get('min_lines', 3), cfg.get('max_lines', 8)
    min_span, max_span, max_gap = cfg.get('min_span', 10), cfg.get('max_span', 32), cfg.get('max_gap', 5.0)
    lo, hi = cfg.get('skip_before', 0), duration - cfg.get('skip_end', 0)
    L = [l for l in lines if l['start'] >= lo and l['end'] <= hi and len(l['text']) > 1]
    wins = []
    for i in range(len(L)):
        j = i
        while j + 1 < len(L) and j + 1 - i < max_lines and L[j + 1]['end'] - L[i]['start'] <= max_span and L[j + 1]['start'] - L[j]['end'] <= max_gap:
            j += 1
        n = j - i + 1
        span = L[j]['end'] - L[i]['start']
        if n >= min_lines and span >= min_span * 0.6:
            words = sum(len(x['text'].split()) for x in L[i:j + 1])
            wins.append((n * 2 + min(words, 60) / 10, L[i]['start'], L[j]['end']))
    wins.sort(reverse=True)
    chosen = []
    for score, s, e in wins:
        a, b = max(0, s - 1.6), min(duration, e + 1.6)
        if all(b <= c[0] - 1 or a >= c[1] + 1 for c in chosen):
            chosen.append((a, b))
        if len(chosen) >= cfg.get('max_clips', 6):
            break
    return sorted(chosen)


def lines_in(lines, a, b):
    out = []
    for l in lines:
        if l['end'] > a + 0.2 and l['start'] < b - 0.2:
            s, e = max(0.0, l['start'] - a), min(b - a, l['end'] - a)
            if e - s < 0.6:
                e = min(b - a, s + 0.9)
            item = {'start': round(s, 2), 'end': round(e, 2), 'text': l['text']}
            if l.get('words'):
                item['words'] = [{'w': w['w'], 's': round(max(0.0, w['s'] - a), 2), 'e': round(min(b - a, w['e'] - a), 2)} for w in l['words']]
            out.append(item)
    return out


# ---------- Переклад ----------
_nllb = None
def translate(texts, src, tgt):
    global _nllb
    if not texts:
        return []
    from transformers import AutoModelForSeq2SeqLM, AutoTokenizer
    if _nllb is None:
        name = os.environ.get('NLLB_MODEL', 'facebook/nllb-200-distilled-600M')
        _nllb = (AutoTokenizer.from_pretrained(name), AutoModelForSeq2SeqLM.from_pretrained(name))
    tok, model = _nllb
    tok.src_lang = NLLB[src]
    out = []
    for i in range(0, len(texts), 16):
        batch = tok(texts[i:i + 16], return_tensors='pt', padding=True, truncation=True, max_length=200)
        gen = model.generate(**batch, forced_bos_token_id=tok.convert_tokens_to_ids(NLLB[tgt]), max_length=200, num_beams=4)
        out += tok.batch_decode(gen, skip_special_tokens=True)
    return out


# ---------- Звук без голосів ----------
def demucs_split(wav_in, wdir, model=None):
    """Повертає (музика+звуки без голосів, лише голоси)."""
    outdir = wdir / 'demucs'
    run([sys.executable, '-m', 'demucs', '--two-stems', 'vocals', '-n', model or os.environ.get('DEMUCS_MODEL', 'htdemucs_ft'), '-o', outdir, wav_in])
    nv, vo = list(outdir.rglob('no_vocals.wav')), list(outdir.rglob('vocals.wav'))
    if not nv:
        raise RuntimeError('Demucs не створив no_vocals.wav')
    stem = Path(wav_in).stem
    d1, d2 = wdir / (stem + '_nv.wav'), wdir / (stem + '_vo.wav')
    shutil.move(str(nv[0]), d1)
    if vo:
        shutil.move(str(vo[0]), d2)
    shutil.rmtree(outdir, ignore_errors=True)
    return d1, (d2 if vo else None)


def demucs_no_vocals(wav_in, wdir):
    return demucs_split(wav_in, wdir)[0]


# ---------- Хто говорить (розподіл реплік між персонажами) ----------
_enc = None
CONT_END = re.compile(r'(,|;|:|\w-|—)\s*["»”]?$')
def is_continuation(prev, cur):
    """Наступна репліка продовжує попередню (той самий персонаж): «…» на стику, кома, мала літера."""
    a, b = prev['text'].strip(), cur['text'].strip()
    if cur['start'] - prev['end'] > 1.2:
        return False
    return bool(CONT_END.search(a)) or b.startswith(('...', '…')) or (b[:1].islower() and not a.endswith(('.', '!', '?')))


def silhouette(S, labels):
    import numpy as np
    D = 1 - S
    ks = sorted(set(labels))
    if len(ks) < 2:
        return -1
    sc = []
    for i, li in enumerate(labels):
        same = [j for j, lj in enumerate(labels) if lj == li and j != i]
        if not same:
            sc.append(0.0); continue
        a = D[i, same].mean()
        b = min(D[i, [j for j, lj in enumerate(labels) if lj == k]].mean() for k in ks if k != li)
        sc.append((b - a) / max(a, b, 1e-9))
    return float(np.mean(sc))


def diarize(lines, audio16, offset=0.0):
    """Хто говорить: голосовий відбиток кожного шматка мовлення -> кластери. Повертає номер персонажа для кожної репліки."""
    import numpy as np
    global _enc
    if not lines:
        return []
    try:
        from resemblyzer import VoiceEncoder
        if _enc is None:
            _enc = VoiceEncoder('cpu', verbose=False)
        x = load_mono(audio16)
    except Exception as e:
        log('  розпізнавання голосів недоступне:', e)
        return [0] * len(lines)
    # 1) склеюємо продовження реплік в одне висловлювання
    units = [[0]]
    for i in range(1, len(lines)):
        (units[-1].append(i) if is_continuation(lines[i - 1], lines[i]) else units.append([i]))
    # 2) відбиток кожного висловлювання
    embs, ok = [], []
    for u, members in enumerate(units):
        parts = []
        for i in members:
            a, b = lines[i]['start'] + offset, lines[i]['end'] + offset
            if b - a < 0.8:
                c = (a + b) / 2; a, b = max(0.0, c - 0.4), c + 0.4
            parts.append(x[int(a * 16000):int(b * 16000)])
        seg = np.concatenate(parts) if parts else np.zeros(0)
        if len(seg) < 8000 or np.abs(seg).max() < 1e-3:
            continue
        e = _enc.embed_utterance(seg.astype(np.float32))
        embs.append(e / (np.linalg.norm(e) + 1e-9)); ok.append(u)
    if len(embs) < 2:
        return [0] * len(lines)
    E = np.array(embs); S = E @ E.T
    # 3) ієрархічне групування; кількість персонажів — за найкращим силуетом
    n = len(E); kmax = min(int(os.environ.get('DIAR_MAX', '5')), n)
    clusters = [[k] for k in range(n)]; best = (-1.0, [0] * n)
    while len(clusters) > 1:
        if len(clusters) <= kmax:
            lab = [0] * n
            for c, mem in enumerate(clusters):
                for m in mem:
                    lab[m] = c
            sil = silhouette(S, lab)
            if sil >= best[0]:
                best = (sil, lab)
        bv, pair = -2.0, None
        for i in range(len(clusters)):
            for j in range(i + 1, len(clusters)):
                v = float(S[np.ix_(clusters[i], clusters[j])].mean())
                if v > bv:
                    bv, pair = v, (i, j)
        i, j = pair; clusters[i] += clusters[j]; del clusters[j]
    sil, lab = best
    min_sil = float(os.environ.get('DIAR_MIN_SIL', '0.10'))
    if sil < min_sil:
        lab = [0] * n
    unit_lab = {ok[k]: lab[k] for k in range(n)}
    out, last = [], 0
    for u, members in enumerate(units):
        last = unit_lab.get(u, last)
        out += [last] * len(members)
    order = {}
    for v in out:
        order.setdefault(v, len(order))
    res = [order[v] for v in out]
    log(f'  персонажів: {len(order)} (силует {sil:.2f}; {" ".join(str(r + 1) for r in res)})')
    return res


def spread_speakers(target, base):
    """Субтитри іншою мовою: персонаж за найбільшим перетином у часі з репліками оригіналу."""
    for l in target:
        best, spk = 0.0, 0
        for b in base:
            ov = min(l['end'], b['end']) - max(l['start'], b['start'])
            if ov > best:
                best, spk = ov, b.get('speaker', 0)
        if best <= 0 and base:
            spk = min(base, key=lambda b: abs(b['start'] - l['start'])).get('speaker', 0)
        l['speaker'] = spk


# ---------- Основне ----------
def src_hash(src):
    return hashlib.sha1(json.dumps(src, sort_keys=True).encode()).hexdigest()[:12]


def build_source(src, args):
    sid = src['id']
    wdir = WORK / sid
    wdir.mkdir(parents=True, exist_ok=True)
    log(f'=== {src["film"]} ({sid}) ===')

    vurl = pick_video(src)
    video = download(vurl, wdir / ('video' + (Path(urllib.parse.urlparse(vurl).path).suffix or '.mp4')))
    duration = ffprobe_duration(video)
    log('  тривалість', round(duration, 1), 'с')
    mix16 = wdir / 'mix16.wav'
    if not mix16.exists():
        run(['ffmpeg', '-y', '-v', 'error', '-i', video, '-vn', '-ac', '1', '-ar', '16000', mix16])

    # субтитри + звірка таймінгу з цим відеофайлом
    subs = gather_subs(src, wdir)
    lang0 = src.get('source_lang', 'en')
    heard = None
    if not args.no_whisper:
        try:
            heard = transcribe(mix16, lang0)
        except Exception as e:
            log('  Whisper недоступний:', e)
    if lang0 not in subs:
        if not heard:
            raise RuntimeError('Немає ні субтитрів мовою оригіналу, ні розпізнавання')
        subs[lang0] = heard
    elif heard:
        lag, peak = best_lag(speech_series(heard, duration), speech_series(subs[lang0], duration), 30, hop=0.1)
        log(f'  зсув субтитрів відносно відео: {lag:+.2f} с (впевненість {peak:.1f})')
        if peak > 4 and abs(lag) > 0.25:
            for code in subs:
                if subs[code] is not heard:
                    subs[code] = [{**l, 'start': l['start'] - lag, 'end': l['end'] - lag} for l in subs[code]]

    windows = choose_windows(subs[lang0], duration, src)
    log('  обрано сцен:', len(windows), [(round(a, 1), round(b, 1)) for a, b in windows])

    # доріжка без голосів
    me_wav, me_lag = None, 0.0
    if src.get('me'):
        me_src = download(src['me'], wdir / ('me' + Path(urllib.parse.urlparse(src['me']).path).suffix))
        me_wav = wdir / 'me48.wav'
        if not me_wav.exists():
            run(['ffmpeg', '-y', '-v', 'error', '-i', me_src, '-ac', '2', '-ar', '48000', me_wav])
        a = envelope(load_mono(mix16, seconds=600))
        b = envelope(load_mono(me_wav, seconds=600))
        me_lag, peak = best_lag(a, b, 20)
        log(f'  зсув доріжки без голосів: {me_lag:+.2f} с (впевненість {peak:.1f})')
        if peak < 6:
            log('  збіг слабкий — вважаю зсув нульовим'); me_lag = 0.0

    return make_clips(sid, src, video, subs, heard, lang0, windows, me_wav, me_lag, wdir, args, voice16=mix16)


def make_clips(sid, src, video, subs, heard, lang0, windows, me_wav, me_lag, wdir, args, voice16=None):
    entries = []
    for n, (a, b) in enumerate(windows, 1):
        cid = f'{sid}-{n:02d}'
        dur = round(b - a, 2)
        langs = {}
        for code, ls in subs.items():
            if ls is heard and code != lang0:
                continue
            sel = lines_in(ls, a, b)
            if len(sel) >= max(1, src.get('min_lines', 3) - 1):
                langs[code] = {'lines': sel, 'mt': False}
        if lang0 not in langs:
            continue
        # хто говорить кожну репліку
        base = langs[lang0]['lines']
        if voice16 and not args.no_diarize:
            vsrc, voff = voice16, a
            if src.get('diarize_on_vocals', True) and not src.get('user'):
                try:   # голоси окремо від музики — відбитки чистіші
                    raw = wdir / f'{cid}_dmix.wav'
                    run(['ffmpeg', '-y', '-v', 'error', '-ss', f'{a:.3f}', '-t', f'{dur:.3f}', '-i', video, '-vn', '-ac', '2', '-ar', '44100', raw])
                    _, vo = demucs_split(raw, wdir, model='htdemucs')
                    if vo:
                        vsrc, voff = wdir / f'{cid}_v16.wav', 0.0
                        run(['ffmpeg', '-y', '-v', 'error', '-i', vo, '-ac', '1', '-ar', '16000', vsrc])
                except Exception as e:
                    log('  голоси для розпізнавання не виділено:', e)
            for l, spk in zip(base, diarize(base, vsrc, offset=voff)):
                l['speaker'] = spk
        else:
            for l in base:
                l['speaker'] = 0
        for code, v in langs.items():
            if code != lang0:
                spread_speakers(v['lines'], base)
        if not args.no_translate and lang0 in NLLB:
            base = langs[lang0]['lines']
            for tgt in REQUIRED_LANGS:
                if tgt in langs or tgt == lang0:
                    continue
                try:
                    tr = translate([l['text'] for l in base], lang0, tgt)
                    langs[tgt] = {'lines': [{'start': l['start'], 'end': l['end'], 'text': t, 'speaker': l['speaker']} for l, t in zip(base, tr)], 'mt': True}
                except Exception as e:
                    log('  переклад', tgt, 'не вдався:', e)
        # аудіо
        seg = wdir / f'{cid}_audio.wav'
        if me_wav:
            start = a + me_lag
            pad = max(0.0, -start)
            run(['ffmpeg', '-y', '-v', 'error', '-ss', f'{max(0.0, start):.3f}', '-t', f'{dur:.3f}', '-i', me_wav,
                 '-af', f'adelay={int(pad * 1000)}|{int(pad * 1000)},apad', '-t', f'{dur:.3f}', '-ac', '2', '-ar', '48000', seg])
        else:
            raw = wdir / f'{cid}_mix.wav'
            run(['ffmpeg', '-y', '-v', 'error', '-ss', f'{a:.3f}', '-t', f'{dur:.3f}', '-i', video, '-vn', '-ac', '2', '-ar', '44100', raw])
            seg = demucs_no_vocals(raw, wdir)
        # відео
        mp4 = OUT / f'{cid}.mp4'
        run(['ffmpeg', '-y', '-v', 'error', '-ss', f'{a:.3f}', '-t', f'{dur:.3f}', '-i', video, '-i', seg,
             '-map', '0:v:0', '-map', '1:a:0', '-vf', "scale='min(1280,iw)':-2,fps=24", '-c:v', 'libx264', '-preset', 'veryfast',
             '-crf', '24', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-shortest', mp4])
        first = langs[lang0]['lines'][0]
        jpg = OUT / f'{cid}.jpg'
        run(['ffmpeg', '-y', '-v', 'error', '-ss', f'{a + (first["start"] + first["end"]) / 2:.3f}', '-i', video, '-frames:v', '1',
             '-vf', "scale=640:-2", '-q:v', '4', jpg])
        entries.append({
            'id': cid, 'film': src['film'], 'genre': src.get('genre', 'film'), 'year': src.get('year'),
            'title': src.get('titles') or {k: f'{src["film"]} · {v} {n}' for k, v in SCENE.items()},
            'src': f'library/clips/{cid}.mp4', 'poster': f'library/clips/{cid}.jpg', 'duration': round(ffprobe_duration(mp4) or dur, 2),
            'credit': src.get('credit', ''), 'license': src.get('license'), 'sourceUrl': src.get('page'),
            'from': round(a, 2), 'voiceRemoval': 'official M&E track' if me_wav else 'Demucs',
            'langs': dict(sorted(langs.items())), 'sourceHash': src_hash(src), 'user': bool(src.get('user')), 'origLang': lang0,
            'speakers': len({l.get('speaker', 0) for l in base}), 'pipeline': 3
        })
        log(f'  ✓ {cid}: {dur} с, мови: {", ".join(sorted(langs))}')
    return entries


# ---------- Свої фрагменти (папка uploads/) ----------
def slug(name):
    t = re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')[:24]
    return t or 'clip'


def build_upload(path, args):
    """Один завантажений фрагмент: голоси геть (Demucs), субтитри (Whisper або свій .srt), переклад."""
    meta_p = path.with_suffix('.json')
    meta = json.loads(meta_p.read_text()) if meta_p.exists() else {}
    title = meta.get('title') or re.sub(r'[_\-]+', ' ', path.stem).strip()
    h = hashlib.sha1(path.read_bytes()[:4_000_000]).hexdigest()[:6]
    sid = f'up-{slug(path.stem)}-{h}'
    wdir = WORK / sid
    wdir.mkdir(parents=True, exist_ok=True)
    log(f'=== Свій фрагмент: {path.name} ({sid}) ===')
    video = wdir / ('video' + path.suffix.lower())
    shutil.copy(path, video)
    duration = ffprobe_duration(video)
    if duration > 20 * 60:
        raise RuntimeError('Фрагмент задовгий: максимум 20 хвилин')
    # спершу ділимо звук: голоси окремо, музика й звуки окремо
    full = wdir / 'full.wav'
    run(['ffmpeg', '-y', '-v', 'error', '-i', video, '-vn', '-ac', '2', '-ar', '44100', full])
    no_vocals, vocals = demucs_split(full, wdir)
    mix16 = wdir / 'voice16.wav'   # для розпізнавання мови й голосів — тільки голоси, без музики
    run(['ffmpeg', '-y', '-v', 'error', '-i', vocals or full, '-ac', '1', '-ar', '16000', mix16])

    subs, lang0, heard = {}, meta.get('lang'), None
    for srt in sorted(path.parent.glob(path.stem + '*.srt')):
        code = lang_of(srt.name.replace(path.stem, '')) or meta.get('lang')
        if code:
            subs[code] = parse_srt(decode_bytes(srt.read_bytes()))
            log(f'  свої субтитри {code}: {len(subs[code])} реплік')
    if not subs or (lang0 and lang0 not in subs):
        heard, detected = transcribe(mix16, lang0, with_lang=True, model=os.environ.get('WHISPER_UPLOAD_MODEL', 'large-v3'))
        lang0 = lang0 or detected
        subs.setdefault(lang0, heard)
    lang0 = lang0 or next(iter(subs))
    if lang0 not in subs:
        lang0 = next(iter(subs))
    if len(subs[lang0]) < 1:
        raise RuntimeError('У фрагменті не знайдено реплік')

    if duration <= 75:
        windows = [(0.0, duration)]
    else:
        windows = choose_windows(subs[lang0], duration, {'min_lines': 2, 'max_gap': 6, 'max_clips': 6})
        if not windows:
            windows = [(0.0, min(duration, 60.0))]
    src = {'id': sid, 'film': title, 'genre': meta.get('genre', 'film'), 'user': True, 'min_lines': 1,
           'credit': meta.get('credit') or f'Свій фрагмент: {title}',
           'titles': {k: title if len(windows) == 1 else f'{title} · {v} {{n}}' for k, v in SCENE.items()}}
    entries = make_clips(sid, src, video, subs, None, lang0, windows, no_vocals, 0.0, wdir, args, voice16=mix16)
    for e in entries:
        e['voiceRemoval'] = 'Demucs'
    for e in entries:  # підставляємо номер сцени в назву
        n = int(e['id'].rsplit('-', 1)[1])
        e['title'] = {k: v.replace('{n}', str(n)) for k, v in e['title'].items()}
    shutil.rmtree(wdir, ignore_errors=True)
    return entries


def process_uploads(args, manifest):
    if not UPLOADS.exists() and not (args.reprocess and ORIGINALS):
        return manifest
    UPLOADS.mkdir(parents=True, exist_ok=True)
    files = [p for p in sorted(UPLOADS.iterdir()) if p.suffix.lower() in VIDEO_EXT]
    if args.reprocess and ORIGINALS and ORIGINALS.exists():   # повторна обробка вже збережених оригіналів новою моделлю
        files += [p for p in sorted(ORIGINALS.iterdir()) if p.suffix.lower() in VIDEO_EXT]
    for p in files:
        try:
            entries = build_upload(p, args)
            manifest = [e for e in manifest if not e['id'].startswith(entries[0]['id'].rsplit('-', 1)[0] + '-')] + entries if entries else manifest
            for extra in [p, p.with_suffix('.json'), *p.parent.glob(p.stem + '*.srt'), p.with_suffix('.error.txt')]:
                if ORIGINALS and extra.exists() and extra.suffix != '.txt' and extra.parent != ORIGINALS:
                    ORIGINALS.mkdir(parents=True, exist_ok=True)
                    shutil.move(str(extra), ORIGINALS / extra.name)
                elif extra.parent != ORIGINALS:
                    extra.unlink(missing_ok=True)
            log(f'  ✓ {p.name}: {len(entries)} сцен додано, файл прибрано з uploads/')
        except Exception as e:
            log(f'!!! {p.name}: {e}')
            p.with_suffix('.error.txt').write_text(f'Не вдалося обробити {p.name}: {e}\n')
        MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=1))
    return manifest


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--force', action='store_true')
    ap.add_argument('--only')
    ap.add_argument('--no-translate', action='store_true')
    ap.add_argument('--no-whisper', action='store_true')
    ap.add_argument('--sources', default=str(SOURCES))
    ap.add_argument('--skip-films', action='store_true')
    ap.add_argument('--no-diarize', action='store_true')
    ap.add_argument('--reprocess', action='store_true', help='заново обробити збережені оригінали своїх фрагментів')
    args = ap.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    sources = json.loads(Path(args.sources).read_text())
    manifest = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else []
    by_src = {}
    for e in manifest:
        by_src.setdefault(e['id'].rsplit('-', 1)[0], []).append(e)

    result, failed = [e for e in manifest if e.get('user')], []
    for src in ([] if args.skip_films else sources):
        if src.get('disabled'):
            continue
        sid = src['id']
        old = by_src.get(sid, [])
        fresh = old and all(e.get('sourceHash') == src_hash(src) and (OUT / Path(e['src']).name).exists() for e in old)
        if (args.only and args.only != sid) or (fresh and not args.force):
            result += old
            if not args.only or args.only == sid:
                log(f'— {sid}: без змін, пропускаю')
            continue
        for e in old:  # прибираємо старі файли цього фільму
            for k in ('src', 'poster'):
                (SITE / e[k]).unlink(missing_ok=True)
        try:
            result += build_source(src, args)
        except Exception as e:
            log(f'!!! {sid}: {e}')
            failed.append(sid)
            result += [x for x in old if (SITE / x['src']).exists()]
        MANIFEST.write_text(json.dumps(result, ensure_ascii=False, indent=1))
        shutil.rmtree(WORK / sid, ignore_errors=True)

    if args.skip_films:
        result += [e for e in manifest if not e.get('user')]
    result = process_uploads(args, result)
    MANIFEST.write_text(json.dumps(result, ensure_ascii=False, indent=1))
    log(f'Готово: {len(result)} сцен у бібліотеці.' + (f' Не вдалося: {", ".join(failed)}' if failed else ''))
    if failed and not result:
        sys.exit(1)


if __name__ == '__main__':
    main()
