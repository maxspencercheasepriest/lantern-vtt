# Cuts the four token part sheets into single parts. Usage: cutall.py <uploads dir> <out dir>
import sys, os, json, numpy as np
from PIL import Image
from scipy import ndimage as nd
sys.path.insert(0, os.path.dirname(__file__))
import cut as C
import gritty as G

def circle(sub):
    h, w = sub.shape[:2]; r = h / 2 - 1
    cx = w / 2
    # the base sits where its alpha is: centre on the opaque columns
    cols = np.nonzero((sub[..., 3] > 128).sum(axis=0) > h * 0.5)[0]
    if len(cols): cx = (cols[0] + cols[-1] + 1) / 2
    x0 = int(round(cx - h / 2)); out = np.zeros((h, h, 4), np.uint8)
    a, b = max(0, x0), min(w, x0 + h)
    out[:, a - x0:b - x0] = sub[:, a:b]
    yy, xx = np.mgrid[0:h, 0:h]
    d = np.sqrt((yy - h / 2 + 0.5) ** 2 + (xx - h / 2 + 0.5) ** 2)
    edge = np.clip(r - d + 0.5, 0, 1)
    out[..., 3] = (out[..., 3] * edge).astype(np.uint8)
    return out

def side_of(own):
    h = own.shape[0]; ys, xs = np.nonzero(own)
    top = xs[ys < h * 0.3]; bot = xs[ys > h * 0.7]
    if len(top) == 0 or len(bot) == 0: return 'left'
    return 'left' if top.mean() < bot.mean() else 'right'

def is_pair(own):
    h, w = own.shape
    top = own[: int(h * 0.35)]
    lab, k = nd.label(top)
    if k < 2: return False
    sizes = sorted(nd.sum(top, lab, range(1, k + 1)), reverse=True)
    if sizes[1] < 0.5 * sizes[0]: return False
    # the two blobs must sit apart
    objs = nd.find_objects(lab)
    idx = np.argsort(nd.sum(top, lab, range(1, k + 1)))[::-1][:2]
    a, b = objs[idx[0]], objs[idx[1]]
    gap = max(a[1].start, b[1].start) - min(a[1].stop, b[1].stop)
    return gap > 8 and w > 100

def classify(kind, own):
    if kind in ('arm',): return 'arm', side_of(own)
    if kind in ('hold', 'hold1'):
        if is_pair(own): return 'arms', None
        return 'arm', side_of(own)
    return kind, None

def main(src, out):
    os.makedirs(out, exist_ok=True)
    parts = []
    for key, cfg in C.SHEETS.items():
        im, lab, cs = C.cut(key, cfg, src, out)
        counts = {}
        for c in cs:
            pad = 6
            y0, x0 = max(0, c['y0'] - pad), max(0, c['x0'] - pad)
            y1, x1 = min(im.shape[0], c['y1'] + pad), min(im.shape[1], c['x1'] + pad)
            own = np.isin(lab[y0:y1, x0:x1], c['ids'])
            if 'clip' in c:
                xs = np.arange(x0, x1)[None, :]
                own &= (xs >= c['clip'][0]) & (xs < c['clip'][1])
            kind, side = classify(c['kind'], own)
            hold = c['kind'].startswith('hold')
            n = counts[kind] = counts.get(kind, 0) + 1
            pid = f'{key}-{kind}-{n:02d}'
            mask = nd.binary_dilation(own, iterations=pad)
            sub = im[y0:y1, x0:x1].copy()
            sub[..., 3] = np.where(mask, sub[..., 3], 0)
            # trim to what is left
            ys, xs = np.nonzero(sub[..., 3] > 8)
            sub = sub[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
            box = [int(x0 + xs.min()), int(y0 + ys.min()), int(sub.shape[1]), int(sub.shape[0])]
            if kind == 'base': sub = circle(sub)
            Image.fromarray(sub).save(f'{out}/{pid}.png')
            parts.append(dict(id=pid, sheet=key, kind=kind, side=side, holding=hold, box=box, row=c['band']))
    # the gritty sheet: opaque, so the mask comes from contrast with the panel
    im, res = G.masks(os.path.join(src, '6aa7c469-Gritty_Top-Down_VTT_Token_Asset_Pack.png'))
    rgb = im.astype(np.uint8)
    counts = {}
    grids = dict(head=(3,5), hair=(3,4), hat=(3,4), torso=(3,4), arm=(3,4), holdr=(3,5), holdl=(3,3), both=(3,2), jacket=(2,6), base=(2,6))
    for pk, px0, py0, sub, lab, sizes, n in res:
        if pk == 'both': continue
        m = lab > 0
        for i, s in enumerate(sizes):
            if s <= 300: m[lab == i + 1] = False
        ys, xs = np.nonzero(m)
        gy, gx = grids[pk]
        bx0, bx1, by0, by1 = xs.min(), xs.max(), ys.min(), ys.max()
        cw, ch = (bx1 - bx0) / gx, (by1 - by0) / gy
        # each pixel goes to the cell it lies in (by its component's own centre when the component fits a cell)
        cell = np.full(m.shape, -1)
        lab2, k = nd.label(m)
        if pk in ('holdr', 'holdl'):
            objs = nd.find_objects(lab2); areas = nd.sum(m, lab2, range(1, k + 1))
            bigs = [j for j in range(1, k + 1) if areas[j - 1] >= 1500]
            for j in range(1, k + 1):
                if j in bigs: cell[lab2 == j] = j; continue
                cy, cx = nd.center_of_mass(lab2 == j)
                def dist(b):
                    sl = objs[b - 1]
                    return max(0, sl[0].start - cy, cy - sl[0].stop) + max(0, sl[1].start - cx, cx - sl[1].stop)
                nb = min(bigs, key=dist)
                if dist(nb) < 30: cell[lab2 == j] = nb
            gy, gx = 1, k + 1
        for j, sl in enumerate(nd.find_objects(lab2) if pk not in ('holdr', 'holdl') else [], 1):
            comp = lab2 == j
            h = sl[0].stop - sl[0].start; w = sl[1].stop - sl[1].start
            if h < ch * 1.25 and w < cw * 1.25:
                cy, cx = nd.center_of_mass(comp)
                cell[comp] = min(gy - 1, int((cy - by0) / ch)) * gx + min(gx - 1, int((cx - bx0) / cw))
            else:
                yy, xx = np.nonzero(comp)
                cell[yy, xx] = np.minimum(gy - 1, ((yy - by0) / ch).astype(int)) * gx + np.minimum(gx - 1, ((xx - bx0) / cw).astype(int))
        for ci in range(gy * gx):
            own = cell == ci
            if own.sum() < 500: continue
            ys, xs = np.nonzero(own)
            y0, y1, x0, x1 = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
            o = own[y0:y1, x0:x1]
            alpha = nd.gaussian_filter(nd.binary_erosion(o, iterations=1).astype(float), 0.8)
            pix = rgb[py0 + y0: py0 + y1, px0 + x0: px0 + x1]
            sub2 = np.dstack([pix, (alpha * 255).clip(0, 255).astype(np.uint8)])
            kind = {'torso': 'jacket', 'hair': 'head', 'holdr': 'arm', 'holdl': 'arm', 'both': 'arms'}.get(pk, pk)
            side = {'holdr': 'left', 'holdl': 'right'}.get(pk) or (side_of(o) if kind == 'arm' else None)
            nn = counts[kind] = counts.get(kind, 0) + 1
            pid = f'gritty-{kind}-{nn:02d}'
            if kind == 'base': sub2 = circle(sub2)
            Image.fromarray(sub2).save(f'{out}/{pid}.png')
            parts.append(dict(id=pid, sheet='gritty', kind=kind, side=side, holding=pk in ('holdr', 'holdl', 'both'), box=[int(px0 + x0), int(py0 + y0), int(x1 - x0), int(y1 - y0)], row=pk))
    json.dump(parts, open(f'{out}/parts.json', 'w'), indent=0)
    from collections import Counter
    print(len(parts), Counter((p['sheet'], p['kind']) for p in parts))

main(sys.argv[1], sys.argv[2])
