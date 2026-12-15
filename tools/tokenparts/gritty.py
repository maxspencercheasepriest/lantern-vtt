import sys, numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
TOL = 9
PANELS = [('head',10,112,333,318,15),('hair',347,112,688,318,12),('hat',702,112,1037,318,12),('torso',1052,112,1528,318,12),
          ('arm',10,368,343,608,12),('holdr',357,368,855,608,15),('holdl',868,368,1188,608,9),('both',1201,368,1528,608,6),
          ('jacket',10,655,600,820,12),('base',1024,655,1528,820,12)]
def masks(path):
    im = np.array(Image.open(path).convert('RGB')).astype(float)
    res = []
    for kind, x0, y0, x1, y1, n in PANELS:
        x0+=6; y0+=4; x1-=6; y1-=6
        sub = im[y0:y1, x0:x1]
        lum = sub.mean(axis=2)
        bg = np.median(lum)
        # local contrast
        sm = nd.gaussian_filter(lum, 1.5)
        sd = nd.generic_filter(lum, np.std, size=5)
        b = (sm < bg + TOL) & (sd < 7)
        bl, bk = nd.label(b)
        edge = set(np.unique(np.concatenate([bl[0], bl[-1], bl[:, 0], bl[:, -1]]))) - {0}
        sizes_b = nd.sum(b, bl, range(1, bk + 1))
        keep = [i + 1 for i, s in enumerate(sizes_b) if (i + 1) in edge or s > 3000]
        m = ~np.isin(bl, keep)
        m = nd.binary_opening(m, iterations=2)
        m = nd.binary_closing(m, iterations=2)
        m = nd.binary_fill_holes(m)
        m = nd.binary_opening(m, iterations=2)
        lab, k = nd.label(m)
        sizes = nd.sum(m, lab, range(1, k+1))
        res.append((kind, x0, y0, sub, lab, sizes, n))
    return im, res
if __name__ == '__main__':
    im, res = masks(sys.argv[1])
    out = Image.fromarray(im.astype(np.uint8)); d = ImageDraw.Draw(out)
    for kind, x0, y0, sub, lab, sizes, n in res:
        big = [i+1 for i,s in enumerate(sizes) if s > 600]
        print(kind, 'want', n, 'got', len(big), sorted(int(sizes[i-1]) for i in big)[:4])
        edge = (lab>0) & ~nd.binary_erosion(lab>0)
        ys, xs = np.where(edge)
        for y, x in zip(ys, xs): out.putpixel((int(x+x0), int(y+y0)), (255,0,0))
    out.save(sys.argv[2])
