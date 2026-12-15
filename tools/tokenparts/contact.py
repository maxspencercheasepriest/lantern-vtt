import sys, json
from PIL import Image, ImageDraw
d = sys.argv[1]; kinds = sys.argv[2].split(','); out = sys.argv[3]
parts = [p for p in json.load(open(f'{d}/parts.json')) if p['kind'] in kinds]
T = 120; cols = 12; rows = (len(parts) + cols - 1) // cols
sheet = Image.new('RGB', (cols * T, rows * (T + 14)), (90, 90, 90))
dr = ImageDraw.Draw(sheet)
for i, p in enumerate(parts):
    im = Image.open(f"{d}/{p['id']}.png"); im.thumbnail((T - 4, T - 4))
    x, y = (i % cols) * T, (i // cols) * (T + 14)
    sheet.paste(im, (x + (T - im.width) // 2, y + (T - im.height) // 2), im)
    lab = p['id'].replace('-arm', '').replace('cyber', 'c').replace('scifi3', 's3').replace('gritty', 'g') + ((' ' + p['side'][0]) if p.get('side') else '')
    dr.text((x + 2, y + T), lab, fill=(255, 255, 0))
sheet.save(out)
