/**
 * Gera src/data/marketCatalog.json: a lista de itens que podem ser
 * anunciados no mercado (docs/SECTION_14_MARKET.md, decisão 6).
 *
 * Fontes:
 *   - docs/bags/EventItembag8..12.txt  -> drops das Box of Kundun +1..+5
 *     (só a cópia excelente pode ser anunciada)
 *   - WINGS abaixo                      -> asas de 1º e 2º nível e Cape of Lord (qualquer cópia)
 *   - JEWELS abaixo                     -> joias e packs de joias (qualquer cópia, sem classe)
 *   - FEATHERS abaixo                   -> Loch's Feather / Crest of Monarch (sem classe)
 *   - Item.txt da VPS                   -> nome, tamanho (X/Y) e classes
 *     (5 últimas colunas: DW, DK, Elf, MG, DL; valor > 0 = pode usar).
 *     docs/inv/Item.txt está defasado; por padrão lê a cópia da VPS em
 *     ../MuPRO/VPS/MuServer/MuServer/Data/Item/Item.txt, a única com o pack
 *     de Life (14:90), ou o caminho passado como 1º argumento.
 *   - docs/imgs_shop/<pasta>/<Nome>.jpg -> imagem (casamento por nome
 *     normalizado; ALIASES cobre os nomes que diferem do servidor).
 *
 * Rode de novo quando as bags, as asas liberadas ou as imagens mudarem:
 *   node scripts/generateMarketCatalog.js [caminho/do/Item.txt]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ITEM_TXT = process.argv[2] || path.join(ROOT, '..', 'MuPRO', 'VPS', 'MuServer', 'MuServer', 'Data', 'Item', 'Item.txt');
const BAGS_DIR = path.join(ROOT, 'docs', 'bags');
const IMG_DIR = path.join(ROOT, 'docs', 'imgs_shop');
const OUTPUT = path.join(ROOT, 'src', 'data', 'marketCatalog.json');

// Box of Kundun +1..+5 = EventItembag8..12 (Event.cpp, boxtype 8..12).
const BAGS = { 1: 8, 2: 9, 3: 10, 4: 11, 5: 12 };

// Asas liberadas no mercado: 1º nível (2026-11-24); 2º nível e Cape of Lord
// (13:30, a capa do DL) desde 2026-12-15.
const WINGS = ['12:0', '12:1', '12:2', '12:3', '12:4', '12:5', '12:6', '13:30'];

// Joias liberadas no mercado (2026-11-27). Não são equipamento: sem classe.
// Packs de Bless/Soul (12:30/12:31, Lahap) e de Life (14:90, /pack) desde
// 2026-12-15: o nível do pack (+0/+1/+2) é a quantidade (10/20/30).
// Imagens: scripts/itemRender/jewels.py e market2.py.
const JEWELS = ['12:30', '12:31', '14:84', '14:90', '14:92'];
const PACK_QUANTITIES = [10, 20, 30];
const PACKS = ['12:30', '12:31', '14:90'];

// Pena (2026-12-15): 13:14 +0 = Loch's Feather, +1 = Crest of Monarch.
// Imagens: scripts/itemRender/market2.py.
const FEATHERS = ['13:14'];
const LEVEL_NAMES = {
  '13:14': { 1: 'Crest of Monarch' },
};

// Nome no servidor -> nome exibido, quando o do Item.txt está errado.
const NAMES = {
  'Jewel of Excelente': 'Jewel of Excellent',
  'bundle of Jewel of Bless': 'Pack of Jewel of Bless',
  'budle of Jewel of Soul': 'Pack of Jewel of Soul',
  'Bundle of Jewel of Life': 'Pack of Jewel of Life',
};

// Nome no servidor -> nome do arquivo de imagem, quando diferem.
const ALIASES = {
  'Angélica Staff': 'Angelic Staff',
  'Pendant of Lighting': 'Pendant of Lightning',
  'Wings of Elf': 'Wing of Elf',
  'Wings of Heaven': 'Wing of Heaven',
  'Wings of Satan': 'Wing of Satan',
  'Wings of Spirits': 'Wing of Spirits',
  'Wings of Soul': 'Wing of Soul',
  'Wings of Dragon': 'Wing of Dragon',
  'Wings of Darkness': 'Wing of Darkness',
};

const CLASS_CODES = ['dw', 'dk', 'elf', 'mg', 'dl'];
const SET_PIECES = { 7: 'helm', 8: 'armor', 9: 'pants', 10: 'gloves', 11: 'boots' };
const PENDANTS = new Set([12, 13, 25, 26, 27, 28]);

function parseItemTxt(content) {
  const items = {};
  let group = null;
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line === 'end') { group = null; continue; }
    if (group === null) {
      if (/^\d+$/.test(line)) group = Number(line);
      continue;
    }
    if (line.startsWith('//')) continue;
    const nameMatch = line.match(/"([^"]*)"/);
    if (!nameMatch) continue;
    const before = line.slice(0, nameMatch.index).trim().split(/\s+/).map(Number);
    const after = line.slice(nameMatch.index + nameMatch[0].length).trim().split(/\s+/).map(Number);
    const classFlags = after.slice(-5);
    items[`${group}:${before[0]}`] = {
      name: nameMatch[1].trim(),
      width: before[3],
      height: before[4],
      classes: CLASS_CODES.filter((_, i) => classFlags[i] > 0),
    };
  }
  return items;
}

function parseBag(file) {
  const keys = [];
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = raw.match(/^\s*(\d+)\s+(\d+)\s+\d+/);
    if (m) keys.push(`${m[1]}:${m[2]}`);
  }
  return keys;
}

function categoryOf(group, index, name) {
  switch (group) {
    case 0: return 'sword';
    case 1: return 'axe';
    case 2: return index >= 8 ? 'scepter' : 'mace';
    case 3: return 'spear';
    case 4: return /crossbow/i.test(name) ? 'crossbow' : 'bow';
    case 5: return 'staff';
    case 6: return 'shield';
    case 12: return JEWELS.includes(`${group}:${index}`) ? 'jewel' : 'wing';
    case 13:
      if (WINGS.includes(`${group}:${index}`)) return 'wing';
      if (FEATHERS.includes(`${group}:${index}`)) return 'feather';
      return PENDANTS.has(index) ? 'pendant' : 'ring';
    case 14: return JEWELS.includes(`${group}:${index}`) ? 'jewel' : null;
    default: return SET_PIECES[group] || null;
  }
}

function imageIndex() {
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const index = {};
  for (const dir of fs.readdirSync(IMG_DIR)) {
    const full = path.join(IMG_DIR, dir);
    if (!fs.statSync(full).isDirectory()) continue;
    for (const file of fs.readdirSync(full)) {
      index[norm(file.replace(/\.\w+$/, ''))] = `${dir}/${file}`;
    }
  }
  return (name) => index[norm(ALIASES[name] || name)] || null;
}

function main() {
  const itemTxt = parseItemTxt(fs.readFileSync(ITEM_TXT, 'latin1'));
  const findImage = imageIndex();
  const entries = {};
  const problems = [];

  const add = (key, box, excellentRequired, noClasses = false) => {
    if (entries[key]) { problems.push(`${key} aparece mais de uma vez`); return; }
    const info = itemTxt[key];
    if (!info) { problems.push(`${key} não existe no Item.txt`); return; }
    const [group, index] = key.split(':').map(Number);
    const category = categoryOf(group, index, info.name);
    if (!category) { problems.push(`${key} ${info.name}: categoria fora do mercado`); return; }
    const name = NAMES[info.name] || info.name;
    const image = findImage(name);
    if (!image) problems.push(`${key} ${name}: sem imagem`);
    // Nome e imagem por nível (a Crest of Monarch é a pena +1).
    let levels = null;
    if (LEVEL_NAMES[key]) {
      levels = {};
      for (const [level, levelName] of Object.entries(LEVEL_NAMES[key])) {
        const levelImage = findImage(levelName);
        if (!levelImage) problems.push(`${key} ${levelName}: sem imagem`);
        levels[level] = { name: levelName, image: levelImage };
      }
    }
    const isPack = PACKS.includes(key);
    entries[key] = {
      group,
      index,
      name,
      category,
      width: info.width,
      height: info.height,
      classes: noClasses ? [] : info.classes,
      box,
      excellentRequired,
      image,
      // Níveis aceitos no mercado (null = qualquer um).
      maxLevel: isPack ? PACK_QUANTITIES.length - 1 : levels ? Math.max(...Object.keys(levels).map(Number)) : null,
      levels,
      packQuantities: isPack ? PACK_QUANTITIES : null,
    };
  };

  for (const [box, bag] of Object.entries(BAGS)) {
    for (const key of parseBag(path.join(BAGS_DIR, `EventItembag${bag}.txt`))) add(key, Number(box), true);
  }
  for (const key of WINGS) add(key, null, false);
  for (const key of JEWELS) add(key, null, false, true);
  for (const key of FEATHERS) add(key, null, false, true);
  for (const key of PACKS) if (!JEWELS.includes(key)) problems.push(`${key}: pack fora de JEWELS`);

  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }

  const sorted = Object.fromEntries(
    Object.entries(entries).sort(([, a], [, b]) => a.group - b.group || a.index - b.index),
  );
  fs.writeFileSync(OUTPUT, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`Gerado ${path.relative(ROOT, OUTPUT)} com ${Object.keys(sorted).length} itens.`);
}

main();
