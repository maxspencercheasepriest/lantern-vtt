import sys, json, os, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd

SHEETS = {
 'cyber2': dict(file='12120321-Cyberpunk_Top-Down_Character_Asset_Sheet-2.png',
   bands=[(0,130,'jacket',10),(130,262,'jacket',10),(262,372,'head',20),(372,474,'hat',20),(474,612,'arm',20),(612,764,'hold'),(764,884,'hold'),(884,1024,'base',13)]),
 'cyber1': dict(file='594817ae-Cyberpunk_VTT_Modular_Token_Sprite_Sheet-1.png',
   bands=[(0,145,'jacket',10),(145,298,'jacket',10),(298,410,'head',15),(410,516,'head',15),(516,618,'hat',14),(618,742,'arm',20),(742,895,'hold'),(895,1024,'base',16)],
   hats_from=(2, 870)),
 'scifi3': dict(file='2cc49af6-Sci-Fi_RPG_Token_Partsheet-3.png',
   bands=[(0,138,'jacket',10),(138,278,'jacket',10),(278,382,'head',14),(382,490,'head',14),(490,595,'hat',16),(595,715,'arm',20),(715,872,'hold1'),(872,1024,'base',12)]),
}

def comps(alpha, thr=200):
    m = alpha >= thr
    m = nd.binary_opening(m, iterations=1)
    lab, n = nd.label(m)
    out = []
    for i, s in enumerate(nd.find_objects(lab), 1):
        area = int((lab[s] == i).sum())
        out.append(dict(ids=[i], y0=s[0].start, x0=s[1].start, y1=s[0].stop, x1=s[1].stop, area=area))
    return lab, out

def bdist(a, b):
    dx = max(0, max(a['x0'], b['x0']) - min(a['x1'], b['x1']))
    dy = max(0, max(a['y0'], b['y0']) - min(a['y1'], b['y1']))
    return max(dx, dy)

def merge(a, b):
    return dict(ids=a['ids']+b['ids'], y0=min(a['y0'],b['y0']), x0=min(a['x0'],b['x0']), y1=max(a['y1'],b['y1']), x1=max(a['x1'],b['x1']), area=a['area']+b['area'])

def cut(key, cfg, src, out):
    im = np.array(Image.open(os.path.join(src, cfg['file'])).convert('RGBA'))
    alpha = im[...,3]
    lab, cs = comps(alpha)
    parts = []
    for bi, band in enumerate(cfg['bands']):
        y0, y1, kind = band[:3]; want = band[3] if len(band) > 3 else 0
        row = [c for c in cs if y0 <= (c['y0']+c['y1'])/2 < y1]
        big = [c for c in row if c['area'] >= 1500]
        for c in row:
            if c['area'] >= 1500: continue
            if not big: continue
            j = min(range(len(big)), key=lambda k: bdist(c, big[k]))
            if bdist(c, big[j]) <= 40: big[j] = merge(big[j], c)
        big.sort(key=lambda c: c['x0'])
        if want and len(big) < want:
            typical = sum(c['x1']-c['x0'] for c in big) / want
            nb = []
            for c in big:
                w = c['x1'] - c['x0']; k = round(w / typical)
                if k < 2: nb.append(c); continue
                own = np.isin(lab[c['y0']:c['y1'], c['x0']:c['x1']], c['ids'])
                col = own.sum(axis=0)
                cuts = [0]
                for j in range(1, k):
                    mid = int(j * w / k); r = int(typical * 0.3)
                    a, b = max(1, mid - r), min(w - 1, mid + r)
                    cuts.append(a + int(np.argmin(col[a:b])))
                cuts.append(w)
                for j in range(k):
                    nc = dict(c); nc['clip'] = (c['x0'] + cuts[j], c['x0'] + cuts[j+1])
                    sub = own[:, cuts[j]:cuts[j+1]]
                    ys = np.where(sub.any(axis=1))[0]; xs = np.where(sub.any(axis=0))[0]
                    nc['y0'] = c['y0'] + int(ys[0]); nc['y1'] = c['y0'] + int(ys[-1]) + 1
                    nc['x0'] = c['x0'] + cuts[j] + int(xs[0]); nc['x1'] = c['x0'] + cuts[j] + int(xs[-1]) + 1
                    nb.append(nc)
            big = nb
        for c in big:
            c['band'] = bi; c['kind'] = kind
            if 'hats_from' in cfg and cfg['hats_from'][0] == bi and c['x0'] >= cfg['hats_from'][1]:
                c['kind'] = 'hat'
        parts += big
    return im, lab, parts

def save_part(im, lab, c, path, pad=6):
    y0, x0, y1, x1 = max(0,c['y0']-pad), max(0,c['x0']-pad), min(im.shape[0],c['y1']+pad), min(im.shape[1],c['x1']+pad)
    sub = im[y0:y1, x0:x1].copy()
    own = np.isin(lab[y0:y1, x0:x1], c['ids'])
    if 'clip' in c:
        xs = np.arange(x0, x1)[None, :]
        own &= (xs >= c['clip'][0]) & (xs < c['clip'][1])
    own = nd.binary_dilation(own, iterations=pad)
    # pixels nearer another component are not ours
    sub[...,3] = np.where(own, sub[...,3], 0)
    Image.fromarray(sub).save(path)
    return [int(x0), int(y0), int(x1-x0), int(y1-y0)]

if __name__ == '__main__':
    src, out = sys.argv[1], sys.argv[2]
    for key, cfg in SHEETS.items():
        im, lab, parts = cut(key, cfg, src, out)
        dbg = Image.fromarray(im).copy(); bg = Image.new('RGBA', dbg.size, (40,40,40,255)); bg.alpha_composite(dbg)
        d = ImageDraw.Draw(bg)
        for k, c in enumerate(parts):
            d.rectangle([c['x0'], c['y0'], c['x1'], c['y1']], outline=(255,0,0,255), width=2)
            d.text((c['x0']+2, c['y0']+2), c['kind'][0]+str(k), fill=(255,255,0,255))
        bg.convert('RGB').save(f'{out}/dbg_{key}.jpg')
        from collections import Counter
        print(key, len(parts), Counter(c['kind'] for c in parts))
        json.dump([{k:(v if k!='ids' else v) for k,v in c.items()} for c in parts], open(f'{out}/parts_{key}.json','w'))
