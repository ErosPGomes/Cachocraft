// Registro de blocos. Puro (sem DOM): o worker e a página compartilham os mesmos ids.
// Os ids são gravados nos saves: só acrescente blocos no FIM da lista.
// tiles: top/side/bottom · drop: item ao quebrar (padrão: o próprio bloco) · falls: cai sem apoio
// light: emite luz · aquatic: planta que ocupa uma célula de água
export const BLOCKS = [
  { key: 'ar', name: 'Ar' },
  { key: 'grama', name: 'Grama', tiles: { top: 'grass_top', side: 'grass_side', bottom: 'dirt' }, hard: .5, drop: 'terra' },
  { key: 'terra', name: 'Terra', tiles: { all: 'dirt' }, hard: .5 },
  { key: 'pedra', name: 'Pedra', tiles: { all: 'stone' }, hard: 1.5, drop: 'pedregulho' },
  { key: 'areia', name: 'Areia', tiles: { all: 'sand' }, hard: .45, falls: true },
  { key: 'tronco', name: 'Tronco', tiles: { top: 'log_top', side: 'log_side', bottom: 'log_top' }, hard: 1.1 },
  { key: 'folhas', name: 'Folhas', tiles: { all: 'leaves' }, hard: .2, see: true, leaf: true, drop: null },
  { key: 'tabuas', name: 'Tábuas', tiles: { all: 'planks' }, hard: .9 },
  { key: 'pedregulho', name: 'Pedregulho', tiles: { all: 'cobble' }, hard: 1.5 },
  { key: 'vidro', name: 'Vidro', tiles: { all: 'glass' }, hard: .3, see: true },
  { key: 'agua', name: 'Água', water: true },
  { key: 'palha', name: 'Fardo de palha', tiles: { top: 'hay_top', side: 'hay', bottom: 'hay_top' }, hard: .4 },
  { key: 'bloco_racao', name: 'Bloco de ração', tiles: { top: 'kibble_top', side: 'kibble', bottom: 'kibble' }, hard: .4 },
  { key: 'fossil', name: 'Fóssil de osso', tiles: { all: 'fossil' }, hard: 1.7, drop: 'osso', dropN: 2 },
  { key: 'telhas', name: 'Telhas', tiles: { all: 'roof' }, hard: .8 },
  { key: 'trilha', name: 'Trilha', tiles: { top: 'path', side: 'dirt', bottom: 'dirt' }, hard: .5, drop: 'terra' },
  { key: 'pelucia', name: 'Tapete de pelo', tiles: { all: 'plush' }, hard: .3 },
  { key: 'bloco_osso', name: 'Bloco de osso', tiles: { all: 'bone_block' }, hard: 1 },
  { key: 'capim', name: 'Capim', plant: 'tallgrass', hard: 0, drop: null },
  { key: 'flor_vermelha', name: 'Flor vermelha', plant: 'flower_red', hard: 0 },
  { key: 'flor_amarela', name: 'Flor amarela', plant: 'flower_yel', hard: 0 },
  { key: 'folhas_maca', name: 'Folhas de macieira', tiles: { all: 'leaves_apple' }, hard: .2, see: true, leaf: true, drop: null },
  { key: 'parede', name: 'Parede branca', tiles: { all: 'white' }, hard: .9 },
  { key: 'placa_vet', name: 'Placa do veterinário', tiles: { all: 'vet_sign' }, hard: 99, drop: null },
  { key: 'neve', name: 'Neve', tiles: { top: 'snow', side: 'snow_side', bottom: 'dirt' }, hard: .4, drop: 'terra' },
  { key: 'cascalho', name: 'Cascalho', tiles: { all: 'gravel' }, hard: .55, falls: true },
  { key: 'argila', name: 'Argila', tiles: { all: 'clay' }, hard: .55 },
  { key: 'tronco_pinheiro', name: 'Tronco de pinheiro', tiles: { top: 'log_top', side: 'pine_side', bottom: 'log_top' }, hard: 1.1, drop: 'tronco' },
  { key: 'folhas_pinheiro', name: 'Folhas de pinheiro', tiles: { all: 'leaves_pine' }, hard: .2, see: true, leaf: true, drop: null },
  { key: 'lanterna', name: 'Lanterna', tiles: { all: 'lantern' }, shape: 'lantern', hard: .3, see: true, light: 15 },
  { key: 'junco', name: 'Junco', plant: 'reed', aquatic: true, hard: 0, drop: 'capim' },
  { key: 'alga', name: 'Planta aquática', plant: 'seaweed', aquatic: true, hard: 0, drop: null },
  { key: 'vitoria_regia', name: 'Vitória-régia', plant: 'lily', flat: true, hard: 0, drop: null },
  { key: 'flor_lilas', name: 'Lavanda', plant: 'flower_lil', hard: 0 },
  { key: 'arbusto_seco', name: 'Arbusto seco', plant: 'dry_bush', hard: 0, drop: 'graveto' },
];
export const B = Object.fromEntries(BLOCKS.map((b, i) => [b.key, i]));

// Camadas da textura em array, na ordem em que js/render/textures.js as pinta.
export const TILES = [
  'grass_top', 'grass_side', 'dirt', 'stone', 'sand', 'log_side', 'log_top', 'leaves', 'leaves_apple', 'planks', 'cobble',
  'path', 'roof', 'glass', 'hay', 'hay_top', 'kibble', 'kibble_top', 'bone_block', 'fossil', 'plush', 'white', 'vet_sign',
  'snow', 'snow_side', 'gravel', 'clay', 'pine_side', 'leaves_pine', 'lantern',
  'flower_red', 'flower_yel', 'flower_lil', 'tallgrass', 'blades', 'reed', 'seaweed', 'lily', 'dry_bush', 'leaf_card', 'pine_card',
];
export const LAYER = Object.fromEntries(TILES.map((n, i) => [n, i]));
// Materiais naturais ocupam 2×2 blocos por repetição, o que esconde a grade da textura.
export const WIDE = new Set(['grass_top', 'dirt', 'stone', 'sand', 'path', 'snow', 'gravel', 'clay', 'cobble', 'white']);

for (const b of BLOCKS) if (b.tiles?.all) b.tiles = { top: b.tiles.all, side: b.tiles.all, bottom: b.tiles.all };

// Tabelas planas indexadas pelo id: consulta O(1) sem acesso a objeto no laço quente da malha.
const table = f => Uint8Array.from(BLOCKS, b => (f(b) ? 1 : 0));
export const WATER = table(b => b.water || b.aquatic);
export const SOLID = table((b) => b.key !== 'ar' && !b.water && !b.plant);
export const OPAQUE = table(b => b.key !== 'ar' && !b.water && !b.plant && !b.see);
export const LEAF = table(b => b.leaf);
export const PLANT = table(b => b.plant);
export const LOG = table(b => b.key.startsWith('tronco'));
export const isSolid = id => SOLID[id] === 1;
export const isWater = id => WATER[id] === 1;
export const targetable = id => id !== 0 && id !== B.agua;

export const CS = 16;      // lado do pedaço (chunk)
export const H = 96;       // altura do mundo
export const SEA = 30;     // nível do lago (último bloco de água)
export const WATER_TOP = SEA + .875;
export const vox = (lx, y, lz) => ((lx * CS + lz) * H) + y;   // y contíguo: colunas inteiras na mesma linha de cache
