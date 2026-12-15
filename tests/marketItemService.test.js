const marketItems = require('../src/services/marketItemService');
const warehouseService = require('../src/services/warehouseService');
const catalog = require('../src/data/marketCatalog.json');
const { makeItemBytes, makeVault } = require('./helpers/marketItems');

describe('catálogo do mercado', () => {
  it('tem os 228 itens das boxes + 8 asas/capa + 5 joias/packs + pena, todos com imagem e tamanho', () => {
    const entries = Object.values(catalog);
    expect(entries).toHaveLength(242);
    for (const e of entries) {
      expect(e.image).toEqual(expect.any(String));
      for (const l of Object.values(e.levels || {})) expect(l.image).toEqual(expect.any(String));
      expect(e.width).toBeGreaterThan(0);
      expect(e.height).toBeGreaterThan(0);
      expect(marketItems.CATEGORY_IDS).toContain(e.category);
    }
  });

  it('asas de 1º e 2º nível e a Cape of Lord entram, sem exigir excelente', () => {
    const wings = Object.values(catalog).filter((e) => e.category === 'wing');
    expect(wings.map((w) => `${w.group}:${w.index}`).sort()).toEqual([
      '12:0', '12:1', '12:2', '12:3', '12:4', '12:5', '12:6', '13:30',
    ]);
    expect(wings.every((w) => w.excellentRequired === false)).toBe(true);
    expect(catalog['13:30']).toEqual(expect.objectContaining({ name: 'Cape of Lord', classes: ['dl'] }));
  });

  it('joias: Excellent, Reset e os packs de Bless, Soul e Life, sem classe e sem exigir excelente', () => {
    const jewels = Object.values(catalog).filter((e) => e.category === 'jewel');
    expect(jewels.map((j) => `${j.group}:${j.index} ${j.name}`).sort()).toEqual([
      '12:30 Pack of Jewel of Bless',
      '12:31 Pack of Jewel of Soul',
      '14:84 Jewel of Excellent',
      '14:90 Pack of Jewel of Life',
      '14:92 Jewel of Reset',
    ]);
    expect(jewels.every((j) => j.excellentRequired === false && j.classes.length === 0)).toBe(true);
  });

  it('pena: Loch\'s Feather (+0) e Crest of Monarch (+1), sem classe', () => {
    expect(catalog['13:14']).toEqual(
      expect.objectContaining({ name: "Loch's Feather", category: 'feather', classes: [], maxLevel: 1 }),
    );
    expect(catalog['13:14'].levels['1'].name).toBe('Crest of Monarch');
  });
});

describe('decodeItem', () => {
  it('lê level, skill, luck, opção adicional, excelentes e serial', () => {
    const bytes = makeItemBytes({ group: 7, index: 1, level: 9, exc: 0x21, skill: false, luck: true, addOption: 5, serial: 123456 });
    const item = marketItems.decodeItem(bytes);
    expect(item).toEqual(
      expect.objectContaining({
        group: 7,
        index: 1,
        name: 'Dragon Helm',
        category: 'helm',
        level: 9,
        luck: true,
        skill: false,
        additionalOption: 5,
        additionalOptionText: 'Defesa adicional +20',
        excCount: 2,
        serial: 123456,
        ancient: false,
      }),
    );
    expect(item.excellent).toEqual(['Vida máxima +4%', 'Zen após matar monstro +40%']);
  });

  it('decodifica tipos acima de 255 (bit de extensão no byte 7)', () => {
    const item = marketItems.decodeItem(makeItemBytes({ group: 8, index: 37, exc: 1 }));
    expect(item.name).toBe('Valiant Armor');
  });

  it('asa de 2º nível: opções extras e tipo da opção adicional pelo bit 0x20', () => {
    // Wings of Soul (DW): sem 0x20 = recuperação de vida, com 0x20 = dano de magia.
    const recovery = marketItems.decodeItem(makeItemBytes({ group: 12, index: 4, level: 9, exc: 0x01 | 0x04, addOption: 3 }));
    expect(recovery.excellent).toEqual(['Vida máxima +50 +5 por nível', 'Ignora 3% da defesa do oponente']);
    expect(recovery.excCount).toBe(2);
    expect(recovery.additionalOptionText).toBe('Recuperação de vida +3%');
    const magic = marketItems.decodeItem(makeItemBytes({ group: 12, index: 4, exc: 0x20 | 0x02, addOption: 3 }));
    expect(magic.excellent).toEqual(['Mana máxima +50 +5 por nível']);
    expect(magic.excCount).toBe(1); // o 0x20 não é opção
    expect(magic.additionalOptionText).toBe('Dano de magia adicional +12');
  });

  it('Cape of Lord: comando (0x08) e dano adicional', () => {
    const cape = marketItems.decodeItem(makeItemBytes({ group: 13, index: 30, exc: 0x08, addOption: 2 }));
    expect(cape.category).toBe('wing');
    expect(cape.excellent).toEqual(['Comando +10 +5 por nível']);
    expect(cape.additionalOptionText).toBe('Dano adicional +8');
    // Asa de 1º nível continua sem excelentes.
    expect(marketItems.decodeItem(makeItemBytes({ group: 12, index: 1, exc: 0x01 })).excellent).toEqual([]);
  });

  it('pena +1 vira Crest of Monarch, com a imagem dela', () => {
    const crest = marketItems.decodeItem(makeItemBytes({ group: 13, index: 14, level: 1 }));
    expect(crest).toEqual(expect.objectContaining({ name: 'Crest of Monarch', image: 'Outros/Crest of Monarch.jpg', quantity: null }));
    expect(marketItems.decodeItem(makeItemBytes({ group: 13, index: 14 })).name).toBe("Loch's Feather");
  });

  it('pack de joias: quantidade pelo nível (+0/+1/+2 = 10/20/30)', () => {
    const qty = (level) => marketItems.decodeItem(makeItemBytes({ group: 14, index: 90, level })).quantity;
    expect([qty(0), qty(1), qty(2)]).toEqual([10, 20, 30]);
    expect(marketItems.decodeItem(makeItemBytes({ group: 12, index: 31, level: 2 }))).toEqual(
      expect.objectContaining({ name: 'Pack of Jewel of Soul', quantity: 30, excellent: [], additionalOptionText: null }),
    );
  });

  it('slot vazio volta null', () => {
    expect(marketItems.decodeItem(Buffer.alloc(16, 0xff))).toBeNull();
  });
});

describe('ineligibilityReason', () => {
  const reason = (spec) => marketItems.ineligibilityReason(marketItems.decodeItem(makeItemBytes(spec)));

  it('item das boxes só se for excelente', () => {
    expect(reason({ group: 0, index: 0 })).toBe('NOT_EXCELLENT');
    expect(reason({ group: 0, index: 0, exc: 0x01 })).toBeNull();
  });

  it('asas de 1º e 2º nível e a Cape of Lord entram sem excelente; 3º nível não entra', () => {
    expect(reason({ group: 12, index: 1 })).toBeNull();
    expect(reason({ group: 12, index: 3 })).toBeNull();
    expect(reason({ group: 13, index: 30 })).toBeNull();
    expect(reason({ group: 12, index: 36 })).toBe('NOT_IN_CATALOG');
  });

  it('packs só de +0 a +2 e pena só +0 ou +1', () => {
    expect(reason({ group: 12, index: 30, level: 2 })).toBeNull();
    expect(reason({ group: 12, index: 30, level: 3 })).toBe('INVALID_LEVEL');
    expect(reason({ group: 13, index: 14, level: 1 })).toBeNull();
    expect(reason({ group: 13, index: 14, level: 2 })).toBe('INVALID_LEVEL');
  });

  it('Jewel of Excellent e Jewel of Reset entram, sem excelentes nem opção adicional', () => {
    expect(reason({ group: 14, index: 84 })).toBeNull();
    expect(reason({ group: 14, index: 92 })).toBeNull();
    const jewel = marketItems.decodeItem(makeItemBytes({ group: 14, index: 92 }));
    expect(jewel).toEqual(expect.objectContaining({ name: 'Jewel of Reset', category: 'jewel', excellent: [], additionalOptionText: null }));
  });

  it('item fora do catálogo (Jewel of Bless) e ancient ficam de fora', () => {
    expect(reason({ group: 14, index: 13 })).toBe('NOT_IN_CATALOG');
    expect(reason({ group: 7, index: 1, exc: 1, ancient: true })).toBe('ANCIENT');
  });
});

describe('typesForClass', () => {
  it('devolve só itens usáveis pela classe', () => {
    const types = marketItems.typesForClass('dl');
    expect(types).toContain(12 * 512 + 2); // Wings of Satan (flag DL no Item.txt do servidor)
    expect(types).not.toContain(7 * 512 + 1); // Dragon Helm é só DK
  });
});

describe('warehouseService.findFreeArea', () => {
  it('acha o primeiro canto livre para um item 2x3', () => {
    // Kris (1x2) no slot 0 ocupa (0,0) e (0,1); um 2x3 começa na coluna 1.
    const vault = makeVault({ 0: makeItemBytes({ group: 0, index: 0, exc: 1 }) });
    expect(warehouseService.findFreeArea(vault, 2, 3)).toBe(1);
  });

  it('respeita o footprint de itens grandes e a borda do baú', () => {
    // Wings of Heaven (5x3) no slot 0 ocupa colunas 0-4 das linhas 0-2.
    const vault = makeVault({ 0: makeItemBytes({ group: 12, index: 1 }) });
    expect(warehouseService.findFreeArea(vault, 3, 3)).toBe(5);
    expect(warehouseService.findFreeArea(vault, 4, 1)).toBe(3 * 8); // não cabe 4 de largura ao lado: vai pra linha 3
  });

  it('reconhece os packs do /pack (Chaos, Life, Creation) no baú', () => {
    // Sem 14:89..14:91 na tabela de dimensões, o baú dava WAREHOUSE_UNKNOWN_ITEM.
    const vault = makeVault({
      0: makeItemBytes({ group: 14, index: 89 }),
      1: makeItemBytes({ group: 14, index: 90, level: 2 }),
      2: makeItemBytes({ group: 14, index: 91, level: 1 }),
    });
    expect(warehouseService.findFreeArea(vault, 1, 1)).toBe(3);
  });

  it('todo item do catálogo do mercado está na tabela de dimensões, com o mesmo tamanho', () => {
    const dimensions = require('../src/data/itemDimensions.json');
    for (const e of Object.values(catalog)) {
      const d = dimensions[`${e.group}:${e.index}`];
      expect({ key: `${e.group}:${e.index}`, width: d && d.width, height: d && d.height }).toEqual({
        key: `${e.group}:${e.index}`,
        width: e.width,
        height: e.height,
      });
    }
  });

  it('devolve -1 quando não cabe', () => {
    const full = Buffer.alloc(1920, 0x00); // 120 itens 0:0 (Kris)
    expect(warehouseService.findFreeArea(full, 1, 1)).toBe(-1);
  });
});
