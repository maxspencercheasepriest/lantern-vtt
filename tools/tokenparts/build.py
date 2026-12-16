# Turns the cut parts into Lantern's token part library: one WebP per part and manifest.json.
# Usage: build.py <cut dir> <out dir (public/tokenparts)>
import sys, os, json, re, colorsys, numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from names import N

SHEETS = {
  'gritty': {'name': 'Gritty top-down pack', 'look': 'period', 'file': 'Gritty Top-Down VTT Token Asset Pack.png'},
  'cyber1': {'name': 'Cyberpunk modular sprites', 'look': 'future', 'file': 'Cyberpunk VTT Modular Token Sprite Sheet-1.png'},
  'cyber2': {'name': 'Cyberpunk character parts', 'look': 'future', 'file': 'Cyberpunk Top-Down Character Asset Sheet-2.png'},
  'scifi3': {'name': 'Sci-fi part sheet', 'look': 'future', 'file': 'Sci-Fi RPG Token Partsheet-3.png'},
}
# front-view parts (a face, visor or mask showing): left out of the maker, which is strictly top-down
FRONT = ['cyber1-hat-01', 'cyber1-hat-02', 'cyber1-hat-03', 'cyber1-hat-04', 'cyber1-hat-05', 'cyber1-hat-11', 'cyber1-hat-13', 'cyber1-hat-15', 'cyber2-hat-01', 'cyber2-hat-02', 'cyber2-hat-03', 'cyber2-hat-04', 'cyber2-hat-05', 'cyber2-hat-06', 'cyber2-hat-07', 'cyber2-hat-08', 'cyber2-hat-09', 'cyber2-hat-10', 'cyber2-hat-11', 'cyber2-hat-12', 'cyber2-hat-13', 'cyber2-hat-14', 'cyber2-hat-15', 'cyber2-hat-16', 'cyber2-hat-17', 'cyber2-hat-18', 'cyber2-hat-19', 'scifi3-hat-01', 'scifi3-hat-02', 'scifi3-hat-03', 'scifi3-hat-04', 'scifi3-hat-05', 'scifi3-hat-06', 'scifi3-hat-08', 'scifi3-hat-09', 'scifi3-hat-13', 'scifi3-hat-14', 'scifi3-hat-16']
DROP = {'cyber2-arm-24', 'gritty-arm-35'}
# single arms the cutter took for pairs (one arm with a long gun)
AS_ARM = {'scifi3-arms-01': ('left', 'Rifle'), 'scifi3-arms-02': ('left', 'Assault rifle')}
HOLD = {
  'cyber2-arm': {21: 'Pistol', 23: 'Neon katana', 26: 'Neon blade', 28: 'Grenade', 29: 'Cyber fist', 30: 'Cyber fist'},
  'cyber1-arm': {21: 'Pistol', 23: 'Combat knife', 25: 'Shotgun', 27: 'Knife', 29: 'Flashlight', 30: 'Flare', 31: 'Heavy pistol'},
  'scifi3-arm': {19: 'Pistol', 20: 'Pistol', 21: 'Pistol', 22: 'Pistol', 23: 'Pistol', 24: 'Flare pistol', 25: 'Scanner', 26: 'Lamp',
                 27: 'Radio', 28: 'Medical case', 29: 'Canister', 30: 'Chemical canister', 31: 'Rope', 32: 'Flashlight'},
  'gritty-arm': {13: 'Revolver', 14: 'Revolver', 15: 'Lantern', 16: 'Rifle', 17: 'Revolver', 18: 'Knife', 19: 'Lantern', 20: 'Flintlock pistol',
                 21: 'Torch', 22: 'Knife', 23: 'Flask', 24: 'Book', 25: 'Knife', 26: 'Magnifying glass', 27: 'Case', 28: 'Cudgel',
                 29: 'Lantern', 30: 'Pocket watch', 31: 'Strongbox', 32: 'Spyglass', 33: 'Map', 34: 'Bottle', 36: 'Parcel', 37: 'Cudgel'},
}
PAIRS = {
  'cyber2': ['SMG', 'SMG', 'Heavy rifle', 'Shotgun', 'Pistol, both hands', 'Cyber arms, katana', 'Tablet', 'Handheld console', 'Cyber arms, canister',
             'Drone orb', 'Datapad', 'Handheld console', 'Pistol, held low', 'Medkit', 'Laptop'],
  'cyber1': ['Assault rifle', 'Heavy rifle', 'Tablet', 'Medkit'],
}
# words in a part's name → tags the NPC generator looks for
TAGS = [
  (r'armou?r|plate armour|vest', 'armour'), (r'tactical|webbing|field|army|combat|camo|olive|hazard armour|bomber', 'military'),
  (r'leather|biker|duster', 'leather'), (r'coat|greatcoat|frock|duster', 'coat'), (r'cloak|cape|poncho|shawl|ragged|net', 'cloak'),
  (r'ragged|net shawl|patched', 'ragged'), (r'hood', 'hood'), (r'fur', 'fur'), (r'lab coat', 'lab'), (r'space|suit|flight', 'spacer'),
  (r'hi-vis|work|utility|hazard|orange flight', 'work'), (r'neon|lights|tech|cyber|pink|cyan', 'neon'), (r'officer|navy|gold', 'officer'),
  (r'denim|street|puffer|jacket', 'street'), (r'scarf|bandana', 'scarf'), (r'red marks|medic', 'medic'),
  (r'visor|skull|stripe helmet|helmet, pink', 'visor'), (r'helmet', 'helmet'), (r'space helmet|flight helmet', 'spacehelmet'),
  (r'gas mask', 'mask'), (r'cap\b|beanie', 'cap'), (r'flat cap|fedora|top hat|bowler|straw|round hat', 'hat'), (r'goggles|aviator', 'goggles'),
  (r'headphones|headset', 'headset'), (r'top hat|bowler|fedora', 'smart'),
  (r'pistol|revolver|flintlock', 'pistol'), (r'rifle|smg|shotgun', 'longgun'), (r'knife|katana|blade|cudgel|hammer', 'melee'),
  (r'katana|neon blade|cyber', 'cyber'), (r'tablet|console|datapad|laptop|scanner|radio|drone', 'tech'), (r'medkit|medical', 'medkit'),
  (r'lantern|lamp|torch|flashlight|flare', 'light'), (r'book|map|magnifying|spyglass|pocket watch', 'scholar'),
  (r'case|strongbox|parcel|canister|rope|bottle|flask', 'goods'), (r'grenade', 'grenade'),
  (r'plate|grate|deck|tread|riveted|panels|perforated|slatted|cross', 'deck'), (r'rust', 'rust'), (r'neon|graffiti|oil|road|wet', 'street'),
  (r'hazard', 'hazard'), (r'concrete|tiles|stone|cobbles|flagstones|slabs|chequer', 'stone'), (r'sand|rock|desert', 'desert'),
  (r'snow|ice', 'snow'), (r'grass|moss', 'wild'), (r'wood|plank|barrel', 'wood'), (r'lava|blood', 'grim'),
]
PALETTE = {'black': (30, 30, 32), 'grey': (110, 110, 112), 'white': (215, 215, 210), 'red': (150, 40, 35), 'orange': (200, 110, 30),
           'yellow': (200, 170, 40), 'olive': (95, 95, 55), 'green': (60, 110, 60), 'blue': (55, 80, 130), 'purple': (100, 60, 120),
           'brown': (110, 75, 50), 'tan': (170, 145, 110)}

def colour(im, top=1.0):
    a = np.array(im).astype(float); h = a.shape[0]
    a = a[: max(1, int(h * top))]
    m = a[..., 3] > 200
    if m.sum() < 10: m = a[..., 3] > 50
    c = a[..., :3][m].mean(axis=0)
    return '#%02x%02x%02x' % tuple(int(x) for x in c), c

def colour_word(c):
    return min(PALETTE, key=lambda k: sum((a - b) ** 2 for a, b in zip(PALETTE[k], c)))

def hole(im):
    a = np.array(im).astype(float); h, w = a.shape[:2]
    lum = a[..., :3].mean(axis=2); dark = (lum < 30) & (a[..., 3] > 200)
    dark[int(h * 0.7):] = False
    ys, xs = np.nonzero(dark)
    return [round(xs.mean() / w, 3), round(ys.mean() / h, 3)]

def main(cut, out):
    parts = json.load(open(f'{cut}/parts.json'))
    os.makedirs(out, exist_ok=True)
    med = {}
    for p in parts:
        g = 'body' if p['kind'] in ('jacket',) else 'head' if p['kind'] in ('head',) else None
        if g: med.setdefault((p['sheet'], g), []).append(p['box'][2])
    med = {k: float(np.median(v)) for k, v in med.items()}
    res = []; extra = {}
    for p in parts:
        pid, sheet, kind = p['id'], p['sheet'], p['kind']
        if pid in DROP: continue
        im = Image.open(f'{cut}/{pid}.png').convert('RGBA')
        side = p.get('side')
        name = N.get(pid)
        if pid in AS_ARM:
            side, name = AS_ARM[pid]; kind = 'arm'
            extra[sheet] = extra.get(sheet, 32) + 1
            newid = f'{sheet}-arm-{extra[sheet]:02d}'
        else:
            newid = pid
        if kind == 'arm' and not name:
            n = int(pid.rsplit('-', 1)[1])
            item = HOLD.get(f'{sheet}-arm', {}).get(n)
            hexc, c = colour(im, 0.55)
            name = item or f'{colour_word(c).capitalize()} sleeve'
        if kind == 'arms':
            n = int(pid.rsplit('-', 1)[1]); name = PAIRS[sheet][n - 1]
        hexc, c = colour(im, 0.55 if kind in ('arm', 'arms') else 1.0)
        if not name: raise SystemExit(f'no name for {pid}')
        tags = sorted({t for rx, t in TAGS if re.search(rx, name, re.I)} & set(TAGS_FOR[kind]))
        if kind in ('arm', 'arms') and any(t in tags for t in ('pistol', 'longgun', 'melee', 'grenade')): tags.append('weapon')
        if kind == 'head' and re.search(r'bald|buzz', name, re.I): tags.append('bald')
        if kind == 'head' and re.search(r'pink|blue|purple|magenta|mohawk|spikes|neon|white spikes|streak', name, re.I): tags.append('wild')
        if kind == 'head' and re.search(r'bun|braid|ponytail|loose|curls', name, re.I): tags.append('long')
        holding = kind == 'arms' or (kind == 'arm' and not name.endswith('sleeve'))
        if holding and kind == 'arm': tags.append('holding')
        group = 'body' if kind in ('jacket', 'arm', 'arms') else 'head' if kind in ('head', 'hat') else None
        u = round(im.width / med[(sheet, group)], 3) if group else 1
        e = dict(id=newid, sheet=sheet, kind=kind, name=name, w=im.width, h=im.height, u=u, color=hexc,
                 tags=sorted(set(tags)), box=p['box'])
        if kind == 'arm': e['side'] = side
        if newid in FRONT: e['view'] = 'front'
        if kind == 'jacket': e['hole'] = hole(im)
        os.makedirs(f'{out}/{sheet}', exist_ok=True)
        im.save(f'{out}/{sheet}/{newid}.webp', 'WEBP', quality=88, method=6)
        res.append(e)
    order = {'base': 0, 'jacket': 1, 'arm': 2, 'arms': 3, 'head': 4, 'hat': 5}
    res.sort(key=lambda e: (order[e['kind']], list(SHEETS).index(e['sheet']), e['id']))
    man = {'format': 1, 'about': 'Top-down token parts cut from four part sheets Flick supplied for Lantern (15 Dec 2026). '
           'Each part says which sheet it came from (sheet) and where on it (box: x, y, width, height in the sheet\'s pixels). '
           'u = width relative to the sheet\'s typical jacket (body parts) or head (heads and hats), so parts from different sheets fit together.',
           'sheets': SHEETS, 'parts': res}
    with open(f'{out}/manifest.json', 'w') as f:
        f.write('{\n')
        f.write(',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in man.items() if k != 'parts'))
        f.write(',\n  "parts": [\n' + ',\n'.join('    ' + json.dumps(e) for e in res) + '\n  ]\n}\n')
    from collections import Counter
    print(len(res), Counter(e['kind'] for e in res))
    print(Counter(t for e in res for t in e['tags']))

TAGS_FOR = {
  'jacket': ['armour', 'military', 'leather', 'coat', 'cloak', 'ragged', 'hood', 'fur', 'lab', 'spacer', 'work', 'neon', 'officer', 'street', 'scarf', 'medic'],
  'hat': ['visor', 'helmet', 'spacehelmet', 'mask', 'cap', 'hat', 'goggles', 'headset', 'smart', 'hood', 'medic'],
  'arm': ['pistol', 'longgun', 'melee', 'cyber', 'tech', 'medkit', 'light', 'scholar', 'goods', 'grenade'],
  'arms': ['pistol', 'longgun', 'melee', 'cyber', 'tech', 'medkit', 'light', 'scholar', 'goods', 'grenade'],
  'head': [], 'base': ['deck', 'rust', 'street', 'hazard', 'stone', 'desert', 'snow', 'wild', 'wood', 'grim', 'neon'],
}
main(sys.argv[1], sys.argv[2])
