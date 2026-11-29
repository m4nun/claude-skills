# OCR-score every generated line; regenerate lines that don't read back correctly; keep the best candidate.
import json, sys, time
import hwocr
from hwgen import generate, clean
H = json.load(open(sys.argv[1])); jobs = {j['id']: j for j in json.load(open(sys.argv[2]))}; OUT = sys.argv[3]
def score(rec, text):
    s, h = hwocr.select_points(rec)
    if not s: return 1.0, ''
    r = hwocr.ocr([hwocr.render(s, h)])[0]
    return hwocr.cer(r, text), r
ids = list(H.keys()); t0 = time.time()
# pass 1: score existing (batched)
for b in range(0, len(ids), 8):
    chunk = ids[b:b + 8]; ims = []
    for i in chunk:
        s, h = hwocr.select_points(H[i]['points']); ims.append(hwocr.render(s, h))
    R = hwocr.ocr(ims)
    for i, r in zip(chunk, R): H[i]['cer'] = hwocr.cer(r, H[i]['text']); H[i]['ocr'] = r
print('scored', len(ids), 'in %.0fs; bad:' % (time.time() - t0), sum(H[i]['cer'] > 0.03 for i in ids), flush=True)
json.dump(H, open(OUT, 'w'))
# pass 2: regenerate bad lines
for i in ids:
    if H[i]['cer'] <= 0.03: continue
    j = jobs[i]; best = (H[i]['cer'], H[i])
    for k in range(8):
        pts, cov, back, eos = generate(clean(j['text']), j['style'], j['seed'] + 9000 + 37 * k, 10.0, ['and ', 'so ', 'the ', 'we '][k % 4])
        if cov < 0.9 or not eos: continue
        rec = {'points': pts, 'cov': cov, 'back': back, 'eos': bool(eos), 'text': clean(j['text'])}
        c, r = score(pts, rec['text']); rec['cer'] = c; rec['ocr'] = r
        if c < best[0]: best = (c, rec)
        if c <= 0.03: break
    H[i] = best[1]
    print(i, 'cer %.2f' % best[0], '|', best[1].get('ocr', ''), flush=True)
    json.dump(H, open(OUT, 'w'))
print('DONE', flush=True)
