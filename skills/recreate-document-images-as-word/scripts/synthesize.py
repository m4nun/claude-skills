# Batch handwriting generation with the repo's Graves synthesis model, primed with one style for a consistent writer.
# usage: python hwgen.py jobs.json out.json
import sys, json, time, torch, numpy as np
from utils.dataset import HandwritingDataset
from utils.constants import Global
from utils.data_utils import data_denormalization, data_normalization
from models.models import HandWritingSynthesisNet

MODEL = "results/synthesis/best_model_synthesis_4.pt"
dev = torch.device("cpu")
ds = HandwritingDataset("./data/", split="train", text_req=True)
c2i = ds.char_to_id
model = HandWritingSynthesisNet(window_size=len(c2i))
model.load_state_dict(torch.load(MODEL, map_location=dev)); model.eval()
strokes = np.load("./data/strokes.npy", allow_pickle=True, encoding="bytes")
with open("./data/sentences.txt") as f: sentences = f.read().splitlines()

def clean(t):
    rep = {"’": "'", "‘": "'"}
    out = ""
    for ch in t:
        ch = rep.get(ch, ch)
        out += "".join(c for c in ch if c in c2i)
    return out

PRE = "and "
PRE_LEN = len(PRE)
def generate(text, style_idx, seed, bias, pre=None):
    global PRE, PRE_LEN
    PRE = pre or "and "; PRE_LEN = len(PRE)
    torch.manual_seed(seed); np.random.seed(seed)
    real_text = clean(sentences[style_idx])
    style = strokes[style_idx].astype(np.float32)
    _, _, style_n = data_normalization(style.copy())
    prime_seq = torch.from_numpy(style_n).unsqueeze(0)
    pt = torch.tensor([[c2i[c] for c in real_text]], dtype=torch.float32)
    pm = torch.ones(pt.shape)
    seq = np.array(list(PRE + text + "  "))
    tx = torch.tensor([[c2i[c] for c in seq]], dtype=torch.float32)
    tm = torch.ones(tx.shape)
    hidden, wv, kappa = model.init_hidden(1, dev)
    model._phi = []
    g = model.generate(prime_seq, tx, tm, pt, pm, hidden, wv, kappa, bias, True, prime=True)
    phi = torch.cat([p for p in model._phi if p.shape[-1] == len(seq)], dim=1).cpu().numpy()[0]  # time x chars
    g = data_denormalization(Global.train_mean, Global.train_std, g)[0]
    am = phi.argmax(axis=1)
    n = min(len(am), len(g)); am = am[:n]; g = g[:n]
    lead = PRE_LEN; last = lead + len(text) - 1
    absx = np.cumsum(g[:, 1]); absy = np.cumsum(g[:, 2])
    pts = [[float(g[i, 0]), float(absx[i]), float(absy[i]), int(am[i])] for i in range(n)]
    sub = am[(am >= lead) & (am <= last + 1)]
    covered = len(set(x for x in am.tolist() if lead <= x <= last)) / max(1, len(text))
    back = int(np.sum(np.diff(sub) < -1))
    meta = (lead, last)
    return {'pts': pts, 'lead': lead, 'last': last}, covered, back, model.EOS

if __name__ == "__main__":
    jobs = json.load(open(sys.argv[1]))
    out = {}
    for j in jobs:
        t0 = time.time(); best = None
        for k in range(j.get("tries", 3)):
            g, cov, back, eos = generate(clean(j["text"]), j["style"], j.get("seed", 1) + 101 * k, j.get("bias", 6.0), ["and ", "so ", "the ", "we "][k % 4])
            score = cov - 0.2 * back + (0.3 if eos else 0)
            if best is None or score > best[0]: best = (score, g, cov, back, eos)
            if cov > 0.9 and back <= 1 and eos: break
        s, g, cov, back, eos = best
        out[j["id"]] = {"points": g, "cov": cov, "back": back, "eos": bool(eos), "text": clean(j["text"])}
        print(j["id"], "cov %.2f back %d eos %s  %.1fs" % (cov, back, eos, time.time() - t0), flush=True)
    json.dump(out, open(sys.argv[2], "w"))
