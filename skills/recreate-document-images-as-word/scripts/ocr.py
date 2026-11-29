# OCR scoring of generated handwriting lines with TrOCR (handwritten).
import numpy as np, torch
from PIL import Image, ImageDraw
from transformers import TrOCRProcessor, VisionEncoderDecoderModel
_p = _m = None
def load():
    global _p, _m
    if _m is None:
        _p = TrOCRProcessor.from_pretrained('microsoft/trocr-base-handwritten')
        _m = VisionEncoderDecoderModel.from_pretrained('microsoft/trocr-base-handwritten').eval()

def select_points(rec):
    P, lead, last = rec['pts'], rec['lead'], rec['last']
    strokes, cur = [], []
    for p in P:
        cur.append(p)
        if p[0] > 0.5: strokes.append(cur); cur = []
    if cur: strokes.append(cur)
    ys = sorted(-p[2] for p in P); h = (ys[int(len(ys) * .9)] - ys[int(len(ys) * .1)]) or 1
    words, w = [], None
    for s in strokes:
        x0 = min(p[1] for p in s); x1 = max(p[1] for p in s)
        if w is None or x0 > w['x1'] + 0.38 * h: w = {'s': [], 'x1': x1}; words.append(w)
        w['s'].append(s); w['x1'] = max(w['x1'], x1)
    keep = []
    for w in words:
        a = [p[3] for s in w['s'] for p in s]
        pre = sum(v < lead for v in a) / len(a); post = sum(v > last for v in a) / len(a)
        if pre <= .5 and post <= .5: keep += w['s']
    return keep, h

def render(strokes, h, height=96):
    if not strokes: return Image.new('RGB', (64, height), 'white')
    xs = [p[1] for s in strokes for p in s]; ys = [-p[2] for s in strokes for p in s]
    k = (height * 0.45) / h; x0, y0 = min(xs), min(ys)
    W = int((max(xs) - x0) * k) + 40; H = int((max(ys) - y0) * k) + 40
    im = Image.new('RGB', (max(W, 64), max(H, 32)), 'white'); d = ImageDraw.Draw(im)
    for s in strokes:
        pts = [((p[1] - x0) * k + 20, (-p[2] - y0) * k + 20) for p in s]
        if len(pts) > 1: d.line(pts, fill='black', width=3, joint='curve')
        else: d.ellipse([pts[0][0] - 1.5, pts[0][1] - 1.5, pts[0][0] + 1.5, pts[0][1] + 1.5], fill='black')
    return im

def ocr(images):
    load()
    with torch.no_grad():
        pv = _p(images=images, return_tensors='pt').pixel_values
        ids = _m.generate(pv, max_new_tokens=64)
    return _p.batch_decode(ids, skip_special_tokens=True)

def cer(a, b):
    a = ''.join(a.lower().split()); b = ''.join(b.lower().split())
    a = ''.join(c for c in a if c.isalnum()); b = ''.join(c for c in b if c.isalnum())
    if not b: return 1.0
    D = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        prev, D[0] = D[0], i
        for j, cb in enumerate(b, 1):
            cur = min(D[j] + 1, D[j - 1] + 1, prev + (ca != cb)); prev, D[j] = D[j], cur
    return D[len(b)] / len(b)
