# Names for each cut part, in the order the cutter numbers them (left to right, top to bottom, per sheet and kind).
N = {}
def put(sheet, kind, names):
    for i, n in enumerate(names, 1): N[f'{sheet}-{kind}-{i:02d}'] = n
put('cyber2', 'jacket', ['Black leather biker jacket', 'Red leather jacket', 'Olive bomber jacket', 'Yellow puffer jacket', 'Teal-trim tech jacket',
  'Dark patched street jacket', 'Dark tactical vest', 'Camo jacket, red collar', 'Pink neon tech jacket', 'Yellow armoured vest',
  'Black armour, cyan lights', 'Black armour, red lights', 'Grey patched armour jacket', 'Black jacket, yellow patch', 'Orange leather jacket',
  'Maroon street jacket', 'White street jacket', 'Brown tactical vest', 'Grey armour jacket', 'Orange plated armour'])
put('cyber1', 'jacket', ['Silver plate armour', 'Yellow hazard armour', 'Black armour, cyan lights', 'Red leather jacket', 'Brown coat, fur collar',
  'Blue denim jacket', 'White lab coat', 'Olive field jacket', 'Navy officer coat, gold trim', 'Orange flight suit, harness',
  'Grey ragged cloak', 'Red ragged shawl', 'Olive hooded parka', 'Yellow scarf over jacket', 'Blue hooded tech coat',
  'Rope net shawl', 'Dark denim, fur collar', 'Black jacket, orange hood', 'Grey long coat', 'Brown leather duster'])
put('scifi3', 'jacket', ['Brown flight jacket, fur collar', 'Grey and orange jacket', 'Blue denim jacket', 'Olive webbing jacket', 'Red leather jacket',
  'Yellow utility vest', 'White space suit', 'Black armour suit, blue lights', 'Orange hi-vis work suit', 'White suit, red marks',
  'White armour suit', 'Grey combat armour', 'Grey armour, yellow stripes', 'Grey heavy armour', 'Orange heavy armour',
  'Yellow work jacket', 'Brown leather coat', 'Green poncho', 'Quilted jacket, purple scarf', 'White lab coat'])
put('gritty', 'jacket', ['Grey greatcoat', 'Brown leather coat', 'Dark greatcoat', 'Tan coat, fur collar', 'Grey jacket', 'Blue greatcoat',
  'Tan greatcoat', 'Red coat', 'Grey coat', 'Fur-collared coat', 'Olive coat', 'Dark coat',
  'Brown leather jacket', 'Dark wool coat', 'Brown jacket', 'Dark jacket', 'Green jacket', 'Red jacket',
  'Blue cloak', 'Fur cloak', 'Tan travelling coat', 'Brown frock coat', 'Purple cape', 'Purple ragged cloak'])
put('cyber2', 'hat', ['White visor helmet', 'Cyan visor helmet', 'Pink visor helmet', 'Skull mask helmet', 'Gas mask and goggles', 'Black cap',
  'Black cap', 'Dark hood', 'Red hood', 'Cap with cyan lights', 'Yellow headset helmet', 'Green cap and headphones', 'Black cap and headphones',
  'Orange headset helmet', 'Black beanie', 'Black cap', 'Helmet, pink stripe', 'Cap and headphones', 'Visor and headphones'])
put('cyber1', 'hat', ['Gas mask', 'Combat helmet, orange visor', 'Combat helmet, cyan visor', 'Red combat helmet', 'Battered white helmet', 'Dark hood',
  'Black beanie', 'Flat cap', 'Officer cap', 'Fedora', 'Green cap and goggles', 'Headphones', 'Heavy riveted helmet', 'Headphones',
  'Flat cap and goggles', 'Grey round hat', 'Grey hood', 'Metal helmet', 'Headset', 'Black cap, gold trim'])
put('scifi3', 'hat', ['White space helmet', 'Striped flight helmet', 'Yellow space helmet', 'Gas mask', 'Armour helmet, blue lights', 'Orange space helmet',
  'Army helmet', 'Medic helmet', 'Aviator cap and goggles', 'Brown flat cap', 'Grey flat cap', 'Grey beanie', 'Leather cap and goggles',
  'Yellow headset', 'Headphones', 'Aviator goggles'])
put('gritty', 'hat', ['Grey fedora', 'Brown fedora', 'Flat cap', 'Top hat', 'Tweed flat cap', 'Bowler hat', 'Top hat', 'Straw flat cap',
  'Straw hat', 'Grey hood', 'Aviator cap and goggles', 'Green hood'])
put('cyber2', 'base', ['Wet street, neon', 'Plate, pink neon', 'Road lines', 'Neon grate', 'Tread plate', 'Hazard stripes', 'Bloodied plate',
  'Oil slick', 'Tiles and drain', 'Rusty plate', 'Graffiti', 'Hazard stripes', 'Riveted plate'])
put('cyber1', 'base', ['Hazard plate', 'Grate', 'Perforated plate', 'Slatted plate', 'Concrete', 'Cross-braced plate', 'Rusty plate', 'Cyan ring deck',
  'Red-lit grate', 'Concrete slabs', 'Road line', 'Hex tiles', 'Ice', 'Moss', 'Sand', 'Snow'])
put('scifi3', 'base', ['Riveted plate', 'Grate', 'Hazard stripes', 'Deck panels', 'Framed grate', 'Lit deck plate', 'Rusty plate', 'Tread plate',
  'Cracked stone', 'Desert sand', 'Red rock', 'Snow'])
put('gritty', 'base', ['Cobbles', 'Flagstones', 'Grass', 'Wooden planks', 'Iron grate', 'Snow', 'Studded wood', 'Bloodied stone',
  'Chequered tiles', 'Studded iron', 'Barrel top', 'Lava'])
put('cyber2', 'head', ['Bald', 'Dark curls', 'Bald, tattooed', 'Dark mohawk', 'Brown crop', 'Pink swept hair', 'Blue spikes', 'Dark spikes',
  'Pink spikes', 'White spikes', 'Dreadlocks', 'Topknot', 'Patterned buzz cut', 'White mohawk', 'Orange mohawk', 'Purple streak mohawk',
  'Dark slicked hair', 'Bald, cyber tattoo', 'Brown curls', 'Dark curls'])
put('cyber1', 'head', ['Bald', 'Thinning hair', 'Cornrows', 'Dark bun', 'Mohawk', 'Dark messy hair', 'Grey bun', 'Ginger curls', 'Black curls',
  'Bald', 'Buzz cut', 'Brown hair', 'Black hair', 'Blond curls', 'Grey curls', 'Dark bun', 'Dreadlocks', 'Ginger afro', 'Purple spikes',
  'Black ponytail', 'Grey swept hair', 'Blue bun', 'Magenta bun', 'White bun'])
put('scifi3', 'head', ['Bald', 'Buzz cut', 'Brown hair', 'White curls', 'Black hair', 'Brown curls', 'Ginger curls', 'Blond bun', 'Black hair',
  'Mohawk', 'Braids', 'Grey hair', 'Black curls', 'Red hair, loose', 'Brown curls', 'Ginger hair', 'Blond hair', 'White hair', 'Black hair',
  'Brown hair', 'Black curls', 'Grey curls', 'Dark bun', 'Space buns', 'Ponytail', 'Long braid', 'Mohawk'])
put('gritty', 'head', ['Bald', 'Thinning hair', 'Brown hair', 'Brown hair', 'Black hair', 'Brown hair', 'Dark hair', 'Brown hair', 'Grey hair',
  'Auburn hair', 'Dark hair', 'Fair hair', 'Grey hair', 'Dark hair', 'Dark hair', 'Black hair', 'Brown hair', 'Blond hair', 'Brown hair',
  'Black hair', 'Light brown hair', 'Dark hair', 'Red hair', 'Brown hair', 'Brown hair', 'Brown bun', 'Long braid'])
