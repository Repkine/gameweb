'use strict';

// Игра разделена на сцены Phaser:
//   preload  — общие ассеты: персонажи, их анимации, техника. Грузятся один раз.
//   menu     — выбор уровня по списку из levels.json.
//   cutscene — заставка: слои плюс движение, считаемое кодом.
//   field    — играбельная сцена: карта 3/4, ходьба с коллизиями.
// Уровень — последовательность сцен: закончилась одна, начинается следующая.
// Внутреннее разрешение игры зафиксировано в DESIGN.md: 1280x720, персонаж ~96 px.

const WIDTH = 1280;
const HEIGHT = 720;

const SPEED = 130;          // пикселей в секунду
const CAR_SPEED = 330;      // за рулём: быстрее пешего, но по тем же проходимым зонам
const WALK_FPS = 10;        // темп цикла шагов
const BOB_AMPLITUDE = 1.5;  // запасное покачивание, пока у направления нет кадров
const BOB_SPEED = 0.012;
const IDLE_ACTION_DELAY = 14000; // мс тишины, после которых персонаж займёт себя сам
const CAR_SHADOW_DEPTH = 30; // глубина следа машины на земле, в пикселях
const BUBBLE_MIN_HOLD = 1400;    // мс, нижняя граница показа облачка
const BUBBLE_MS_PER_CHAR = 55;   // мс на символ сверх нижней границы, чем длиннее реплика, тем дольше висит
const ITEM_RADIUS = 56;     // px, зона подбора предмета по умолчанию, если в scene.json своя не задана

// Направления взгляда. Вбок ходим одним набором кадров, отражая его по горизонтали.
const DIRECTIONS = ['down', 'up', 'side'];

// Кто на чём ездит: персонаж -> папка машины в vehicles/. Машина личная,
// поэтому за руль садится только владелец, а смена персонажа высаживает из неё.
const VEHICLES = { listr: 'chetyrka' };

// Какой класс отыгрывает какой тип сцены. Незнакомый тип считается играбельным:
// так опечатка в scene.json не роняет уровень молча.
const SCENE_CLASS = {
  cutscene: 'cutscene', still: 'still', dialog: 'dialog', playable: 'field', stealth: 'stealth',
  street: 'street', horror_fp: 'horror_fp', boss_arena: 'boss_arena', night_drive: 'night_drive',
  bomberman: 'bomberman', camel_chase: 'camel_chase', cart_rush: 'cart_rush'
};

/**
 * Состояние прохождения уровня: деньги, флаги «что уже случилось», числовые
 * счётчики (для лабиринта на перекрёстке) и подобранные предметы. Живёт от
 * входа в уровень до выхода из него и переезжает между сценами — собранное
 * в раздевалке тратится в кафе. Между запусками страницы не хранится:
 * localStorage появится вместе с прогрессом всей игры.
 *
 * `done` — скрытый раздел для механики `once`: триггеры и интро отмечаются в
 * нём по ключу `«<id локации>/<name>»`, чтобы не сработать дважды за проход.
 */
const CARRY_STORAGE_KEY = 'gameweb_carry_v1';
const PROFILE_STORAGE_KEY = 'gameweb_profile_v2';

/** Коллекционные энергетики (реальные банки РФ 2010–2020): по 2 на уровень, открывают полную секретную концовку. */
const ENERGY_CATALOG = [
  { id: 'энергетик_флэш', name: 'Flash Up', level: 'cabj', levelTitle: 'Курьяново', sprite: '../levels/cabj/items/flash_up.png', description: 'Найден у «Авокадо» в Курьяново. Усиливает заряд коллекции на арене.' },
  { id: 'энергетик_горилла', name: 'Gorilla Energy', level: 'cabj', levelTitle: 'Курьяново', sprite: '../levels/cabj/items/gorilla.png', description: 'Найден у пруда в Курьяново. Усиливает заряд коллекции на арене.' },
  { id: 'энергетик', name: 'Tornado «Вихрь»', level: 'repkine', levelTitle: 'Школа', sprite: '../levels/repkine/scenes/scene4/layers/energy_can.png', description: 'Трофей со снежной горы. Помогает в прохождении и даёт заряд.' },
  { id: 'энергетик_буян', name: 'Burn «Буян»', level: 'repkine', levelTitle: 'Школа', sprite: '../levels/repkine/scenes/scene7/layers/buyan.png', description: 'Выменян у Аркадия за курсыр. Помогает в прохождении и даёт заряд.' },
  { id: 'энергетик_адреналин', name: 'Adrenaline Rush', level: 'gumus', levelTitle: 'Хоррор в хате', sprite: '../levels/gumus/items/adrenaline_rush.png', description: 'Выкатился из-под тумбы Гумуса после 2-го канала VHS.' },
  { id: 'энергетик_монстр', name: 'Black Monster', level: 'gumus', levelTitle: 'Хоррор в хате', sprite: '../levels/gumus/items/black_monster.png', description: 'Выбит из Магзи и Чудовища в театре 5G.' },
  { id: 'энергетик_драйв', name: 'Drive Me', level: 'listr', levelTitle: 'Ночное озеро', sprite: '../levels/listr/items/drive_me.png', description: 'Найден во дворе у Листра. Ускоряет нитро на трассе.' },
  { id: 'энергетик_редбулл', name: 'Red Bull', level: 'listr', levelTitle: 'Ночное озеро', sprite: '../levels/listr/items/red_bull.png', description: 'Добыт в лесу после разгона комаров дымом. +1 HP на трассе.' },
  { id: 'энергетик_еон', name: 'E-ON', level: 'ded', levelTitle: 'Казахстан', sprite: '../levels/ded/items/e_on.png', description: 'Найден в лагере Сани Кумысыча. Ускоряет прыжок верблюда.' },
  { id: 'энергетик_хоткэт', name: 'Hot Cat', level: 'ded', levelTitle: 'Казахстан', sprite: '../levels/ded/items/hot_cat.png', description: 'Выбит в золотой траншее. +1 радиус шашки и +1 HP на верблюде.' },
  { id: 'энергетик_монстр_белый', name: 'Monster Ultra', level: 'gosha', levelTitle: 'Лента (Гоша)', sprite: '../levels/gosha/items/monster_white.png', description: 'Белый Monster из ночного холодильника Ленты. +1 HP тележкам в прорыве.' },
  { id: 'энергетик_реддевил', name: 'Red Devil', level: 'gosha', levelTitle: 'Лента (Гоша)', sprite: '../levels/gosha/items/red_devil.png', description: 'Красный Red Devil с акционной полки прорыва. Финальный 12-й энергон коллекции!' }
];
window.GAME_ENERGY_TOTAL = ENERGY_CATALOG.length;
const ENERGY_IDS = new Set(ENERGY_CATALOG.map((e) => e.id));
function isEnergyItem(id) { return ENERGY_IDS.has(id); }
function getEnergyDef(id) { return ENERGY_CATALOG.find((e) => e.id === id) || null; }

const MENU_PREVIEWS = {
  cover: '../levels/secret_vhs/scenes/scene1/layers/menu_cover.png',
  cabj: '../levels/cabj/scenes/scene1/map.png',
  repkine: '../levels/repkine/scenes/scene1/layers/background.png',
  gumus: '../levels/gumus/scenes/scene1/map.png',
  listr: '../levels/listr/scenes/scene0/kuznetsova_flat.png',
  ded: '../levels/ded/scenes/scene1/steppe_intro_bg.png',
  gosha: '../levels/gosha/teaser_lenta.png',
  secret_vhs: '../levels/secret_vhs/scenes/scene1/map.png'
};

/** Метаданные сквозных предметов и вещей из read-only уровня `repkine` (не трогаем файлы друга). */
const SHARED_ITEM_META = {
  'память_дерзил_магзи': {
    name: 'Аплодисменты Магзи',
    sprite: '../levels/gumus/items/magzi_mask.png',
    description: 'Надерзил Магзи в лицо и пережил яростную версию финального спектакля.',
    category: 'memory', keep: true, carry: true, sourceLevel: 'gumus'
  },
  'говно_аркадия': {
    name: 'Подарок Аркадия',
    sprite: '../levels/repkine/scenes/scene6/layers/arkady_gift.png',
    description: 'Из школы. В театре Магзи: на алтаре гасит веер 5G, в бою — [2] мощный бросок (-4 HP).',
    category: 'carry', keep: true, carry: true, sourceLevel: 'repkine'
  },
  'курсыр': {
    name: 'Курсыр для Аркадия',
    sprite: '../levels/repkine/scenes/scene7/layers/kursyr.png',
    description: 'Бургер из «МакМастера». Отдай Аркадию у входа в кафе.',
    category: 'quest', keep: true, carry: false, sourceLevel: 'repkine'
  },
  'остывший_курсыр': {
    name: 'Остывший курсыр',
    sprite: '../levels/repkine/scenes/scene7/layers/kursyr.png',
    description: 'Тот самый бургер из школы — остыл, но на озере сгодится приманкой для гвоздей.',
    category: 'carry', keep: true, carry: true, sourceLevel: 'repkine'
  },
  'винт_ильдуса': {
    name: 'Лишний винт Ильдуса',
    sprite: '../levels/cabj/items/ildus_screw.png',
    description: '«Замок собрал — остался». Может пригодиться у щитка в тамбуре Гумуса и на даче.',
    category: 'carry', keep: true, carry: true, sourceLevel: 'cabj'
  },
  'жёлтый_медведь': {
    name: 'Жёлтый медведь',
    sprite: '../levels/gumus/items/yellow_bear.png',
    description: 'Плюшевый тотем из комнаты Гумуса. Не понравится Магзи, а на озере сгодится испытателем плота.',
    category: 'carry', keep: false, carry: true, sourceLevel: 'gumus'
  },
  'водоплавающий_гвоздь': {
    name: 'Водоплавающий гвоздь',
    sprite: '../levels/listr/items/floating_nail.png',
    description: 'Нарушает законы физики! Опытный геолог в Казахстане точно захочет на него взглянуть.',
    category: 'carry', keep: true, carry: true, sourceLevel: 'listr'
  },
  'пиратская_повязка': {
    name: 'Пиратская повязка Деда',
    sprite: '../levels/ded/items/pirate_eyepatch.png',
    description: '«А ты попробуй на два глаза в лупу посмотреть». Уважает чабан; пригодится на фото дачи.',
    category: 'memory', keep: true, carry: true, sourceLevel: 'ded'
  },
  'полевой_журнал': {
    name: 'Журнал Сани Кумысыча',
    sprite: '../levels/ded/items/field_journal.png',
    description: 'Сектор Hot Cat, старые фото лысого Деда и 27 красных крестиков «тут ловит Эмилия».',
    category: 'memory', keep: true, carry: true, sourceLevel: 'ded'
  },
  'расписка_алихана': {
    name: 'Расписка Алихана',
    sprite: '../levels/ded/items/alikhan_receipt.png',
    description: 'Три разных «верну завтра» одним почерком. Веский аргумент для арбитражного суда!',
    category: 'quest', keep: true, carry: false, sourceLevel: 'ded'
  }
};

const ITEM_CATALOG = new Map();
let CURRENT_LEVEL_ID = null;
let CURRENT_LEVEL_ITEMS = {};
const CROSS_FACTS_SET = new Set([
  'аркадий_накормлен', 'подарок_получен', 'cabj_согласился', 'сиги_куплены',
  'гумус_спасён', 'отдал_медведя', 'магзи_обмазан', 'чудовище_побеждено',
  'листр_проснулся', 'гвоздь_пойман', 'дед_спасён', 'эмилия_звонок',
  'журнал_изучен', 'гвоздь_изучен', 'схема_засад', 'гоша_достал_запасы', 'прорыв_ленты_пройден', 'уровень_пройден'
]);

function itemCategory(id, def) {
  if (isEnergyItem(id)) return 'energy';
  const meta = SHARED_ITEM_META[id];
  if (meta && meta.category) return meta.category;
  if (def && def.category) return def.category;
  if (def && def.carry) return 'carry';
  return 'quest';
}

function getCatalogDef(id) {
  const eDef = getEnergyDef(id);
  if (eDef) {
    return { name: eDef.name, sprite: eDef.sprite, description: eDef.description, category: 'energy', keep: true, carry: true, use: null, sourceLevel: eDef.level };
  }
  const cat = ITEM_CATALOG.get(id) || {};
  const meta = SHARED_ITEM_META[id] || {};
  if (!Object.keys(cat).length && !Object.keys(meta).length) return null;
  return {
    name: meta.name || cat.name || id,
    sprite: meta.sprite || cat.sprite || null,
    description: meta.description || cat.description || '',
    category: meta.category || cat.category || (meta.carry || cat.carry ? 'carry' : 'quest'),
    keep: Boolean(meta.keep !== undefined ? meta.keep : cat.keep),
    carry: Boolean(meta.carry !== undefined ? meta.carry : cat.carry),
    sourceLevel: meta.sourceLevel || cat.sourceLevel || null,
    use: cat.use || null
  };
}

function buildItemCatalog(levels) {
  ITEM_CATALOG.clear();
  const upsert = (id, def, srcLevel) => {
    if (!id || !def) return;
    const prev = ITEM_CATALOG.get(id) || {};
    ITEM_CATALOG.set(id, {
      ...prev,
      name: def.name || prev.name || id,
      sprite: def.sprite || prev.sprite || null,
      description: def.description || prev.description || '',
      category: def.category || prev.category || (def.carry ? 'carry' : 'quest'),
      keep: def.keep !== undefined ? Boolean(def.keep) : Boolean(prev.keep),
      carry: def.carry !== undefined ? Boolean(def.carry) : Boolean(prev.carry),
      sourceLevel: srcLevel || prev.sourceLevel || null
    });
  };
  (levels || []).forEach((level) => {
    Object.entries(level.items || {}).forEach(([id, def]) => {
      if (id.startsWith('_')) return;
      upsert(id, def, level.id);
    });
    (level.scenes || []).forEach((scene) => {
      (scene.items || []).forEach((it) => { if (it && it.id) upsert(it.id, it, level.id); });
    });
  });
  Object.entries(SHARED_ITEM_META).forEach(([id, meta]) => upsert(id, meta, meta.sourceLevel));
  ENERGY_CATALOG.forEach((e) => upsert(e.id, { ...e, category: 'energy', keep: true, carry: true }, e.level));
}

function isCarryItem(id, def) {
  const cat = itemCategory(id, def);
  return cat === 'energy' || cat === 'carry' || cat === 'memory' || Boolean(def && def.carry);
}

function emptyProfile() {
  return { version: 2, completed: [], energy: [], carry: [], memories: [], facts: {} };
}

function loadProfile() {
  try {
    const rawV2 = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (rawV2) {
      const p = JSON.parse(rawV2);
      const out = emptyProfile();
      out.completed = Array.isArray(p.completed) ? [...new Set(p.completed.filter((x) => typeof x === 'string'))] : [];
      out.energy = Array.isArray(p.energy) ? [...new Set(p.energy.filter(isEnergyItem))] : [];
      out.carry = Array.isArray(p.carry) ? [...new Set(p.carry.filter((x) => typeof x === 'string' && !isEnergyItem(x)))] : [];
      out.memories = Array.isArray(p.memories) ? [...new Set(p.memories.filter((x) => typeof x === 'string'))] : [];
      out.facts = p.facts && typeof p.facts === 'object' ? { ...p.facts } : {};
      return out;
    }
    const rawV1 = window.localStorage.getItem(CARRY_STORAGE_KEY);
    if (rawV1) {
      const parsed = JSON.parse(rawV1);
      const out = emptyProfile();
      const rawItems = Array.isArray(parsed.items) ? parsed.items.filter((x) => typeof x === 'string') : [];
      rawItems.forEach((id) => {
        if (id === 'энергетик_фольга' || id === 'энергетик_гумуса') return;
        const cat = itemCategory(id, (parsed.itemDefs || {})[id]);
        if (cat === 'energy' && !out.energy.includes(id)) out.energy.push(id);
        else if (cat === 'memory' && !out.memories.includes(id)) out.memories.push(id);
        else if (cat === 'carry' && !out.carry.includes(id)) out.carry.push(id);
      });
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(out));
      return out;
    }
    return emptyProfile();
  } catch (_) {
    return emptyProfile();
  }
}

function saveProfile(profile) {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch (_) { /* ignore disabled storage */ }
  if (typeof window !== 'undefined' && window.GameTracker && window.GameTracker.syncProfile) {
    window.GameTracker.syncProfile(profile, { levelId: CURRENT_LEVEL_ID });
  }
}

function hydrateItemDef(state, id, localRegistry) {
  const reg = localRegistry || CURRENT_LEVEL_ITEMS || {};
  const levelDef = reg[id];
  const catDef = getCatalogDef(id);
  const cur = (state.itemDefs || {})[id];
  if (!levelDef && !catDef && !cur) return null;
  const merged = {
    ...(cur || {}),
    ...(catDef ? {
      name: catDef.name,
      sprite: catDef.sprite,
      description: catDef.description,
      category: catDef.category,
      keep: catDef.keep,
      carry: catDef.carry,
      sourceLevel: catDef.sourceLevel
    } : {}),
    ...(levelDef ? {
      name: levelDef.name || (catDef && catDef.name) || (cur && cur.name) || id,
      sprite: levelDef.sprite || (catDef && catDef.sprite) || (cur && cur.sprite) || null,
      description: levelDef.description || (catDef && catDef.description) || (cur && cur.description) || '',
      category: levelDef.category || (catDef && catDef.category) || itemCategory(id, levelDef),
      use: levelDef.use !== undefined ? levelDef.use : ((cur && cur.use) || null),
      keep: levelDef.keep !== undefined ? Boolean(levelDef.keep) : Boolean((catDef && catDef.keep) || (cur && cur.keep)),
      carry: levelDef.carry !== undefined ? Boolean(levelDef.carry) : Boolean((catDef && catDef.carry) || (cur && cur.carry))
    } : { use: (cur && cur.use) || null })
  };
  state.itemDefs[id] = merged;
  return merged;
}

function loadCarryInventory() {
  const p = loadProfile();
  const items = [...new Set([...p.energy, ...p.carry, ...p.memories])];
  const itemDefs = {};
  items.forEach((id) => {
    const d = getCatalogDef(id);
    if (d) itemDefs[id] = d;
  });
  return { items, itemDefs, profile: p };
}

function saveCarryInventory(state) {
  const p = loadProfile();
  const eSet = new Set(p.energy);
  const cSet = new Set(p.carry);
  const mSet = new Set(p.memories);
  (state.items || []).forEach((id) => {
    if (id === 'энергетик_фольга' || id === 'энергетик_гумуса') return;
    const def = hydrateItemDef(state, id) || (state.itemDefs || {})[id];
    const cat = itemCategory(id, def);
    if (cat === 'energy') eSet.add(id);
    else if (cat === 'memory') mSet.add(id);
    else if (cat === 'carry') cSet.add(id);
  });
  if (CURRENT_LEVEL_ID === 'repkine' && state.flags && state.flags['уровень_пройден']) {
    if ((state.items || []).includes('курсыр')) cSet.add('остывший_курсыр');
  }
  p.energy = [...eSet];
  p.carry = [...cSet];
  p.memories = [...mSet];
  p.facts = { ...p.facts };
  const lid = CURRENT_LEVEL_ID || 'global';
  Object.keys(state.flags || {}).forEach((f) => {
    if (CROSS_FACTS_SET.has(f)) {
      p.facts[`${lid}.${f}`] = true;
      if (f === 'уровень_пройден' && CURRENT_LEVEL_ID && !p.completed.includes(CURRENT_LEVEL_ID)) {
        p.completed.push(CURRENT_LEVEL_ID);
      }
    }
  });
  if (state.counters && state.counters.beg_listr) {
    p.facts['listr.beg_listr'] = Math.max(p.facts['listr.beg_listr'] || 0, state.counters.beg_listr);
  }
  saveProfile(p);
}

function newLevelState(level) {
  if (level && level.id) {
    CURRENT_LEVEL_ID = level.id;
    CURRENT_LEVEL_ITEMS = level.items || {};
  }
  const { items, itemDefs, profile } = loadCarryInventory();
  const state = {
    money: 0, flags: {}, counters: {}, items: [...items], done: {},
    itemDefs: { ...itemDefs },
    dropped: {},
    profileFacts: { ...profile.facts },
    _startedAt: Date.now(),
    _runDeaths: 0
  };
  state.items.forEach((id) => hydrateItemDef(state, id, CURRENT_LEVEL_ITEMS));
  // Перенос некоторых важных прошлых фактов в локальные подсказки без блокировки прохождения.
  if (profile.facts['gumus.отдал_медведя']) state.flags['прошлое_отдал_медведя'] = true;
  if (profile.facts['ded.эмилия_звонок']) state.flags['прошлое_эмилия_звонок'] = true;
  return state;
}

/**
 * Условие — общий формат `if` из levels/cabj/tasks/README.md: работает на
 * выходах, актёрах, зонах взаимодействия, триггерах, предметах и вариантах
 * диалога. Пустое или отсутствующее условие истинно, все перечисленные
 * проверки должны выполниться одновременно.
 */
function checkCondition(state, cond) {
  if (!cond) return true;

  if (cond.flags && !cond.flags.every((f) => state.flags[f])) return false;
  if (cond.notFlags && cond.notFlags.some((f) => state.flags[f])) return false;
  if (cond.items && !cond.items.every((i) => state.items.includes(i))) return false;
  if (cond.notItems && cond.notItems.some((i) => state.items.includes(i))) return false;

  if (cond.counters) {
    for (const [key, expr] of Object.entries(cond.counters)) {
      if (!checkCounter(state.counters[key] || 0, expr)) return false;
    }
  }

  // Деньги сравниваются той же записью, что и счётчики: ">=99", "<170".
  // Отдельным полем, а не счётчиком, потому что кошелёк в состоянии один и
  // лежит рядом с ними: в кафе от него зависит, какой набор вообще можно взять.
  if (cond.money !== undefined && !checkCounter(state.money, cond.money)) return false;
  if (cond.allEnergy !== undefined || cond.notAllEnergy !== undefined) {
    const eOwned = new Set([...((state.items || []).filter(isEnergyItem)), ...((loadProfile().energy || []).filter(isEnergyItem))]);
    const hasAll = eOwned.size >= ENERGY_CATALOG.length;
    if (cond.allEnergy && !hasAll) return false;
    if (cond.notAllEnergy && hasAll) return false;
  }

  return true;
}

/** Сравнение счётчика: ">=3", "<2", "==0", "!=1". Голое число — тоже "==". */
function checkCounter(value, expr) {
  const m = /^(>=|<=|==|!=|<|>)?\s*(-?\d+)$/.exec(String(expr).trim());
  if (!m) {
    // Непонятную запись не угадываем: молчаливое «наверное, автор имел в виду
    // вот это» в разметке на семь локаций найти невозможно.
    console.warn(`[state] непонятное сравнение счётчика «${expr}»`);
    return false;
  }
  const [, op = '==', numStr] = m;
  const num = Number(numStr);
  switch (op) {
    case '>=': return value >= num;
    case '<=': return value <= num;
    case '!=': return value !== num;
    case '<': return value < num;
    case '>': return value > num;
    default: return value === num;
  }
}

/**
 * Изменение состояния — общий формат `set`. Применяется один раз, в момент
 * срабатывания. Отсутствующий `set` ничего не делает.
 */
function applyState(state, set) {
  if (!set) return;

  let dirty = false;
  (set.flags || []).forEach((f) => {
    const wasNew = !state.flags[f];
    state.flags[f] = true;
    if (CROSS_FACTS_SET.has(f)) dirty = true;
    if (wasNew && f === 'уровень_пройден' && typeof window !== 'undefined' && window.GameTracker) {
      window.GameTracker.track('level_complete', { levelId: CURRENT_LEVEL_ID });
    }
    if (wasNew && typeof window !== 'undefined' && window.GameUI) {
      if (f === 'гвоздь_изучен') window.GameUI.unlockAchievement('nail_science');
      if (f === 'эмилия_звонок') window.GameUI.unlockAchievement('emilia_call');
      if (f === 'касса_пройдена') window.GameUI.unlockAchievement('gosha_clean_cart');
      if (f === 'уровень_пройден') window.GameUI.unlockAchievement('first_level');
    }
  });
  (set.unflags || []).forEach((f) => { delete state.flags[f]; });

  if (set.items) {
    (set.items.add || []).forEach((i) => {
      hydrateItemDef(state, i);
      if (!state.items.includes(i)) {
        state.items.push(i);
        if (typeof window !== 'undefined' && window.GameAudio) {
          if (isEnergyItem(i)) window.GameAudio.energy();
          else window.GameAudio.pickup();
        }
        if (typeof window !== 'undefined' && window.GameUI && isEnergyItem(i)) {
          const eCnt = new Set(state.items.filter(isEnergyItem)).size;
          if (eCnt >= 5) window.GameUI.unlockAchievement('energy_half');
          if (eCnt >= ENERGY_CATALOG.length) window.GameUI.unlockAchievement('energy_all');
        }
        if (typeof window !== 'undefined' && window.GameTracker) {
          window.GameTracker.track('item_pickup', { levelId: CURRENT_LEVEL_ID, payload: { itemId: i } });
        }
      }
    });
    (set.items.remove || []).forEach((i) => {
      const idx = state.items.indexOf(i);
      if (idx !== -1) state.items.splice(idx, 1);
      // Явное удаление переносимого предмета должно удалять его и из профиля (если не энергон/память).
      if (!isEnergyItem(i)) {
        const p = loadProfile();
        const before = p.carry.length;
        p.carry = p.carry.filter((x) => x !== i);
        if (p.carry.length !== before) saveProfile(p);
      }
    });
    dirty = true;
  }

  if (set.counters) {
    for (const [key, expr] of Object.entries(set.counters)) {
      const next = applyCounterChange(state.counters[key] || 0, expr);
      if (next === null) {
        console.warn(`[state] непонятное изменение счётчика «${expr}»`);
        continue;
      }
      state.counters[key] = next;
      if (key === 'beg_listr') dirty = true;
    }
  }

  if (dirty) saveCarryInventory(state);
}

/** Изменение счётчика: "+1", "-1" — сдвиг; голое число — присвоить. */
function applyCounterChange(value, expr) {
  const m = /^([+-])?\s*(\d+)$/.exec(String(expr).trim());
  if (!m) return null;
  const [, sign, numStr] = m;
  const num = Number(numStr);
  if (sign === '+') return value + num;
  if (sign === '-') return value - num;
  return num;
}

/**
 * Предмет уже подобран (и, может, уже потрачен) — в любом из этих случаев
 * он на карте больше не появляется. Отдельно от `state.items`: тот теряет
 * запись при трате, а на дорогу предмет возвращаться не должен.
 */
function itemDone(state, id) {
  return Boolean(state.done[`item/${id}`]);
}

/**
 * Запись в `characters` уровня (задача 08) — строка, как раньше, либо объект
 * с условием входа в состав: `{ "id": "cabj", "if": { "flags": [...] } }`.
 * Строка эквивалентна отсутствию условия, то есть персонаж в составе сразу.
 */
function characterId(entry) {
  return typeof entry === 'string' ? entry : entry.id;
}
function characterCondition(entry) {
  return typeof entry === 'string' ? null : entry.if;
}

/** Текст для отладочной панели F1: флаги, счётчики, предметы одной строкой на раздел. */
function describeState(state) {
  const flags = Object.keys(state.flags).filter((f) => state.flags[f]);
  const counters = Object.entries(state.counters).map(([k, v]) => `${k}=${v}`);
  return [
    `Флаги: ${flags.join(', ') || '—'}`,
    `Счётчики: ${counters.join(', ') || '—'}`,
    `Предметы: ${state.items.join(', ') || '—'}`
  ].join('\n');
}

/**
 * Переход к сцене уровня по порядковому номеру. Тип сцены решает, какой
 * класс её отыграет; кончились сцены — возвращаемся в меню. spawnName —
 * имя точки появления из spawns той сцены; без него сцена берёт свой spawn.
 */
function themeForScene(levelId, sceneType) {
  if (sceneType === 'boss_arena') return 'boss';
  if (sceneType === 'horror_fp' || levelId === 'gumus') return 'horror';
  if (sceneType === 'night_drive') return 'drive';
  if (sceneType === 'cart_rush' || levelId === 'gosha') return 'gosha';
  if (sceneType === 'camel_chase' || sceneType === 'bomberman' || levelId === 'ded') return 'steppe';
  if (levelId === 'secret_vhs') return 'secret_vhs';
  if (levelId === 'cabj') return 'cabj';
  return 'field';
}

const CHAPTER_LABELS = {
  cabj: { num: 'ГЛАВА I', sub: 'Дым, турник и двор Курьяново' },
  gumus: { num: 'ГЛАВА III', sub: 'Шорохи за стеной и 5G-спектакль' },
  listr: { num: 'ГЛАВА IV', sub: 'Ночная дорога и белая Четырка' },
  ded: { num: 'ГЛАВА V', sub: 'Золото, степь и кумыс' },
  gosha: { num: 'ГЛАВА VI', sub: 'Ночная закупка и бездонный рюкзак' },
  secret_vhs: { num: 'СЕКРЕТНАЯ ГЛАВА', sub: '31 декабря 2017 — все 6 в сборе' }
};

function openScenePause(scene, extra) {
  if (typeof window === 'undefined' || !window.GameUI) {
    scene.scene.start('menu', { manifest: scene.ctx.manifest, levels: scene.ctx.levels });
    return;
  }
  const ex = extra || {};
  const ctx = scene.ctx || {};
  const lvl = ctx.level || {};
  const state = ctx.state || { flags: {} };
  const chars = (lvl.characters || [])
    .filter((entry) => typeof entry === 'string' || checkCondition(state, entry.if))
    .map((entry) => (typeof entry === 'string' ? entry : entry.id))
    .filter(Boolean);
  const goMenu = () => {
    if (window.GameTouch) window.GameTouch.setVisible(false);
    if (ex.beforeMenu) ex.beforeMenu();
    if (scene.overlay && scene.returnKey) scene.scene.stop(scene.returnKey);
    scene.scene.start('menu', { manifest: ctx.manifest, levels: ctx.levels });
  };
  window.GameUI.openPause({
    sceneTitle: (scene.config && scene.config.title) || lvl.title || '',
    characters: chars.length ? chars : ['repkine'],
    onRestart: ex.noRestart ? null : () => {
      if (ex.beforeRestart) ex.beforeRestart();
      if (scene.overlay && scene.returnKey) scene.scene.stop(scene.returnKey);
      scene.scene.restart();
    },
    onMenu: goMenu
  });
}

function finishLevelOrMenu(from, ctx) {
  const st = ctx && ctx.state ? ctx.state : null;
  const lvl = ctx && ctx.level ? ctx.level : null;
  const completed = Boolean(st && st.flags && st.flags['уровень_пройден']);
  const goMenu = () => {
    if (window.GameTouch) window.GameTouch.setVisible(false);
    from.scene.start('menu', { manifest: ctx.manifest, levels: ctx.levels });
  };
  if (!completed || !lvl || typeof window === 'undefined' || !window.GameUI) {
    goMenu();
    return;
  }
  window.GameUI.unlockAchievement('first_level');
  if ((st.counters && st.counters.beg_listr >= 100) || (st.profileFacts && st.profileFacts['listr.beg_listr'] >= 100)) {
    window.GameUI.unlockAchievement('beg_100');
  }
  const carried = loadCarryInventory().items;
  const allEnergy = new Set([...carried, ...(st.items || [])].filter(isEnergyItem));
  const levelEnergy = ENERGY_CATALOG.filter((e) => e.level === lvl.id && allEnergy.has(e.id)).length;
  const idx = (ctx.levels || []).findIndex((l) => l.id === lvl.id);
  const nextLvl = (ctx.levels || []).slice(idx + 1).find((l) =>
    (l.scenes || []).length > 0 && l.id !== 'forest-night' && (!l.requiresEnergy || allEnergy.size >= l.requiresEnergy)
  );
  window.GameUI.showLevelSummary({
    title: lvl.title,
    seconds: st._startedAt ? Math.round((Date.now() - st._startedAt) / 1000) : 0,
    deaths: st._runDeaths || 0,
    levelEnergy,
    totalEnergy: allEnergy.size,
    onNext: nextLvl ? () => startSceneAt(from, {
      manifest: ctx.manifest, levels: ctx.levels, level: nextLvl, state: newLevelState(nextLvl)
    }, 0) : null,
    onReplay: () => startSceneAt(from, {
      manifest: ctx.manifest, levels: ctx.levels, level: lvl, state: newLevelState(lvl)
    }, 0),
    onMenu: goMenu
  });
}

function startSceneAt(from, ctx, index, spawnName) {
  const scenes = ctx.level.scenes;
  if (index >= scenes.length) {
    finishLevelOrMenu(from, ctx);
    return;
  }
  const config = scenes[index];
  const key = SCENE_CLASS[config.type] || 'field';
  if (typeof window !== 'undefined' && window.GameTouch) window.GameTouch.setVisible(true);
  if (typeof window !== 'undefined' && window.GameAudio) {
    window.GameAudio.setTheme(themeForScene(ctx.level.id, config.type));
  }
  if (
    index === 0 && ctx.level.id !== 'repkine' && ctx.state && !ctx.state._chapterCardShown &&
    typeof window !== 'undefined' && window.GameUI && window.GameUI.showChapterCard
  ) {
    ctx.state._chapterCardShown = true;
    const meta = CHAPTER_LABELS[ctx.level.id] || { num: 'ГЛАВА', sub: '' };
    window.GameUI.showChapterCard({
      chapterLabel: meta.num,
      title: ctx.level.title || '',
      subtitle: meta.sub
    });
  }
  if (typeof window !== 'undefined' && window.GameTracker) {
    window.GameTracker.setLocation(ctx.level.id, config.id || `scene${index + 1}`);
    if (index === 0) window.GameTracker.track('level_start', { levelId: ctx.level.id, sceneId: config.id || 'scene1' });
    window.GameTracker.track('scene_enter', { levelId: ctx.level.id, sceneId: config.id || `scene${index + 1}`, payload: { type: config.type } });
  }
  from.scene.start(key, { ...ctx, config, index, spawnName });
}

/**
 * Переход по постоянному id локации — то, чем пользуются выходы. Индекс
 * сцены нужен всё равно: он используется как префикс ключей текстур.
 */
function startSceneById(from, ctx, id, spawnName) {
  const scenes = ctx.level.scenes;
  const index = scenes.findIndex((s) => s.id === id);
  if (index === -1) {
    console.warn(`[exits] нет сцены с id «${id}» на уровне «${ctx.level.id}»`);
    from.scene.start('menu', { manifest: ctx.manifest, levels: ctx.levels });
    return;
  }
  startSceneAt(from, ctx, index, spawnName);
}

// ---------------------------------------------------------------- загрузка

/** Общие ассеты грузятся один раз на всю игру, а не при каждом входе в уровень. */
class Preload extends Phaser.Scene {
  init(data) {
    this.manifest = data.manifest;
    this.levels = data.levels;
  }

  preload() {
    const label = this.add.text(WIDTH / 2, HEIGHT / 2, 'Загрузка…', {
      fontFamily: 'monospace', fontSize: '18px', color: '#ffffff'
    }).setOrigin(0.5).setAlpha(0.7);

    this.load.on('progress', (v) => label.setText(`Загрузка ${Math.round(v * 100)}%`));

    // Ключи текстур с именем персонажа — иначе кадры разных людей перетрут друг друга.
    for (const [name, data] of Object.entries(this.manifest.characters)) {
      for (const [dir, path] of Object.entries(data.idle || {})) {
        this.load.image(`${name}_idle_${dir}`, path);
      }
      for (const [dir, frames] of Object.entries(data.walk || {})) {
        frames.forEach((path, i) => this.load.image(`${name}_walk_${dir}_${i}`, path));
      }
    }

    // Действия грузятся листом, а не кадрами по одному: у перекура двадцать
    // четыре кадра, и это были бы двадцать четыре запроса вместо одного.
    for (const [name, data] of Object.entries(this.manifest.characters)) {
      for (const [action, meta] of Object.entries(data.actions || {})) {
        this.load.spritesheet(`${name}_action_${action}`, meta.sheet,
          { frameWidth: meta.width, frameHeight: meta.height });
      }
    }

    // Машины: по кадру на направление, циклов у них нет — колёса не анимированы.
    for (const [name, data] of Object.entries(this.manifest.vehicles || {})) {
      for (const [dir, path] of Object.entries(data.views || {})) {
        this.load.image(`vehicle_${name}_${dir}`, path);
      }
    }

    // Иконки энергонов и превью-фоны уровней для главного меню.
    ENERGY_CATALOG.forEach((e) => {
      if (e.sprite && !this.textures.exists(`energy_icon_${e.id}`)) {
        this.load.image(`energy_icon_${e.id}`, e.sprite);
      }
    });
    Object.entries(MENU_PREVIEWS).forEach(([id, path]) => {
      if (!this.textures.exists(`menu_bg_${id}`)) this.load.image(`menu_bg_${id}`, path);
    });
    // Общие пиксель-арт VFX-спрайты (одна загрузка на всю игру).
    const sharedVfx = {
      vfx_smarcha: '../levels/gumus/scenes/scene5/layers/smarcha_blob.png',
      vfx_smarcha_puddle: '../levels/gumus/scenes/scene5/layers/smarcha_puddle.png',
      vfx_dynamite: '../levels/ded/scenes/scene3/layers/dynamite_bundle.png',
      vfx_boom: '../levels/ded/scenes/scene3/layers/explosion_burst.png',
      vfx_arkady: '../levels/repkine/scenes/scene6/layers/arkady_gift.png',
      vfx_smoke: 'vfx/smoke_cloud.png',
      smoke: 'vfx/smoke_puff.png',
      smoke_fp: 'vfx/smoke_cloud.png'
    };
    Object.entries(sharedVfx).forEach(([k, path]) => {
      if (!this.textures.exists(k)) this.load.image(k, path);
    });
  }

  create() {
    this.buildAnimations();
    makeShadowTexture(this, 'shadow', 96, 32);
    makeGlowTexture(this, 'glow', 64);
    makeGlintTexture(this, 'glint', 16);
    makeDotTexture(this, 'dot', 2);
    makeSmokeTexture(this, 'smoke', 24);

    // Прямая ссылка вида game/?level=2 открывает уровень сразу, минуя меню:
    // при отладке так быстрее, чем каждый раз кликать по списку.
    const params = new URLSearchParams(location.search);
    const level = this.levels.find((l) => String(l.id) === params.get('level'));

    if (level) {
      const reqE = level.requiresEnergy || 0;
      const ownedE = new Set((loadProfile().energy || []).filter(isEnergyItem)).size;
      const isDev = params.get('dev') === '1';
      if (level.secret && reqE > 0 && ownedE < reqE && !isDev) {
        this.scene.start('menu', { manifest: this.manifest, levels: this.levels });
        return;
      }
      // ?scene=2 запускает уровень не с начала: чтобы не пересматривать заставку.
      const scene = Math.max(0, (parseInt(params.get('scene'), 10) || 1) - 1);
      startSceneAt(this, {
        manifest: this.manifest, levels: this.levels, level, state: newLevelState(level)
      }, scene);
    } else {
      this.scene.start('menu', { manifest: this.manifest, levels: this.levels });
    }
  }

  /** Циклы ходьбы и действия создаются один раз: менеджер анимаций общий на всю игру. */
  buildAnimations() {
    for (const [name, data] of Object.entries(this.manifest.characters)) {
      for (const dir of DIRECTIONS) {
        const frames = (data.walk || {})[dir];
        const key = `${name}_walk_${dir}`;
        if (!frames || frames.length < 2 || this.anims.exists(key)) continue;

        this.anims.create({
          key,
          frames: frames.map((_, i) => ({ key: `${name}_walk_${dir}_${i}` })),
          frameRate: WALK_FPS,
          repeat: -1
        });
      }

      // Темп действия задан в самой анимации: у перекура он свой, у подтягивания свой.
      for (const [action, meta] of Object.entries(data.actions || {})) {
        const key = `${name}_action_${action}`;
        if (this.anims.exists(key)) continue;

        this.anims.create({
          key,
          frames: this.anims.generateFrameNumbers(key, { start: 0, end: meta.frames - 1 }),
          frameRate: meta.fps || WALK_FPS,
          repeat: meta.once ? 0 : -1
        });
      }
    }
  }
}

// ------------------------------------------------------------------- меню

/**
 * Список уровней текстом. Титульный экран с фоном и кнопкой Play появится
 * позже: он показывает название игры, а названия у игры пока нет.
 */
class Menu extends Phaser.Scene {
  init(data) {
    this.manifest = data.manifest;
    this.levels = data.levels;
  }

  create() {
    if (typeof window !== 'undefined' && window.GameTouch) window.GameTouch.setVisible(false);
    if (typeof window !== 'undefined' && window.GameAudio) {
      window.GameAudio.setTheme('menu');
      HorrorAudio.muted = window.GameAudio.isMuted();
    }
    this.lockToast = null;

    const prof = loadProfile();
    const completedSet = new Set(prof.completed || []);
    const carried = loadCarryInventory().items;
    const collectedIds = new Set(carried.filter(isEnergyItem));
    const energyTotal = ENERGY_CATALOG.length;

    // Тёмный обсидиановый фон + виньетка + редкие искры/пепел в стиле тёмного фэнтези.
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x07060a, 1).setOrigin(0, 0).setDepth(-25);
    const defaultBg = this.textures.exists('menu_bg_cover') ? 'menu_bg_cover'
      : (this.textures.exists('menu_bg_cabj') ? 'menu_bg_cabj' : null);
    const bgImg = defaultBg
      ? this.add.image(WIDTH / 2, HEIGHT / 2, defaultBg).setOrigin(0.5).setDisplaySize(WIDTH, HEIGHT).setAlpha(0.72).setDepth(-20)
      : null;
    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x060509, 0.48).setOrigin(0, 0).setDepth(-15);
    makeVignetteTexture(this, 'menu_vignette', WIDTH, HEIGHT);
    this.add.image(0, 0, 'menu_vignette').setOrigin(0, 0).setAlpha(0.76).setDepth(-14);
    if (this.textures.exists('dot')) {
      this.add.particles(0, 0, 'dot', {
        lifespan: { min: 4200, max: 8500 },
        speedX: { min: -10, max: 14 },
        speedY: { min: -24, max: -9 },
        scale: { min: 0.6, max: 1.5 },
        alpha: { start: 0.36, end: 0, ease: 'Sine.easeIn' },
        tint: 0xd9a852,
        frequency: 260,
        quantity: 1,
        maxAliveParticles: 24,
        blendMode: Phaser.BlendModes.ADD,
        emitZone: { type: 'random', source: new Phaser.Geom.Rectangle(0, HEIGHT * 0.45, WIDTH, HEIGHT * 0.58) }
      }).setDepth(-12);
    }
    this.add.rectangle(0, 0, WIDTH, 60, 0x08070b, 0.86).setOrigin(0, 0).setDepth(-10);
    this.add.rectangle(0, 60, WIDTH, 1, 0x3a2f24, 0.9).setOrigin(0, 0).setDepth(-9);

    // Верхняя панель: рейтинг, звук, статистика, игрок.
    const topBtn = (x, label, color, ox, cb) => {
      const t = this.add.text(x, 20, label, { fontFamily: 'monospace', fontSize: '14px', color })
        .setOrigin(ox, 0).setInteractive({ useHandCursor: true }).setDepth(5);
      t.on('pointerover', () => { t.setColor('#fff2cf'); if (window.GameAudio) window.GameAudio.hover(); });
      t.on('pointerout', () => t.setColor(color));
      t.on('pointerdown', () => { if (window.GameAudio) window.GameAudio.click(); cb(); });
      return t;
    };
    topBtn(22, '🏆 Рейтинг', '#e8c273', 0, () => { if (window.GameUI) window.GameUI.openLeaderboard(); });
    const muteBtn = topBtn(142, (window.GameAudio && window.GameAudio.isMuted()) ? '🔇 Звук: выкл' : '🔊 Звук: вкл', '#b6becd', 0, () => {
      if (window.GameAudio) {
        const m = window.GameAudio.toggleMute();
        muteBtn.setText(m ? '🔇 Звук: выкл' : '🔊 Звук: вкл');
      }
    });
    topBtn(290, '📊 Статистика', '#c4ae88', 0, () => window.open('stats.html', '_blank'));
    topBtn(430, '⛶ Полный экран', '#b6becd', 0, () => {
      if (window.GameUI && window.GameUI.toggleFullscreen) window.GameUI.toggleFullscreen();
    });

    const activePlayer = (typeof window !== 'undefined' && window.GameTracker && window.GameTracker.getPlayer)
      ? window.GameTracker.getPlayer()
      : null;
    const pLabel = activePlayer
      ? `👤 ${activePlayer.displayName}  [сменить]`
      : '👤 Войти / выбрать игрока';
    topBtn(WIDTH - 22, pLabel, '#e8c273', 1, () => {
      if (window.GameTracker) {
        window.GameTracker.openAuthModal(() => this.scene.restart({ manifest: this.manifest, levels: this.levels }));
      }
    });
    if (typeof window !== 'undefined' && window.GameTracker && window.GameTracker.maybePromptOnMenu) {
      window.GameTracker.maybePromptOnMenu(() => this.scene.restart({ manifest: this.manifest, levels: this.levels }));
    }
    if (typeof window !== 'undefined' && window.GameTracker && window.GameTracker.setMenuRefresh) {
      window.GameTracker.setMenuRefresh(() => {
        if (this.scene && this.scene.isActive('menu')) {
          this.scene.restart({ manifest: this.manifest, levels: this.levels });
        }
      });
    }

    // Заголовок и кнопка «Продолжить» на первый непройденный уровень.
    this.add.text(WIDTH / 2, 86, 'ПАЦАНЫ', {
      fontFamily: 'monospace', fontSize: '36px', color: '#ebc575', fontStyle: 'bold'
    }).setOrigin(0.5).setShadow(0, 3, '#000000', 6, true, true);
    this.add.text(WIDTH / 2, 114, '─── ✦  Выбери главу  ✦ ───', {
      fontFamily: 'monospace', fontSize: '13px', color: '#9e927e'
    }).setOrigin(0.5);

    const storyLevels = this.levels.filter((l) => (l.scenes || []).length > 0 && !l.secret && l.id !== 'forest-night');
    const storyOpen = (lvl) => {
      const sIdx = storyLevels.indexOf(lvl);
      if (sIdx <= 0) return true;
      return completedSet.has(storyLevels[sIdx - 1].id);
    };
    const nextLevel = storyLevels.find((l) => !completedSet.has(l.id) && storyOpen(l))
      || storyLevels[storyLevels.length - 1]
      || this.levels.find((l) => (l.scenes || []).length > 0 && (!l.secret || collectedIds.size >= (l.requiresEnergy || 0)));
    if (nextLevel) {
      const cbg = this.add.rectangle(WIDTH / 2, 146, 336, 34, 0x281b13, 0.96)
        .setStrokeStyle(2, 0xd4a44c).setInteractive({ useHandCursor: true });
      const ctxt = this.add.text(WIDTH / 2, 146, `▶ Продолжить: ${nextLevel.title.split(':')[0]}`, {
        fontFamily: 'monospace', fontSize: '14px', color: '#f7e4b2'
      }).setOrigin(0.5);
      cbg.on('pointerover', () => { cbg.setFillStyle(0x3d291b).setStrokeStyle(2, 0xf0c774); if (window.GameAudio) window.GameAudio.hover(); });
      cbg.on('pointerout', () => cbg.setFillStyle(0x281b13).setStrokeStyle(2, 0xd4a44c));
      cbg.on('pointerdown', () => { if (window.GameAudio) window.GameAudio.click(); this.enter(nextLevel); });
      void ctxt;
    }

    const listTop = 188;
    const rowStep = 40;
    this.levels.forEach((level, i) => {
      const position = i + 1;
      const ready = (level.scenes || []).length > 0;
      const req = level.requiresEnergy || 0;
      const unlockedEnergy = !req || collectedIds.size >= req;
      const isDone = completedSet.has(level.id);

      const sIdx = storyLevels.indexOf(level);
      const prevStory = sIdx > 0 ? storyLevels[sIdx - 1] : null;
      const lockedSeq = Boolean(ready && !level.secret && prevStory && !completedSet.has(prevStory.id));
      const lockedSecret = Boolean(level.secret && !unlockedEnergy);
      const lockedAny = lockedSeq || lockedSecret;

      const mark = isDone ? '✓ ' : (lockedAny ? '🔒 ' : (level.secret ? '★ ' : ''));
      const label = lockedSecret
        ? `${position}.  ${mark}??? — Секретная глава (⚡${collectedIds.size}/${req})`
        : `${position}.  ${mark}${level.title}${ready ? '' : ' — в работе'}${level.secret && unlockedEnergy ? ' — ОТКРЫТО!' : ''}`;
      const baseColor = isDone ? '#8bc996' : (lockedSeq ? '#635d58' : (lockedSecret ? '#6a6054' : (level.secret ? '#ebc575' : (ready ? '#e6dcc8' : '#6c645a'))));

      const rowBg = this.add.rectangle(WIDTH / 2, listTop + i * rowStep, 860, 34, lockedSeq ? 0x0a090d : 0x0d0b11, lockedSeq ? 0.62 : 0.78)
        .setStrokeStyle(1, isDone ? 0x3b6346 : (lockedSeq ? 0x221e1c : 0x2f2822));
      const row = this.add.text(WIDTH / 2 - 410, listTop + i * rowStep, label, {
        fontFamily: 'monospace', fontSize: '18px', color: baseColor
      }).setOrigin(0, 0.5);
      const prevNum = prevStory ? this.levels.indexOf(prevStory) + 1 : 0;
      const meta = isDone ? 'Пройден' : (lockedSecret ? `нужно ${req}/${req} ⚡` : (lockedSeq ? `пройди гл. ${prevNum}` : (level.author || '')));
      this.add.text(WIDTH / 2 + 410, listTop + i * rowStep, meta, {
        fontFamily: 'monospace', fontSize: '12px', color: isDone ? '#78b885' : (lockedSeq ? '#665d57' : '#857a6b')
      }).setOrigin(1, 0.5);

      const launchable = ready && !lockedAny;
      rowBg.setInteractive({ useHandCursor: launchable });
      rowBg.on('pointerover', () => {
        if (launchable) {
          rowBg.setFillStyle(0x211917, 0.92).setStrokeStyle(1, 0xd9a852);
          row.setColor('#fff2d4');
          if (bgImg && this.textures.exists(`menu_bg_${level.id}`)) bgImg.setTexture(`menu_bg_${level.id}`);
        } else {
          rowBg.setFillStyle(0x131016, 0.76).setStrokeStyle(1, 0x4b4139);
          row.setColor(lockedSeq ? '#887f78' : '#b8aa95');
        }
        if (window.GameAudio) window.GameAudio.hover();
      });
      rowBg.on('pointerout', () => {
        rowBg.setFillStyle(lockedSeq ? 0x0a090d : 0x0d0b11, lockedSeq ? 0.62 : 0.78)
          .setStrokeStyle(1, isDone ? 0x3b6346 : (lockedSeq ? 0x221e1c : 0x2f2822));
        row.setColor(baseColor);
        if (bgImg && defaultBg) bgImg.setTexture(defaultBg);
      });
      if (launchable) {
        rowBg.on('pointerdown', () => { if (window.GameAudio) window.GameAudio.click(); this.enter(level); });
        this.input.keyboard.on(`keydown-${keyNameForDigit(position)}`, () => this.enter(level));
      } else if (lockedAny) {
        const warnMsg = lockedSecret
          ? `🔒 Секрет заперт! Собери все ${req}/${req} энергонов (сейчас ${collectedIds.size}/${req}).`
          : `🔒 Сначала пройди «${prevStory.title}»!`;
        const warnLock = () => {
          if (window.GameAudio) window.GameAudio.fail();
          if (this.lockToast && this.lockToast.scene) this.lockToast.destroy();
          const toast = this.add.text(WIDTH / 2, HEIGHT - 54, warnMsg, {
              fontFamily: 'monospace', fontSize: '15px', color: '#ffcf7a',
              backgroundColor: '#1a1114ee', padding: { x: 14, y: 6 }
            }).setOrigin(0.5).setDepth(50);
          this.lockToast = toast;
          this.tweens.add({ targets: toast, alpha: 0, delay: 1800, duration: 500, onComplete: () => { if (toast && toast.scene && toast.active) toast.destroy(); if (this.lockToast === toast) this.lockToast = null; } });
        };
        rowBg.on('pointerdown', warnLock);
        this.input.keyboard.on(`keydown-${keyNameForDigit(position)}`, warnLock);
      }
    });

    // Витрина коллекции с настоящими спрайтами банок (собранные цветные, несобранные силуэтом).
    const boxY = Math.max(478, listTop + this.levels.length * rowStep + 14);
    const boxW = 1168;
    const boxH = 178;
    const bx = Math.round((WIDTH - boxW) / 2);
    this.add.rectangle(bx, boxY, boxW, boxH, 0x0a090e, 0.94).setOrigin(0, 0)
      .setStrokeStyle(2, collectedIds.size >= energyTotal ? 0xd9a852 : 0x382f25);
    this.add.text(WIDTH / 2, boxY + 14,
      `⚡ КОЛЛЕКЦИЯ ЭНЕРГОНОВ: ${collectedIds.size} / ${energyTotal}${collectedIds.size >= energyTotal ? ' — СЕКРЕТ ОТКРЫТ!' : ''}`, {
        fontFamily: 'monospace', fontSize: '15px',
        color: collectedIds.size >= energyTotal ? '#ebc575' : '#d6cbb6'
      }).setOrigin(0.5);
    const barW = 360;
    const barX = Math.round(WIDTH / 2 - barW / 2);
    const barY = boxY + 29;
    this.add.rectangle(barX, barY, barW, 6, 0x1a1720, 1).setOrigin(0, 0).setStrokeStyle(1, 0x3b3228);
    const pct = Math.min(1, collectedIds.size / Math.max(1, energyTotal));
    if (pct > 0) {
      this.add.rectangle(barX + 1, barY + 1, Math.max(4, Math.round((barW - 2) * pct)), 4,
        collectedIds.size >= energyTotal ? 0xffd268 : 0xd9a852, 1).setOrigin(0, 0);
    }

    const groups = [
      { key: 'cabj', title: '1. Курьяново' },
      { key: 'repkine', title: '2. Школа' },
      { key: 'gumus', title: '3. Хоррор' },
      { key: 'listr', title: '4. Озеро' },
      { key: 'ded', title: '5. Казахстан' },
      { key: 'gosha', title: '6. Лента' }
    ];
    groups.forEach((grp, gi) => {
      const gx = bx + 18 + gi * 190;
      this.add.text(gx + 86, boxY + 42, grp.title, {
        fontFamily: 'monospace', fontSize: '13px', color: '#9c907e'
      }).setOrigin(0.5, 0);
      const cans = ENERGY_CATALOG.filter((e) => e.level === grp.key);
      cans.forEach((can, ci) => {
        const has = collectedIds.has(can.id);
        const cx = gx + 44 + ci * 82;
        const cy = boxY + 104;
        this.add.rectangle(cx, cy + 8, 72, 82, has ? 0x16241a : 0x110f15, 0.92)
          .setStrokeStyle(1, has ? 0x6b9e70 : 0x2f2822);
        const texKey = `energy_icon_${can.id}`;
        if (this.textures.exists(texKey)) {
          const ic = this.add.image(cx, cy, texKey).setOrigin(0.5);
          const s = Math.min(44 / ic.width, 50 / ic.height);
          ic.setScale(s);
          if (!has) ic.setTint(0x09080c).setAlpha(0.5);
        }
        this.add.text(cx, cy + 36, has ? can.name.split(' ')[0] : '???', {
          fontFamily: 'monospace', fontSize: '10px', color: has ? '#96d4a0' : '#5e554a'
        }).setOrigin(0.5);
      });
    });

    this.add.text(WIDTH / 2, HEIGHT - 28,
      'Цифры 1–7 или мышь — запуск  •  Esc в игре — пауза и способности  •  M — звук', {
        fontFamily: 'monospace', fontSize: '13px', color: '#827768'
      }).setOrigin(0.5);
  }

  enter(level) {
    // Состояние заводится на входе в уровень: начатый заново уровень начинается
    // и с пустым кошельком.
    startSceneAt(this, {
      manifest: this.manifest, levels: this.levels, level, state: newLevelState(level)
    }, 0);
  }
}

// --------------------------------------------------------------- заставка

/**
 * Катсцена собирается из статичных слоёв, а живёт за счёт кода: машина едет
 * и потряхивается, лес качается, звёзды мерцают, летят светлячки и листья,
 * из выхлопной трубы идёт дым. Так десять секунд движения весят килобайты,
 * а не мегабайты видео, и любое число правится в scene.json без перерисовки.
 */
class Cutscene extends Phaser.Scene {
  init(data) {
    // state переносится дальше без изменений: заставка на деньги и флаги не влияет,
    // но обязана донести их до следующей сцены.
    this.ctx = {
      manifest: data.manifest, levels: data.levels, level: data.level, state: data.state
    };
    this.config = data.config;
    this.index = data.index;
    this.done = false;
  }

  preload() {
    const p = `${this.ctx.level.id}_${this.index}`;
    for (const [name, path] of Object.entries(this.config.layers)) {
      if (!this.textures.exists(`${p}_${name}`)) this.load.image(`${p}_${name}`, path);
    }
  }

  create() {
    const p = `${this.ctx.level.id}_${this.index}`;
    const cfg = this.config;

    this.add.image(0, 0, `${p}_sky`).setOrigin(0, 0);
    this.stars = this.makeStars(cfg.stars);
    this.makeMoon(cfg.moon, `${p}_moon`);
    this.strips = this.makeForestStrips(cfg.forestSway, `${p}_forest`);
    this.fireflies = this.makeFireflies(cfg.fireflies);
    this.leaves = this.makeLeaves(cfg.leaves);
    this.add.image(0, 0, `${p}_ground`).setOrigin(0, 0);

    // Машина, её фары и дым живут одной группой: у всех общая координата.
    this.car = this.add.image(0, cfg.car.roadY, `${p}_car`).setOrigin(0.5, 1);
    this.carX = -this.car.width;

    // Свет фары рисуется кодом, а не запечён в спрайт: так он не обрезается
    // рамкой картинки, светит на нужную длину и может мигать.
    this.beam = [
      { img: this.glowSprite(0xffe2a0, 300, 74), alpha: 0.16, ahead: 150, lift: 20 },
      { img: this.glowSprite(0xffe6ae, 170, 52), alpha: 0.28, ahead: 78, lift: 20 },
      { img: this.glowSprite(0xfff2cf, 44, 26), alpha: 0.75, ahead: 6, lift: 20 }
    ];
    this.roadPool = this.glowSprite(0xffdc96, 240, 40);
    this.taillight = this.glowSprite(0xff3020, 60, 34);

    this.smoke = [];
    this.smokeTimer = 0;
    this.vapeTimer = 0;
    this.elapsed = 0;

    if (Array.isArray(cfg.subtitles) && cfg.subtitles.length) {
      const bar = this.add.rectangle(WIDTH / 2, HEIGHT - 68, 980, 66, 0x090d16, 0.88)
        .setStrokeStyle(2, 0x5a7ab8).setDepth(5000).setVisible(false);
      const spTxt = this.add.text(WIDTH / 2 - 468, HEIGHT - 92, '', {
        fontFamily: 'monospace', fontSize: '14px', color: '#ffe07a'
      }).setDepth(5001).setVisible(false);
      const bodyTxt = this.add.text(WIDTH / 2 - 468, HEIGHT - 72, '', {
        fontFamily: 'monospace', fontSize: '19px', color: '#f0f5ff', wordWrap: { width: 936 }
      }).setDepth(5001).setVisible(false);
      cfg.subtitles.forEach((sub) => {
        this.time.delayedCall((sub.at || 0) * 1000, () => {
          if (this.done) return;
          bar.setVisible(true);
          spTxt.setText(sub.speaker ? `${sub.speaker}:` : '').setVisible(true);
          bodyTxt.setText(sub.text || '').setVisible(true);
          this.time.delayedCall((sub.duration || 3.0) * 1000, () => {
            if (bodyTxt.text === (sub.text || '')) {
              bar.setVisible(false);
              spTxt.setVisible(false);
              bodyTxt.setVisible(false);
            }
          });
        });
      });
    }

    this.add.text(WIDTH - 12, HEIGHT - 12, 'Пробел — пропустить', {
      fontFamily: 'monospace', fontSize: '12px', color: '#ffffff'
    }).setOrigin(1, 1).setAlpha(0.35);

    this.input.keyboard.on('keydown-SPACE', () => this.finish());
    this.input.keyboard.on('keydown-ESC', () => openScenePause(this));
  }

  /** Заготовка светящегося пятна: фары, ореол луны, светлячки, дым. */
  glowSprite(tint, w, h) {
    return this.add.image(0, 0, 'glow')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(tint)
      .setDisplaySize(w, h);
  }

  /** Звёзды дорисовываются точками поверх пустого неба: только так они мерцают. */
  makeStars(cfg) {
    const stars = [];
    // Холодные и чуть тёплые оттенки вперемешку: одинаково белые звёзды выглядят мёртво.
    const tints = [0xffffff, 0xdfe8ff, 0xbcd2ff, 0xfff0d0, 0xffd9c0];
    for (let i = 0; i < (cfg?.count || 0); i++) {
      const big = Math.random() < 0.18;
      const img = this.add.image(Phaser.Math.Between(0, WIDTH),
                                 Phaser.Math.Between(8, cfg.areaHeight), 'dot')
        .setTint(Phaser.Utils.Array.GetRandom(tints));
      if (big) img.setScale(1.6);
      stars.push({
        img,
        big,
        phase: Math.random() * Math.PI * 2,
        speed: Phaser.Math.FloatBetween(0.5, 2.6),
        base: Phaser.Math.FloatBetween(0.35, 0.9)
      });
    }
    return stars;
  }

  /** Луна: сам диск плюс дышащий ореол под ним. */
  makeMoon(cfg, key) {
    if (!cfg || !this.textures.exists(key)) return;
    const disc = this.textures.get(key).source[0];

    this.moonHalo = this.glowSprite(Number(cfg.haloColor), disc.width * cfg.haloScale,
                                    disc.height * cfg.haloScale)
      .setPosition(cfg.x, cfg.y).setAlpha(0.30);
    this.moon = this.add.image(cfg.x, cfg.y, key);
    this.moonCfg = cfg;
  }

  /**
   * Лес режется на горизонтальные полосы одной и той же текстуры.
   * Полосы у земли стоят неподвижно, верхние качаются сильнее всего, а фаза
   * смещается с высотой — получается волна ветра по макушкам. Сдвиг картинки
   * целиком, который был раньше, читался как рывок, а не как ветер.
   */
  makeForestStrips(cfg, key) {
    if (!cfg) return [{ img: this.add.image(0, 0, key).setOrigin(0, 0), amp: 0, phase: 0 }];

    const strips = [];
    const step = (cfg.baseY - cfg.topY) / cfg.strips;

    // Неподвижное основание: стволы и подлесок ниже baseY.
    this.add.image(0, 0, key).setOrigin(0, 0)
      .setCrop(0, cfg.baseY, WIDTH, HEIGHT - cfg.baseY);
    // И всё, что выше макушек, — тоже без движения.
    this.add.image(0, 0, key).setOrigin(0, 0).setCrop(0, 0, WIDTH, cfg.topY);

    for (let i = 0; i < cfg.strips; i++) {
      const y = cfg.topY + i * step;
      const img = this.add.image(0, 0, key).setOrigin(0, 0)
        .setCrop(0, y, WIDTH, step + 1);
      // Ближе к макушкам — сильнее, по квадрату: у земли ветка почти не ходит.
      const t = 1 - i / cfg.strips;
      strips.push({ img, amp: cfg.amplitude * t * t, phase: t * 2.4 });
    }
    return strips;
  }

  makeFireflies(cfg) {
    const flies = [];
    for (let i = 0; i < (cfg?.count || 0); i++) {
      const x = Phaser.Math.Between(0, WIDTH);
      const y = Phaser.Math.Between(cfg.areaTop, cfg.areaBottom);
      const img = this.add.image(x, y, 'glow')
        .setBlendMode(Phaser.BlendModes.ADD).setTint(0xc8ff8a).setDisplaySize(7, 7);
      flies.push({
        img, baseX: x, baseY: y,
        phase: Math.random() * Math.PI * 2,
        speed: Phaser.Math.FloatBetween(0.25, 0.7),
        driftX: Phaser.Math.FloatBetween(12, 34),
        driftY: Phaser.Math.FloatBetween(6, 18)
      });
    }
    return flies;
  }

  makeLeaves(cfg) {
    const leaves = [];
    for (let i = 0; i < (cfg?.count || 0); i++) {
      const img = this.add.image(Phaser.Math.Between(0, WIDTH),
                                 Phaser.Math.Between(360, 620), 'dot')
        .setTint(0x9fb6a6).setAlpha(Phaser.Math.FloatBetween(0.25, 0.6));
      leaves.push({
        img,
        vx: Phaser.Math.FloatBetween(14, 34),
        vy: Phaser.Math.FloatBetween(4, 12),
        phase: Math.random() * Math.PI * 2
      });
    }
    return leaves;
  }

  update(time, delta) {
    const dt = delta / 1000;
    this.elapsed += dt;
    const cfg = this.config;

    // Ветер идёт волной снизу вверх: каждая полоса леса качается со своей
    // амплитудой и своим сдвигом фазы.
    const sway = cfg.forestSway;
    if (sway) {
      const w = (this.elapsed / sway.period) * Math.PI * 2;
      this.strips.forEach((s) => { s.img.x = Math.sin(w + s.phase) * s.amp; });
    }

    const st = cfg.stars || {};
    const lo = st.twinkleMin ?? 0.15;
    const hi = st.twinkleMax ?? 1;
    this.stars.forEach((s) => {
      // Две несовпадающие волны вместо одной: мигание перестаёт быть метрономом.
      const a = 0.5 + 0.5 * Math.sin(this.elapsed * s.speed + s.phase);
      const b = 0.5 + 0.5 * Math.sin(this.elapsed * s.speed * 0.37 + s.phase * 2);
      s.img.setAlpha(Phaser.Math.Clamp(lo + (hi - lo) * s.base * (0.35 * a + 0.65 * a * b), 0, 1));
      if (s.big) s.img.setScale(1.4 + 0.5 * a);
    });

    if (this.moon) {
      const m = this.moonCfg;
      const pulse = Math.sin((this.elapsed / m.pulsePeriod) * Math.PI * 2);
      this.moonHalo.setAlpha(0.30 + m.pulseDepth * pulse);
      this.moonHalo.setScale(this.moonHalo.scaleX * (1 + 0.0006 * pulse));
      this.moon.setAlpha(0.95 + 0.05 * pulse);
    }

    this.fireflies.forEach((f) => {
      f.img.x = f.baseX + Math.sin(this.elapsed * f.speed + f.phase) * f.driftX;
      f.img.y = f.baseY + Math.cos(this.elapsed * f.speed * 0.7 + f.phase) * f.driftY;
      f.img.setAlpha(0.25 + 0.6 * Math.max(0, Math.sin(this.elapsed * f.speed * 2.1 + f.phase)));
    });

    this.leaves.forEach((l) => {
      l.img.x += l.vx * dt;
      l.img.y += l.vy * dt + Math.sin(this.elapsed * 2 + l.phase) * 0.15;
      if (l.img.x > WIDTH + 4) { l.img.x = -4; l.img.y = Phaser.Math.Between(360, 620); }
    });

    this.updateCar(dt);
  }

  updateCar(dt) {
    const car = this.config.car;
    this.carX += car.speed * dt;

    // Тряска — только видимое смещение, вертикальное и на пиксель-другой.
    const shake = Math.sin(this.elapsed * car.shakeSpeed) * car.shakeAmplitude
                + Math.sin(this.elapsed * car.shakeSpeed * 2.7) * car.shakeAmplitude * 0.4;

    this.car.setPosition(Math.round(this.carX), Math.round(car.roadY + shake));

    const half = this.car.width / 2;
    const flicker = 1 - Math.random() * (car.headlightFlicker || 0);
    const nose = this.car.x + half;

    this.beam.forEach((b) => {
      b.img.setPosition(nose + b.ahead, this.car.y - b.lift + shake).setAlpha(b.alpha * flicker);
    });
    // Пятно света на дороге под лучом: без него фара светит в пустоту.
    this.roadPool.setPosition(nose + 90, this.car.y - 4).setAlpha(0.22 * flicker);
    this.taillight.setPosition(this.car.x - half + 8, this.car.y - 30 + shake).setAlpha(0.45 * flicker);

    this.emitSmoke(dt, this.car.x - half + 6, this.car.y - 6);
    if (this.config.hotboxSmoke) {
      this.vapeTimer -= dt;
      if (this.vapeTimer <= 0) {
        this.vapeTimer = 0.09;
        const puff = this.add.image(this.car.x - 18, this.car.y - 44 + shake, 'glow')
          .setTint(0xf2f6ff).setDisplaySize(16, 16).setAlpha(0.55);
        this.smoke.push({ img: puff, life: 0, ttl: Phaser.Math.FloatBetween(1.1, 1.9),
                          vx: Phaser.Math.FloatBetween(-48, -22), vy: Phaser.Math.FloatBetween(-26, -10) });
      }
    }
    this.updateSmoke(dt);

    // Конец сцены: машина ушла за правый край кадра целиком.
    if (this.carX - half > WIDTH) this.finish();
  }

  emitSmoke(dt, x, y) {
    this.smokeTimer -= dt;
    if (this.smokeTimer > 0) return;
    this.smokeTimer = 0.07;

    const puff = this.add.image(x, y, 'glow')
      .setTint(0x8a8f96)
      .setDisplaySize(10, 10)
      .setAlpha(0.35);
    this.smoke.push({ img: puff, life: 0, ttl: Phaser.Math.FloatBetween(0.9, 1.6),
                      vx: Phaser.Math.FloatBetween(-26, -12), vy: Phaser.Math.FloatBetween(-16, -6) });
  }

  updateSmoke(dt) {
    this.smoke = this.smoke.filter((s) => {
      s.life += dt;
      if (s.life >= s.ttl) { s.img.destroy(); return false; }
      const k = s.life / s.ttl;
      s.img.x += s.vx * dt;
      s.img.y += s.vy * dt;
      s.img.setDisplaySize(10 + k * 26, 10 + k * 26).setAlpha(0.35 * (1 - k));
      return true;
    });
  }

  finish() {
    if (this.done) return;   // и клавишей, и по концу пути — сработать должно один раз
    this.done = true;
    this.cameras.main.fadeOut(450, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () =>
      startSceneAt(this, this.ctx, this.index + 1));
  }
}

// ------------------------------------------------------------------ кадр

/**
 * Сцена-кадр: фон, поверх него слои, и движение, которое считает код по числам
 * из `scene.json`. Тем же принципом собрана заставка первого уровня, но та
 * написана под свой лес с машиной, а этот тип не знает про содержимое вовсе:
 * слой едет из точки в точку, растёт или уменьшается по дороге и может быть
 * обрезан прямоугольником — так автобус проезжает за окном кафе, а не поверх
 * стены.
 *
 * ```jsonc
 * {
 *   "type": "still",
 *   "background": "…/table.png",
 *   "duration": 7200,               // сколько кадр держится, потом сам уходит
 *   "layers": [
 *     { "image": "…/bus.png", "x": -160, "y": 250, "height": 190,
 *       "move": { "to": { "x": 1440 }, "delay": 1400, "duration": 4200 },
 *       "clip": { "x": 470, "y": 90, "w": 420, "h": 300 } },
 *     { "anim": "repkine_walk_up", "x": 640, "y": 640, "height": 150,
 *       "move": { "to": { "x": 620, "y": 300 }, "duration": 6000, "height": 70 } }
 *   ],
 *   "next": { "to": "cafe_front", "spawn": "from_cafe_door" }
 * }
 * ```
 *
 * `anim` вместо `image` берёт готовый цикл ходьбы персонажа: рисовать проход
 * через зал отдельной картинкой незачем, кадры уже есть и палитра у них своя
 * же. `height` в `move` — рост в конце пути: уходящий вглубь зала уменьшается.
 *
 * Кончился кадр — дальше по списку сцен, либо в названную локацию (`next`):
 * после кафе игрок обязан оказаться на площадке перед ним, а не на следующей
 * сцене уровня.
 */
class Still extends Phaser.Scene {
  init(data) {
    this.ctx = {
      manifest: data.manifest, levels: data.levels, level: data.level, state: data.state
    };
    this.config = data.config;
    this.index = data.index;
    this.done = false;
  }

  prefix() {
    return `${this.ctx.level.id}_${this.index}`;
  }

  preload() {
    const p = this.prefix();
    if (this.config.background && !this.textures.exists(`${p}_bg`)) {
      this.load.image(`${p}_bg`, this.config.background);
    }
    (this.config.layers || []).forEach((cfg, i) => {
      if (!cfg.image || this.textures.exists(`${p}_still_${i}`)) return;
      this.load.image(`${p}_still_${i}`, cfg.image);
    });
  }

  create() {
    const p = this.prefix();
    this.cameras.main.setBackgroundColor('#000000');
    if (this.config.background) this.add.image(0, 0, `${p}_bg`).setOrigin(0, 0).setDepth(-1000);

    this.movers = (this.config.layers || [])
      .map((cfg, i) => this.makeLayer(cfg, `${p}_still_${i}`))
      .filter(Boolean);

    // Титр — та же подпись, что у вступления сцены: короткая строка внизу,
    // которая гаснет раньше самого кадра.
    if (this.config.caption) {
      const caption = this.add.text(WIDTH / 2, HEIGHT - 64, this.config.caption, {
        fontFamily: 'monospace', fontSize: '22px', color: '#ffe9a8', align: 'center',
        wordWrap: { width: WIDTH - 160 }
      }).setOrigin(0.5, 1).setShadow(2, 2, '#000000', 0, true, true).setDepth(90000);
      this.tweens.add({ targets: caption, alpha: 0, delay: 2600, duration: 900 });
    }

    this.add.text(WIDTH - 12, HEIGHT - 12, 'Пробел — пропустить', {
      fontFamily: 'monospace', fontSize: '12px', color: '#ffffff'
    }).setOrigin(1, 1).setAlpha(0.35).setDepth(90000);

    this.cameras.main.fadeIn(600, 0, 0, 0);
    this.time.delayedCall(this.config.duration || 7000, () => this.finish());

    this.input.keyboard.on('keydown-SPACE', () => this.finish());
    this.input.on('pointerdown', () => this.finish());
    this.input.keyboard.on('keydown-ESC', () => openScenePause(this));
  }

  /**
   * Слой кадра. Ставится точкой опоры — серединой низа картинки, как реквизит
   * на карте: так его не приходится пересчитывать при смене роста.
   */
  makeLayer(cfg, key) {
    let sprite;
    if (cfg.anim) {
      if (!this.anims.exists(cfg.anim)) {
        console.warn(`[still] нет анимации «${cfg.anim}»`);
        return null;
      }
      sprite = this.add.sprite(cfg.x || 0, cfg.y || 0, this.anims.get(cfg.anim).frames[0].textureKey);
      sprite.play(cfg.anim);
    } else {
      if (!this.textures.exists(key)) {
        console.warn(`[still] не загрузился слой «${cfg.image}»`);
        return null;
      }
      sprite = this.add.sprite(cfg.x || 0, cfg.y || 0, key);
    }

    sprite.setOrigin(0.5, 1).setDepth(cfg.depth === undefined ? 0 : cfg.depth);
    const base = sprite.height || 1;
    const start = cfg.height ? cfg.height / base : 1;
    sprite.setScale(start);
    if (cfg.flip) sprite.setFlipX(true);

    // Обрезка: слой виден только внутри прямоугольника. Ею окно кафе держит
    // автобус за стеклом — без неё он проехал бы по стене и по столу.
    if (cfg.clip) {
      const shape = this.make.graphics({ add: false });
      shape.fillRect(cfg.clip.x, cfg.clip.y, cfg.clip.w, cfg.clip.h);
      sprite.setMask(shape.createGeometryMask());
    }

    if (!cfg.move) return sprite;

    const to = cfg.move.to || {};
    const tween = {
      targets: sprite,
      delay: cfg.move.delay || 0,
      duration: cfg.move.duration || 3000,
      ease: cfg.move.ease || 'Linear'
    };
    if (to.x !== undefined) tween.x = to.x;
    if (to.y !== undefined) tween.y = to.y;
    // Рост в конце пути: уходящий вглубь зала уменьшается, и это тот же
    // масштаб от высоты кадра, что и в начале, — считается, а не пишется.
    if (cfg.move.height) tween.scale = cfg.move.height / base;
    this.tweens.add(tween);
    return sprite;
  }

  finish() {
    if (this.done) return;
    this.done = true;
    this.cameras.main.fadeOut(450, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      const next = this.config.next;
      if (next && next.to) startSceneById(this, this.ctx, next.to, next.spawn);
      else startSceneAt(this, this.ctx, this.index + 1);
    });
  }
}

// ----------------------------------------------------------------- диалог

// Разметка окна по скетчу автора уровня. Низ панели зафиксирован, а не верх:
// реплики разной длины, и панель растёт вверх — иначе кнопки ответов ездили бы
// от узла к узлу, и попасть мышью во второй раз было бы некуда.
// Панель и кнопки живут в одних полях: общий отступ от краёв, общая ширина.
const DIALOG = {
  margin: 40,
  panelBottom: 520,
  pad: 18,
  corner: 8,        // срез угла
  btnY: 548,
  btnH: 76,
  btnGap: 14
};

/**
 * Разговор облачком над головой — размеры блока. Кнопки здесь мельче, чем в
 * отдельной сцене разговора: там окно занимает весь экран, а тут оно стоит на
 * живой карте и не должно её закрывать.
 */
const ANCHORED = {
  minWidth: 300,    // уже этого блок не становится, даже если реплика короткая
  btnH: 42,
  gap: 8
};

/**
 * Инвентарь. Восемь ячеек сеткой 4×2, под ними полоса с именем предмета и
 * двумя кнопками. Нарисован по скетчу автора `inventory/инвентарь.jpg`:
 * кирпично-красная панель, тёмно-коричневые ячейки, толстая чёрная обводка и
 * ярлычок с надписью сверху. Углы срезаны той же лесенкой, что у облачка речи, —
 * на карте не должно жить два разных контура.
 */
const INVENTORY = {
  size: 12,         // 4×3 на вкладке «Вещи» (энергоны и память — на своих вкладках!)
  cols: 4,
  cell: 72,
  gap: 8,
  pad: 12,
  footer: 92,       // имя предмета, описание (2 строки) и две кнопки
  tabH: 28,
  btnH: 28,
  margin: 24,
  top: 92,
  panel: 0x151218,
  slot: 0x0c0a0f,
  slotOn: 0x261e1a,
  ink: 0x6b5539,
  tab: 0x0e0c12,
  mark: 0xd9a852,
  text: '#ede2cb',
  textOff: '#8e8372',
  use: 0x325229,
  useOff: 0x2e2926,
  drop: 0x7a2722
};

/**
 * Контур со срезанными углами. Настоящее скругление здесь не годится: дуга
 * рисуется сглаженной и выпадает из пиксельного стиля, а срез — прямая линия,
 * и края остаются чёткими при любом масштабе.
 */
function chamfer(x, y, w, h, c) {
  return [
    { x: x + c, y }, { x: x + w - c, y },
    { x: x + w, y: y + c }, { x: x + w, y: y + h - c },
    { x: x + w - c, y: y + h }, { x: x + c, y: y + h },
    { x, y: y + h - c }, { x, y: y + c }
  ];
}

// Облачко над персонажем на карте — та же палитра и приём среза углов, что у
// DIALOG, чтобы выглядеть частью того же набора, а не своим собственным стилем.
// Реплика на карте. Контур нарисован по референсу автора уровня
// (`levels/repkine/референс диалоговое окно во время передвижения.jpg`):
// белое поле, толстая чёрная обводка, углы срезаны не диагональю, а
// лесенкой из квадратных ступенек, снизу хвостик к говорящему.
//
// Лесенка вместо диагонали — принципиально. Диагональ движок рисует со
// сглаживанием, и на фоне пиксель-арта она выглядит наклейкой из другой
// игры; ступенька остаётся прямоугольной при любом масштабе.
const BUBBLE = {
  maxWidth: 380,  // текст переносится по словам, если строка не помещается
  pad: 14,
  step: 4,        // сторона одной ступеньки среза угла, px
  steps: 3,       // сколько ступенек в углу: три дают тот же скос, что на референсе
  border: 4,      // толщина чёрной обводки
  fill: 0xf7f5ef, // белое поле, чуть тёплое: чистый белый на тёплом полу режет глаз
  ink: 0x14161c,  // цвет обводки и текста
  tailW: 22,      // ширина основания хвостика
  tailH: 20,      // высота хвостика
  headGap: 10,    // зазор между остриём хвостика и головой персонажа
  margin: 20      // отступ облачка от краёв экрана
};

/**
 * Две шкуры окна разговора. Отдельная сцена разговора — тёмная полупрозрачная
 * панель на весь экран: под ней фон, и светлый текст читается по нему лучше.
 * Разговор поверх карты — то же пиксельное белое облако, что и у реплик: на
 * подвижной карте у всего, что говорит, должен быть один контур, иначе на
 * одном экране живут два разных стиля.
 */
const BUBBLE_DARK = {
  fill: 0x110f16,
  ink: 0x856a44,
  text: '#ece2cc',
  hoverFill: 0x241c1a
};

function isDarkTheme() {
  return CURRENT_LEVEL_ID !== 'repkine';
}

const DIALOG_SKIN = {
  screen: {
    fill: 0x09080d, fillAlpha: 0.86, line: 0xb89352, lineAlpha: 0.72, lineWidth: 2,
    hoverFill: 0x221a17, hoverAlpha: 0.92, hoverLine: 0xf0c774, hoverLineAlpha: 0.9,
    text: '#eee5d2', player: '#efc470', speaker: '#a6c2de', hint: '#a89d8a',
    mark: '#d94b4b', shadow: true
  },
  map: {
    fill: BUBBLE.fill, fillAlpha: 1, line: BUBBLE.ink, lineAlpha: 1, lineWidth: BUBBLE.border,
    hoverFill: 0xe4ddcd, hoverAlpha: 1, hoverLine: BUBBLE.ink, hoverLineAlpha: 1,
    // Подписи на белом — тёмные варианты тех же цветов: жёлтый герой,
    // синий собеседник, красная пометка машны.
    text: '#14161c', player: '#7a4a00', speaker: '#1f4e8a', hint: '#4a4f5a',
    mark: '#b3261e', shadow: false
  },
  mapDark: {
    fill: BUBBLE_DARK.fill, fillAlpha: 0.96, line: BUBBLE_DARK.ink, lineAlpha: 1, lineWidth: 3,
    hoverFill: BUBBLE_DARK.hoverFill, hoverAlpha: 1, hoverLine: 0xd9a852, hoverLineAlpha: 1,
    text: BUBBLE_DARK.text, player: '#efc470', speaker: '#a6c2de', hint: '#9c907e',
    mark: '#d94b4b', shadow: false
  }
};

/**
 * Контур реплики на карте: прямоугольник, у которого углы срезаны лесенкой,
 * плюс хвостик к говорящему. Точки идут по часовой стрелке от левого верхнего
 * угла; хвостик врезан в нижнюю сторону, поэтому обводка обходит его заодно с
 * панелью и шва между ними не остаётся.
 *
 * `tail` — точка острия и ширина основания, либо null, если указывать не на
 * кого. Острие едет за говорящим: он слева — хвостик наклонён влево.
 */
function bubbleShape(x, y, w, h, tail, step, steps) {
  const s = step || BUBBLE.step;
  const n = steps || BUBBLE.steps;
  const r = s * n;
  const points = [];
  const at = (px, py) => points.push(new Phaser.Geom.Point(Math.round(px), Math.round(py)));

  at(x + r, y);
  at(x + w - r, y);
  for (let i = 0; i < n; i++) {                       // правый верхний угол
    at(x + w - r + (i + 1) * s, y + i * s);
    at(x + w - r + (i + 1) * s, y + (i + 1) * s);
  }
  at(x + w, y + h - r);
  for (let i = 0; i < n; i++) {                       // правый нижний угол
    at(x + w - i * s, y + h - r + (i + 1) * s);
    at(x + w - (i + 1) * s, y + h - r + (i + 1) * s);
  }

  if (tail) {
    // Основание хвостика прижимается к острию, но не заезжает на срезы углов.
    const base = Phaser.Math.Clamp(tail.x - tail.w / 2, x + r, x + w - r - tail.w);
    const drop = Math.max(s * 2, tail.y - (y + h));
    const stairs = Math.max(2, Math.round(drop / s));
    const lean = (base + tail.w - tail.x) / stairs;   // сколько уезжает вбок за ступеньку

    at(base + tail.w, y + h);
    for (let i = 1; i <= stairs; i++) {
      at(base + tail.w - lean * i, y + h + s * (i - 1));
      at(base + tail.w - lean * i, y + h + s * i);
    }
    at(base, y + h);
  }

  at(x + r, y + h);
  for (let i = 0; i < n; i++) {                       // левый нижний угол
    at(x + r - (i + 1) * s, y + h - i * s);
    at(x + r - (i + 1) * s, y + h - (i + 1) * s);
  }
  at(x, y + r);
  for (let i = 0; i < n; i++) {                       // левый верхний угол
    at(x + i * s, y + r - (i + 1) * s);
    at(x + (i + 1) * s, y + r - (i + 1) * s);
  }
  return points;
}

/**
 * Реплика на карте целиком: текст укладывается в облачко, облачко рисуется в
 * переданную графику. Общая на всех, кто говорит на карте — на окрик
 * охранницы и на любое `action: bubble`. Своего рисования у них быть не
 * должно: на одной карте не может жить два разных контура реплики.
 *
 * `anchor` — точка над головой говорящего и признак, указывать ли на него
 * хвостиком. Облачко прижимается к краям экрана: обрезанная реплика хуже
 * смещённой.
 */
function paintBubble(panel, label, anchor) {
  const w = label.width + BUBBLE.pad * 2;
  const h = label.height + BUBBLE.pad * 2;

  const x = Phaser.Math.Clamp(Math.round(anchor.x - w / 2),
                              BUBBLE.margin, WIDTH - BUBBLE.margin - w);
  const y = anchor.tail
    ? Phaser.Math.Clamp(Math.round(anchor.y - BUBBLE.headGap - BUBBLE.tailH - h),
                        BUBBLE.margin, HEIGHT - BUBBLE.margin - h)
    : BUBBLE.margin;

  const tail = anchor.tail
    ? { x: Phaser.Math.Clamp(anchor.x, x + BUBBLE.step * BUBBLE.steps, x + w - BUBBLE.step * BUBBLE.steps),
        y: Math.min(y + h + BUBBLE.tailH, Math.max(y + h, anchor.y - BUBBLE.headGap)),
        w: BUBBLE.tailW }
    : null;

  const dark = isDarkTheme();
  const shape = bubbleShape(x, y, w, h, tail);
  panel.clear();
  panel.fillStyle(dark ? BUBBLE_DARK.fill : BUBBLE.fill, dark ? 0.96 : 1);
  panel.fillPoints(shape, true);
  panel.lineStyle(dark ? 3 : BUBBLE.border, dark ? BUBBLE_DARK.ink : BUBBLE.ink, 1);
  panel.strokePoints(shape, true);

  label.setColor(dark ? BUBBLE_DARK.text : '#14161c');
  label.setPosition(x + BUBBLE.pad, y + BUBBLE.pad);
}

/**
 * Разговор с выбором ответа. Фон на весь экран, Репкайн слева, собеседник
 * справа, полупрозрачная панель с репликой и кнопки ответов сеткой 2×2.
 *
 * Сцена проигрывает список разговоров по очереди и считает деньги. Не набрал
 * к концу нужную сумму — сцена начинается заново с пустым кошельком.
 */
class Dialog extends Phaser.Scene {
  init(data) {
    this.data_ = data;                 // нужен целиком: им же сцена перезапускается
    this.overlay = Boolean(data.overlay);
    this.ctx = {
      manifest: data.manifest, levels: data.levels, level: data.level, state: data.state
    };

    // Сцена разговора у Phaser одна на всю игру, и запускается она много раз.
    // Всё, что ставит только оверлей, обязано сбрасываться здесь: иначе точка
    // «над головой» от разговора у снежной горы доживала до следующего запуска,
    // и раздевалка рисовалась облачком без портретов и без панели.
    this.anchor = null;
    this.returnKey = null;
    this.index = null;
    this.playerPortraitId = null;
    this.playerPortraitName = null;
    this.tempText = null;

    if (this.overlay) {
      // Оверлей запускает один разговор и знает, в какую сцену карты вернуть
      // управление. Своего реестра портретов и цели по деньгам у него нет —
      // всё это берётся с уровня.
      this.config = { dialogs: [data.dialog] };
      this.returnKey = data.returnKey;
      // Точка над головой говорящего. Есть она — разговор идёт облачком прямо
      // на карте: ни портретов, ни затемнения, ни панели во весь экран.
      this.anchor = data.anchor || null;
      // Какой шкурой рисовать. По умолчанию поверх карты это белое облако — тот
      // же контур, что у реплик. Но разговор в упор, где важны лица, просит
      // тёмное окно во весь экран, и сцена называет его прямо: "skin": "screen".
      this.skinName = data.skin === 'screen' ? 'screen' : 'map';
    } else {
      this.config = data.config;
      this.index = data.index;
      this.skinName = 'screen';
    }
    this.done = false;
  }

  prefix() {
    return this.overlay ? `${this.ctx.level.id}_overlay` : `${this.ctx.level.id}_${this.index}`;
  }

  /**
   * Разговор облачком над головой. Отдельная сцена разговора им быть не может
   * никогда — там нет ни карты, ни того, над кем висеть, — поэтому признак
   * проверяет и `overlay`, а не одну лишь точку: сцена переиспользуется, и
   * такая проверка не даёт чужой точке испортить полноэкранный разговор.
   */
  get anchored() {
    return this.overlay && Boolean(this.anchor);
  }

  /** Шкура окна: на карте — общий с репликами контур, в своей сцене — тёмная панель. */
  get skin() {
    if (this.skinName === 'map') return isDarkTheme() ? DIALOG_SKIN.mapDark : DIALOG_SKIN.map;
    return DIALOG_SKIN[this.skinName];
  }

  /** Контур окна той же формы, что у реплики на карте, либо со срезом углов. */
  frame(x, y, w, h) {
    return this.skinName === 'map'
      ? bubbleShape(x, y, w, h, null)
      : chamfer(x, y, w, h, DIALOG.corner);
  }

  /** Реестр главнее у сцены: если своего нет, берётся с уровня — так его не
   *  приходится повторять в каждом из шести разговоров на карте. */
  registryPlayer() {
    return this.config.player || this.ctx.level.player;
  }

  registryPortraits() {
    return this.config.portraits || this.ctx.level.portraits || {};
  }

  preload() {
    const p = this.prefix();
    // Фон необязателен: в режиме оверлея под окном видна сама карта.
    if (this.config.background && !this.textures.exists(`${p}_bg`)) {
      this.load.image(`${p}_bg`, this.config.background);
    }
    if (this.config.failImage && !this.textures.exists(`${p}_fail`)) {
      this.load.image(`${p}_fail`, this.config.failImage);
    }

    for (const [id, portrait] of this.portraitEntries()) {
      if (!this.textures.exists(`portrait_${id}`)) this.load.image(`portrait_${id}`, portrait.image);
    }
    for (const [id, path] of Object.entries(this.ctx.level.screamers || {})) {
      if (!id.startsWith('_') && !this.textures.exists(`screamer_${id}`)) {
        this.load.image(`screamer_${id}`, path);
      }
    }
    Object.entries(this.config.layers || {}).forEach(([id, path]) => {
      if (!id.startsWith('_') && !this.textures.exists(`${p}_${id}`)) {
        this.load.image(`${p}_${id}`, path);
      }
    });

    // Ключ кеша — сам путь файла, а не «префикс + номер»: на карте шесть
    // разных разговоров запускают одну и ту же сцену по очереди с одним и тем
    // же префиксом, и при совпавшем ключе Phaser молча не перегружает файл —
    // отдаёт то, что лежало под этим ключом раньше. Перед загрузкой кеш всё
    // равно чистим: реплики правятся часто, и без сброса правка не подхватится,
    // даже с меткой времени в адресе.
    this.config.dialogs.forEach((path) => {
      const key = this.dialogKey(path);
      if (this.cache.json.exists(key)) this.cache.json.remove(key);
      this.load.json(key, `${path}?v=${Date.now()}`);
    });
    for (const [id, path] of Object.entries(this.ctx.level.dialogLists || {})) {
      if (id.startsWith('_')) continue;
      const key = `dlist_${id}`;
      if (this.cache.json.exists(key)) this.cache.json.remove(key);
      this.load.json(key, `${path}?v=${Date.now()}`);
    }
  }

  dialogKey(path) {
    return `dialog_${path}`;
  }

  /**
   * Все портреты сцены: игрок плюс собеседники. Ключи на подчёркивании —
   * комментарии внутри json, и в них нет картинки: попытка загрузить такой
   * «портрет» уходила в 404.
   */
  portraitEntries() {
    const player = this.registryPlayer();
    const others = Object.entries(this.registryPortraits())
      .filter(([id]) => !id.startsWith('_'));
    return [[player.id, player], ...others];
  }

  create() {
    // Оверлей стартует поверх играбельной сцены, которая зарегистрирована в
    // списке сцен позже: без этого окно рисовалось бы под картой, а не над ней.
    this.scene.bringToTop();

    const p = this.prefix();
    if (this.config.background) {
      this.add.image(0, 0, `${p}_bg`).setOrigin(0, 0).setDepth(0);
      if (!this.anchored && this.ctx && this.ctx.level && this.ctx.level.id !== 'repkine') {
        makeVignetteTexture(this, 'dialog_vignette', WIDTH, HEIGHT);
        this.add.image(0, 0, 'dialog_vignette').setOrigin(0, 0).setAlpha(0.36).setDepth(5);
      }
    } else if (!this.anchored) {
      // Фона нет — под окном видна карта. Притемняем, иначе портреты и панель
      // теряются на пёстрой локации. Разговор облачком не притемняет ничего:
      // он часть карты, а не окно поверх неё.
      this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x05070b, 0.55).setOrigin(0, 0).setDepth(0);
    }

    // Репкайн стоит слева и повёрнут вправо, собеседник справа и повёрнут влево.
    // Разворот нарисован в самих портретах: отражать их нельзя, у обоих
    // несимметричные детали — очки, пробор, застёжка пиджака.
    // У разговора облачком портретов нет вовсе: оба собеседника и так стоят
    // на карте, и показывать их ещё раз крупно незачем.
    const basePlayer = this.registryPlayer();
    this.playerPortraitId = basePlayer.id;
    this.playerPortraitName = basePlayer.name;
    this.playerImage = this.anchored ? null : this.placePortrait(basePlayer, 'left');
    this.speakerImage = null;

    this.charges = this.config.abilityCharges;   // null — без ограничения
    this.revealed = false;

    this.panel = this.add.graphics().setDepth(20);
    this.lines = [];
    this.buttons = [];

    this.hud = this.add.text(WIDTH - 16, 14, '', {
      fontFamily: 'monospace', fontSize: '18px', color: '#ffe9a8'
    }).setOrigin(1, 0).setShadow(2, 2, '#000000', 0, true, true).setDepth(40);

    // Текст ставит updateHint по загруженному разговору, поэтому здесь пусто.
    this.hint = this.add.text(16, HEIGHT - 22, '', {
      fontFamily: 'monospace', fontSize: '13px', color: '#ffffff'
    }).setAlpha(0.4).setDepth(40);

    this.input.keyboard.on('keydown-E', () => this.useAbility());
    const advanceKey = () => { if (this._clickAdvance && !this.done && !(window.GameUI && window.GameUI.isOpen())) this._clickAdvance(); };
    this.input.keyboard.on('keydown-SPACE', advanceKey);
    this.input.keyboard.on('keydown-ENTER', advanceKey);
    this.input.keyboard.on('keydown-F', advanceKey);
    this.input.keyboard.on('keydown-ESC', () => {
      if (window.GameUI && window.GameUI.isOpen()) return;
      openScenePause(this, { noRestart: Boolean(this.overlay) });
    });
    this.events.once('shutdown', () => {
      if (this.typeTimer) { clearInterval(this.typeTimer); this.typeTimer = null; }
    });

    this.updateHud();
    this.startDialog(0);
  }

  /**
   * Портрет: низ по умолчанию лежит на низу экрана, x — сдвиг от своего края.
   * y поднимает портрет выше низа — этим показывается рост. Увеличить высоту
   * вместо подъёма нельзя: крупная голова читается как «ближе к камере», а не
   * «выше ростом». Просвет внизу закрывает столбец кнопок.
   */
  placePortrait(portrait, side) {
    const key = `portrait_${portrait.id}`;
    if (!this.textures.exists(key)) {
      console.warn(`[dialog] нет текстуры портрета «${key}»`);
      return null;
    }
    const source = this.textures.get(key).source[0];
    const height = portrait.height || source.height;
    const width = Math.round((source.width * height) / source.height);

    const img = this.add.image(0, HEIGHT + (portrait.y || 0), key)
      .setDisplaySize(width, height).setFlipX(Boolean(portrait.flip)).setDepth(10);
    if (side === 'left') img.setOrigin(0, 1).setX(portrait.x || 0);
    else img.setOrigin(1, 1).setX(WIDTH + (portrait.x || 0));
    return img;
  }

  /** Сменить левый портрет (кто говорит от команды). Когда доступна МАШНА — автоматически ставит Репкайна. */
  swapPlayerPortrait(id) {
    if (!id || this.playerPortraitId === id) return;
    const base = this.registryPlayer();
    const portrait = base.id === id ? base : this.registryPortraits()[id];
    if (!portrait) return;
    this.playerPortraitId = id;
    this.playerPortraitName = portrait.name || base.name;
    if (this.playerImage) this.playerImage.destroy();
    this.playerImage = this.placePortrait({ ...portrait, id }, 'left');
  }

  /**
   * Сменить портрет собеседника посреди разговора. Оба портрета описаны в
   * реестре как обычные записи, узел называет нужную по id. Размер и посадка
   * берутся из самой записи, поэтому у злого лица они могут быть свои.
   */
  swapSpeakerPortrait(id) {
    const portrait = this.registryPortraits()[id];
    if (!portrait) {
      console.warn(`[dialog] нет портрета «${id}» в реестре`);
      return;
    }
    if (this.speakerId === id) return;
    this.speakerId = id;
    if (this.speakerImage) this.speakerImage.destroy();
    this.speakerImage = this.placePortrait({ ...portrait, id }, 'right');
  }

  /** HUD денег скрыт целиком, когда у сцены нет цели — на этом уровне денег нет. */
  /**
   * Деньги в углу. У разговора с целью показывается «сколько из скольких» —
   * в раздевалке игрок обязан видеть, сколько ещё клянчить. У разговора без
   * цели показывается просто кошелёк: в кафе выбирают из меню с ценами, и без
   * своей суммы перед глазами выбор превращается в угадайку.
   *
   * Разговор облачком на карте — исключение: там своя сумма уже нарисована
   * сценой карты, и вторая поверх неё была бы дублем.
   */
  updateHud() {
    const goal = (this.config.goal || {}).money;
    if (this.anchored || (!goal && !this.ctx.state.money)) {
      this.hud.setVisible(false);
      return;
    }
    this.hud.setVisible(true);
    this.hud.setText(goal ? `${this.ctx.state.money} / ${goal} ₽` : `${this.ctx.state.money} ₽`);
  }

  /** «E — машна» показывается, только если у текущего узла есть скрытый вариант способности. */
  updateHint(node) {
    const activeNode = node || (this.dialog && this.nodeId && this.dialog.nodes[this.nodeId]);
    const hasAbility = activeNode
      ? (activeNode.options || []).some((o) => o.ability || o.correct)
      : false;
    const parts = [];
    if (hasAbility) parts.push('E — машна');
    parts.push('Esc — пауза');
    this.hint.setText(parts.join(', '));
  }

  // ------------------------------------------------------------ разговоры

  startDialog(i) {
    this.dialogIndex = i;
    this.dialog = this.cache.json.get(this.dialogKey(this.config.dialogs[i]));
    if (!this.dialog) {
      console.warn(`[dialog] не загружен диалог «${this.config.dialogs[i]}»`);
      this.finishDialog();
      return;
    }

    const id = this.dialog.speaker.id;
    const portrait = this.anchored ? null : this.registryPortraits()[id];
    if (this.speakerImage) this.speakerImage.destroy();
    if (this.anchored) {
      this.speakerImage = null;
      this.updateHint();
      this.showNode(this.dialog.start);
      return;
    }
    // Собеседник без портрета в реестре — не повод ронять сцену: разговор
    // отыграется с одной репликой, а пропажу видно в консоли.
    this.speakerImage = portrait ? this.placePortrait({ ...portrait, id }, 'right') : null;
    // Кем сейчас нарисован собеседник: по этому имени узел решает, менять ли
    // портрет, и не перерисовывает его на каждой реплике заново.
    this.speakerId = portrait ? id : null;
    if (!portrait) console.warn(`[dialog] нет портрета для «${id}» в реестре`);

    this.updateHint();
    this.showNode(this.dialog.start);
  }

  showNode(id) {
    const node = this.dialog.nodes[id];
    if (!node) {
      console.warn(`[dialog] нет узла «${id}» в диалоге «${this.dialog.speaker.id}»`);
      this.finishDialog();
      return;
    }
    this.revealed = false;
    this.tempText = null;
    // Эффекты узла применяются при входе в него: узел без вариантов — это
    // концовка ветки, и деньги с флагом висят на нём самом, а не на выборе.
    this.applyEffects(node);
    this.render(node);
  }

  applyEffects(carrier) {
    if (typeof carrier.money === 'number') {
      this.ctx.state.money += carrier.money;
      this.updateHud();
    }
    // money и flag остаются рабочими сами по себе — ими пользуется repkine.
    // set из levels/cabj/tasks/README.md работает рядом с ними, не вместо.
    if (carrier.flag) this.ctx.state.flags[carrier.flag] = true;
    applyState(this.ctx.state, carrier.set);
  }

  /**
   * Машна. Работает двумя способами, смотря что в узле:
   *   — есть скрытый вариант (ability) — он открывается;
   *   — есть верный ответ (correct) — он помечается.
   * В обоих случаях это одна и та же способность и один заряд, потому что
   * итог для игрока один: он узнаёт выигрышный ход. На карте клавиша молчит.
   */
  useAbility() {
    if (this.revealed || this.done) return;
    if (this.charges !== null && this.charges !== undefined && this.charges <= 0) return;

    const node = this.dialog && this.dialog.nodes && this.dialog.nodes[this.nodeId];
    if (!node || !(node.options || []).some((o) => o.ability || o.correct)) return;

    if (this.charges !== null && this.charges !== undefined) this.charges -= 1;
    this.revealed = true;
    this.render(node);
  }

  // ----------------------------------------------------------- отрисовка

  render(node) {
    this.nodeId = Object.keys(this.dialog.nodes).find((k) => this.dialog.nodes[k] === node);

    if (this.typeTimer) { clearInterval(this.typeTimer); this.typeTimer = null; }
    this.typingDone = true;
    this.finishTyping = null;
    this._clickAdvance = null;

    this.lines.forEach((t) => t.destroy());
    this.buttons.forEach((b) => b.destroy());
    this.lines = [];
    this.buttons = [];

    if (this.anchored) {
      if (window.GameAudio) window.GameAudio.voiceBlip(node.speaker === 'player' ? this.registryPlayer().id : this.dialog.speaker.id);
      this.renderAtAnchor(node);
      return;
    }

    const inner = WIDTH - DIALOG.margin * 2 - DIALOG.pad * 2;

    // Узел может говорить голосом левого персонажа (от команды). Тогда собеседник уходит с экрана.
    const alone = node.speaker === 'player';
    const nodeHasMashna = (node.options || []).some((o) => o.ability || o.correct);
    const leftId = nodeHasMashna
      ? (this.revealed && this.registryPortraits().repkine_smug ? 'repkine_smug' : this.registryPlayer().id)
      : (node.leftPortrait || this.dialog.leftPortrait || this.registryPlayer().id);
    this.swapPlayerPortrait(leftId);
    const canUseMashna = nodeHasMashna && !this.revealed
      && (this.charges === null || this.charges === undefined || this.charges > 0);
    this.updateHint(node);
    this.hint.setColor('#ffffff').setAlpha(0.4);
    // Узел может сменить портрет собеседнику: у Аркадия их два, обычный и злой,
    // и на грубость он меняется в лице прямо посреди разговора.
    if (node.portrait) this.swapSpeakerPortrait(node.portrait);
    if (this.speakerImage) {
      this.speakerImage.setVisible(!alone);
      if (!alone) this.speakerImage.clearTint().setAlpha(1);
    }
    if (this.playerImage) {
      if (alone || !this.speakerImage) this.playerImage.clearTint().setAlpha(1);
      else this.playerImage.setTint(0x9ca4b4).setAlpha(0.84);
    }

    const skin = this.skin;
    const name = alone ? (this.playerPortraitName || this.registryPlayer().name)
                       : (node.speakerName || this.dialog.speaker.name);
    const color = node.speakerColor || (alone ? skin.player : skin.speaker);

    const hasOptions = this.visibleOptions(node).length > 0;
    const footer = hasOptions ? 0 : 24;
    const bodyText = this.tempText || node.text;
    const speakerVoiceId = alone ? (this.playerPortraitId || this.registryPlayer().id) : (node.portrait || this.speakerId || this.dialog.speaker.id);
    const fullText = this.fill(bodyText);
    const line = this.speech(name, fullText, inner, color, skin.text);
    const bodyObj = line.objects[1];
    if (bodyObj && fullText.length > 0 && !this.tempText) {
      let idx = 0;
      this.typingDone = false;
      bodyObj.setText('');
      const finish = () => {
        if (this.typeTimer) { clearInterval(this.typeTimer); this.typeTimer = null; }
        this.typingDone = true;
        if (bodyObj.active) bodyObj.setText(fullText);
      };
      this.finishTyping = finish;
      this.typeTimer = setInterval(() => {
        if (!bodyObj.active) { finish(); return; }
        idx += 1;
        bodyObj.setText(fullText.slice(0, idx));
        const ch = fullText[idx - 1];
        if (ch && ch !== ' ' && window.GameAudio) window.GameAudio.voiceBlip(speakerVoiceId);
        if (idx >= fullText.length) finish();
      }, 22);
    }
    const height = line.height + DIALOG.pad * 2 + footer;
    const top = DIALOG.panelBottom - height;

    this.panel.clear();
    const box = this.frame(DIALOG.margin, top, WIDTH - DIALOG.margin * 2, height);
    this.panel.fillStyle(skin.fill, skin.fillAlpha);
    this.panel.fillPoints(box, true);
    this.panel.lineStyle(skin.lineWidth, skin.line, skin.lineAlpha);
    this.panel.strokePoints(box, true);

    line.objects.forEach((o) => o.setY(o.y + top + DIALOG.pad));

    if (canUseMashna) {
      const mText = this.ctx.level.id === 'repkine'
        ? 'О, этого лоха можно заскамить… [E]'
        : 'О, нулевой чел… [E]';
      const mLabel = this.add.text(0, 0, mText, {
        fontFamily: 'monospace', fontSize: '15px', color: '#14161c', fontStyle: 'bold',
        wordWrap: { width: 280 }, align: 'center'
      }).setDepth(37);
      const padX = 14;
      const padY = 9;
      const mbw = mLabel.width + padX * 2;
      const mbh = mLabel.height + padY * 2;
      const mbx = Math.round(Phaser.Math.Clamp(225 - mbw / 2, 24, WIDTH - 24 - mbw));
      const mby = Math.round(Math.max(46, 134 - mbh));
      const mTail = { x: mbx + 76, y: mby + mbh + BUBBLE.tailH, w: BUBBLE.tailW };
      const mShape = bubbleShape(mbx, mby, mbw, mbh, mTail);
      const mBg = this.add.graphics().setDepth(36);
      const drawM = (fill, line) => {
        mBg.clear();
        mBg.fillStyle(fill, 0.98).fillPoints(mShape, true);
        mBg.lineStyle(3, line, 1).strokePoints(mShape, true);
      };
      drawM(0xf6f3ea, 0x181410);
      mLabel.setPosition(mbx + padX, mby + padY);
      const mZone = this.add.zone(mbx, mby, mbw, mbh).setOrigin(0, 0).setDepth(38)
        .setInteractive({ useHandCursor: true });
      mZone.on('pointerover', () => drawM(0xfff4cc, 0xc89638));
      mZone.on('pointerout', () => drawM(0xf6f3ea, 0x181410));
      mZone.on('pointerdown', () => this.useAbility());
      this.tweens.add({ targets: [mBg, mLabel], y: '+=4', duration: 900, yoyo: true, repeat: -1 });
      this.buttons.push(mBg, mLabel, mZone);
    }

    this.renderOptions(node);
  }

  /**
   * Разговор облачком: белое поле над головой говорящего и кнопки ответов
   * прямо под ним. Ни портретов, ни затемнения, ни панели во весь экран —
   * карта остаётся видна целиком, и разговор читается частью сцены, а не
   * окном поверх неё. Так просил автор уровня для разговора у снежной горы.
   *
   * Хвостик рисуется только у реплики без вариантов. Там, где под облачком
   * стоят кнопки, он упирался бы в них, а не в голову, поэтому в этом случае
   * говорящего показывает само положение блока — он стоит прямо над ним.
   */
  renderAtAnchor(node) {
    const skin = this.skin;
    const alone = node.speaker === 'player';
    const name = alone ? this.registryPlayer().name
                       : (node.speakerName || this.dialog.speaker.name);
    const color = node.speakerColor || (alone ? skin.player : skin.speaker);

    const label = this.add.text(0, 0, `${name}:`, {
      fontFamily: 'monospace', fontSize: '13px', color
    }).setDepth(30);
    const body = this.add.text(0, 0, this.fill(this.tempText || node.text), {
      fontFamily: 'monospace', fontSize: '18px', color: skin.text,
      wordWrap: { width: BUBBLE.maxWidth }
    }).setDepth(30);
    this.lines.push(label, body);

    const options = this.visibleOptions(node);
    const rows = Math.ceil(options.length / 2);
    const bw = Math.max(Math.max(label.width, body.width) + BUBBLE.pad * 2, ANCHORED.minWidth);
    const bh = label.height + 4 + body.height + BUBBLE.pad * 2;
    const buttonsH = rows ? ANCHORED.gap + rows * ANCHORED.btnH + (rows - 1) * ANCHORED.gap : 0;
    const blockH = bh + buttonsH;

    const x = Phaser.Math.Clamp(Math.round(this.anchor.x - bw / 2),
                                BUBBLE.margin, WIDTH - BUBBLE.margin - bw);
    const bottom = this.anchor.y - BUBBLE.headGap - (rows ? 0 : BUBBLE.tailH);
    const y = Phaser.Math.Clamp(Math.round(bottom - blockH),
                                BUBBLE.margin, HEIGHT - BUBBLE.margin - blockH);

    const tail = rows ? null : {
      x: Phaser.Math.Clamp(this.anchor.x, x + BUBBLE.step * BUBBLE.steps,
                           x + bw - BUBBLE.step * BUBBLE.steps),
      y: Math.min(y + bh + BUBBLE.tailH, Math.max(y + bh, this.anchor.y - BUBBLE.headGap)),
      w: BUBBLE.tailW
    };

    const shape = bubbleShape(x, y, bw, bh, tail);
    this.panel.clear();
    this.panel.fillStyle(skin.fill, skin.fillAlpha !== undefined ? skin.fillAlpha : 1);
    this.panel.fillPoints(shape, true);
    this.panel.lineStyle(skin.lineWidth || BUBBLE.border, skin.line, skin.lineAlpha !== undefined ? skin.lineAlpha : 1);
    this.panel.strokePoints(shape, true);

    label.setPosition(x + BUBBLE.pad, y + BUBBLE.pad);
    body.setPosition(x + BUBBLE.pad, y + BUBBLE.pad + label.height + 4);

    if (!options.length) {
      this.waitForClick(node);
      return;
    }

    const w = options.length === 1 ? bw : (bw - ANCHORED.gap) / 2;
    options.forEach((option, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      this.anchoredButton(
        x + col * (w + ANCHORED.gap),
        y + bh + ANCHORED.gap + row * (ANCHORED.btnH + ANCHORED.gap),
        w, this.fill(option.text), () => this.choose(option), this.disabled(option)
      );
    });
  }

  /** Кнопка разговора-облачка: тот же контур и та же палитра, только мельче. */
  anchoredButton(x, y, w, text, onClick, off) {
    const skin = this.skin;
    const shape = bubbleShape(x, y, w, ANCHORED.btnH, null);

    const box = this.add.graphics().setDepth(30);
    const paint = (fill, line) => {
      box.clear();
      box.fillStyle(fill, skin.fillAlpha !== undefined ? skin.fillAlpha : 1);
      box.fillPoints(shape, true);
      box.lineStyle(skin.lineWidth || BUBBLE.border, line, 1);
      box.strokePoints(shape, true);
    };
    paint(skin.fill, skin.line);
    if (off) box.setAlpha(0.5);

    const label = this.add.text(x + w / 2, y + ANCHORED.btnH / 2, text, {
      fontFamily: 'monospace', fontSize: '16px', color: skin.text,
      wordWrap: { width: w - 24 }, align: 'center'
    }).setOrigin(0.5, 0.5).setDepth(32);
    if (off) label.setAlpha(0.45);

    this.buttons.push(box, label);
    if (off) return;

    const zone = this.add.zone(x, y, w, ANCHORED.btnH).setOrigin(0, 0).setDepth(35)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerover', () => paint(skin.hoverFill, skin.hoverLine || skin.line));
    zone.on('pointerout', () => paint(skin.fill, skin.line));
    zone.on('pointerdown', onClick);

    this.buttons.push(zone);
  }

  /** Ширина кнопки: две в ряд между теми же полями, что и панель. */
  buttonWidth() {
    return (WIDTH - DIALOG.margin * 2 - DIALOG.btnGap) / 2;
  }

  /**
   * Подстановка в текст реплики. Подставляются два числа, и оба по одной
   * причине: писать их руками нельзя, они зависят от того, как игрок прошёл
   * предыдущие разговоры. `{осталось}` — сколько не хватает до цели сцены,
   * `{деньги}` — сколько сейчас в кармане (у кассирши: «у меня только 160»).
   */
  fill(text) {
    const goal = (this.config.goal || {}).money || 0;
    const eTotal = new Set([...((this.ctx.state.items || []).filter(isEnergyItem)), ...((loadProfile().energy || []).filter(isEnergyItem))]).size;
    return String(text)
      .replace(/\{осталось\}/g, Math.max(0, goal - this.ctx.state.money))
      .replace(/\{деньги\}/g, this.ctx.state.money)
      .replace(/\{энергонов\}/g, String(eTotal))
      .replace(/\{counter:([^}]+)\}/g, (_, k) => String((this.ctx.state.counters || {})[k] || 0));
  }

  /**
   * Реплика: имя и текст. Возвращает высоту и объекты, чтобы вызывающий
   * подвинул их вниз, когда посчитает итоговую высоту панели.
   */
  speech(name, text, width, nameColor, textColor) {
    // Тень нужна только светлому тексту на фоне; на белом поле она читается
    // грязью, поэтому на карте её нет.
    const shade = (object) =>
      this.skin.shadow ? object.setShadow(2, 2, '#000000', 0, true, true) : object;

    const label = shade(this.add.text(DIALOG.margin + DIALOG.pad, 0, `${name}:`, {
      fontFamily: 'monospace', fontSize: '14px', color: nameColor
    }).setDepth(30));

    const body = shade(this.add.text(DIALOG.margin + DIALOG.pad, label.height + 4, text, {
      fontFamily: 'monospace', fontSize: '21px', color: textColor,
      wordWrap: { width }
    }).setDepth(30));

    this.lines.push(label, body);
    return { objects: [label, body], height: label.height + 4 + body.height };
  }

  /** Варианты, которые сейчас видны: скрытый до машны и не прошедший `if` не в счёт. */
  visibleOptions(node) {
    return (node.options || [])
      .filter((o) => !o.ability || this.revealed)
      .filter((o) => checkCondition(this.ctx.state, o.if));
  }

  /**
   * Узел без вариантов — либо связка, либо конец ветки. Кнопки здесь нет:
   * дальше пускает клик в любое место экрана. Но пропускать реплику мгновенно
   * всё равно нельзя, поэтому подсказка мигает — она же показывает, что игра
   * ждёт игрока, а не зависла.
   */
  waitForClick(node) {
    const zone = this.add.zone(0, 0, WIDTH, HEIGHT).setOrigin(0, 0).setDepth(25)
      .setInteractive({ useHandCursor: true });
    let used = false;
    const advance = () => {
      if (used || this.done) return;
      if (this.typeTimer && !this.typingDone && this.finishTyping) {
        this.finishTyping();
        return;
      }
      // fail — сюжетный провал: разговор не продолжается, уровень начинается
      // сначала. Текст свой у каждой концовки, иначе игрок не поймёт, на чём
      // именно погорел.
      used = true;
      this._clickAdvance = null;
      zone.disableInteractive();
      if (node.fail) this.gameOver(node.fail, node.failNote, node.screamer);
      else if (node.goto) this.showNode(node.goto);
      else this.finishDialog();
    };
    this._clickAdvance = advance;
    zone.on('pointerdown', advance);

    const hint = this.anchored
      ? this.add.text(WIDTH / 2, HEIGHT - 18, 'клик — дальше', {
          fontFamily: 'monospace', fontSize: '13px', color: '#ffffff'
        }).setOrigin(0.5, 1).setShadow(2, 2, '#000000', 0, true, true).setAlpha(0.75).setDepth(32)
      : this.add.text(WIDTH - DIALOG.margin - 14, DIALOG.panelBottom - 10, 'клик — дальше', {
          fontFamily: 'monospace', fontSize: '13px', color: this.skin.hint
        }).setOrigin(1, 1).setAlpha(0.75).setDepth(32);
    this.tweens.add({ targets: hint, alpha: 0.25, duration: 900, yoyo: true, repeat: -1 });

    this.buttons.push(zone, hint);
  }

  renderOptions(node) {
    const options = this.visibleOptions(node);
    if (!options.length) {
      this.waitForClick(node);
      return;
    }
    // Пометка достаётся и открытому скрытому варианту, и подсказанному верному
    // ответу: игрок видит одно и то же — «сюда сработала машна».
    options.forEach((option, i) => {
      const marked = this.revealed && (option.ability || option.correct);
      this.button(i, this.fill(option.text), marked, () => this.choose(option), this.disabled(option));
    });
  }

  /**
   * Вариант виден, но не нажимается. Отличается от `if` намеренно: скрытый
   * вариант игрок не видит вовсе, а серый — видит и понимает, чего ему не
   * хватает. В кафе на этом держится весь смысл меню: «Набор хрустящий» висит
   * на виду с ценой, и без ста семидесяти рублей его просто не взять.
   */
  disabled(option) {
    return Boolean(option.disabledIf) && checkCondition(this.ctx.state, option.disabledIf);
  }

  button(i, text, marked, onClick, off) {
    const w = this.buttonWidth();
    const col = i % 2;
    const row = Math.floor(i / 2);
    const x = DIALOG.margin + col * (w + DIALOG.btnGap);
    const y = DIALOG.btnY + row * (DIALOG.btnH + DIALOG.btnGap);
    const skin = this.skin;
    const shape = this.frame(x, y, w, DIALOG.btnH);

    // Рисунок и приём клика разделены: у Graphics нет своей области нажатия,
    // а прямоугольная зона поверх неё повторяет габарит кнопки достаточно точно.
    const box = this.add.graphics().setDepth(30);
    const paint = (fill, alpha, line, lineAlpha) => {
      box.clear();
      box.fillStyle(fill, alpha);
      box.fillPoints(shape, true);
      box.lineStyle(skin.lineWidth, line, lineAlpha);
      box.strokePoints(shape, true);
    };
    const rest = () => paint(skin.fill, skin.fillAlpha * (skin.shadow ? 0.91 : 1),
                             skin.line, skin.lineAlpha * (skin.shadow ? 0.87 : 1));
    rest();
    // Недоступный вариант гасится целиком — и рамка, и текст. Наведения и
    // клика у него нет вовсе: кнопка, которая подсвечивается, но ничего не
    // делает, читается как поломка, а не как «денег не хватает».
    if (off) paint(skin.fill, skin.fillAlpha * 0.45, skin.line, skin.lineAlpha * 0.4);

    // Все доступные варианты одного цвета: скрытый ничем не выделяется, иначе
    // он читался бы как «правильный ответ» ещё до того, как игрок его выберет.
    const label = this.add.text(x + 20, y + DIALOG.btnH / 2, text, {
      fontFamily: 'monospace', fontSize: '19px', color: off ? skin.hint : skin.text,
      wordWrap: { width: w - 40 }
    }).setOrigin(0, 0.5).setDepth(32);
    if (skin.shadow) label.setShadow(2, 2, '#000000', 0, true, true);
    if (off) label.setAlpha(0.55);

    this.buttons.push(box, label);

    if (!off) {
      const zone = this.add.zone(x, y, w, DIALOG.btnH).setOrigin(0, 0).setDepth(35)
        .setInteractive({ useHandCursor: true });
      zone.on('pointerover', () => paint(skin.hoverFill, skin.hoverAlpha,
                                         skin.hoverLine, skin.hoverLineAlpha));
      zone.on('pointerout', rest);
      zone.on('pointerdown', onClick);
      this.buttons.push(zone);
    }

    if (marked) {
      const mark = this.add.text(x + w - 14, y + DIALOG.btnH - 10, 'МАШНА', {
        fontFamily: 'monospace', fontSize: '12px', color: skin.mark
      }).setOrigin(1, 1).setDepth(32);
      if (skin.shadow) mark.setShadow(2, 2, '#000000', 0, true, true);
      this.buttons.push(mark);
    }
  }

  choose(option) {
    if (typeof window !== 'undefined' && window.GameTracker && !option.repeat) {
      window.GameTracker.track('dialog_choice', {
        levelId: this.ctx && this.ctx.level ? this.ctx.level.id : null,
        sceneId: this.config ? this.config.id : null,
        payload: {
          speaker: this.dialog && this.dialog.speaker ? this.dialog.speaker.id : null,
          nodeId: this.nodeId,
          option: String(option.text || '').slice(0, 80),
          ability: Boolean(option.ability)
        }
      });
    }
    if (option.repeat) {
      const c = option.repeat.counter;
      const target = option.repeat.target || 100;
      const val = (this.ctx.state.counters[c] || 0) + 1;
      this.ctx.state.counters[c] = val;
      if (val < target) {
        const list = this.cache.json.get(`dlist_${option.repeat.list}`) || [];
        this.tempText = list[val - 1] || list[(val - 1) % Math.max(1, list.length)] || 'Сплю я, отстаньте…';
        this.render(this.dialog.nodes[this.nodeId]);
        return;
      }
      this.tempText = null;
    }
    this.applyEffects(option);
    if (option.end || !option.goto) this.finishDialog();
    else this.showNode(option.goto);
  }

  // -------------------------------------------------------------- финалы

  finishDialog() {
    const next = this.dialogIndex + 1;
    if (next < this.config.dialogs.length) {
      this.startDialog(next);
      return;
    }
    if (this.overlay) this.finishOverlay();
    else this.finishScene();
  }

  /**
   * Оверлей закрывается сам собой: играбельная сцена под ним всё это время
   * стояла на паузе, а не выгружалась, поэтому возврат — просто её resume,
   * без перезапуска и без потери позиции персонажа.
   */
  finishOverlay() {
    if (this.done) return;
    if (this.typeTimer) { clearInterval(this.typeTimer); this.typeTimer = null; }
    this._clickAdvance = null;
    this.done = true;
    const ret = this.returnKey;
    this.scene.stop();
    if (ret) this.scene.resume(ret);
  }

  finishScene() {
    if (this.done) return;
    const goal = (this.config.goal || {}).money || 0;

    if (this.ctx.state.money >= goal) {
      if (this.typeTimer) { clearInterval(this.typeTimer); this.typeTimer = null; }
      this._clickAdvance = null;
      this.done = true;
      this.cameras.main.fadeOut(450, 0, 0, 0);
      this.cameras.main.once('camerafadeoutcomplete', () =>
        startSceneAt(this, this.ctx, this.index + 1));
      return;
    }
    this.gameOver(`Собрано ${this.ctx.state.money} из ${goal} ₽`,
                  'На автобус не хватает. Пробуем заново.');
  }

  /**
   * Провал: чёрный экран с объяснением и перезапуск сцены. Молча начинать
   * заново нельзя — игрок должен понять, на чём именно погорел, иначе это
   * читается как поломка. Причин две: не хватило денег к концу разговоров или
   * сюжетная концовка внутри диалога (fail у узла), и обе кончаются одинаково.
   */
  gameOver(message, note, screamerId) {
    if (this.done) return;
    this.done = true;
    this.lines.forEach((t) => t.destroy());
    this.buttons.forEach((b) => b.destroy());
    this.panel.clear();

    const showFail = () => failScreen(this, {
      message,
      note,
      hint: this.overlay ? 'Пробел — попробовать снова' : 'Пробел — начать раздевалку сначала',
      image: this.config.failImage && `${this.prefix()}_fail`,
      imageHeight: this.config.failImageHeight,
      restart: () => {
        if (this.overlay) {
          this.scene.stop();
          this.scene.resume(this.returnKey);
          return;
        }
        // Кошелёк и флаги обнуляются: разговоры пойдут с начала, и старые
        // отметки «уже дал» сделали бы второй проход бессмысленным.
        this.scene.restart({ ...this.data_, state: newLevelState(this.ctx.level) });
      }
    });

    if (screamerId && this.textures.exists(`screamer_${screamerId}`)) {
      playScreamer(this, `screamer_${screamerId}`, showFail);
    } else {
      showFail();
    }
  }
}

/**
 * Экран провала: чёрный лист, надпись и подпись, дальше — по пробелу или клику.
 * Общий на разговор и на карту: на чём бы игрок ни погорел, конец попытки
 * должен выглядеть одинаково, иначе второй провал читается как другая ошибка.
 */
function failScreen(scene, opts) {
  if (scene && scene.ctx && scene.ctx.state) {
    scene.ctx.state._runDeaths = (scene.ctx.state._runDeaths || 0) + 1;
  }
  if (typeof window !== 'undefined' && window.GameAudio) window.GameAudio.fail();
  if (typeof window !== 'undefined' && window.GameTracker) {
    window.GameTracker.track('death', {
      levelId: (scene && scene.ctx && scene.ctx.level) ? scene.ctx.level.id : CURRENT_LEVEL_ID,
      sceneId: (scene && scene.config) ? scene.config.id : null,
      payload: { reason: String((opts && opts.message) || 'fail').slice(0, 90) }
    });
  }
  // Экран непрозрачный: сцена под ним не просвечивает. Полупрозрачность
  // читалась бы как пауза, а это конец попытки. Глубина заведомо больше любой
  // на карте: там порядок отрисовки считается по координате ноги.
  const layer = scene.add.container(0, 0).setDepth(100000);
  layer.add(scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x000000, 1).setOrigin(0, 0));

  // Красная черта над и под заголовком: без неё крупный текст посреди
  // черноты выглядит служебным сообщением, а не концовкой.
  const rule = scene.add.graphics();
  rule.fillStyle(0xc41e1e, 1);
  rule.fillRect(WIDTH / 2 - 220, HEIGHT / 2 - 150, 440, 3);
  rule.fillRect(WIDTH / 2 - 220, HEIGHT / 2 - 104, 440, 3);
  layer.add(rule);

  layer.add(scene.add.text(WIDTH / 2, HEIGHT / 2 - 127, 'ПРОВАЛ', {
    fontFamily: 'monospace', fontSize: '30px', color: '#c41e1e'
  }).setOrigin(0.5));

  layer.add(scene.add.text(WIDTH / 2, HEIGHT / 2 - 10, opts.message, {
    fontFamily: 'monospace', fontSize: '34px', color: '#e83c3c',
    align: 'center', lineSpacing: 12, wordWrap: { width: WIDTH - 140 }
  }).setOrigin(0.5));

  if (opts.note) {
    layer.add(scene.add.text(WIDTH / 2, HEIGHT / 2 + 80, opts.note, {
      fontFamily: 'monospace', fontSize: '20px', color: '#8a5050'
    }).setOrigin(0.5));
  }
  layer.add(scene.add.text(WIDTH / 2, HEIGHT - 70, opts.hint, {
    fontFamily: 'monospace', fontSize: '14px', color: '#6b4444'
  }).setOrigin(0.5));

  // Челнок в углу: единственное светлое пятно на экране и напоминание,
  // ради чего всё затевалось — автобус, до которого он так и не доехал.
  if (opts.image && scene.textures.exists(opts.image)) {
    const bus = scene.add.image(28, HEIGHT - 28, opts.image).setOrigin(0, 1);
    const height = opts.imageHeight || 150;
    bus.setDisplaySize(Math.round((bus.width * height) / bus.height), height);
    layer.add(bus);
  }

  const zone = scene.add.zone(0, 0, WIDTH, HEIGHT).setOrigin(0, 0)
    .setInteractive({ useHandCursor: true });
  scene.time.delayedCall(550, () => {
    scene.input.keyboard.once('keydown-SPACE', opts.restart);
    zone.once('pointerdown', opts.restart);
  });
  layer.add(zone);
}

/**
 * Ключ текстуры полноэкранной картинки — сам путь к ней. Своего номера у неё
 * нет: картинку показывают и зона по F, и триггер, и одна и та же надпись на
 * стене может висеть в двух местах карты.
 */
function pictureKey(action) {
  return `pic_${action.image}`;
}

/** То же для полосы кадров разового клипа: ключ — путь, нарезка считается при показе. */
function clipKey(action) {
  return `clip_${action.image}`;
}

// ------------------------------------------------------- играбельная сцена

class Field extends Phaser.Scene {
  init(data) {
    this.data_ = data;                 // нужен целиком: им же сцена перезапускается
    this.ctx = {
      manifest: data.manifest, levels: data.levels, level: data.level, state: data.state
    };
    this.manifest = data.manifest;
    this.config = data.config;
    this.index = data.index;
    this.spawnName = data.spawnName || null;
    this.fogLayers = [];
  }

  /** Ключи текстур этой сцены: у каждой сцены уровня свои карта и слои. */
  prefix() {
    return `${this.ctx.level.id}_${this.index}`;
  }

  preload() {
    const p = this.prefix();
    if (!this.textures.exists(`${p}_map`)) this.load.image(`${p}_map`, this.config.map);
    // Разметку правят часто, и браузер охотно отдаёт её из кеша — из-за этого
    // изменения молча не применяются. Метка времени заставляет перечитывать файл.
    this.load.json(`${p}_collision`, `${this.config.collision}?v=${Date.now()}`);

    // Подобранный или потраченный предмет на карту не возвращается — его
    // спрайт незачем и грузить. Неудачную загрузку Phaser не бросает
    // исключением, а просто не заносит ключ в textures — по нему в create()
    // отличается опечатка в пути от настоящего предмета.
    (this.config.items || [])
      .filter((cfg) => !itemDone(this.ctx.state, cfg.id))
      .forEach((cfg) => {
        const key = `${p}_item_${cfg.id}`;
        if (!this.textures.exists(key)) this.load.image(key, cfg.sprite);
      });

    (this.config.props || []).forEach((prop, i) => {
      if (prop.image && !this.textures.exists(`${p}_prop_${i}`)) {
        this.load.image(`${p}_prop_${i}`, prop.image);
      }
    });
    Object.entries(this.config.layers || {}).forEach(([k, url]) => {
      if (!k.startsWith('_') && typeof url === 'string' && !this.textures.exists(`${p}_layer_${k}`)) {
        this.load.image(`${p}_layer_${k}`, url);
      }
    });

    // Картинки на весь экран (`picture`) и полосы кадров (`clip`) грузятся
    // заранее и по пути: одна и та же надпись на стене, показанная из двух
    // зон, — одна текстура.
    this.sceneActions('picture').forEach((action) => {
      const key = pictureKey(action);
      if (!this.textures.exists(key)) this.load.image(key, action.image);
    });
    this.sceneActions('clip').forEach((action) => {
      const key = clipKey(action);
      if (!this.textures.exists(key)) this.load.image(key, action.image);
    });
  }

  /**
   * Все действия сцены заданного типа — и по F, и по триггеру, и внутри
   * сценариев. Шаги сценария приходится разворачивать: картинка броска лежит
   * в нём, а грузить её надо так же заранее, как и всё остальное.
   */
  sceneActions(type) {
    const flat = [];
    const walk = (action) => {
      if (!action) return;
      if (action.type === 'sequence') { (action.steps || []).forEach(walk); return; }
      if (action.type === type && action.image) flat.push(action);
    };
    [...(this.config.interactions || []), ...(this.config.triggers || [])]
      .forEach((cfg) => walk(cfg.action));
    return flat;
  }

  create() {
    const p = this.prefix();
    // Карта — самый низ. Глубина остальных считается по координате ноги, и
    // отрицательное число держит карту под всем, что на ней стоит.
    this.add.image(0, 0, `${p}_map`).setOrigin(0, 0).setDepth(-1000);
    this.zones = this.cache.json.get(`${p}_collision`).walkable;
    // Сброс всех кешированных ссылок сцены (Phaser переиспользует экземпляр Field!).
    this._objText = null;
    this._campfireFxOn = false;
    this.partyBar = null;
    this.partySlots = [];
    this.partyAbilTitle = null;
    this.partyAbilCd = null;
    this._boothHit = null;
    this._boothBubbleGroup = null;
    this._boothBubbleTimer = null;
    this._boothAmbTimer = null;
    this._boothTaps = 0;
    this._ildusShadow = null;
    this._ildusGlow = null;
    this._ildusZzzTimer = null;
    this._sdGlintTimer = null;
    this.swarms = [];
    this.propNodes = {};
    this.refreshProps();

    // Актёры сцены — те, кто просто занят своим делом на карте. Кто кого
    // перекрывает, решает глубина по координате ноги, а не порядок создания.
    // Актёр с невыполненным `if` на сцену не ставится вовсе — например, Ильдус
    // лежит на пруду только до того, как получил отвёртку. Список
    // пересчитывается и позже, при каждой смене состояния (задача 08) — так
    // актёр вроде cabj на турнике исчезает сразу по флагу, а не только после
    // перехода в другую локацию.
    this.actors = [];
    this.refreshActors();

    // Инвентарь и очереди подгрузки картинок заводятся до раскладки предметов:
    // выброшенное могло прийти с другой локации, и его картинка грузится на ходу.
    this.inv = { open: false, sel: -1, tab: 'bag', objects: [] };
    this.itemsBefore = null;
    this.invPending = new Set();
    this.pendingItems = new Set();
    this.flashText = null;

    // Предметы на карте — тем же приёмом, что актёры, и по той же глубине:
    // отвёртка на земле лежит ниже персонажа, стоящего дальше по карте.
    this.items = [];
    this.refreshItems();

    this.action = null;
    this.actionIndex = -1;
    this.idleTime = 0;

    // Состав берётся из уровня: по концепции персонажи открываются постепенно,
    // и на уровне доступны только те, кого игрок уже получил. Список задан в
    // level.json явно — вычислять его из номера уровня нельзя, порядок уровней
    // ещё будет меняться. Персонаж без спрайтов пропускается, чтобы опечатка
    // в списке не роняла сцену. Запись может нести условие `if` (задача 08) —
    // персонаж входит в состав по ходу локации, а не только к её началу.
    // Сцена может назвать своего героя (`character`): в вестибюле школы
    // Репкайн один, и подставлять туда Кабжа по умолчанию из манифеста
    // незачем. Названный сценой персонаж заодно запрещает переключение —
    // сцена про него, и пересчёт состава этого запрета не снимает.
    this.computeCharacters();
    if (this.config.hideActiveActor) this.refreshActors();
    this.collectWalkDirections();

    // Тень рисуется отдельно и всегда под персонажем: без неё спрайт выглядит наклеенным.
    this.shadow = this.add.image(0, 0, 'shadow');
    // Там, где у сцены есть свет, персонаж отбрасывает такую же тень-силуэт,
    // как и реквизит: иначе он один на карте стоит в круглом пятне и снова
    // выглядит наклеенным — теперь уже на фоне правильных теней.
    this.playerCast = this.config.light
      ? this.add.image(0, 0, `${this.character()}_idle_down`)
        .setOrigin(0.5, 0).setFlipY(true).setTint(0x000000)
        .setAlpha(this.config.light.alpha || 0.3)
        .setRotation(Phaser.Math.DegToRad(this.config.light.angle || 0))
      : null;

    // Логическая позиция — точка под ногами. По ней считаются коллизии
    // и, в будущем, порядок отрисовки. Спрайт ставится по ней с origin по низу.
    // Именованная точка — «откуда пришли, там и встали» после выхода из другой
    // локации; опечатка в её имени не должна ронять сцену, только предупредить.
    let spawn = this.config.spawn || { x: WIDTH / 2, y: HEIGHT - 80 };
    if (this.spawnName) {
      const named = (this.config.spawns || {})[this.spawnName];
      if (named) spawn = named;
      else console.warn(`[field] нет точки появления «${this.spawnName}» в сцене «${this.config.id}»`);
    }
    this.feet = new Phaser.Math.Vector2(spawn.x, spawn.y);
    const rawFacing = spawn.facing || 'down';
    this.facing = rawFacing === 'left' ? 'side' : rawFacing;
    this.driving = false;
    this.walkTime = 0;
    this.player = this.add.sprite(this.feet.x, this.feet.y, this.idleTexture(this.facing)).setOrigin(0.5, 1);
    if (rawFacing === 'left') this.player.setFlipX(true);

    // Рост героя задаёт сцена, а не спрайт. Кадры нарисованы под 96 px, но
    // масштаб задаёт карта: в вестибюле школы дверь двухметровая, и рядом с
    // ней персонаж в родном размере читается метровым. Мерка одна — дверной
    // проём на карте: человек чуть ниже него.
    this.playerScale = this.config.playerHeight
      ? this.config.playerHeight / this.textures.get(`${this.character()}_idle_down`).source[0].height
      : 1;
    this.player.setScale(this.playerScale);
    this.resizeShadow();

    // Выходы — то, чем размечены края локации. armed=false у выхода, чья зона
    // накрыла точку появления: игрок появляется рядом с обратным выходом, и
    // без этого улетел бы назад мгновенно. Зона взводится, как только игрок
    // из неё выйдет хотя бы раз.
    this.exits = (this.config.exits || []).map((cfg) => ({
      cfg, armed: !zoneContains(cfg.zone, this.feet.x, this.feet.y), blockedShown: false
    }));
    this.exiting = false;

    // Триггеры «on»: «zone» взводятся тем же приёмом, что и выходы: не
    // срабатывать сразу, если игрок появился уже внутри зоны.
    this.zoneTriggers = (this.config.triggers || [])
      .filter((cfg) => cfg.on === 'zone')
      .map((cfg) => ({ cfg, armed: !zoneContains(cfg.zone, this.feet.x, this.feet.y) }));

    // Управление занято диалогом или облачком — общий признак, которым
    // дальше пользуется и интро-катсцена задачи 06.
    this.busy = false;
    this.currentInteraction = null;

    // Сцена у Phaser переиспользуется, и всё, что живёт по ходу — сценарный
    // ход, погоня, недоигранная реплика, — обязано сбрасываться здесь. Иначе
    // погоня, из которой игрок ушёл на другую карту, продолжится на ней.
    this.walkTask = null;
    this.chase = null;
    this.bubbleDone = null;
    this.picture = null;
    this.pictureDone = null;
    this.smokeCooldownUntil = 0;
    this.smokeClouds = [];
    this.smarchaCooldownUntil = 0;
    this.blastCooldownUntil = 0;
    this.boostUntil = 0;

    this.keys = this.input.keyboard.addKeys({
      up: 'W', down: 'S', left: 'A', right: 'D',
      upArrow: 'UP', downArrow: 'DOWN', leftArrow: 'LEFT', rightArrow: 'RIGHT'
    });

    // Подсказка и отладочная разметка живут поверх всего: порядок отрисовки на
    // карте считается по координате ноги, и без своей глубины их закрыла бы
    // первая же колонна.
    this.debug = this.add.graphics().setVisible(false).setDepth(94000);
    this.drawDebug();
    this.hint = this.add.text(8, 8, '', {
      fontFamily: 'monospace', fontSize: '13px', color: '#ffffff'
    }).setAlpha(0.55).setDepth(95000);
    this.updateHint();

    // Подсказка взаимодействия — внизу экрана, а не рядом с общей: она про
    // конкретное место, а не про клавиши вообще, и должна быть заметнее.
    // Глубина здесь и у всего остального интерфейса — выше карты и реквизита:
    // те сортируются по координате ноги (до 720), и без явной глубины
    // интерфейс уезжал бы под них.
    this.actionHint = this.add.text(WIDTH / 2, HEIGHT - 46, '', {
      fontFamily: 'monospace', fontSize: '17px', color: '#f5ebd6',
      backgroundColor: '#0c0a0fd8', padding: { x: 12, y: 4 },
      wordWrap: { width: 860 }, align: 'center'
    }).setOrigin(0.5, 1).setShadow(2, 2, '#000000', 0, true, true)
      .setVisible(false).setDepth(92000);

    // Облачко над персонажем: панель со срезанными углами тем же приёмом и той
    // же палитрой, что DIALOG, плюс текст с переносом по словам. Графика и
    // текст — отдельные объекты, у Graphics нет своего размера под перенос.
    this.bubblePanel = this.add.graphics().setVisible(false).setDepth(92000);
    // Текст тёмный и без тени: облачко белое, тень на нём читается грязью.
    this.bubbleText = this.add.text(0, 0, '', {
      fontFamily: 'monospace', fontSize: '16px', color: '#14161c',
      wordWrap: { width: BUBBLE.maxWidth }
    }).setVisible(false).setDepth(92001);
    this.bubbleQueue = [];
    this.bubbleTimer = null;

    // Флаги, счётчики и предметы текстом рядом с подсветкой зон: без этого
    // проверять семь локаций с ветвлением пришлось бы вслепую.
    this.stateDebug = this.add.text(8, 30, '', {
      fontFamily: 'monospace', fontSize: '13px', color: '#00ff88'
    }).setAlpha(0.85).setVisible(false).setDepth(95000);
    this.updateStateDebug();

    // Инвентарь виден всегда, не только по F1: иначе игрок не понимает,
    // взял он отвёртку или нет. Верхний правый угол — левый занят общей
    // подсказкой и подсказкой взаимодействия снизу.
    this.inventoryText = this.add.text(WIDTH - 8, 8, '', {
      fontFamily: 'monospace', fontSize: '14px', color: '#ffffff'
    }).setOrigin(1, 0).setShadow(2, 2, '#000000', 0, true, true).setDepth(92000);
    this.updateInventory();

    // Цель сцены — одна строка вверху по центру. Появляется, когда сцене есть
    // что потребовать прямо сейчас: началась погоня — «Убежать от Кабжа».
    this.goalText = this.add.text(WIDTH / 2, 14, '', {
      fontFamily: 'monospace', fontSize: '22px', color: '#ffe9a8'
    }).setOrigin(0.5, 0).setShadow(2, 2, '#000000', 0, true, true)
      .setVisible(false).setDepth(92000);

    // Отладка зон по тильде (~ / Ё): F1 в браузере перехватывается под справку.
    this.input.keyboard.on('keydown-BACKTICK', () => {
      const visible = !this.debug.visible;
      this.debug.setVisible(visible);
      this.debugLabels.forEach((label) => label.setVisible(visible));
      if (visible) this.updateStateDebug();
      this.stateDebug.setVisible(visible);
    });
    // Q, C, E во время интро молчат отдельной проверкой, а не общим `busy`:
    // тот же признак трогает и облачко (задача 03), а там их поведение менять
    // не просили. F интро блокирует и так, через `busy` в своём условии.
    this.input.keyboard.on('keydown-Q', () => { if (!this.introActive && !this.busy && !this.inv.open && !this.exiting) this.cycleAction(); });
    this.input.keyboard.on('keydown-C', () => { if (!this.introActive && !this.busy && !this.inv.open && !this.exiting) this.switchCharacter(); });
    this.input.keyboard.on('keydown-E', () => { if (!this.introActive && !this.busy && !this.inv.open && !this.exiting) this.toggleDriving(); });
    this.input.keyboard.on('keydown-F', () => {
      // Облачко закрывается досрочно даже во время «занятости» — это она же его
      // и держит, а игрок не должен ждать таймер, чтобы просто продолжить идти.
      if (this.bubbleText.visible) { this.advanceBubble(); return; }
      if (this.busy || !this.currentInteraction) return;
      this.runAction(this.currentInteraction.action);
    });
    // Инвентарь на G: открывается и закрывается одной клавишей. Во время интро
    // молчит отдельной проверкой — там управления у игрока нет вовсе.
    this.input.keyboard.on('keydown-ONE', () => { if (this.inv.open) { this.inv.tab = 'bag'; this.inv.sel = -1; this.renderInventory(); } });
    this.input.keyboard.on('keydown-TWO', () => { if (this.inv.open) { this.inv.tab = 'energy'; this.inv.sel = -1; this.renderInventory(); } });
    this.input.keyboard.on('keydown-THREE', () => { if (this.inv.open) { this.inv.tab = 'memory'; this.inv.sel = -1; this.renderInventory(); } });
    this.input.keyboard.on('keydown-G', () => {
      if (!this.introActive) this.toggleInventory();
    });
    this.createAtmosphere();
    this.buildPartyBar();
    this.initEnvironmentEffects();

    this.input.keyboard.on('keydown-ESC', () => {
      if (this.inv.open) { this.closeInventory(); return; }
      openScenePause(this);
    });
    this.input.keyboard.on('keydown-P', () => {
      if (this.inv.open) { this.closeInventory(); return; }
      openScenePause(this);
    });

    // Оверлей диалога не выгружает эту сцену, а лишь ставит на паузу — по
    // возврату достаточно снять «занятость», всё остальное осталось как было.
    this.events.off('resume');
    this.events.on('resume', () => {
      try {
        this.busy = false;
        this.idleTime = 0;
        // Диалог мог поставить флаг, от которого зависит состав (задача 08) —
        // cabj слезает с турника и входит в игру сразу по возврату сюда же,
        // а не после следующего перехода между локациями.
        this.refreshComposition();
        this.updateStateDebug();
        this.updateInventory();
        // Разговор мог что-то дать: «Новая вещь в инвентаре» показывает сцена,
        // а не он сам — окно разговора про инвентарь ничего не знает.
        if (this.itemsBefore !== null && this.ctx.state.items.length > this.itemsBefore) {
          this.flash('Новая вещь в инвентаре');
        }
        this.itemsBefore = null;
        // Разговор внутри сценария — такой же шаг, как остальные: закрылся,
        // значит, сценарию пора дальше.
        const done = this.dialogDone;
        this.dialogDone = null;
        if (done) done();
      } catch (err) {
        console.error('[field resume]', err);
        this.busy = false;
        this.dialogDone = null;
        this.itemsBefore = null;
      }
    });
    this.events.once('shutdown', () => {
      ['bubbleTimer', '_boothBubbleTimer', '_boothAmbTimer', '_ildusZzzTimer', '_sdGlintTimer'].forEach((k) => {
        if (this[k]) { this[k].remove(false); this[k] = null; }
      });
      if (this.pictureClose) {
        this.input.keyboard.off('keydown-SPACE', this.pictureClose);
        this.input.off('pointerdown', this.pictureClose);
        this.pictureClose = null;
      }
      this.picture = null;
    });

    // «on»: «enter» срабатывает после интро и отдачи управления. Без интро
    // (или если оно уже было один раз и «once» это помнит) — сразу здесь.
    //
    // Вход по именованной точке интро не запускает. Такая точка и есть вход:
    // игрок вернулся с соседней локации и обязан появиться там, откуда уходил,
    // а вступление увело бы его к дверям школы и показало бы выход из школы
    // второй раз. Нужно вступление и на возврате — у точки ставится
    // `"intro": true`.
    this.introActive = false;
    const named = this.spawnName ? (this.config.spawns || {})[this.spawnName] : null;
    if (this.config.intro && (!named || named.intro)) this.setupIntro(this.config.intro);
    else this.fireEnterTriggers();
  }

  /**
   * Реквизит сцены: колонны, лавки — всё, что стоит на карте отдельным слоем.
   * В карту это не запекается по одной причине: за отдельный слой можно зайти.
   * Порядок отрисовки считается по основанию — зашёл выше него, оказался за
   * колонной и скрылся; ниже — прошёл перед ней.
   *
   *   "props": [ { "image": "…/column.png", "x": 430, "y": 470, "height": 300 } ]
   *
   * x, y — точка, которой предмет стоит на полу: середина низа картинки.
   * width задаётся отдельно от height только там, где предмет обязан быть
   * определённой ширины: за колонной должен целиком прятаться персонаж, а
   * генератор нарисовал её той толщины, какой захотел.
   */
  makeMosquitoTexture() {
    if (this.textures.exists('mosquito_px')) return;
    const g = this.make.graphics({ x: 0, y: 0, add: false });
    g.fillStyle(0xe8f2ff, 0.85);
    g.fillRect(0, 0, 2, 1);
    g.fillRect(4, 0, 2, 1);
    g.fillRect(1, 1, 1, 1);
    g.fillRect(4, 1, 1, 1);
    g.fillStyle(0x161412, 1);
    g.fillRect(2, 1, 2, 2);
    g.fillRect(1, 3, 1, 1);
    g.fillRect(4, 3, 1, 1);
    g.generateTexture('mosquito_px', 6, 4);
    g.destroy();
  }

  updateSwarms(time) {
    if (!this.swarms || !this.swarms.length) return;
    const t = time / 1000;
    this.swarms.forEach((sw) => {
      sw.bugs.forEach((b) => {
        const x = b.bx + Math.cos(t * b.sx + b.ph) * b.rx + Math.sin(t * b.sx * 2.3 + b.ph) * 6;
        const y = b.by + Math.sin(t * b.sy + b.ph * 1.7) * b.ry + Math.cos(t * b.sy * 2.1) * 4;
        b.sp.setPosition(x, y);
        b.sp.setFlipX(Math.sin(t * 14 + b.ph) > 0);
        b.sp.setAlpha(0.75 + Math.sin(t * 22 + b.ph) * 0.25);
      });
    });
  }

  refreshProps() {
    const p = this.prefix();
    if (!this.propNodes) this.propNodes = {};
    if (!this.swarms) this.swarms = [];
    const list = this.config.props || [];
    list.forEach((cfg, i) => {
      const visible = !cfg.if || checkCondition(this.ctx.state, cfg.if);
      const existing = this.propNodes[i];
      if (!visible) {
        if (existing) {
          if (existing.swarm) {
            const sw = existing.swarm;
            this.swarms = this.swarms.filter((s) => s !== sw);
            if (sw.haze) {
              this.tweens.add({ targets: sw.haze, alpha: 0, scale: 1.5, duration: 500,
                onComplete: () => sw.haze.destroy() });
            }
            sw.bugs.forEach((b) => {
              const ang = Math.atan2(b.sp.y - cfg.y, b.sp.x - cfg.x);
              this.tweens.add({
                targets: b.sp,
                x: b.sp.x + Math.cos(ang) * Phaser.Math.Between(90, 170),
                y: b.sp.y + Math.sin(ang) * Phaser.Math.Between(50, 90) - 55,
                alpha: 0, duration: 520, ease: 'Cubic.Out',
                onComplete: () => b.sp.destroy()
              });
            });
            delete this.propNodes[i];
            return;
          }
          (existing.tweens || []).forEach((tw) => { if (tw && tw.stop) tw.stop(); });
          (existing.extras || []).forEach((obj) => {
            if (!obj) return;
            if (obj.stop) obj.stop();
            if (obj.destroy) obj.destroy();
          });
          if (existing.prop) existing.prop.destroy();
          delete this.propNodes[i];
        }
        return;
      }
      if (existing) return;
      if (cfg.anim === 'swarm') {
        this.makeMosquitoTexture();
        const w = cfg.w || 260;
        const h = cfg.h || 84;
        const haze = this.textures.exists('smoke')
          ? this.add.image(cfg.x, cfg.y, 'smoke').setTint(0x252c1e)
              .setDisplaySize(w * 0.92, h * 0.95).setAlpha(0.24).setDepth(cfg.y + 40)
          : null;
        if (haze) {
          this.tweens.add({ targets: haze, alpha: { from: 0.18, to: 0.3 }, duration: 1100, yoyo: true, repeat: -1 });
        }
        const count = cfg.count || 36;
        const bugs = [];
        for (let b = 0; b < count; b++) {
          const bx = cfg.x + Phaser.Math.FloatBetween(-w * 0.44, w * 0.44);
          const by = cfg.y + Phaser.Math.FloatBetween(-h * 0.42, h * 0.42);
          const sp = this.add.image(bx, by, 'mosquito_px')
            .setScale(Phaser.Math.FloatBetween(1.4, 2.0)).setDepth(cfg.y + 50);
          bugs.push({
            sp, bx, by,
            rx: Phaser.Math.FloatBetween(10, 26),
            ry: Phaser.Math.FloatBetween(6, 18),
            sx: Phaser.Math.FloatBetween(2.2, 4.6),
            sy: Phaser.Math.FloatBetween(2.8, 5.4),
            ph: Phaser.Math.FloatBetween(0, Math.PI * 2)
          });
        }
        const swarm = { haze, bugs };
        this.swarms.push(swarm);
        this.propNodes[i] = { cfg, swarm };
        return;
      }
      const key = `${p}_prop_${i}`;
      if (!this.textures.exists(key)) return;
      const source = this.textures.get(key).source[0];
      const height = cfg.height || source.height;
      const width = cfg.width || Math.round((source.width * height) / source.height);
      const extras = [];
      const tweens = [];

      if (cfg.shadow !== 0) {
        const sh = this.castShadowFor(key, cfg, width, height);
        if (Array.isArray(sh)) extras.push(...sh);
        else if (sh) extras.push(sh);
      }

      const prop = this.add.image(cfg.x, cfg.y, key)
        .setOrigin(0.5, 1)
        .setDisplaySize(width, height)
        .setFlipX(Boolean(cfg.flip))
        .setDepth(cfg.y);

      const tint = (this.config.atmosphere || {}).propTint;
      if (tint) prop.setTint(Number(tint));

      if (cfg.anim === 'fire') {
        if (this.textures.exists('glow')) {
          const glow = this.add.image(cfg.x, cfg.y - height * 0.42, 'glow')
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(0xff9438).setDisplaySize(width * 2.5, height * 2.1)
            .setAlpha(0.42).setDepth(cfg.y + 1);
          extras.push(glow);
          tweens.push(this.tweens.add({
            targets: glow, alpha: { from: 0.3, to: 0.56 },
            scaleX: { from: glow.scaleX * 0.94, to: glow.scaleX * 1.08 },
            scaleY: { from: glow.scaleY * 0.94, to: glow.scaleY * 1.08 },
            duration: 320, ease: 'Sine.easeInOut', yoyo: true, repeat: -1
          }));
          const sparks = this.add.particles(cfg.x, cfg.y - height * 0.45, 'glow', {
            lifespan: { min: 650, max: 1200 },
            speedX: { min: -16, max: 16 },
            speedY: { min: -55, max: -22 },
            scale: { start: 0.24, end: 0.04 },
            alpha: { start: 0.95, end: 0 },
            tint: [0xffe066, 0xff8c2b, 0xff4d1a],
            frequency: 90,
            maxAliveParticles: 24
          }).setDepth(cfg.y + 3);
          extras.push(sparks);
        }
        if (this.textures.exists('smoke')) {
          const wisp = this.add.particles(cfg.x, cfg.y - height * 0.72, 'smoke', {
            lifespan: { min: 1300, max: 2100 },
            speedX: { min: -14, max: 18 },
            speedY: { min: -36, max: -16 },
            scale: { start: 0.65, end: 1.9 },
            alpha: { start: 0.25, end: 0 },
            tint: [0xb4bac4, 0x808894],
            frequency: 260,
            maxAliveParticles: 10
          }).setDepth(cfg.y + 2);
          extras.push(wisp);
        }
        tweens.push(this.tweens.add({
          targets: prop, scaleY: { from: prop.scaleY * 0.96, to: prop.scaleY * 1.04 },
          duration: 180, ease: 'Sine.easeInOut', yoyo: true, repeat: -1
        }));
      } else if (cfg.anim === 'bob') {
        tweens.push(this.tweens.add({
          targets: prop, y: cfg.y - 3,
          duration: 1400, ease: 'Sine.easeInOut', yoyo: true, repeat: -1
        }));
      }

      this.propNodes[i] = { cfg, prop, extras, tweens };
    });
  }

  /**
   * Тень предмета. Не круглое пятно под основанием, а сам силуэт, отражённый
   * вниз и положенный на пол: круглое пятно не совпадает ни с формой предмета,
   * ни с направлением света, и предмет от этого выглядит наклеенным.
   *
   * Силуэт не поворачивается целиком, а размазывается веером от «прямо вниз»
   * до угла света. Один повёрнутый силуэт вращается вокруг одной точки в
   * основании, и от поворота отрывается угол — под предметом остаётся кусок
   * пола без тени. Настоящая тень — это сдвиг (чем выше точка, тем дальше
   * уехала), а не поворот; веер из нескольких копий даёт тот же результат и
   * заодно размывает край: у основания копии накладываются и тень плотнее, к
   * концу остаётся одна и тень бледнеет.
   *
   * Предмет может отказаться от силуэта и попросить мягкое пятно заданного
   * размера: `"shadow": { "w": 210, "h": 64 }`. Так сделана охранница —
   * на полу стоит её стол, и тень должна быть от стола, а не от неё самой.
   * `"shadow": 0` отключает тень совсем.
   */
  castShadowFor(key, cfg, width, height) {
    const light = this.config.light;
    if (!light) {
      // Сцена без света — старое круглое пятно: так выглядит лесная тропа,
      // и менять её вид задним числом незачем.
      const size = width * (cfg.shadow || 0.9);
      this.add.image(cfg.x, cfg.y, 'shadow').setDisplaySize(size, size * 0.3).setDepth(cfg.y - 1);
      return;
    }

    const angle = light.angle || 0;
    const alpha = light.alpha || 0.28;

    if (cfg.shadow && typeof cfg.shadow === 'object') {
      const lean = Math.tan(Phaser.Math.DegToRad(angle)) * cfg.shadow.h * 0.5;
      this.add.image(cfg.x + lean, cfg.y + cfg.shadow.h * 0.35, 'shadow')
        .setDisplaySize(cfg.shadow.w, cfg.shadow.h)
        .setAlpha(alpha + 0.25)
        .setDepth(cfg.y - 1);
      return;
    }

    const steps = light.steps || 4;
    for (let i = 0; i < steps; i++) {
      this.add.image(cfg.x, cfg.y, key)
        .setOrigin(0.5, 0)                     // растёт от основания вниз, к камере
        .setFlipY(true)                        // отражение, а не копия
        .setFlipX(Boolean(cfg.flip))
        .setDisplaySize(width, height * (light.length || 0.5))
        .setTint(0x000000)
        .setAlpha(alpha / steps)
        .setRotation(Phaser.Math.DegToRad((angle * i) / (steps - 1)))
        .setDepth(cfg.y - 2);
    }

    // Мягкое пятно контакта под самым основанием: место, где предмет касается
    // пола, всегда темнее остального следа.
    this.add.image(cfg.x, cfg.y, 'shadow')
      .setDisplaySize(width * 0.95, width * 0.22)
      .setAlpha(0.7)
      .setDepth(cfg.y - 1);
  }

  /**
   * Атмосфера карты: пятна света, затемнение по краям и пыль в луче.
   * Это не украшение, а то, что связывает разнородные генерации в одну
   * картинку: общий свет поверх всего съедает разницу их палитр.
   */
  createAtmosphere() {
    const cfg = this.config.atmosphere;
    if (!cfg) return;
    const depth = 60000;

    // Общая цветовая заливка атмосферы (например, холодные сумерки или ночной лес).
    if (cfg.tintOverlay && cfg.tintOverlay.color !== undefined) {
      const ov = this.add.rectangle(0, 0, WIDTH, HEIGHT,
        Number(cfg.tintOverlay.color), cfg.tintOverlay.alpha !== undefined ? cfg.tintOverlay.alpha : 0.2)
        .setOrigin(0, 0).setDepth(depth - 2);
      if (cfg.tintOverlay.multiply !== false) ov.setBlendMode(Phaser.BlendModes.MULTIPLY);
    }

    // Дрейфующий слой стелющегося тумана.
    if (cfg.fog) {
      makeFogTexture(this, 'atmosphere_fog');
      const f = typeof cfg.fog === 'object' ? cfg.fog : {};
      const fy = f.y !== undefined ? f.y : HEIGHT - 220;
      const fh = f.height || 240;
      const fog = this.add.tileSprite(0, fy, WIDTH, fh, 'atmosphere_fog')
        .setOrigin(0, 0)
        .setTint(Number(f.color || 0x9cb0c9))
        .setAlpha(f.alpha !== undefined ? f.alpha : 0.16)
        .setDepth(depth - 1);
      this.fogLayers.push({ sprite: fog, speed: f.speed !== undefined ? f.speed : 14 });
    }

    // Пятна света складываются с картинкой, а не кладутся на неё: свет
    // осветляет то, что под ним, а не закрашивает своим цветом.
    (cfg.glows || []).forEach((glow) => {
      this.add.image(glow.x, glow.y, 'glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(Number(glow.color))
        .setDisplaySize(glow.w, glow.h)
        .setAlpha(glow.alpha)
        .setDepth(depth);
    });

    if (cfg.vignette) {
      makeVignetteTexture(this, 'vignette', WIDTH, HEIGHT);
      this.add.image(0, 0, 'vignette').setOrigin(0, 0)
        .setAlpha(cfg.vignette).setDepth(depth + 1);
    }

    // Пыль в солнечном луче: медленная, редкая и почти прозрачная. Она одна
    // отличает «нарисованный свет» от «света, в котором что-то происходит».
    if (cfg.dust) {
      const area = new Phaser.Geom.Rectangle(cfg.dust.x, cfg.dust.y, cfg.dust.w, cfg.dust.h);
      this.add.particles(0, 0, 'dot', {
        lifespan: { min: 4000, max: 9000 },
        speedX: { min: 4, max: 16 },
        speedY: { min: -7, max: 3 },
        scale: { min: 0.5, max: 1.4 },
        // Пылинка гаснет к концу жизни: ровная прозрачность превращает её в
        // грязь на экране, а не в пыль в луче.
        alpha: { start: cfg.dust.alpha || 0.4, end: 0, ease: 'Sine.easeIn' },
        tint: Number(cfg.dust.color || 0xffe6b8),
        frequency: cfg.dust.frequency || 320,
        quantity: 1,
        maxAliveParticles: cfg.dust.count || 30,
        blendMode: Phaser.BlendModes.ADD,
        emitZone: { type: 'random', source: area }
      }).setDepth(depth);
    }
  }

  /** Порядок отрисовки на карте — по ноге: кто ниже по экрану, тот ближе. */
  applyDepth() {
    this.shadow.setDepth(this.feet.y - 2);
    this.player.setDepth(this.feet.y);
    if (!this.playerCast) return;

    // Тень повторяет текущий кадр персонажа: на ходу силуэт меняется, и
    // застывшая тень стоящего сразу бросается в глаза.
    const frame = this.player.frame;
    this.playerCast.setTexture(frame.texture.key, frame.name);
    this.playerCast.setDisplaySize(this.player.displayWidth,
                                   this.player.displayHeight * (this.config.light.length || 0.5));
    this.playerCast.setFlipX(this.player.flipX);
    this.playerCast.setPosition(this.feet.x, this.feet.y).setDepth(this.feet.y - 3);
  }

  /** У каких персонажей какие направления нарисованы. */
  collectWalkDirections() {
    this.hasWalk = {};
    for (const [name, data] of Object.entries(this.manifest.characters)) {
      this.hasWalk[name] = {};
      for (const dir of DIRECTIONS) {
        const frames = (data.walk || {})[dir];
        if (frames && frames.length >= 2) this.hasWalk[name][dir] = true;
      }
    }
  }

  /** Имена повторяемых действий текущего персонажа (разовые привязаны к способностям на E). */
  actionNames() {
    const acts = (this.manifest.characters[this.character()] || {}).actions || {};
    return Object.keys(acts).filter((name) => !acts[name].once);
  }

  /**
   * Чем персонаж займёт себя сам, когда игрок отошёл. Помечено в самом движении
   * (`"idle": true`), а не выбрано здесь: подтягиваться посреди леса не на чем,
   * это действие ждёт перекладины в сцене.
   */
  idleActionName() {
    return this.actionNames().find(
      (name) => actionMeta(this.manifest, this.character(), name).idle
    ) || null;
  }

  /**
   * Действие проигрывает сам игрок, своим же спрайтом — двойника на карте для
   * этого не появляется. Кадр действия живёт в другой системе координат: при
   * ходьбе спрайт стоит ногами в точку, у действия своя точка опоры, поэтому
   * origin на время меняется на левый верхний угол кадра.
   */
  startAction(name) {
    const action = name || this.idleActionName();
    const meta = action && actionMeta(this.manifest, this.character(), action);
    if (!meta || this.driving) return;

    this.stopAction();
    this.player.anims.stop();
    this.player.setFlipX(false).setOrigin(0, 0);

    // Якоря кадра посчитаны в его собственных пикселях, поэтому масштаб сцены
    // применяется и к ним: иначе увеличенный персонаж встаёт мимо точки опоры.
    const origin = actionOrigin(meta, null, false);
    this.player.setPosition(Math.round(this.feet.x - origin.x * this.playerScale),
                            Math.round(this.feet.y - origin.y * this.playerScale));
    this.player.play(`${this.character()}_action_${action}`);

    // Тень считается по кадру действия: сидящий занимает вдвое больше места
    // вширь, и тень стоящего под ним выглядит пятном не по фигуре.
    const width = meta.width * this.playerScale;
    this.shadow.setDisplaySize(width * 0.72, width * 0.26);

    this.action = { name: action, effects: attachActionEffects(this, this.player, meta, false) };
    this.updateHint();
  }

  /**
   * Разовая анимация способности: на пиковом кадре (`triggerFrame`) один раз
   * вызывает `onTrigger(anchorPos)`, а по окончании возвращает героя в стойку.
   */
  playOneShotAction(actionName, anchorName, onTrigger) {
    const ch = this.character();
    const meta = actionMeta(this.manifest, ch, actionName);
    if (!meta || this.driving) {
      if (onTrigger) onTrigger(null);
      return;
    }
    this.stopAction();
    this.idleTime = 0;
    this.startAction(actionName);

    const sprite = this.player;
    const triggerFrame = meta.triggerFrame !== undefined ? meta.triggerFrame : Math.floor((meta.frames || 1) / 2);
    let fired = false;
    let finished = false;
    const fire = (frameIdx) => {
      if (fired) return;
      fired = true;
      let pos = null;
      const track = (meta.anchors || {})[anchorName];
      if (track && track.length) {
        const pt = track[Math.min(Math.max(0, frameIdx), track.length - 1)];
        const sx = sprite.scaleX || 1;
        const sy = sprite.scaleY || 1;
        pos = { x: sprite.x + pt[0] * sx, y: sprite.y + pt[1] * sy };
      }
      if (onTrigger) onTrigger(pos);
    };
    const cleanup = () => {
      if (finished) return;
      finished = true;
      sprite.off('animationupdate', onUpdate);
      sprite.off('animationcomplete', onDone);
      fire(triggerFrame);
      if (this.action && this.action.name === actionName) this.stopAction();
    };
    const onUpdate = (_anim, frame) => {
      if (frame.index - 1 >= triggerFrame) fire(frame.index - 1);
    };
    const onDone = (anim) => {
      if (anim.key === `${ch}_action_${actionName}`) cleanup();
    };
    sprite.on('animationupdate', onUpdate);
    sprite.on('animationcomplete', onDone);
    const maxMs = Math.max(400, Math.round(((meta.frames || 8) / (meta.fps || 12)) * 1000) + 250);
    this.time.delayedCall(maxMs, cleanup);
  }

  /** Возврат к обычной жизни: любое движение прерывает действие. */
  stopAction() {
    if (!this.action) return;
    this.action.effects.detach();
    this.action = null;

    this.player.anims.stop();
    this.player.setOrigin(0.5, 1).setPosition(this.feet.x, this.feet.y);
    this.player.setTexture(this.idleTexture(this.facing));
    this.resizeShadow();
    if (this.config.hideActiveActor) this.refreshActors();
    this.updateHint();
    this.updateInventory();
  }

  /**
   * Отладочный перебор действий на игроке. Сами по себе они включаются по
   * тишине, но ждать полминуты ради проверки нового движения незачем.
   */
  cycleAction() {
    const actions = this.actionNames();
    if (!actions.length) return;

    const next = (this.actionIndex + 1) % (actions.length + 1);
    this.stopAction();
    this.actionIndex = next;
    this.idleTime = 0;
    // Последний шаг перебора — «никакого»: так действие можно и выключить.
    if (next < actions.length) this.startAction(actions[next]);
  }

  /** Машина текущего персонажа, если она у него есть. */
  vehicle() {
    return VEHICLES[this.character()] || null;
  }

  /** Дымовая завеса Кабжа: у взрослого всегда, у школьного — после покупки сигарет. */
  canSmokeScreen() {
    const ch = this.character();
    if (ch === 'cabj') return true;
    return ch === 'cabj_k' && Boolean(this.ctx.state.flags['cabj_способность']);
  }

  /** Способность Гумуса «Давить смарчу»: в уровне Гумуса после его спасения, в остальных всегда. */
  canSmarcha() {
    if (this.character() !== 'gumus') return false;
    if (this.ctx.level.id === 'gumus') return Boolean(this.ctx.state.flags['gumus_способность']);
    return true;
  }

  /** Способность Деда «Геологическая шашка»: бросает динамитную шашку вперёд. */
  canDedBlast() {
    return this.character() === 'ded';
  }

  /** Способность Гоши «Бездонные карманы»: достаёт припасы и даёт ускорение. */
  canGoshaPockets() {
    return this.character() === 'gosha';
  }

  /** Способность по E: дым у Кабжа, смарча у Гумуса, шашка у Деда, карманы у Гоши либо машина. */
  toggleDriving() {
    if (this.canSmokeScreen()) { this.triggerSmokeScreen(); return; }
    if (this.canSmarcha()) { this.triggerSmarcha(); return; }
    if (this.canDedBlast()) { this.triggerDedBlast(); return; }
    if (this.canGoshaPockets()) { this.triggerGoshaPockets(); return; }
    if (!this.vehicle()) return;
    if (this.config.allowVehicle === false && !this.driving) {
      this.runAction({
        type: 'bubble',
        character: 'listr',
        lines: [
          { character: 'listr', text: 'Да влезет она сюда!' },
          { character: 'ded', text: 'Никита.' },
          { character: 'listr', text: 'Ладно.' }
        ]
      });
      return;
    }
    this.stopAction();
    this.idleTime = 0;
    this.driving = !this.driving;
    this.player.anims.stop();
    this.applyPose(false);
    this.resizeShadow();
    if (this.config.hideActiveActor) this.refreshActors();
    this.updateHint();
    this.updateInventory();
  }

  /** Выпускает облако дыма в текущей точке: даёт укрытие от взгляда на несколько секунд. */
  triggerSmokeScreen() {
    if (this.busy || this.time.now < this.smokeCooldownUntil) return;
    this.idleTime = 0;
    const boosted = this.time.now < (this.boostUntil || 0);
    this.smokeCooldownUntil = this.time.now + (boosted ? 1000 : 3000);
    if (typeof window !== 'undefined' && window.GameAudio) window.GameAudio.smoke();

    const spawnSmoke = (originPt) => {
      const radius = 95;
      const duration = 5500;
      const x = this.feet.x;
      const feetY = this.feet.y;
      const cy = originPt ? originPt.y : feetY - 36;

      const ember = this.add.image(originPt ? originPt.x : x, cy - 8, 'glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xff7a2a).setDisplaySize(14, 14).setDepth(90503);
      this.tweens.add({
        targets: ember, alpha: { from: 0.95, to: 0 }, scale: { from: 0.7, to: 1.6 }, duration: 480,
        onComplete: () => ember.destroy()
      });

      if (this.textures.exists('dot')) {
        const sparks = this.add.particles(originPt ? originPt.x : x, cy - 8, 'dot', {
          lifespan: { min: 260, max: 520 },
          speedX: { min: -28, max: 28 },
          speedY: { min: -55, max: -12 },
          scale: { start: 1.3, end: 0.2 },
          alpha: { start: 0.9, end: 0 },
          tint: [0xffcc55, 0xff7a2a, 0xff3b1a],
          blendMode: Phaser.BlendModes.ADD,
          frequency: -1
        }).setDepth(90504);
        sparks.explode(10, 0, 0);
        this.time.delayedCall(600, () => sparks.destroy());
      }

      const smokeKey = this.textures.exists('vfx_smoke') ? 'vfx_smoke' : 'smoke';
      const puffs = [];
      const tints = [0xd6e0ec, 0xb8c4d4, 0x8c99ab, 0xa8b4c4, 0xcad4e0, 0x7d8a9c];
      for (let i = 0; i < 6; i++) {
        const ang = (Math.PI * 2 * i) / 6 + (Math.random() - 0.5) * 0.45;
        const dist = i === 0 ? 0 : Phaser.Math.Between(24, 52);
        const startSize = i === 0 ? 112 : Phaser.Math.Between(78, 108);
        const endSize = i === 0 ? 205 : Phaser.Math.Between(145, 175);
        const ox = x + Math.cos(ang) * dist;
        const oy = cy + Math.sin(ang) * dist * 0.58;
        const puff = this.add.image(ox, oy, smokeKey)
          .setTint(tints[i % tints.length])
          .setDisplaySize(startSize, startSize * 0.82)
          .setAngle(Phaser.Math.Between(-28, 28))
          .setDepth(90498 + i)
          .setAlpha(0.25);
        this.tweens.add({
          targets: puff,
          displayWidth: endSize,
          displayHeight: endSize * 0.8,
          angle: puff.angle + (i % 2 === 0 ? 18 : -18),
          alpha: i === 0 ? 0.88 : 0.74,
          x: ox + Math.cos(ang) * 18,
          y: oy - 12 - (i % 3) * 8,
          duration: 400 + i * 50,
          ease: 'Cubic.Out'
        });
        puffs.push(puff);
      }

      const emitter = this.add.particles(x, cy, 'smoke', {
        lifespan: { min: 1300, max: 2300 },
        speedX: { min: -42, max: 42 },
        speedY: { min: -36, max: 12 },
        scale: { start: 0.9, end: 2.3 },
        rotate: { min: -25, max: 25 },
        alpha: { start: 0.68, end: 0 },
        tint: [0xd6e0ec, 0xb8c4d4, 0x8c99ab],
        frequency: 95,
        maxAliveParticles: 34
      }).setDepth(90505);
      emitter.explode(16, 0, 0);

      const cloud = { x, feetY, radius, active: true };
      this.smokeClouds.push(cloud);

      (this.config.triggers || []).forEach((t) => {
        if (t.on !== 'smoke') return;
        const doneKey = `${this.config.id}/${t.name}`;
        if (t.once !== false && this.ctx.state.done[doneKey]) return;
        if (!checkCondition(this.ctx.state, t.if)) return;
        const hit = !t.zone || zoneContains(t.zone, x, feetY) || zoneContains(t.zone, this.feet.x, this.feet.y);
        if (!hit) return;
        if (t.once !== false) this.ctx.state.done[doneKey] = true;
        this.runAction(t.action);
      });

      this.time.delayedCall(duration - 1100, () => {
        emitter.stop();
        this.tweens.add({
          targets: puffs, alpha: 0, y: '-=18', duration: 1100, ease: 'Sine.In',
          onComplete: () => {
            cloud.active = false;
            this.smokeClouds = this.smokeClouds.filter((c) => c !== cloud);
            puffs.forEach((pf) => pf.destroy());
            this.time.delayedCall(2400, () => emitter.destroy());
          }
        });
      });
    };

    if (actionMeta(this.manifest, this.character(), 'smoke_cast')) {
      this.playOneShotAction('smoke_cast', 'mouth', spawnSmoke);
    } else {
      this.stopAction();
      spawnSmoke(null);
    }
  }

  /** Стоит ли точка внутри активной дымовой завесы. */
  inSmoke(x, y) {
    return (this.smokeClouds || []).some(
      (c) => c.active && Math.hypot(x - c.x, y - c.feetY) <= c.radius
    );
  }

  /** Способность Гумуса: бросает сгусток вперёд, оставляет кляксу и может отвлечь преследователя. */
  triggerSmarcha() {
    if (this.busy || this.time.now < this.smarchaCooldownUntil) return;
    this.idleTime = 0;
    const boosted = this.time.now < (this.boostUntil || 0);
    this.smarchaCooldownUntil = this.time.now + (boosted ? 800 : 2500);

    const launchSmarcha = (originPt) => {
      let dx = 0;
      let dy = 135;
      if (this.facing === 'up') { dx = 0; dy = -135; }
      else if (this.facing === 'side') { dx = this.player.flipX ? -145 : 145; dy = 0; }

      const sx = originPt ? originPt.x : this.feet.x;
      const sy = originPt ? originPt.y : this.feet.y - 54;
      const tx = Phaser.Math.Clamp(this.feet.x + dx, 40, WIDTH - 40);
      const ty = Phaser.Math.Clamp(this.feet.y + dy, 80, HEIGHT - 40);

      const ang = Math.atan2(ty - sy, tx - sx);
      const blob = this.textures.exists('vfx_smarcha')
        ? this.add.image(sx, sy, 'vfx_smarcha').setDisplaySize(28, 15).setRotation(ang).setDepth(90505)
        : this.add.circle(sx, sy, 6, 0xc8e878).setStrokeStyle(2, 0x3b5c24).setDepth(90505);
      this.tweens.add({
        targets: blob, x: tx, y: ty, duration: 300, ease: 'Linear',
        onUpdate: (tw) => {
          const p = tw.progress;
          blob.y = Phaser.Math.Linear(sy, ty, p) - Math.sin(p * Math.PI) * 28;
        },
        onComplete: () => {
          blob.destroy();
          const puddle = this.textures.exists('vfx_smarcha_puddle')
            ? this.add.image(tx, ty, 'vfx_smarcha_puddle').setDisplaySize(46, 26).setAlpha(0.94).setDepth(ty - 4)
            : this.add.ellipse(tx, ty, 24, 12, 0xb7df66, 0.85).setDepth(ty - 4);
          if (this.textures.exists('dot')) {
            const dr = this.add.particles(tx, ty, 'dot', {
              lifespan: { min: 180, max: 320 },
              speed: { min: 25, max: 65 },
              scale: { start: 1.4, end: 0.2 },
              alpha: { start: 0.95, end: 0 },
              tint: [0xd9ff7a, 0x9ce055, 0x6ba832],
              frequency: -1
            }).setDepth(ty - 3);
            dr.explode(9, 0, 0);
            this.time.delayedCall(380, () => dr.destroy());
          }
          this.time.delayedCall(4500, () => {
            this.tweens.add({
              targets: puddle, alpha: 0, duration: 1000,
              onComplete: () => puddle.destroy()
            });
          });
        }
      });

      this.flash('Хрр-тьфу!');
      HorrorAudio.smarcha();
      if (this.attractGuard) this.attractGuard(tx, ty, 'Фу, что это?!', 3.5);

      (this.config.triggers || []).forEach((t) => {
        if (t.on !== 'smarcha') return;
        const doneKey = `${this.config.id}/${t.name}`;
        if (t.once !== false && this.ctx.state.done[doneKey]) return;
        if (!checkCondition(this.ctx.state, t.if)) return;
        const hit = !t.zone || zoneContains(t.zone, tx, ty) || zoneContains(t.zone, this.feet.x, this.feet.y);
        if (!hit) return;
        if (t.once !== false) this.ctx.state.done[doneKey] = true;
        this.runAction(t.action);
      });
    };

    if (actionMeta(this.manifest, this.character(), 'smarcha_spit')) {
      this.playOneShotAction('smarcha_spit', 'mouth', launchSmarcha);
    } else {
      this.stopAction();
      launchSmarcha(null);
    }
  }

  /** Способность Деда: бросает геологическую шашку вперёд, взрыв с искрами и триггерами `on: "blast"`. */
  triggerDedBlast() {
    if (this.busy || this.time.now < (this.blastCooldownUntil || 0)) return;
    this.idleTime = 0;
    this.blastCooldownUntil = this.time.now + 3000;

    const launchStick = (originPt) => {
      let dx = 0;
      let dy = 110;
      if (this.facing === 'up') { dx = 0; dy = -110; }
      else if (this.facing === 'side') { dx = this.player.flipX ? -120 : 120; dy = 0; }

      const sx = originPt ? originPt.x : this.feet.x;
      const sy = originPt ? originPt.y : this.feet.y - 46;
      const tx = Phaser.Math.Clamp(this.feet.x + dx, 40, WIDTH - 40);
      const ty = Phaser.Math.Clamp(this.feet.y + dy, 80, HEIGHT - 40);

      const stick = this.textures.exists('vfx_dynamite')
        ? this.add.image(sx, sy, 'vfx_dynamite').setDisplaySize(16, 36).setDepth(90505)
        : this.add.rectangle(sx, sy, 12, 6, 0xd83226).setStrokeStyle(1, 0x241210).setDepth(90505);
      const trail = this.textures.exists('dot')
        ? this.add.particles(sx, sy, 'dot', {
            lifespan: { min: 140, max: 260 },
            speed: { min: 12, max: 36 },
            scale: { start: 1.0, end: 0.2 },
            alpha: { start: 0.9, end: 0 },
            tint: [0xfff08a, 0xff9426, 0xff451a],
            frequency: 35,
            maxAliveParticles: 16,
            blendMode: Phaser.BlendModes.ADD
          }).setDepth(90504)
        : null;
      this.tweens.add({
        targets: stick, x: tx, y: ty, angle: 360, duration: 300,
        onUpdate: (tw) => {
          const p = tw.progress;
          stick.y = Phaser.Math.Linear(sy, ty, p) - Math.sin(p * Math.PI) * 32;
          if (trail) trail.setPosition(stick.x, stick.y);
        },
        onComplete: () => {
          this.time.delayedCall(450, () => {
            stick.destroy();
            if (trail) { trail.stop(); this.time.delayedCall(300, () => trail.destroy()); }
            if (this.textures.exists('vfx_boom')) {
              const boom = this.add.image(tx, ty, 'vfx_boom').setDisplaySize(44, 44).setDepth(90506);
              this.tweens.add({
                targets: boom, displayWidth: 138, displayHeight: 138, alpha: 0, duration: 360,
                ease: 'Cubic.Out', onComplete: () => boom.destroy()
              });
            } else {
              const ring = this.add.circle(tx, ty, 12, 0xffaa33, 0.45)
                .setStrokeStyle(4, 0xfff0aa, 0.95).setDepth(90506);
              this.tweens.add({
                targets: ring, scale: 6.2, alpha: 0, duration: 340, ease: 'Cubic.Out',
                onComplete: () => ring.destroy()
              });
            }
            this.cameras.main.shake(210, 0.01);
            if (typeof window !== 'undefined' && window.GameAudio) window.GameAudio.blast();
            else if (typeof HorrorAudio !== 'undefined' && HorrorAudio.tone) {
              HorrorAudio.tone(160, 48, 0.28, 'sawtooth', 0.2);
            }
            if (this.textures.exists('vfx_smoke')) {
              for (let i = 0; i < 3; i++) {
                const soot = this.add.image(tx + (i - 1) * 18, ty - 8, 'vfx_smoke')
                  .setTint(i === 1 ? 0x6b6058 : 0x453e3a)
                  .setDisplaySize(54, 44).setAngle(Phaser.Math.Between(-25, 25))
                  .setAlpha(0.84).setDepth(90505 + i);
                this.tweens.add({
                  targets: soot, y: ty - 68 - i * 16, displayWidth: 138, displayHeight: 112,
                  angle: soot.angle + (i % 2 ? 22 : -22), alpha: 0, duration: 1100 + i * 140,
                  ease: 'Cubic.Out', onComplete: () => soot.destroy()
                });
              }
            }
            if (this.textures.exists('glow')) {
              const em = this.add.particles(tx, ty, 'glow', {
                lifespan: { min: 350, max: 680 },
                speed: { min: 55, max: 165 },
                scale: { start: 0.4, end: 0.05 },
                alpha: { start: 0.95, end: 0 },
                tint: [0xfff08a, 0xff9426, 0xff3b1a],
                frequency: -1
              }).setDepth(90507);
              em.explode(26, 0, 0);
              this.time.delayedCall(750, () => em.destroy());
            }
            this.flash('Ба-бах! Запасы проверены!');
            (this.config.triggers || []).forEach((t) => {
              if (t.on !== 'blast') return;
              const doneKey = `${this.config.id}/${t.name}`;
              if (t.once !== false && this.ctx.state.done[doneKey]) return;
              if (!checkCondition(this.ctx.state, t.if)) return;
              const hit = !t.zone || zoneContains(t.zone, tx, ty) || zoneContains(t.zone, this.feet.x, this.feet.y);
              if (!hit) return;
              if (t.once !== false) this.ctx.state.done[doneKey] = true;
              this.runAction(t.action);
            });
          });
        }
      });
    };

    if (actionMeta(this.manifest, this.character(), 'dynamite_throw')) {
      this.playOneShotAction('dynamite_throw', 'fuse', launchStick);
    } else {
      this.stopAction();
      launchStick(null);
    }
  }

  /** Способность Гоши: роется в рюкзаке, в Ленте выдаёт пакет с пакетами и карту, затем ускоряет бег. */
  triggerGoshaPockets() {
    if (this.busy || this.time.now < (this.goshaCooldownUntil || 0)) return;
    this.idleTime = 0;
    this.goshaCooldownUntil = this.time.now + 4500;
    const doDig = () => {
      this.boostUntil = this.time.now + 4000;
      if (this.textures.exists('glint')) {
        const sp = this.add.image(this.feet.x, this.feet.y - 48, 'glint')
          .setBlendMode(Phaser.BlendModes.ADD).setTint(0xffe08a).setScale(0.3).setDepth(90510);
        this.tweens.add({ targets: sp, scale: 2.0, angle: 75, alpha: 0, duration: 380, onComplete: () => sp.destroy() });
      }
      if (window.GameAudio) window.GameAudio.click();
      if (this.ctx.level.id === 'gosha' && !this.ctx.state.flags['гоша_достал_запасы']) {
        applyState(this.ctx.state, {
          flags: ['гоша_достал_запасы'],
          items: { add: ['пакет_с_пакетами', 'карта_ленты_2014'] }
        });
        hydrateItemDef(this.ctx.state, 'пакет_с_пакетами');
        hydrateItemDef(this.ctx.state, 'карта_ленты_2014');
        this.updateInventory();
        this.flash('Гоша достал «Пакет с пакетами» и «Карту Ленты 2014»!');
        this.runAction({ type: 'bubble', character: 'gosha', text: 'Пакет с пакетами на месте. Карта Ленты 2014 года и сетевой фильтр тоже. Можно забирать всё.' });
      } else {
        const lines = [
          'Шейкер есть, фартук на месте. +35% скорость.',
          'Сетевой фильтр, тапки и пледы в рюкзаке.',
          'HDMI и микрофон для колонки всегда со мной.',
          'Плед из Кухенлэнда и две запасные батарейки. Ок?'
        ];
        this.flash(lines[Math.floor(Math.random() * lines.length)]);
      }
    };
    if (actionMeta(this.manifest, this.character(), 'backpack_dig')) {
      this.playOneShotAction('backpack_dig', 'bag', doDig);
    } else {
      doDig();
    }
  }

  character() {
    return this.names[this.charIndex];
  }

  switchCharacter(targetIndex, opts) {
    if (this.locked) return;
    const nextIdx = (typeof targetIndex === 'number' && targetIndex >= 0 && targetIndex < this.names.length)
      ? targetIndex
      : (this.charIndex + 1) % this.names.length;
    if (nextIdx === this.charIndex) return;
    this.stopAction();
    this.idleTime = 0;
    this.actionIndex = -1;
    this.charIndex = nextIdx;
    if (!(opts && opts.silent) && typeof window !== 'undefined' && window.GameAudio && window.GameAudio.switchChar) {
      window.GameAudio.switchChar();
    }
    // Машина принадлежит владельцу: пересаживаясь на другого, из неё выходим.
    this.driving = false;
    this.player.anims.stop();
    this.player.setTexture(this.idleTexture(this.facing));
    // Рост в сцене общий на всех: кадры у персонажей разной высоты, и без
    // пересчёта следующий вышел бы другого размера.
    if (this.config.playerHeight) {
      this.playerScale = this.config.playerHeight
        / this.textures.get(`${this.character()}_idle_down`).source[0].height;
      this.player.setScale(this.playerScale);
    }
    this.resizeShadow();
    if (this.config.hideActiveActor) this.refreshActors();
    this.updateHint();
    this.updateInventory();
    this.refreshPartyBar();
  }

  /**
   * Пересчёт состава по условиям `if` в `characters` (задача 08). Вызывается
   * при создании сцены и заново при каждой смене состояния — иначе персонаж,
   * вошедший в состав по ходу локации (cabj на остановке), стал бы доступен
   * только после перехода в другую. Текущий персонаж сохраняется, если он
   * всё ещё в составе; если нет — переключаемся на первого доступного, как
   * в `switchCharacter`, а не оставляем управление тем, кого в составе нет.
   * Возвращает true, если это переключение реально произошло — вызывающий
   * код решает по нему, нужно ли обновлять спрайт и тень игрока.
   *
   * Сцена, назвавшая своего героя (`character`), держит его при любом
   * пересчёте: `locked` там запрещает и клавишу C, и подмену персонажа
   * состоянием — сцена про него, и флаг посреди неё этого не меняет.
   */
  computeCharacters() {
    const entries = this.ctx.level.characters || [];
    const allowed = entries
      .filter((entry) => checkCondition(this.ctx.state, characterCondition(entry)))
      .map((entry) => characterId(entry))
      .filter((n) => this.manifest.characters[n]);

    const previous = this.names ? this.character() : null;
    this.names = allowed.length ? allowed : Object.keys(this.manifest.characters);
    this.locked = this.names.includes(this.config.character);

    // Названный сценой герой сильнее и прошлого выбора, и умолчания манифеста.
    if (this.locked) {
      this.charIndex = this.names.indexOf(this.config.character);
      return previous !== null && previous !== this.character();
    }
    if (previous && this.names.includes(previous)) {
      this.charIndex = this.names.indexOf(previous);
      return false;
    }
    this.charIndex = Math.max(0, this.names.indexOf(this.manifest.default));
    return previous !== null && previous !== this.character();
  }

  /**
   * Пересчёт актёров сцены по их `if` (задача 08): актёр вроде cabj на
   * турнике должен исчезнуть в тот же момент, когда флаг делает его частью
   * состава, а не после перехода в другую локацию. Актёр и игрок никогда не
   * существуют одновременно — оба состояния держатся противоположными `if`.
   */
  refreshActors() {
    const activeChar = this.names && this.names.length ? this.character() : null;
    const activeCfgs = (this.config.actors || [])
      .filter((cfg) => checkCondition(this.ctx.state, cfg.if)
        && (!this.config.hideActiveActor || cfg.character !== activeChar));

    this.actors = this.actors.filter((actor) => {
      if (activeCfgs.includes(actor.cfg)) return true;
      actor.destroy();
      return false;
    });

    activeCfgs.forEach((cfg) => {
      if (this.actors.some((a) => a.cfg === cfg)) return;
      const actor = addActor(this, this.manifest, cfg);
      if (actor) this.actors.push({ ...actor, cfg });
    });
  }

  /**
   * Предметы на карте — тем же правилом, что актёры: подобранный не возвращается,
   * а условие `if` пускает предмет на карту не с начала локации. Банка энергетика
   * появляется на снегу ровно тогда, когда Кабж её отдал, а не лежит там заранее.
   */
  refreshItems() {
    const p = this.prefix();
    const active = this.activeItems();

    this.items = this.items.filter((item) => {
      if (active.some((cfg) => cfg.id === item.cfg.id)) return true;
      item.destroy();
      return false;
    });

    active.forEach((cfg) => {
      if (this.items.some((item) => item.cfg.id === cfg.id)) return;
      // Выброшенное могло прийти с другой локации, и её картинки в этой сцене
      // нет: подгружаем на ходу и перекладываем предметы ещё раз.
      if (!this.textures.exists(`${p}_item_${cfg.id}`)) { this.loadItemTexture(cfg); return; }
      const item = addItem(this, p, cfg);
      if (item) this.items.push(item);
    });
  }

  /** Что сейчас лежит на этой карте: своё по описанию сцены плюс выброшенное игроком. */
  activeItems() {
    const state = this.ctx.state;
    const own = (this.config.items || []).filter((cfg) =>
      !itemDone(state, cfg.id) && !state.items.includes(cfg.id) && checkCondition(state, cfg.if));

    const dropped = (state.dropped[this.config.id] || []).map((entry) => {
      const def = state.itemDefs[entry.id] || {};
      return {
        id: entry.id, name: def.name || entry.id, sprite: def.sprite, use: def.use,
        x: entry.x, y: entry.y, hint: 'F — подобрать'
      };
    });
    return [...own, ...dropped];
  }

  /** Подгрузка картинки предмета посреди сцены — для выброшенного «не отсюда». */
  loadItemTexture(cfg) {
    const key = `${this.prefix()}_item_${cfg.id}`;
    if (!cfg.sprite || this.pendingItems.has(key)) return;
    this.pendingItems.add(key);
    this.load.image(key, cfg.sprite);
    this.load.once('complete', () => {
      this.pendingItems.delete(key);
      this.refreshItems();
    });
    this.load.start();
  }

  /** Убрать предмет из списка выброшенного — где бы он ни лежал. */
  forgetDropped(id) {
    const dropped = this.ctx.state.dropped;
    Object.keys(dropped).forEach((place) => {
      dropped[place] = dropped[place].filter((entry) => entry.id !== id);
    });
  }

  /** Общая точка пересчёта после любого изменения состояния на карте (задача 08). */
  refreshComposition() {
    const switched = this.computeCharacters();
    this.refreshProps();
    this.refreshActors();
    this.refreshItems();
    if (switched) {
      this.stopAction();
      this.driving = false;
      this.player.anims.stop();
      this.player.setTexture(this.idleTexture(this.facing));
      // Рост в сцене общий на всех, а кадры у персонажей разной высоты: без
      // пересчёта вошедший в состав окажется другого размера, чем прежний.
      if (this.config.playerHeight) {
        this.playerScale = this.config.playerHeight
          / this.textures.get(`${this.character()}_idle_down`).source[0].height;
        this.player.setScale(this.playerScale);
      }
      this.resizeShadow();
    }
    this.updateHint();
    this.refreshPartyBar();
    this.refreshCampfireFx();
    this.updateObjective();
  }

  buildPartyBar() {
    if (this.partyBar) { if (this.partyBar.scene) this.partyBar.destroy(); this.partyBar = null; }
    if (this.actionHint) this.actionHint.setY(HEIGHT - 46);
    if (!this.ctx || !this.ctx.level || this.ctx.level.id === 'repkine') return;
    if (this.locked || this.names.length <= 1) return;
    this.partySlots = [];
    const slotW = 54;
    const gap = 6;
    const abilW = 112;
    const totalW = 10 + this.names.length * (slotW + gap) + abilW;
    const baseX = 14;
    const baseY = HEIGHT - 70;
    const c = this.add.container(baseX, baseY).setDepth(92500);
    const bg = this.add.rectangle(0, 0, totalW, 56, 0x0c0a0f, 0.9)
      .setOrigin(0, 0).setStrokeStyle(2, 0x8c6d3b, 0.9);
    c.add(bg);
    const ruNames = {
      repkine: 'Репкайн', repkine_k: 'Репкайн', repkine_school: 'Репкайн', cabj: 'Кабж', cabj_k: 'Кабж',
      gumus: 'Гумус', listr: 'Листр', ded: 'Дед', gosha: 'Гоша'
    };
    this.names.forEach((id, idx) => {
      const sx = 8 + idx * (slotW + gap);
      const frame = this.add.rectangle(sx, 5, slotW, 46, 0x17141d, 0.96)
        .setOrigin(0, 0).setStrokeStyle(2, 0x3b3228, 1)
        .setInteractive({ useHandCursor: true });
      frame.on('pointerdown', () => {
        if (!this.introActive && !this.busy && !this.inv.open && !this.exiting) this.switchCharacter(idx);
      });
      const texKey = this.textures.exists(`${id}_idle_down`) ? `${id}_idle_down` : null;
      let sp = null;
      if (texKey) {
        sp = this.add.image(sx + slotW / 2, 36, texKey).setOrigin(0.5, 1);
        const h = sp.height || 96;
        sp.setScale(Math.min(34 / h, 42 / (sp.width || 64)));
        if (sp.setCrop) sp.setCrop(0, 0, sp.width, Math.min(sp.height, Math.round(sp.height * 0.72)));
      }
      const lbl = this.add.text(sx + slotW / 2, 43, ruNames[id] || id, {
        fontFamily: 'monospace', fontSize: '9px', color: '#cfc4b2'
      }).setOrigin(0.5, 0.5);
      c.add(frame);
      if (sp) c.add(sp);
      c.add(lbl);
      this.partySlots.push({ id, idx, frame, sp, lbl });
    });
    const ax = 12 + this.names.length * (slotW + gap);
    this.partyAbilTitle = this.add.text(ax, 14, '[E] Навык', {
      fontFamily: 'monospace', fontSize: '11px', color: '#ebc575', fontStyle: 'bold'
    }).setOrigin(0, 0.5);
    this.partyAbilCd = this.add.text(ax, 33, '[C] Смена героя', {
      fontFamily: 'monospace', fontSize: '10px', color: '#a89f90'
    }).setOrigin(0, 0.5);
    c.add([this.partyAbilTitle, this.partyAbilCd]);
    this.partyBar = c;
    this.partyCdTick = 0;
    if (this.actionHint) this.actionHint.setY(HEIGHT - 84);
    this.refreshPartyBar();
  }

  refreshPartyBar() {
    if (!this.partyBar || !this.partyBar.scene || !this.partyBar.active) return;
    const expected = this.names.join(',');
    const actual = (this.partySlots || []).map((s) => s.id).join(',');
    if (expected !== actual) {
      this.buildPartyBar();
      return;
    }
    const curIdx = this.charIndex;
    (this.partySlots || []).forEach((s) => {
      const on = s.idx === curIdx;
      if (s.frame && s.frame.active) {
        s.frame.setStrokeStyle(2, on ? 0xebc575 : 0x3b3228, 1);
        s.frame.setFillStyle(on ? 0x2a2018 : 0x131118, 0.96);
      }
      if (s.lbl && s.lbl.active) s.lbl.setColor(on ? '#f7e4b2' : '#9b907e');
      if (s.sp && s.sp.active) s.sp.setAlpha(on ? 1 : 0.72);
    });
    this.updatePartyAbilityText();
  }

  updatePartyAbilityText() {
    if (!this.partyBar || !this.partyBar.scene || !this.partyBar.active) return;
    if (!this.partyAbilTitle || !this.partyAbilTitle.scene || !this.partyAbilTitle.active) return;
    if (!this.partyAbilCd || !this.partyAbilCd.scene || !this.partyAbilCd.active) return;
    const ch = this.character();
    const now = this.time.now;
    let title = 'Нет навыка';
    let sub = '[C] Смена героя';
    if (this.vehicle()) {
      title = this.driving ? '[E] Выйти' : '[E] Четырка';
    } else if (this.canSmokeScreen()) {
      title = '[E] Дым';
      const cd = Math.max(0, Math.ceil(((this.smokeCooldownUntil || 0) - now) / 1000));
      sub = cd > 0 ? `Перезарядка: ${cd}с` : 'Готово';
    } else if (this.canSmarcha()) {
      title = '[E] Смарча';
      const cd = Math.max(0, Math.ceil(((this.smarchaCooldownUntil || 0) - now) / 1000));
      sub = cd > 0 ? `Перезарядка: ${cd}с` : 'Готово';
    } else if (this.canDedBlast()) {
      title = '[E] Шашка';
      const cd = Math.max(0, Math.ceil(((this.blastCooldownUntil || 0) - now) / 1000));
      sub = cd > 0 ? `Перезарядка: ${cd}с` : 'Готово';
    } else if (this.canGoshaPockets()) {
      title = '[E] Карманы';
      sub = 'Рюкзак: 20 слот.';
    } else if (this.config.abilityHint && (ch === 'repkine' || ch === 'repkine_k' || ch === 'repkine_school')) {
      title = '[E] Скан';
      sub = 'Подсветка укрытий';
    }
    this.partyAbilTitle.setText(title);
    this.partyAbilCd.setText(sub);
  }

  initEnvironmentEffects() {
    if (!this.ctx || !this.ctx.level || this.ctx.level.id === 'repkine') return;
    const lid = this.ctx.level.id;
    const sid = (this.config && this.config.id) || '';
    const depth = 89000;

    if (lid === 'gosha' && sid === 'lenta_hall' && this.textures.exists('dot')) {
      this.add.particles(0, 0, 'dot', {
        lifespan: { min: 2600, max: 4400 },
        speedX: { min: -14, max: 10 },
        speedY: { min: 20, max: 42 },
        scale: { min: 0.6, max: 1.3 },
        alpha: { start: 0.55, end: 0 },
        tint: [0xd8e8ff, 0xffffff],
        frequency: 170, quantity: 1, maxAliveParticles: 24,
        emitZone: { type: 'random', source: new Phaser.Geom.Rectangle(714, 118, 198, 14) }
      }).setDepth(50);
    }

    if (lid === 'secret_vhs') {
      if (this.textures.exists('dot')) {
        // Снег за приоткрытой дверью справа (а не из потолка избы).
        this.add.particles(0, 0, 'dot', {
          lifespan: { min: 2200, max: 3800 },
          speedX: { min: -18, max: -4 },
          speedY: { min: 24, max: 48 },
          scale: { min: 0.7, max: 1.5 },
          alpha: { start: 0.68, end: 0 },
          tint: [0xfff2dc, 0xcbe4ff],
          frequency: 120, quantity: 1, maxAliveParticles: 24,
          emitZone: { type: 'random', source: new Phaser.Geom.Rectangle(1055, 132, 36, 108) }
        }).setDepth(50);
      }
      if (this.textures.exists('glow')) {
        const starGlow = this.add.image(174, 118, 'glow')
          .setBlendMode(Phaser.BlendModes.ADD).setTint(0xffd268)
          .setDisplaySize(130, 130).setAlpha(0.32).setDepth(45);
        this.tweens.add({ targets: starGlow, alpha: { from: 0.22, to: 0.44 }, duration: 1400, yoyo: true, repeat: -1 });
        const tvGlow = this.add.image(824, 212, 'glow')
          .setBlendMode(Phaser.BlendModes.ADD).setTint(0x4ea8ff)
          .setDisplaySize(240, 180).setAlpha(0.28).setDepth(45);
        this.tweens.add({ targets: tvGlow, alpha: { from: 0.18, to: 0.34 }, duration: 920, yoyo: true, repeat: -1 });
      }
      if (this.textures.exists('glint')) {
        this.time.addEvent({
          delay: 680, loop: true,
          callback: () => {
            if (!this.scene || !this.scene.isActive()) return;
            const lx = Phaser.Math.Between(125, 225);
            const ly = Phaser.Math.Between(135, 315);
            const col = Phaser.Utils.Array.GetRandom([0xffd268, 0xff6b6b, 0x6be0ff, 0x8eff8a]);
            const sp = this.add.image(lx, ly, 'glint')
              .setBlendMode(Phaser.BlendModes.ADD).setTint(col).setDisplaySize(16, 16).setAlpha(0.85).setDepth(46);
            this.tweens.add({ targets: sp, alpha: 0, displayWidth: 4, displayHeight: 4, duration: 640, onComplete: () => sp.destroy() });
          }
        });
        this.time.addEvent({
          delay: 3800, loop: true,
          callback: () => {
            if (!this.scene || !this.scene.isActive()) return;
            const fx = Phaser.Math.Between(180, 1100);
            const fy = Phaser.Math.Between(65, 220);
            const col = Phaser.Utils.Array.GetRandom([0xffcc55, 0xff6b8a, 0x6be0ff, 0x9eff8a]);
            for (let i = 0; i < 6; i++) {
              const ang = (Math.PI * 2 * i) / 6;
              const sp = this.add.image(fx, fy, 'glint')
                .setBlendMode(Phaser.BlendModes.ADD).setTint(col).setDisplaySize(14, 14).setAlpha(0.85).setDepth(depth - 20);
              this.tweens.add({
                targets: sp,
                x: fx + Math.cos(ang) * Phaser.Math.Between(28, 52),
                y: fy + Math.sin(ang) * Phaser.Math.Between(28, 52),
                alpha: 0, displayWidth: 4, displayHeight: 4, duration: 750,
                onComplete: () => sp.destroy()
              });
            }
          }
        });
      }
      // VHS CRT scanlines + blinking REC timestamp
      if (!this.textures.exists('vhs_scanlines')) {
        const sc = this.textures.createCanvas('vhs_scanlines', 4, 4);
        const sctx = sc.getContext();
        sctx.clearRect(0, 0, 4, 4);
        sctx.fillStyle = 'rgba(0,0,0,0.22)';
        sctx.fillRect(0, 2, 4, 2);
        sc.refresh();
      }
      this.add.tileSprite(0, 0, WIDTH, HEIGHT, 'vhs_scanlines')
        .setOrigin(0, 0).setAlpha(0.45).setDepth(91500);
      const recDot = this.add.circle(20, 44, 5, 0xff3b3b, 1).setDepth(92500);
      this.add.text(32, 36, 'REC  31.12.2017  23:54  SP', {
        fontFamily: 'monospace', fontSize: '13px', color: '#f5efe2'
      }).setShadow(1, 1, '#000000', 2, true, true).setDepth(92500);
      this.tweens.add({ targets: recDot, alpha: 0.15, duration: 680, yoyo: true, repeat: -1 });
    }

    if (lid === 'cabj' && !/flat|room|home|kuz|hall/i.test(sid) && this.textures.exists('dot')) {
      this.add.particles(0, 0, 'dot', {
        lifespan: { min: 4800, max: 8500 },
        speedX: { min: -28, max: -8 },
        speedY: { min: 14, max: 32 },
        scale: { min: 0.9, max: 1.8 },
        alpha: { start: 0.42, end: 0 },
        tint: [0xc48a3b, 0x9e5b2c, 0xd8a852],
        frequency: 360, quantity: 1, maxAliveParticles: 22,
        emitZone: { type: 'random', source: new Phaser.Geom.Rectangle(0, 0, WIDTH, HEIGHT * 0.5) }
      }).setDepth(depth);
    }

    if (lid === 'ded' && this.textures.exists('dot')) {
      this.add.particles(0, 0, 'dot', {
        lifespan: { min: 3000, max: 5500 },
        speedX: { min: 42, max: 88 },
        speedY: { min: -8, max: 14 },
        scale: { min: 0.7, max: 1.6 },
        alpha: { start: 0.34, end: 0 },
        tint: [0xdcb068, 0xb88646, 0xf0cc88],
        frequency: 220, quantity: 1, maxAliveParticles: 28,
        emitZone: { type: 'random', source: new Phaser.Geom.Rectangle(-40, 80, 120, HEIGHT - 160) }
      }).setDepth(depth);
    }

    if (lid === 'ded' && sid === 'steppe_camp') {
      if (this.textures.exists('glow')) {
        const kg = this.add.image(455, 502, 'glow')
          .setBlendMode(Phaser.BlendModes.ADD).setTint(0xff8c33)
          .setDisplaySize(170, 120).setAlpha(0.28).setDepth(495);
        this.tweens.add({ targets: kg, alpha: { from: 0.2, to: 0.38 }, duration: 480, yoyo: true, repeat: -1 });
      }
      if (this.textures.exists('dot')) {
        this.add.particles(455, 480, 'dot', {
          lifespan: { min: 800, max: 1500 },
          speedX: { min: -16, max: 18 },
          speedY: { min: -46, max: -20 },
          scale: { start: 1.2, end: 0.2 },
          alpha: { start: 0.85, end: 0 },
          tint: [0xfff08a, 0xff9a33, 0xff5a1a],
          blendMode: Phaser.BlendModes.ADD,
          frequency: 130, quantity: 1, maxAliveParticles: 16
        }).setDepth(520);
      }
    }

    if (lid === 'gumus' && this.textures.exists('dot')) {
      this.add.particles(0, 0, 'dot', {
        lifespan: { min: 4800, max: 8600 },
        speedX: { min: -8, max: 8 },
        speedY: { min: -10, max: 6 },
        scale: { min: 0.5, max: 1.2 },
        alpha: { start: 0.28, end: 0 },
        tint: [0xc4d0e0, 0xa8988a],
        frequency: 380, quantity: 1, maxAliveParticles: 20,
        emitZone: { type: 'random', source: new Phaser.Geom.Rectangle(0, 0, WIDTH, HEIGHT) }
      }).setDepth(depth);
    }

    if (lid === 'gumus' && sid === 'entrance' && this.textures.exists('glow')) {
      const lg = this.add.image(195, 332, 'glow')
        .setBlendMode(Phaser.BlendModes.ADD).setTint(0x3eff88)
        .setDisplaySize(220, 190).setAlpha(0.32).setDepth(45);
      this.tweens.add({ targets: lg, alpha: { from: 0.22, to: 0.44 }, duration: 760, yoyo: true, repeat: -1 });
    }

    this.refreshCampfireFx();
    this.initIldusSpotlight();
    this.initScrewdriverGlint();
    this.initTransformerBooth();
    this.updateObjective();
  }

  initScrewdriverGlint() {
    if (!this.ctx || !this.ctx.level || this.ctx.level.id !== 'cabj') return;
    if ((this.config && this.config.id) !== 'ildus_road') return;
    if (!this.textures.exists('glint')) return;
    this._sdGlintTimer = this.time.addEvent({
      delay: 1100, loop: true,
      callback: () => {
        if (!this.scene || !this.scene.isActive()) return;
        const st = this.ctx.state || {};
        const has = (st.items || []).includes('отвёртка') || Boolean((st.flags || {})['ильдус_получил_отвёртку']);
        if (has) {
          if (this._sdGlintTimer) { this._sdGlintTimer.remove(false); this._sdGlintTimer = null; }
          return;
        }
        const sp = this.add.image(780 + Phaser.Math.Between(-10, 10), 580 + Phaser.Math.Between(-8, 8), 'glint')
          .setBlendMode(Phaser.BlendModes.ADD).setTint(0xffe88a)
          .setDisplaySize(14, 14).setAlpha(0.9).setDepth(610);
        this.tweens.add({ targets: sp, displayWidth: 42, displayHeight: 42, alpha: 0, angle: 45, duration: 540, onComplete: () => sp.destroy() });
      }
    });
  }

  initIldusSpotlight() {
    if (!this.ctx || !this.ctx.level || this.ctx.level.id !== 'cabj') return;
    if ((this.config && this.config.id) !== 'pond') return;
    if (this.ctx.state && this.ctx.state.flags && this.ctx.state.flags['ильдус_получил_отвёртку']) return;

    const ildus = this.actorOf('ildus');
    if (ildus && ildus.sprite) {
      ildus.sprite.setTint(0xfff5e4);
    }
    if (this.textures.exists('shadow')) {
      this._ildusShadow = this.add.image(950, 496, 'shadow')
        .setDisplaySize(165, 56).setAlpha(0.62).setDepth(492);
    }
    if (this.textures.exists('glow')) {
      this._ildusGlow = this.add.image(950, 492, 'glow')
        .setBlendMode(Phaser.BlendModes.ADD).setTint(0xffd699)
        .setDisplaySize(220, 120).setAlpha(0.18).setDepth(493);
      this.tweens.add({ targets: this._ildusGlow, alpha: { from: 0.12, to: 0.24 }, duration: 1500, yoyo: true, repeat: -1 });
    }
    this._ildusZzzTimer = this.time.addEvent({
      delay: 1250, loop: true,
      callback: () => {
        if (!this.scene || !this.scene.isActive()) return;
        if (this.ctx.state && this.ctx.state.flags && this.ctx.state.flags['ильдус_получил_отвёртку']) {
          if (this._ildusZzzTimer) { this._ildusZzzTimer.remove(false); this._ildusZzzTimer = null; }
          if (this._ildusGlow) this._ildusGlow.destroy();
          if (this._ildusShadow) this._ildusShadow.destroy();
          return;
        }
        const ch = Phaser.Utils.Array.GetRandom(['Z', 'z', 'Zzz…']);
        const t = this.add.text(906 + Phaser.Math.Between(-8, 12), 466, ch, {
          fontFamily: 'monospace', fontSize: ch.length > 1 ? '14px' : '16px', color: '#ffe5a3', fontStyle: 'bold'
        }).setOrigin(0.5).setShadow(1, 1, '#000000', 2, true, true).setDepth(90000);
        this.tweens.add({ targets: t, x: t.x + 18, y: t.y - 46, alpha: 0, duration: 1550, onComplete: () => t.destroy() });
      }
    });
  }

  showBoothBubble(x, y, text, ms) {
    if (this._boothBubbleGroup) {
      this._boothBubbleGroup.destroy();
      this._boothBubbleGroup = null;
    }
    if (this._boothBubbleTimer) {
      this._boothBubbleTimer.remove(false);
      this._boothBubbleTimer = null;
    }
    const g = this.add.container(0, 0).setDepth(91800);
    const txt = this.add.text(x, y, text, {
      fontFamily: 'monospace', fontSize: '15px', color: '#14161c', fontStyle: 'bold',
      wordWrap: { width: 320 }, align: 'center'
    }).setOrigin(0.5, 1);
    const padX = 14;
    const padY = 8;
    const bw = txt.width + padX * 2;
    const bh = txt.height + padY * 2;
    const bx = Phaser.Math.Clamp(x - bw / 2, 18, WIDTH - 18 - bw);
    const by = Phaser.Math.Clamp(y - bh - 12, 54, HEIGHT - 80 - bh);
    txt.setPosition(bx + bw / 2, by + bh - padY);
    const bg = this.add.graphics();
    bg.fillStyle(0xf6f3ea, 0.96).fillRoundedRect(bx, by, bw, bh, 8);
    bg.lineStyle(2, 0x26201c, 0.95).strokeRoundedRect(bx, by, bw, bh, 8);
    const tx = Phaser.Math.Clamp(x, bx + 16, bx + bw - 16);
    bg.fillStyle(0xf6f3ea, 0.96).fillTriangle(tx - 7, by + bh - 1, tx + 7, by + bh - 1, tx, by + bh + 10);
    bg.lineStyle(2, 0x26201c, 0.95).lineBetween(tx - 7, by + bh, tx, by + bh + 10);
    bg.lineStyle(2, 0xf6f3ea, 1).lineBetween(tx - 5, by + bh - 1, tx + 5, by + bh - 1);
    g.add([bg, txt]);
    this._boothBubbleGroup = g;
    this._boothBubbleTimer = this.time.delayedCall(ms || 2400, () => {
      if (this._boothBubbleGroup === g) { g.destroy(); this._boothBubbleGroup = null; }
    });
  }

  initTransformerBooth() {
    if (!this.ctx || !this.ctx.level || this.ctx.level.id !== 'cabj') return;
    if ((this.config && this.config.id) !== 'old') return;
    if (this._boothHit) { this._boothHit.destroy(); this._boothHit = null; }
    this._boothHit = this.add.rectangle(888, 300, 185, 220, 0xffffff, 0.001)
      .setDepth(650).setInteractive({ useHandCursor: true });
    this._boothHit.on('pointerdown', () => {
      if (this.introActive || this.busy || (this.inv && this.inv.open)) return;
      this.pokeTransformerBooth();
    });

    const popped = Boolean(this.ctx.state && this.ctx.state.flags && this.ctx.state.flags['семияшкин_выпрыгнул']);
    if (!popped) {
      this.time.delayedCall(1200, () => {
        if (!this.scene || !this.scene.isActive()) return;
        if (this.ctx.state.flags['семияшкин_выпрыгнул'] || (this._boothTaps || 0) > 0) return;
        this.showBoothBubble(890, 210, 'Ох… ах…', 2600);
      });
      this._boothAmbTimer = this.time.addEvent({
        delay: 8500, loop: true,
        callback: () => {
          if (!this.scene || !this.scene.isActive()) return;
          if (this.ctx.state.flags['семияшкин_выпрыгнул']) {
            if (this._boothAmbTimer) { this._boothAmbTimer.remove(false); this._boothAmbTimer = null; }
            return;
          }
          if (!this._boothBubbleGroup) this.showBoothBubble(890, 210, 'Ох… ах…', 2200);
        }
      });
    }
  }

  pokeTransformerBooth() {
    if (this.ctx.state.flags['семияшкин_выпрыгнул']) {
      this.showBoothBubble(890, 210, 'За будкой тихо. Только пустая пачка семечек валяется.', 2200);
      return;
    }
    this._boothTaps = (this._boothTaps || 0) + 1;
    this.cameras.main.shake(90, 0.004);
    if (window.GameAudio && window.GameAudio.doorOpen) window.GameAudio.doorOpen();

    const lines = [
      'Ох… ах… Эй, не стучи, занято!',
      'Слышь, вали отсюда, тут высокое напряжение!',
      'Ох… бля, кто там шатает будку?!',
      'Отстаньте, пацаны, я щас выйду!',
      'ПОСЛЕДНЕЕ ПРЕДУПРЕЖДЕНИЕ!! Не лезьте за будку!!'
    ];
    if (this._boothTaps < 6) {
      this.showBoothBubble(890, 210, lines[this._boothTaps - 1], 2400);
      return;
    }

    // Кульминация: выпрыгивает Семияшкин, роняет Gorilla Energy и убегает!
    if (this._boothAmbTimer) { this._boothAmbTimer.remove(false); this._boothAmbTimer = null; }
    applyState(this.ctx.state, { flags: ['семияшкин_выпрыгнул'] });
    this.refreshItems();
    this.refreshComposition();
    this.updateStateDebug();
    if (window.GameAudio && window.GameAudio.energy) window.GameAudio.energy();

    const semKey = `${this.prefix()}_layer_semiyashkin`;
    const sem = this.textures.exists(semKey)
      ? this.add.image(965, 405, semKey).setOrigin(0.5, 1).setDepth(520)
      : this.add.rectangle(965, 360, 44, 88, 0x222228).setDepth(520);
    if (this.textures.exists(semKey)) sem.setScale(102 / Math.max(1, sem.height));
    this.tweens.add({ targets: sem, x: 915, y: 452, duration: 240, ease: 'Back.easeOut' });
    this.showBoothBubble(915, 336, 'Бля, отстаньте!! Я сосал за будкой!! Нате вам энергон, только валите!', 2800);
    if (this.textures.exists('glint')) {
      const g = this.add.image(880, 452, 'glint')
        .setBlendMode(Phaser.BlendModes.ADD).setTint(0xffe07a).setDisplaySize(24, 24).setDepth(540);
      this.tweens.add({ targets: g, displayWidth: 92, displayHeight: 92, alpha: 0, angle: 60, duration: 480, onComplete: () => g.destroy() });
    }
    this.time.delayedCall(2250, () => {
      if (!sem.active) return;
      if (sem.setFlipX) sem.setFlipX(true);
      this.tweens.add({ targets: sem, x: 1350, duration: 1200, ease: 'Quad.easeIn', onComplete: () => sem.destroy() });
      this.tweens.add({ targets: sem, y: 432, duration: 140, yoyo: true, repeat: 4 });
    });
  }

  updateObjective() {
    if (!this.ctx || !this.ctx.level || this.ctx.level.id !== 'cabj') return;
    if (this.chase) return;
    const f = this.ctx.state.flags || {};
    const items = this.ctx.state.items || [];
    let text = '';
    if (!f['cabj_согласился']) text = 'Цель: поговори с Кабжем на остановке';
    else if (!f['магазин_отказ']) text = 'Цель: зайди с Кабжем в магазин «Авокадо» (направо → вверх)';
    else if (!f['ильдус_просит_отвёртку']) text = 'Цель: найди Ильдуса у пруда (вниз от магазина)';
    else if (!items.includes('отвёртка') && !f['ильдус_получил_отвёртку']) text = 'Цель: найди отвёртку (Старое Курьяново → налево → 3 раза влево)';
    else if (!f['ильдус_получил_отвёртку']) text = 'Цель: отнеси отвёртку Ильдусу у пруда';
    else if (!f['сиги_куплены']) text = 'Цель: забери сигареты у Ильдуса возле «Авокадо»';
    else text = 'Цель: возвращайся на остановку — к выезду из Курьянова';

    if (!this._objText || !this._objText.scene || !this._objText.active) {
      this._objText = this.add.text(WIDTH / 2, 34, '', {
        fontFamily: 'monospace', fontSize: '13px', color: '#f2e4bd',
        backgroundColor: '#0c0a0fd8', padding: { x: 12, y: 4 }
      }).setOrigin(0.5, 0).setDepth(91900);
    }
    this._objText.setText(text).setVisible(Boolean(text));
  }

  refreshCampfireFx() {
    if (!this.ctx || !this.ctx.level || this.ctx.level.id !== 'listr') return;
    if ((this.config && this.config.id) !== 'lake_camp') return;
    const lit = Boolean(this.ctx.state && this.ctx.state.flags && this.ctx.state.flags['костёр_горит']);
    if (!lit || this._campfireFxOn) return;
    this._campfireFxOn = true;
    if (this.textures.exists('glow')) {
      const glow = this.add.image(525, 452, 'glow')
        .setBlendMode(Phaser.BlendModes.ADD).setTint(0xff8c33)
        .setDisplaySize(290, 220).setAlpha(0.32).setDepth(480);
      this.tweens.add({
        targets: glow, alpha: { from: 0.24, to: 0.42 }, scaleX: { from: 0.94, to: 1.08 },
        duration: 420, yoyo: true, repeat: -1
      });
    }
    if (this.textures.exists('dot')) {
      this.add.particles(525, 444, 'dot', {
        lifespan: { min: 900, max: 1800 },
        speedX: { min: -22, max: 22 },
        speedY: { min: -58, max: -24 },
        scale: { start: 1.3, end: 0.2 },
        alpha: { start: 0.9, end: 0 },
        tint: [0xfff08a, 0xff9d3b, 0xff5522],
        blendMode: Phaser.BlendModes.ADD,
        frequency: 110, quantity: 1, maxAliveParticles: 24
      }).setDepth(520);
    }
  }

  /** Тень привязана к ширине спрайта: у толстого персонажа она шире, чем у худого. */
  resizeShadow() {
    // Пешком тень считается по виду спереди — она не должна дышать при поворотах.
    // За рулём наоборот: в профиль машина втрое длиннее, чем в фас, и тень обязана
    // это повторять. Глубина следа при этом почти не меняется, поэтому задана числом.
    if (this.driving) {
      const tk = this.idleTexture(this.facing);
      if (!this.textures.exists(tk)) return;
      const width = this.textures.get(tk).source[0].width;
      this.shadow.setDisplaySize(width * 1.02, CAR_SHADOW_DEPTH);
      return;
    }
    const pk = `${this.character()}_idle_down`;
    if (!this.textures.exists(pk)) return;
    const width = this.textures.get(pk).source[0].width * this.playerScale;
    this.shadow.setDisplaySize(width * 1.15, width * 0.42);
  }

  updateHint() {
    const parts = [this.config.title || this.ctx.level.title,
                   `WASD — ${this.driving ? 'езда' : 'ходьба'}`];
    // Когда персонаж на уровне один или назначен сценой, подсказка про
    // переключение только мешает.
    if (this.names.length > 1 && !this.locked) parts.push(`C — персонаж (${this.character()})`);
    if (this.vehicle()) {
      parts.push(`E — ${this.driving ? 'выйти из машины' : 'сесть в машину'}`);
    } else if (this.canSmokeScreen()) {
      parts.push('E — дымовая завеса');
    } else if (this.canSmarcha()) {
      parts.push('E — надавить смарчу');
    } else if (this.canDedBlast()) {
      parts.push('E — геологическая шашка');
    } else if (this.canGoshaPockets()) {
      parts.push('E — карманы Гоши');
    } else if (this.config.abilityHint && (this.character() === 'repkine' || this.character() === 'repkine_k' || this.character() === 'repkine_school')) {
      parts.push('E — подсветка укрытий');
    }
    if (this.actionNames().length) {
      const legacyLabels = { pullup: 'турник', pullup_back: 'турник', smoke_sit: 'перекур' };
      const curMeta = this.action ? actionMeta(this.manifest, this.character(), this.action.name) : null;
      const curLabel = this.action
        ? ((curMeta && curMeta.label) || legacyLabels[this.action.name] || this.action.name)
        : 'нет';
      parts.push(`Q — действие (${curLabel})`);
    }
    parts.push('Esc — пауза');
    this.hint.setText(parts.join(', '));
  }

  /** Вид спереди — запасной: пока другие ракурсы не нарисованы, используется он.
   *  За рулём вместо персонажа показывается машина, правило замены то же. */
  idleTexture(dir) {
    if (this.driving) {
      const vehicle = this.vehicle();
      return this.textures.exists(`vehicle_${vehicle}_${dir}`)
        ? `vehicle_${vehicle}_${dir}`
        : `vehicle_${vehicle}_down`;
    }
    const name = this.character();
    return this.textures.exists(`${name}_idle_${dir}`) ? `${name}_idle_${dir}` : `${name}_idle_down`;
  }

  updateStateDebug() {
    this.stateDebug.setText(describeState(this.ctx.state));
  }

  /** Инвентарь в углу экрана — идентификаторы предметов и есть их названия. */
  /**
   * Предмет мог прийти не с земли, а из разговора — тогда снимать его описание
   * неоткуда, и оно берётся из реестра уровня (`items` в `level.json`). Это тот
   * же список, из которого инвентарь узнаёт имя, картинку и применение.
   */
  ensureItemDefs() {
    const registry = this.ctx.level.items || {};
    CURRENT_LEVEL_ID = this.ctx.level.id;
    CURRENT_LEVEL_ITEMS = registry;
    this.ctx.state.items.forEach((id) => {
      if (!hydrateItemDef(this.ctx.state, id, registry)) {
        console.warn(`[items] предмет «${id}» не описан ни на карте, ни в каталоге уровня`);
      }
    });
  }

  invTabItems(tab) {
    const all = this.ctx.state.items || [];
    if (tab === 'energy') return ENERGY_CATALOG.map((e) => e.id);
    if (tab === 'memory') return all.filter((id) => itemCategory(id, this.ctx.state.itemDefs[id]) === 'memory');
    return all.filter((id) => {
      const cat = itemCategory(id, this.ctx.state.itemDefs[id]);
      return cat === 'quest' || cat === 'carry';
    });
  }

  bagCapacity() {
    if (this.character() === 'gosha') return 20;
    if (this.ctx.level.id === 'gosha') return 3;
    return INVENTORY.size;
  }

  updateInventory() {
    this.ensureItemDefs();
    const bagCount = this.invTabItems('bag').length;
    const cap = this.bagCapacity();
    const eCount = this.ctx.state.items.filter(isEnergyItem).length;
    const prefix = this.character() === 'gosha' ? '🎒 ' : '';
    this.inventoryText.setText(`${prefix}G — инв. (${bagCount}/${cap} • ⚡${eCount}/${ENERGY_CATALOG.length})`);
    if (this.inv && this.inv.open) this.renderInventory();
  }

  /**
   * Короткая надпись посреди экрана: «Ваш инвентарь полон» и всё в таком роде.
   * Гаснет сама и управление не забирает — это сообщение, а не разговор.
   */
  flash(text) {
    if (this.flashText && this.flashText.scene) this.flashText.destroy();
    const ft = this.add.text(WIDTH / 2, HEIGHT - 92, text, {
      fontFamily: 'monospace', fontSize: '20px', color: '#ffe9a8'
    }).setOrigin(0.5, 1).setShadow(2, 2, '#000000', 0, true, true).setDepth(96000);
    this.flashText = ft;
    this.tweens.add({
      targets: ft, alpha: 0, delay: 900, duration: 700,
      onComplete: () => {
        if (ft && ft.scene && ft.active) ft.destroy();
        if (this.flashText === ft) this.flashText = null;
      }
    });
  }

  /** Точка внутри любой из проходимых зон? */
  isWalkable(x, y) {
    return this.zones.some((zone) => zoneContains(zone, x, y));
  }

  /**
   * Выходы проверяются после движения: накрыла ли точка под ногами чью-то
   * зону. Срабатывает первый по списку выход, чья зона накрыла ноги и который
   * взведён — на этом порядке построен лабиринт с несколькими выходами на
   * одну зону при разных условиях по счётчику.
   */
  checkExits() {
    if (this.exiting) return;
    for (const exit of this.exits) {
      const inside = zoneContains(exit.cfg.zone, this.feet.x, this.feet.y);
      // Реплика «нам туда не надо» имеет право повториться, если игрок вышел
      // из зоны и уткнулся в неё снова, но не на каждом кадре, пока он стоит.
      if (!inside) exit.blockedShown = false;
      if (!exit.armed) {
        if (!inside) exit.armed = true;
        continue;
      }
      if (!inside) continue;
      // Зона накрыта, но условие не выполнено — не срабатывает, но и не
      // останавливает перебор: на этом построен лабиринт, несколько выходов
      // на одну зону с разными условиями по счётчику.
      if (!checkCondition(this.ctx.state, exit.cfg.if)) {
        this.showBlockedExit(exit);
        continue;
      }
      this.triggerExit(exit.cfg);
      return;
    }
  }

  /** Уткнулся в закрытый выход — облачко из его `blocked`, один раз за подход к зоне. */
  showBlockedExit(exit) {
    if (exit.blockedShown || this.busy) return;
    const text = exit.cfg.blocked && exit.cfg.blocked.bubble;
    if (!text) return;
    exit.blockedShown = true;
    this.runAction({ type: 'bubble', character: this.character(), text });
  }

  /** Затухание и переход в целевую локацию — тот же приём, что в Cutscene.finish. */
  triggerExit(exit) {
    this.exiting = true;
    applyState(this.ctx.state, exit.set);
    this.cameras.main.fadeOut(450, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      if (!exit.to) {
        finishLevelOrMenu(this, this.ctx);
        return;
      }
      startSceneById(this, this.ctx, exit.to, exit.spawn);
    });
  }

  /**
   * Одноразовость. Триггеру по зоне её задают явно, а триггер по состоянию
   * одноразовый по умолчанию: его условие остаётся истинным и после
   * срабатывания, и без отметки он сработал бы каждый кадр. Повторять его
   * можно, но об этом надо сказать прямо — `"once": false`.
   */
  triggerOnce(cfg) {
    return cfg.once === undefined ? cfg.on === 'state' : cfg.once;
  }

  /** Условие выполнено и (если «once») ещё не отмечено в `state.done`. */
  triggerReady(cfg) {
    if (!checkCondition(this.ctx.state, cfg.if)) return false;
    if (this.triggerOnce(cfg) && this.ctx.state.done[`${this.config.id}/${cfg.name}`]) return false;
    return true;
  }

  /** «once» отмечается здесь же, в момент срабатывания, а не при проверке условия. */
  fireTrigger(cfg) {
    if (this.triggerOnce(cfg)) this.ctx.state.done[`${this.config.id}/${cfg.name}`] = true;
    this.runAction(cfg.action);
  }

  /**
   * Триггеры по состоянию: срабатывают не от места, а от того, что произошло.
   * Игрок согласился побороться за гору — значит, пора играть бросок; отказался —
   * пора начинать погоню. Проверяются каждый кадр, но одноразовость по умолчанию
   * не даёт им повториться.
   */
  checkStateTriggers() {
    const cfg = (this.config.triggers || [])
      .find((t) => t.on === 'state' && this.triggerReady(t));
    if (cfg) this.fireTrigger(cfg);
  }

  /** Срабатывает первый по списку подошедший триггер «on»: «enter» — то же правило, что у выходов. */
  fireEnterTriggers() {
    const cfg = (this.config.triggers || [])
      .find((t) => t.on === 'enter' && this.triggerReady(t));
    if (cfg) this.fireTrigger(cfg);
  }

  /** Триггеры «on»: «zone» — тот же приём взвода, что у выходов, чтобы не сработать сразу на спавне. */
  checkZoneTriggers() {
    if (this.busy) return;
    for (const trigger of this.zoneTriggers) {
      const inside = zoneContains(trigger.cfg.zone, this.feet.x, this.feet.y);
      if (!trigger.armed) {
        if (!inside) trigger.armed = true;
        continue;
      }
      if (!inside) continue;
      if (!this.triggerReady(trigger.cfg)) continue;
      trigger.armed = false;
      this.fireTrigger(trigger.cfg);
      return;
    }
  }

  /**
   * Зона взаимодействия под ногами — первая по списку с выполненным условием,
   * то же правило, что у выходов. Подсказка внизу экрана следует за ней.
   */
  checkInteraction() {
    // Предмет прямо под ногами (≤28 px) приоритетнее диалога/картины — иначе ключ Гумуса и Burn прячутся!
    const closeItem = this.items.find((it) =>
      Math.hypot(this.feet.x - it.cfg.x, this.feet.y - it.cfg.y) <= 28);
    if (closeItem) {
      this.currentInteraction = { hint: closeItem.cfg.hint, action: { type: 'pickup', item: closeItem } };
      this.actionHint.setText(closeItem.cfg.hint || '').setVisible(true);
      return;
    }

    const cfg = (this.config.interactions || []).find((i) =>
      checkCondition(this.ctx.state, i.if) && zoneContains(i.zone, this.feet.x, this.feet.y));
    if (cfg) {
      this.currentInteraction = cfg;
      this.actionHint.setText(cfg.hint || '').setVisible(true);
      return;
    }

    const item = this.items.find((it) =>
      Math.hypot(this.feet.x - it.cfg.x, this.feet.y - it.cfg.y) <= (it.cfg.radius || ITEM_RADIUS));
    this.currentInteraction = item
      ? { hint: item.cfg.hint, action: { type: 'pickup', item } }
      : null;
    this.actionHint.setText(item ? (item.cfg.hint || '') : '').setVisible(Boolean(item));
  }

  /**
   * Общий разбор действия — им пользуются и взаимодействия по F, и триггеры.
   *
   * `done` вызывается, когда действие кончилось: облачко догорело, разговор
   * закрылся, актёр дошёл. Нужен он только сценарию (`sequence`), поэтому у
   * одиночных действий его нет и они, как и раньше, ничего не ждут.
   */
  runAction(action, done) {
    const finish = () => { if (done) done(); };
    if (!action) { finish(); return; }
    if (action.type === 'set') {
      applyState(this.ctx.state, action.set);
      this.refreshComposition();
      this.updateStateDebug();
      this.updateInventory();
      finish();
      return;
    }
    if (action.type === 'bubble') {
      this.showBubble(action, done);
      return;
    }
    if (action.type === 'dialog') {
      this.startOverlayDialog(action.dialog, action.over, done, action.skin);
      return;
    }
    if (action.type === 'pickup') {
      this.pickupItem(action.item);
      finish();
      return;
    }
    if (action.type === 'picture') {
      this.showPicture(action, done);
      return;
    }
    if (action.type === 'sequence') {
      this.busy = true;
      this.currentInteraction = null;
      this.actionHint.setVisible(false);
      this.runSequence(action.steps || [], 0, done);
      return;
    }
    if (action.type === 'walk') {
      this.startScriptedWalk(action, finish);
      return;
    }
    if (action.type === 'wait') {
      this.time.delayedCall(action.ms || 300, finish);
      return;
    }
    if (action.type === 'clip') {
      this.playClip(action, finish);
      return;
    }
    if (action.type === 'chase') {
      this.startChase(action);
      finish();
      return;
    }
    if (action.type === 'exit') {
      this.triggerExit(action);
      return;
    }
    if (action.type === 'flash') {
      this.flash(action.text || '');
      finish();
      return;
    }
    if (action.type === 'booth_poke') {
      this.pokeTransformerBooth();
      finish();
      return;
    }
    console.warn(`[action] неизвестный тип действия «${action.type}»`);
  }

  /**
   * Сценарий: шаги идут один за другим, и управление всё это время у сцены,
   * а не у игрока. Так собраны спуск Кабжа с горы и бросок — их незачем
   * описывать кодом, если каждый шаг уже есть отдельным действием.
   *
   * Заканчивается сценарий возвратом управления. Погоня из него не выпадает:
   * шаг `chase` кончается сразу, а сама погоня живёт дальше в update.
   */
  runSequence(steps, i, done) {
    if (i >= steps.length) {
      this.busy = false;
      this.idleTime = 0;
      if (done) done();
      return;
    }
    this.runAction(steps[i], () => this.runSequence(steps, i + 1, done));
  }

  /**
   * Погоня. Кабж бежит на игрока по прямой и быстрее него — значит, по
   * открытой площадке он догоняет всегда, и убежать по прямой нельзя. Это не
   * недосмотр баланса, а условие задачи от автора уровня: уйти можно только
   * через `lose` — зону за снежной горой, где преследователь теряет игрока
   * из виду. Второй выход — просто покинуть карту: выход с локации гасит
   * погоню вместе со сценой.
   */
  startChase(cfg) {
    // Погоня взводится триггером по состоянию, а тот проверяется каждый кадр:
    // без этой проверки она перезапускалась бы постоянно и отрыв не засчитался
    // бы никогда — сброшенная погоня начиналась бы заново на следующем кадре.
    if (this.chase && this.chase.cfg === cfg) return;
    const actor = this.actorOf(cfg.actor);
    if (!actor) {
      console.warn(`[chase] актёра «${cfg.actor}» нет на карте`);
      return;
    }
    // Дробное место преследователя — по той же причине, что и у сценарного
    // хода: считать шаг от округлённого спрайта нельзя, на частом кадре он
    // застревает в своём пикселе.
    this.chase = { cfg, actor, cx: actor.sprite.x, cy: actor.sprite.y };
    if (cfg.goal) this.goalText.setText(cfg.goal).setVisible(true);
  }

  updateChase(delta) {
    if (!this.chase || this.busy) return;
    const { cfg, actor } = this.chase;

    // Сначала проверяется отрыв, потом поимка: если игрок влетел за гору на
    // том же кадре, на котором его достали, честнее засчитать отрыв.
    if (cfg.lose && zoneContains(cfg.lose, this.feet.x, this.feet.y)) {
      this.dropChase();
      return;
    }

    const dx = this.feet.x - this.chase.cx;
    const dy = this.feet.y - this.chase.cy;
    const dist = Math.hypot(dx, dy) || 1;
    if (dist <= (cfg.catch || 40)) {
      this.chaseCaught();
      return;
    }

    const step = ((cfg.speed || SPEED * 1.15) * delta) / 1000;
    this.chase.cx += (dx / dist) * step;
    this.chase.cy += (dy / dist) * step;
    this.placeWalker({ actor, depth: true }, this.chase.cx, this.chase.cy, dx, dy, true);
  }

  /** Оторвался: преследователь встаёт и теряет интерес. */
  dropChase() {
    const { cfg, actor } = this.chase;
    this.chase = null;
    this.goalText.setVisible(false);
    this.placeWalker({ actor, depth: true }, actor.sprite.x, actor.sprite.y, 0, 1, false);
    if (cfg.set) {
      applyState(this.ctx.state, cfg.set);
      this.refreshComposition();
      this.updateStateDebug();
      this.updateInventory();
    }
    if (cfg.lost) this.runAction(cfg.lost);
  }

  /** Догнал: затемнение и сцена с начала — с той локации, которую назвал автор. */
  chaseCaught() {
    const { cfg } = this.chase;
    this.chase = null;
    this.goalText.setVisible(false);
    this.busy = true;
    this.exiting = true;

    const caught = cfg.caught || {};
    if (caught.set) applyState(this.ctx.state, caught.set);
    this.cameras.main.fadeOut(450, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      startSceneById(this, this.ctx, caught.to || this.config.id, caught.spawn);
    });
  }

  /** Актёр сцены по имени персонажа — им командует сценарий и погоня. */
  actorOf(character) {
    return this.actors.find((a) => a.cfg.character === character) || null;
  }

  /**
   * Ход по сценарию: актёр (или сам игрок) идёт в точку по прямой. Проходимые
   * зоны при этом не проверяются — сценарий ведёт персонажа туда, куда решил
   * автор сцены: Кабж спускается с горы, а по горе не ходят.
   */
  startScriptedWalk(cfg, done) {
    const target = cfg.to || { x: 0, y: 0 };
    if (cfg.actor === 'player') {
      this.walkTask = {
        player: true, x: target.x, y: target.y, speed: cfg.speed || SPEED,
        cx: this.feet.x, cy: this.feet.y, done
      };
      return;
    }
    const actor = this.actorOf(cfg.actor);
    if (!actor) {
      console.warn(`[walk] актёра «${cfg.actor}» нет на карте`);
      done();
      return;
    }
    this.walkTask = {
      actor, x: target.x, y: target.y, speed: cfg.speed || SPEED,
      // Своё дробное место, отдельно от спрайта. Спрайт стоит на целом пикселе,
      // и если считать следующий шаг от него, то при частом кадре шаг меньше
      // половины пикселя округляется обратно и идущий топчется на месте. На
      // 60 Гц это ещё проезжало, на 120–144 — уже нет.
      cx: actor.sprite.x, cy: actor.sprite.y,
      // Спускаясь с горы, актёр обязан выйти из-под неё: глубина у него была
      // названа руками, и по дороге вниз её надо вернуть счёту по ногам.
      depth: cfg.depth === undefined ? true : cfg.depth,
      done
    };
  }

  /**
   * Один шаг сценарной ходьбы. Идёт и во время «занятости» — этим она и
   * отличается от ходьбы игрока: сценарий как раз и держит управление.
   */
  updateScriptedWalk(delta) {
    const task = this.walkTask;
    if (!task) return;

    const dx = task.x - task.cx;
    const dy = task.y - task.cy;
    const dist = Math.hypot(dx, dy);
    const step = (task.speed * delta) / 1000;

    if (dist <= step) {
      task.cx = task.x;
      task.cy = task.y;
      this.placeWalker(task, task.x, task.y, dx, dy, false);
      this.walkTask = null;
      task.done();
      return;
    }
    task.cx += (dx / dist) * step;
    task.cy += (dy / dist) * step;
    this.placeWalker(task, task.cx, task.cy, dx, dy, true);
  }

  /** Поставить идущего в точку и подобрать ему позу — общее на игрока и актёра. */
  placeWalker(task, x, y, dx, dy, moving) {
    if (task.player) {
      this.feet.x = x;
      this.feet.y = y;
      this.faceAlong(dx, dy);
      this.applyPose(moving);
      this.shadow.setPosition(x, y - 3);
      this.player.setPosition(x, y);
      this.applyDepth();
      return;
    }

    const name = task.actor.cfg.character;
    const facing = Math.abs(dy) >= Math.abs(dx) ? (dy < 0 ? 'up' : 'down') : 'side';
    const sprite = task.actor.sprite;
    sprite.setPosition(Math.round(x), Math.round(y));
    if (task.depth === true) sprite.setDepth(Math.round(y));
    else if (typeof task.depth === 'number') sprite.setDepth(task.depth);

    sprite.setFlipX(facing === 'side' && dx < 0);
    if (moving && this.hasWalk[name] && this.hasWalk[name][facing]) {
      sprite.anims.play(`${name}_walk_${facing}`, true);
    } else {
      sprite.anims.stop();
      sprite.setTexture(`${name}_idle_${facing}`);
    }
  }

  /**
   * Разовый клип на карте: полоса кадров в одном PNG, проигранная один раз в
   * заданной точке. Так сделан бросок: два тела в захвате ригом не собираются,
   * а покадровая генерация даёт дрожание — поэтому позы нарисованы одним
   * листом и проигрываются как есть.
   *
   * На время клипа участники прячутся: их спрайты стоят рядом и мешали бы.
   */
  playClip(cfg, done) {
    const key = clipKey(cfg);
    if (!this.textures.exists(key)) {
      console.warn(`[clip] нет полосы кадров «${cfg.image}»`);
      done();
      return;
    }

    const sheet = `${key}_sheet`;
    const frames = cfg.frames || 1;
    if (!this.textures.exists(sheet)) {
      const source = this.textures.get(key).getSourceImage();
      this.textures.addSpriteSheet(sheet, source, {
        frameWidth: Math.floor(source.width / frames), frameHeight: source.height
      });
    }
    if (!this.anims.exists(sheet)) {
      this.anims.create({
        key: sheet,
        frames: this.anims.generateFrameNumbers(sheet, { start: 0, end: frames - 1 }),
        frameRate: cfg.fps || 6,
        repeat: 0
      });
    }

    const hidden = (cfg.hide || []).map((name) => {
      if (name === 'player') { this.player.setVisible(false); this.shadow.setVisible(false); return null; }
      const actor = this.actorOf(name);
      if (actor) actor.sprite.setVisible(false);
      return actor;
    });

    const clip = this.add.sprite(cfg.x, cfg.y, sheet).setOrigin(0.5, 1).setDepth(cfg.y);
    if (cfg.height) clip.setScale(cfg.height / clip.height);
    if (cfg.flip) clip.setFlipX(true);
    clip.play(sheet);
    clip.once('animationcomplete', () => {
      // Последний кадр держится ещё мгновение: иначе бросок обрывается ровно
      // в тот момент, ради которого он и рисовался.
      this.time.delayedCall(cfg.hold || 700, () => {
        clip.destroy();
        if ((cfg.hide || []).includes('player')) {
          this.player.setVisible(true);
          this.shadow.setVisible(true);
        }
        hidden.forEach((actor) => { if (actor) actor.sprite.setVisible(true); });
        done();
      });
    });
  }

  /**
   * Подобрать предмет с земли: спрайт долой со сцены, id — в инвентарь,
   * и отметка в `state.done`, чтобы отвёртка не появилась на дороге снова
   * после возврата в локацию. Отметка не снимается тратой предмета — это
   * два разных состояния: «не подобран» и «подобран и уже потрачен».
   */
  pickupItem(item) {
    const state = this.ctx.state;
    // Фишка Ленты: обычные пацаны не могут таскать продукты — всё в бездонный рюкзак Гоши.
    if (this.ctx.level.id === 'gosha' && this.character() !== 'gosha' && !isEnergyItem(item.cfg.id)) {
      if (window.GameAudio) window.GameAudio.fail();
      const lines = {
        repkine: 'Не, у меня руки на 3 вещи — пусть Гоша [C] в рюкзак пакует, с кайфом.',
        cabj: 'В карманах только сиги, не влезет, баля. Зови Гошу [C].',
        gumus: 'Это один из вопросов… Куда я это дену? Пусть Гоша [C] заберёт.',
        listr: 'Без соплей — я водитель. Зови Гошу [C].',
        ded: 'Не таскаю. Газ к Гоше [C], у него баул!'
      };
      const text = lines[this.character()] || 'Я не могу подобрать, у меня нет места! Пусть Гоша [C] таскает.';
      this.flash('Переключись на Гошу [C], чтобы забрать продукты!');
      this.showBubble({ character: this.character(), text });
      return;
    }
    const cat = itemCategory(item.cfg.id, item.cfg);
    if (cat === 'quest' || cat === 'carry') {
      const bagCount = this.invTabItems('bag').length;
      const cap = this.bagCapacity();
      if (bagCount >= cap) {
        this.flash(this.character() !== 'gosha' && this.ctx.level.id === 'gosha'
          ? `Руки заняты (${cap}/${cap})! Переключись на Гошу [C] — у него рюкзак на 20 слотов!`
          : `Инвентарь полон (${cap}/${cap}) — выброси лишнее в [G]!`);
        return;
      }
    }

    const eDef = getEnergyDef(item.cfg.id);
    if (eDef) {
      state.itemDefs[item.cfg.id] = {
        name: eDef.name, sprite: eDef.sprite, description: eDef.description,
        category: 'energy', use: null, keep: true, carry: true
      };
    } else {
      const catDef = getCatalogDef(item.cfg.id) || {};
      state.itemDefs[item.cfg.id] = {
        name: item.cfg.name || catDef.name || item.cfg.id,
        sprite: item.cfg.sprite || catDef.sprite,
        description: item.cfg.description || catDef.description || '',
        category: item.cfg.category || catDef.category || (item.cfg.carry ? 'carry' : 'quest'),
        use: item.cfg.use || catDef.use || null,
        keep: Boolean(item.cfg.keep !== undefined ? item.cfg.keep : catDef.keep),
        carry: Boolean(item.cfg.carry !== undefined ? item.cfg.carry : catDef.carry)
      };
    }
    // Поднятое с земли перестаёт там лежать — иначе оно вернётся при следующем
    // заходе в локацию.
    this.forgetDropped(item.cfg.id);

    applyState(state, { items: { add: [item.cfg.id] } });
    if (eDef) {
      const cnt = state.items.filter(isEnergyItem).length;
      this.flash(`⚡ ${eDef.name}! В коллекции энергонов: ${cnt}/${ENERGY_CATALOG.length}`);
    }
    const itemPos = { x: item.cfg.x, y: item.cfg.y - 20 };
    if (this.textures.exists('glint')) {
      const spark = this.add.image(itemPos.x, itemPos.y, 'glint')
        .setBlendMode(Phaser.BlendModes.ADD).setTint(0xffe08a)
        .setScale(0.3).setDepth(90510);
      this.tweens.add({
        targets: spark, scale: 1.8, angle: 60, alpha: 0, duration: 340, ease: 'Cubic.Out',
        onComplete: () => spark.destroy()
      });
    }
    this.tweens.add({
      targets: this.player,
      scaleY: this.playerScale * 0.91,
      duration: 75,
      yoyo: true,
      ease: 'Sine.easeInOut'
    });
    state.done[`item/${item.cfg.id}`] = true;
    item.destroy();
    this.items = this.items.filter((it) => it !== item);
    this.currentInteraction = null;
    this.actionHint.setVisible(false);
    // Условие состава может зависеть от предметов, не только от флагов —
    // тот же формат `if`, что и везде (задача 08).
    this.refreshComposition();
    this.updateStateDebug();
    this.updateInventory();
  }

  /**
   * Диалог поверх карты: сцена карты не выгружается и не перезапускается,
   * а просто встаёт на паузу — окно рисуется поверх неё своей же сценой
   * Phaser, запущенной параллельно через scene.launch.
   */
  startOverlayDialog(dialogPath, over, done, skin) {
    this.busy = true;
    this.dialogDone = done || null;
    // Сколько вещей было до разговора: если после него стало больше, игрок
    // должен это увидеть — сам разговор про инвентарь ничего не знает.
    this.itemsBefore = this.ctx.state.items.length;
    this.currentInteraction = null;
    this.actionHint.setVisible(false);
    this.scene.launch('dialog', {
      manifest: this.ctx.manifest, levels: this.ctx.levels, level: this.ctx.level, state: this.ctx.state,
      overlay: true,
      dialog: dialogPath,
      // `over` — имя персонажа на карте: разговор идёт облачком над его головой,
      // без портретов и без затемнения. Нет его — обычное окно во весь экран.
      anchor: over ? this.bubbleAnchor(over) : null,
      skin: skin || null,
      returnKey: this.scene.key
    });
    this.scene.pause();
  }

  /**
   * Картинка на весь экран: надпись на стене, записка, фотография. Карта
   * остаётся под ней и не выгружается — это не сцена, а слой поверх, поэтому
   * закрытие возвращает игрока ровно туда, где он стоял.
   *
   * Картинка вписывается в кадр целиком (`contain`), а не растягивается:
   * пропорции у генераций разные, и растянутая надпись читается браком.
   * Закрывается пробелом, F или щелчком — ждать тут нечего.
   */
  showPicture(action, done) {
    const key = pictureKey(action);
    if (!this.textures.exists(key)) {
      console.warn(`[picture] картинка «${action.image}» не загрузилась`);
      if (done) done();
      return;
    }
    this.busy = true;
    this.pictureDone = done || null;
    this.currentInteraction = null;
    this.actionHint.setVisible(false);

    const src = this.textures.get(key).getSourceImage();
    const scale = Math.min(WIDTH / src.width, HEIGHT / src.height);
    const depth = 96000;
    this.picture = [
      this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x05070c)
        .setOrigin(0, 0).setAlpha(0.94).setDepth(depth),
      this.add.image(WIDTH / 2, HEIGHT / 2, key).setScale(scale).setDepth(depth + 1),
      this.add.text(WIDTH / 2, HEIGHT - 24, 'Пробел — закрыть', {
        fontFamily: 'monospace', fontSize: '16px', color: '#ffffff',
        backgroundColor: '#05070ccc', padding: { x: 10, y: 3 }
      }).setOrigin(0.5, 1).setAlpha(0.9).setDepth(depth + 2)
    ];

    this.pictureClose = () => this.hidePicture();
    this.input.keyboard.on('keydown-SPACE', this.pictureClose);
    this.input.once('pointerdown', this.pictureClose);
  }

  /** Убрать картинку и вернуть управление или продолжить сценарий. */
  hidePicture() {
    if (!this.picture) return;
    this.input.keyboard.off('keydown-SPACE', this.pictureClose);
    this.input.off('pointerdown', this.pictureClose);
    this.picture.forEach((obj) => { if (obj && obj.scene) obj.destroy(); });
    this.picture = null;
    this.pictureClose = null;
    const cb = this.pictureDone;
    this.pictureDone = null;
    if (cb) cb();
    else {
      this.busy = false;
      this.idleTime = 0;
    }
  }

  // ---------------------------------------------------------- инвентарь

  /**
   * Инвентарь: восемь ячеек в правом верхнем углу, под ними имя выбранного
   * предмета и две кнопки. Открывается на **G**, закрывается тем же G, Esc или
   * щелчком мимо окна. Пока он открыт, игрок не ходит: окно держит управление
   * тем же признаком `busy`, что разговор и сценарий.
   *
   * Размер и место — с разметки автора уровня поверх кадра игры, вид — по его
   * же скетчу `inventory/инвентарь.jpg`.
   */
  inventoryBox(tab) {
    const activeTab = tab || (this.inv && this.inv.tab) || 'bag';
    const isBag = activeTab === 'bag';
    const cap = isBag ? this.bagCapacity() : INVENTORY.size;
    const cols = cap > 12 ? 5 : (cap <= 3 ? 3 : INVENTORY.cols);
    const cell = cap > 12 ? 60 : INVENTORY.cell;
    const gridW = cols * cell + (cols - 1) * INVENTORY.gap;
    const rows = Math.ceil(cap / cols);
    const gridH = rows * cell + (rows - 1) * INVENTORY.gap;
    const w = gridW + INVENTORY.pad * 2;
    const h = INVENTORY.pad * 2 + gridH + 8 + INVENTORY.footer;
    return { x: WIDTH - w - INVENTORY.margin, y: INVENTORY.top, w, h, gridW, gridH, rows, cols, cell, cap };
  }

  toggleInventory() {
    if (this.inv.open) this.closeInventory();
    else this.openInventory();
  }

  openInventory() {
    // Поверх разговора, сценария или картинки не открывается: там своё
    // управление, и два окна разом читались бы как поломка.
    if (this.busy || this.introActive) return;
    this.inv.open = true;
    this.inv.sel = -1;
    if (!this.inv.tab) this.inv.tab = 'bag';
    this.busy = true;
    this.currentInteraction = null;
    this.actionHint.setVisible(false);
    this.renderInventory();
  }

  closeInventory() {
    if (!this.inv.open) return;
    this.clearInventory();
    this.inv.open = false;
    this.busy = false;
    this.idleTime = 0;
  }

  clearInventory() {
    this.inv.objects.forEach((o) => o.destroy());
    this.inv.objects = [];
  }

  /** Общий приём: фигура со срезанными лесенкой углами плюс обводка. */
  invPanel(g, x, y, w, h, fill, step, steps) {
    const shape = bubbleShape(x, y, w, h, null, step, steps);
    g.fillStyle(fill, 1);
    g.fillPoints(shape, true);
    g.lineStyle(3, INVENTORY.ink, 1);
    g.strokePoints(shape, true);
  }

  renderInventory() {
    this.clearInventory();
    const tab = this.inv.tab || 'bag';
    const box = this.inventoryBox(tab);
    const depth = 97000;
    const keep = (o) => { this.inv.objects.push(o.setDepth(depth)); return o; };

    // Щелчок мимо окна закрывает его — строго ниже всех интерактивных вкладок и кнопок.
    const away = this.add.zone(0, 0, WIDTH, HEIGHT).setOrigin(0, 0)
      .setInteractive({ useHandCursor: false });
    away.on('pointerdown', () => this.closeInventory());
    keep(away).setDepth(depth - 2);

    const g = this.add.graphics();
    keep(g);

    // Три вкладки: Вещи (у Гоши бездонный рюкзак на 20!) | Энергоны | Память.
    const eCount = this.ctx.state.items.filter(isEnergyItem).length;
    const bagCnt = this.invTabItems('bag').length;
    const cap = this.bagCapacity();
    const tabs = [
      { key: 'bag', label: this.character() === 'gosha' ? `Рюкзак ${bagCnt}/${cap}` : `Вещи ${bagCnt}/${cap}`, w: this.character() === 'gosha' ? 124 : 102 },
      { key: 'energy', label: `⚡${eCount}/${ENERGY_CATALOG.length}`, w: 92 },
      { key: 'memory', label: 'Память', w: 86 }
    ];
    let tx = box.x + 12;
    tabs.forEach((t) => {
      const active = t.key === tab;
      const tabTop = box.y - INVENTORY.tabH - 2;
      const tabH = INVENTORY.tabH + 14;
      this.invPanel(g, tx, tabTop, t.w, tabH,
                    active ? INVENTORY.panel : INVENTORY.tab, 2, 3);
      keep(this.add.text(tx + t.w / 2, tabTop + 13, t.label, {
        fontFamily: 'monospace', fontSize: '14px', color: active ? '#ffe07a' : INVENTORY.textOff
      }).setOrigin(0.5, 0.5));
      const tz = this.add.zone(tx - 2, tabTop - 4, t.w + 4, tabH + 4)
        .setOrigin(0, 0).setInteractive({ useHandCursor: true });
      tz.on('pointerdown', (p, lx, ly, event) => {
        if (event) event.stopPropagation();
        this.inv.tab = t.key;
        this.inv.sel = -1;
        this.renderInventory();
      });
      keep(tz).setDepth(depth + 5);
      tx += t.w + 6;
    });

    // Блокируем клики по телу окна, чтобы промах между ячейками не закрывал инвентарь.
    const panelBlocker = this.add.zone(box.x, box.y, box.w, box.h).setOrigin(0, 0)
      .setInteractive({ useHandCursor: false });
    panelBlocker.on('pointerdown', (p, lx, ly, event) => { if (event) event.stopPropagation(); });
    keep(panelBlocker).setDepth(depth - 1);

    this.invPanel(g, box.x, box.y, box.w, box.h, INVENTORY.panel, 3, 3);

    const items = this.invTabItems(tab);
    const owned = new Set(this.ctx.state.items || []);
    const cell = box.cell || INVENTORY.cell;
    const cols = box.cols || INVENTORY.cols;
    const totalSlots = tab === 'energy' ? ENERGY_CATALOG.length : box.cap;
    for (let i = 0; i < totalSlots; i++) {
      const cx = box.x + INVENTORY.pad + (i % cols) * (cell + INVENTORY.gap);
      const cy = box.y + INVENTORY.pad + Math.floor(i / cols) * (cell + INVENTORY.gap);
      const chosen = i === this.inv.sel;
      this.invPanel(g, cx, cy, cell, cell,
                    chosen ? INVENTORY.slotOn : INVENTORY.slot, 2, 3);
      if (chosen) {
        const inner = bubbleShape(cx + 4, cy + 4, cell - 8, cell - 8, null, 2, 3);
        g.lineStyle(2, INVENTORY.mark, 1);
        g.strokePoints(inner, true);
      }

      const id = items[i];
      if (!id) continue;
      const hasIt = tab !== 'energy' || owned.has(id);
      const icon = this.itemIcon(id, cx, cy, cell);
      if (icon) {
        if (!hasIt) icon.setAlpha(0.22).setTint(0x2a2420);
        keep(icon);
      } else if (tab === 'energy' && !hasIt) {
        keep(this.add.text(cx + cell / 2, cy + cell / 2, '?', {
          fontFamily: 'monospace', fontSize: '22px', color: '#5c4d40'
        }).setOrigin(0.5));
      }
      const zone = this.add.zone(cx, cy, cell, cell).setOrigin(0, 0)
        .setInteractive({ useHandCursor: true });
      zone.on('pointerdown', (p, lx, ly, event) => {
        if (event) event.stopPropagation();
        this.inv.sel = i;
        this.renderInventory();
      });
      keep(zone).setDepth(depth + 5);
    }

    this.renderInventoryFooter(box, g, keep);
  }

  /** Картинка предмета в ячейке: вписывается целиком и не растягивается. */
  itemIcon(id, cx, cy, cellSize) {
    const cell = cellSize || INVENTORY.cell;
    const key = `inv_${id}`;
    if (!this.textures.exists(key)) {
      const def = this.ctx.state.itemDefs[id];
      if (!def || !def.sprite) return null;
      if (!this.invPending.has(key)) {
        this.invPending.add(key);
        this.load.image(key, def.sprite);
        this.load.once('complete', () => {
          this.invPending.delete(key);
          if (this.inv.open) this.renderInventory();
        });
        this.load.start();
      }
      return null;
    }
    const src = this.textures.get(key).getSourceImage();
    const room = cell - 16;
    const scale = Math.min(room / src.width, room / src.height);
    return this.add.image(cx + cell / 2, cy + cell / 2, key).setScale(scale);
  }

  /**
   * Низ окна: имя выбранного предмета и две кнопки. «Использовать» зелёная и
   * рабочая только у предмета, которому назначено применение; пока таких нет,
   * она серая и не нажимается. «Выбросить» работает всегда.
   */
  renderInventoryFooter(box, g, keep) {
    const tab = this.inv.tab || 'bag';
    const items = this.invTabItems(tab);
    const id = items[this.inv.sel];
    const fy = box.y + INVENTORY.pad + box.gridH + 8;
    if (!id) {
      const emptyMsg = tab === 'energy'
        ? `Собрано ${this.ctx.state.items.filter(isEnergyItem).length}/${ENERGY_CATALOG.length}. Кликни по ячейке.`
        : (items.length ? 'Выберите предмет' : (tab === 'memory' ? 'Пока нет памятных вещей' : 'Пусто'));
      keep(this.add.text(box.x + INVENTORY.pad + 2, fy + 10, emptyMsg, {
        fontFamily: 'monospace', fontSize: '13px', color: INVENTORY.textOff,
        wordWrap: { width: box.gridW - 4 }
      }));
      return;
    }

    const eDef = getEnergyDef(id);
    const owned = (this.ctx.state.items || []).includes(id);
    const def = hydrateItemDef(this.ctx.state, id) || this.ctx.state.itemDefs[id] || getCatalogDef(id) || {};
    const title = eDef
      ? (owned ? `⚡ ${eDef.name}` : `· ??? (${eDef.levelTitle})`)
      : (def.name || id);
    keep(this.add.text(box.x + INVENTORY.pad + 2, fy, title, {
      fontFamily: 'monospace', fontSize: '14px', color: eDef ? (owned ? '#ffe07a' : '#8c8a82') : INVENTORY.text
    }));
    const desc = eDef && !owned
      ? `Спрятан на уровне «${eDef.levelTitle}».`
      : (def.description || (eDef ? eDef.description : ''));
    if (desc) {
      keep(this.add.text(box.x + INVENTORY.pad + 2, fy + 18, desc, {
        fontFamily: 'monospace', fontSize: '11px', color: '#cdb894',
        wordWrap: { width: box.gridW - 4 }
      }));
    }

    const usable = !eDef && owned && Boolean(def.use) && checkCondition(this.ctx.state, def.use.if)
                   && this.inUseZone(def.use.near);
    const bw = (box.gridW - 8) / 2;
    const by = fy + INVENTORY.footer - INVENTORY.btnH;

    this.invButton(g, keep, box.x + INVENTORY.pad, by, bw, 'Использовать',
                   usable ? INVENTORY.use : INVENTORY.useOff,
                   usable ? INVENTORY.text : INVENTORY.textOff,
                   usable ? () => this.useItem(id) : null);

    const droppable = owned && !eDef && !def.keep && itemCategory(id, def) !== 'memory';
    this.invButton(g, keep, box.x + INVENTORY.pad + bw + 8, by, bw, 'Выбросить',
                   droppable ? INVENTORY.drop : INVENTORY.useOff,
                   droppable ? INVENTORY.text : INVENTORY.textOff,
                   droppable ? () => this.dropItem(id) : null);
  }

  invButton(g, keep, x, y, w, text, fill, color, onClick) {
    this.invPanel(g, x, y, w, INVENTORY.btnH, fill, 2, 2);
    keep(this.add.text(x + w / 2, y + INVENTORY.btnH / 2, text, {
      fontFamily: 'monospace', fontSize: '14px', color
    }).setOrigin(0.5, 0.5));
    if (!onClick) return;
    const zone = this.add.zone(x, y, w, INVENTORY.btnH).setOrigin(0, 0)
      .setInteractive({ useHandCursor: true });
    zone.on('pointerdown', (p, lx, ly, event) => {
      if (event) event.stopPropagation();
      onClick();
    });
    keep(zone).setDepth(97005);
  }

  /**
   * Место применения: `near` — это «применяется вот здесь и больше нигде».
   * Флагами такое не выражается: курсыр отдают Аркадию, а Аркадий не флаг, он
   * угол площадки перед кафе. Поэтому у применения есть локация и зона в ней,
   * и кнопка «Использовать» зеленеет, только когда игрок стоит рядом.
   *
   *   "near": { "place": "cafe_front", "zone": { "type": "rect", … } }
   *
   * Нет `near` — предмет применяется где угодно, как и раньше.
   */
  inUseZone(near) {
    if (!near) return true;
    if (near.place && near.place !== this.config.id) return false;
    if (!near.zone) return true;
    return zoneContains(near.zone, this.feet.x, this.feet.y);
  }

  /** Применить предмет: действие берётся из его же описания (коллекционные энергоны не тратятся). */
  useItem(id) {
    if (isEnergyItem(id)) return;
    const def = this.ctx.state.itemDefs[id] || {};
    if (!def.use) return;
    if (!this.inUseZone(def.use.near)) return;
    this.closeInventory();
    if (def.use.consume !== false) {
      applyState(this.ctx.state, { items: { remove: [id] } });
      this.updateInventory();
    }
    this.runAction(def.use.action);
  }

  /**
   * Выбросить: предмет уходит из инвентаря и ложится на землю под ноги. Место
   * запоминается в состоянии, а не в сцене, — ушёл и вернулся, он лежит там же.
   * Отметка «подобран» снимается, иначе поднять его снова было бы нельзя.
   */
  dropItem(id) {
    const state = this.ctx.state;
    applyState(state, { items: { remove: [id] } });
    // Не удаляем state.done['item/' + id], иначе исходная копия на карте дублируется!

    const place = this.config.id || 'сцена';
    if (!state.dropped[place]) state.dropped[place] = [];
    state.dropped[place].push({
      id, x: Math.round(this.feet.x) + 22, y: Math.round(this.feet.y) + 6
    });

    this.inv.sel = -1;
    this.refreshItems();
    this.updateInventory();
    this.updateStateDebug();
    this.renderInventory();
  }

  /**
   * Облачко над персонажем. Блокирует управление на время показа — им же
   * пользуется интро задачи 06. Несколько реплик в одном действии (поле
   * `lines`) складываются в очередь и показываются одна за другой, а не
   * поверх друг друга; одиночные `character`/`text` — очередь из одной.
   */
  showBubble(action, done) {
    // `at` обязан ехать в очередь вместе с репликой: без него одиночная реплика
    // теряла точку и вешалась по центру верха экрана — это про Аркадия, он на
    // карте отдельным слоем, а не персонажем, и цепляться облачку не за кого.
    this.bubbleQueue = (action.lines
      || [{ character: action.character, text: action.text, at: action.at }]).slice();
    this.bubbleDone = done || null;
    this.busy = true;
    this.currentInteraction = null;
    this.actionHint.setVisible(false);
    this.playNextBubble();
  }

  /** Следующая реплика очереди, либо конец показа и возврат управления. */
  playNextBubble() {
    const line = this.bubbleQueue.shift();
    if (!line) {
      this.bubblePanel.setVisible(false);
      this.bubbleText.setVisible(false);
      this.busy = false;
      // Реплика внутри сценария не возвращает управление игроку, а пускает
      // сценарий дальше: занятость снимет он сам, когда кончится.
      const done = this.bubbleDone;
      this.bubbleDone = null;
      if (done) done();
      return;
    }
    if (!this.locked && line.character && this.names && this.names.includes(line.character)
      && !(this.actors || []).some((a) => a.cfg.character === line.character)
      && line.character !== this.character()) {
      this.switchCharacter(this.names.indexOf(line.character), { silent: true });
    }
    this.renderBubble(line.character, line.text || '', line.at);
    const hold = Math.max(BUBBLE_MIN_HOLD, (line.text || '').length * BUBBLE_MS_PER_CHAR);
    this.bubbleTimer = this.time.delayedCall(hold, () => this.playNextBubble());
  }

  /** Клавиша взаимодействия — реплика короткая, ждать таймер игрок не обязан. */
  advanceBubble() {
    if (this.bubbleTimer) { this.bubbleTimer.remove(false); this.bubbleTimer = null; }
    this.playNextBubble();
  }

  /**
   * Панель со срезанными углами и хвостиком вниз, тем же приёмом и палитрой,
   * что DIALOG. Ширина — по тексту с переносом по словам (см. `BUBBLE.maxWidth`
   * в стиле `bubbleText`), а не фиксированная. Панель прижимается к краям
   * экрана, если персонаж стоит у самого края карты; хвостик при этом
   * остаётся над настоящей головой, а не едет вместе с панелью.
   */
  renderBubble(character, text, at) {
    // Персонажа на карте нет (предупреждение уже выдано в bubbleAnchor) —
    // указывать не на кого, хвостик в этом случае не рисуется.
    //
    // Говорить может и тот, кого в манифесте нет вовсе: Аркадий сидит на карте
    // отдельным слоем, а не персонажем. Тогда реплика называет точку сама.
    this.bubbleText.setText(text);
    const anchor = at ? { x: at.x, y: at.y, tail: true } : this.bubbleAnchor(character);
    paintBubble(this.bubblePanel, this.bubbleText, anchor);

    this.bubblePanel.setVisible(true);
    this.bubbleText.setVisible(true);
  }

  /**
   * Точка над головой: персонаж из состава — если это тот, кем сейчас играем
   * (другие члены состава своего спрайта на карте до задачи 08 не имеют) —
   * над игроком; актёр сцены — над ним. Никого не нашли — предупреждение в
   * консоль и место по центру верха экрана, но сцена не падает.
   */
  bubbleAnchor(character) {
    if (!character) return { x: WIDTH / 2, y: BUBBLE.margin, tail: false };
    if (character === 'player' || character === this.character()) {
      const b = this.player.getBounds();
      return { x: b.centerX, y: b.top, tail: true };
    }
    const actor = this.actors.find((a) => a.cfg.character === character);
    if (actor) {
      const b = actor.sprite.getBounds();
      return { x: b.centerX, y: b.top, tail: true };
    }
    if (this.names && this.names.includes(character)) {
      const b = this.player.getBounds();
      return { x: b.centerX, y: b.top, tail: true };
    }
    console.warn(`[bubble] персонажа «${character}» нет на карте`);
    return { x: WIDTH / 2, y: BUBBLE.margin, tail: false };
  }

  /**
   * Интро играбельной сцены задачи 06: чёрный титр, полосы сверху и снизу,
   * вход персонажа с края экрана. Ставится последним в `create`, когда
   * `this.feet` уже стоит в настоящей точке появления и выходы/триггеры
   * взведены по ней — интро потом лишь сдвигает персонажа для вида, саму
   * точку не портит.
   */
  setupIntro(cfg) {
    const key = `${this.config.id}/intro`;
    if (cfg.once && this.ctx.state.done[key]) { this.fireEnterTriggers(); return; }
    if (cfg.once) this.ctx.state.done[key] = true;

    this.introActive = true;
    this.busy = true;
    this.introElapsed = 0;
    this.introHoldTimer = 0;
    this.introHold = cfg.hold || 0;
    this.introBars = [];

    // Полосы и титр лежат поверх всего: порядок отрисовки на карте считается
    // по координате ноги, и без своей глубины титр закрывает первый же
    // предмет, оказавшийся ниже по экрану.
    this.introLetterbox = cfg.letterbox || 0;
    if (cfg.letterbox) {
      this.introBars.push(
        this.add.rectangle(0, 0, WIDTH, cfg.letterbox, 0x000000).setOrigin(0, 0).setDepth(96000),
        this.add.rectangle(0, HEIGHT - cfg.letterbox, WIDTH, cfg.letterbox, 0x000000)
          .setOrigin(0, 0).setDepth(96000)
      );
    }

    if (cfg.title) {
      this.introTitleHold = cfg.title.hold || 0;
      this.introTitleFade = cfg.title.fade || 0;
      this.introTitleBg = this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x000000)
        .setOrigin(0, 0).setDepth(96001);
      this.introTitleText = this.add.text(WIDTH / 2, HEIGHT / 2, cfg.title.text || '', {
        fontFamily: 'monospace', fontSize: '30px', color: '#ffffff'
      }).setOrigin(0.5).setDepth(96002);
    }

    // Вход в кадр. Коллизии на время входа не проверяются: персонаж выходит
    // оттуда, куда ходить нельзя — из-за края экрана или из дверного проёма.
    //
    // «from» и «to» бывают двух видов. Строка «left»/«right» — вход с края
    // экрана по горизонтали, «to» тогда одна координата x. Точка {x, y} —
    // вход откуда угодно куда угодно: так Репкайн выходит из раздевалки в
    // глубину зала, а не идёт сбоку. Направление взгляда считается по вектору.
    if (cfg.walkIn) {
      const point = (value) => value && typeof value === 'object';

      const to = point(cfg.walkIn.to)
        ? { x: cfg.walkIn.to.x, y: cfg.walkIn.to.y }
        : { x: cfg.walkIn.to != null ? cfg.walkIn.to : this.feet.x, y: this.feet.y };
      const from = point(cfg.walkIn.from)
        ? { x: cfg.walkIn.from.x, y: cfg.walkIn.from.y }
        : { x: cfg.walkIn.from === 'right' ? WIDTH + 80 : -80, y: to.y };

      this.introWalk = { to, speed: cfg.walkIn.speed || SPEED, done: false };
      this.feet.set(from.x, from.y);
      this.faceAlong(to.x - from.x, to.y - from.y);
      this.applyPose(true);
    }

    // Наезд камеры. Кадр начинается ближе и на том месте, откуда выходит
    // персонаж, и разъезжается до обычного вида: зал открывается вместе с тем,
    // как герой из него выходит. Числа — в сцене, потому что «откуда» у каждой
    // локации своё.
    if (cfg.camera) {
      const cam = this.cameras.main;
      cam.setZoom(cfg.camera.zoom || 1);
      if (cfg.camera.from) cam.centerOn(cfg.camera.from.x, cfg.camera.from.y);

      const ride = { zoom: cam.zoom, x: cam.midPoint.x, y: cam.midPoint.y };
      this.introCamera = this.tweens.add({
        targets: ride, zoom: 1, x: WIDTH / 2, y: HEIGHT / 2,
        duration: cfg.camera.duration || 3000, ease: 'Sine.easeInOut',
        onUpdate: () => { cam.setZoom(ride.zoom); cam.centerOn(ride.x, ride.y); }
      });
    }

    this.player.setPosition(this.feet.x, this.feet.y);
    this.resizeShadow();
    this.shadow.setPosition(this.feet.x, this.feet.y - 3);

    // Пропуск — на каждый заход своя подписка: интро либо не повторяется
    // («once»), либо сцена и слушатель пересоздаются заново при возврате.
    this.input.keyboard.once('keydown-SPACE', () => this.skipIntro());
  }

  /**
   * Титр и чёрные полосы должны лежать на экране, а не на карте. Пока камера
   * стоит, разницы нет, но на наезде мировые координаты уезжают вместе с
   * залом, и полосы с титром съезжают за ним. Пересчитываем их по текущему
   * кадру камеры: при зуме 1 получаются ровно исходные числа.
   */
  layoutIntroOverlay() {
    const cam = this.cameras.main;
    const w = WIDTH / cam.zoom;
    const h = HEIGHT / cam.zoom;
    const x = cam.midPoint.x - w / 2;
    const y = cam.midPoint.y - h / 2;

    if (this.introTitleBg) this.introTitleBg.setPosition(x, y).setSize(w, h);
    if (this.introTitleText) {
      this.introTitleText.setPosition(cam.midPoint.x, cam.midPoint.y).setScale(1 / cam.zoom);
    }
    if (!this.introBars.length) return;

    const bar = this.introLetterbox / cam.zoom;
    this.introBars[0].setPosition(x, y).setSize(w, bar);
    this.introBars[1].setPosition(x, y + h - bar).setSize(w, bar);
  }

  /** Титр гаснет, персонаж идёт к цели — оба по общим часам `introElapsed`. */
  updateIntro(delta) {
    this.introElapsed += delta;
    this.layoutIntroOverlay();

    if (this.introTitleText) {
      const t = this.introElapsed;
      if (t >= this.introTitleHold + this.introTitleFade) {
        this.introTitleBg.destroy();
        this.introTitleText.destroy();
        this.introTitleBg = null;
        this.introTitleText = null;
      } else if (t >= this.introTitleHold) {
        const alpha = 1 - (t - this.introTitleHold) / this.introTitleFade;
        this.introTitleBg.setAlpha(alpha);
        this.introTitleText.setAlpha(alpha);
      }
    }

    if (this.introWalk && !this.introWalk.done) {
      const w = this.introWalk;
      const dx = w.to.x - this.feet.x;
      const dy = w.to.y - this.feet.y;
      const left = Math.hypot(dx, dy);
      const step = (w.speed * delta) / 1000;

      if (left <= step) {
        this.feet.set(w.to.x, w.to.y);
        w.done = true;
        this.player.anims.stop();
        this.player.setTexture(this.idleTexture(this.facing));
      } else {
        this.feet.x += (dx / left) * step;
        this.feet.y += (dy / left) * step;
      }
      this.player.setPosition(this.feet.x, this.feet.y);
      this.shadow.setPosition(this.feet.x, this.feet.y - 3);
      // Порядок отрисовки считается и на входе: выходя из проёма, персонаж
      // проходит мимо шкафа и колонны, и без этого он ехал бы поверх них.
      this.applyDepth();
    }

    if (!this.introWalk || this.introWalk.done) {
      this.introHoldTimer += delta;
      if (this.introHoldTimer >= this.introHold) this.finishIntro();
    }
  }

  /** Пробел: досматривать вступление на каждом заходе игрок не должен. */
  skipIntro() {
    if (!this.introActive) return;
    if (this.introTitleBg) { this.introTitleBg.destroy(); this.introTitleBg = null; }
    if (this.introTitleText) { this.introTitleText.destroy(); this.introTitleText = null; }
    if (this.introWalk) {
      this.feet.set(this.introWalk.to.x, this.introWalk.to.y);
      this.introWalk.done = true;
      this.player.anims.stop();
      this.player.setPosition(this.feet.x, this.feet.y);
      this.player.setTexture(this.idleTexture(this.facing));
      this.shadow.setPosition(this.feet.x, this.feet.y - 3);
      this.applyDepth();
    }
    this.finishIntro();
  }

  finishIntro() {
    if (!this.introActive) return;
    this.introActive = false;
    this.busy = false;
    // Обычно титр угасает сам задолго до конца входа, но если в другой сцене
    // числа сложатся иначе, он не должен пережить интро полупрозрачным пятном.
    if (this.introTitleBg) { this.introTitleBg.destroy(); this.introTitleBg = null; }
    if (this.introTitleText) { this.introTitleText.destroy(); this.introTitleText = null; }
    this.introBars.forEach((bar) => bar.destroy());
    this.introBars = [];

    // Камеру возвращаем на место сами: пропуск по пробелу обрывает наезд
    // на полпути, и без этого игрок остался бы играть в приближенном кадре.
    if (this.introCamera) {
      this.introCamera.stop();
      this.introCamera = null;
      this.cameras.main.setZoom(1).centerOn(WIDTH / 2, HEIGHT / 2);
    }
    this.fireEnterTriggers();
  }

  update(time, delta) {
    if (this.introActive) { this.updateIntro(delta); return; }

    // Сценарная ходьба идёт и во время «занятости»: она этой занятостью и
    // вызвана — Кабж спускается с горы, пока управление у сцены.
    this.updateSwarms(time);
    if (this.fogLayers && this.fogLayers.length) {
      const dt = delta / 1000;
      this.fogLayers.forEach((l) => { if (l.sprite && l.sprite.active) l.sprite.tilePositionX += l.speed * dt; });
    }
    if (this.partyBar && time > (this.partyCdTick || 0)) {
      this.partyCdTick = time + 150;
      this.updatePartyAbilityText();
    }
    this.updateScriptedWalk(delta);
    if (this.busy) return;

    const k = this.keys;
    let dx = 0;
    let dy = 0;

    if (k.left.isDown || k.leftArrow.isDown) dx -= 1;
    if (k.right.isDown || k.rightArrow.isDown) dx += 1;
    if (k.up.isDown || k.upArrow.isDown) dy -= 1;
    if (k.down.isDown || k.downArrow.isDown) dy += 1;

    const moving = dx !== 0 || dy !== 0;

    // Персонаж занимает себя сам, когда игрока давно не слышно. Любое движение
    // возвращает управление немедленно — досматривать анимацию не приходится.
    if (moving) {
      this.idleTime = 0;
      this.stopAction();
    } else {
      this.idleTime += delta;
      if (!this.action && !this.driving && this.idleTime >= IDLE_ACTION_DELAY) this.startAction();
    }

    // Пока играет действие, спрайт живёт по своим координатам: ставить его
    // ногами в точку и переключать позу ходьбы нельзя, это сорвало бы кадр.
    if (this.action) {
      this.shadow.setPosition(this.feet.x, this.feet.y - 3);
      this.applyDepth();
      return;
    }

    if (moving) {
      // По диагонали иначе выходит быстрее, чем по прямой.
      const len = Math.hypot(dx, dy);
      const baseSpeed = this.driving ? CAR_SPEED : SPEED * (this.time.now < (this.boostUntil || 0) ? 1.35 : 1);
      const step = (baseSpeed * delta) / 1000;
      const stepX = (dx / len) * step;
      const stepY = (dy / len) * step;

      // Оси проверяются раздельно, чтобы персонаж скользил вдоль стены,
      // а не залипал в ней при движении по диагонали.
      if (this.isWalkable(this.feet.x + stepX, this.feet.y)) this.feet.x += stepX;
      if (this.isWalkable(this.feet.x, this.feet.y + stepY)) this.feet.y += stepY;

      const wasFacing = this.facing;
      this.faceAlong(dx, dy);
      // Ширина машины меняется с поворотом, поэтому тень пересчитывается на месте.
      if (this.driving && this.facing !== wasFacing) this.resizeShadow();

      this.walkTime += delta;
    } else {
      this.walkTime = 0;
    }

    this.applyPose(moving);
    if (!moving && !this.driving) {
      const breath = 1 + Math.sin(time * 0.0024) * 0.015;
      this.player.setScale(this.playerScale, this.playerScale * breath);
    } else {
      this.player.setScale(this.playerScale);
    }

    // Подпрыгивание — только видимое смещение спрайта: сама позиция и тень
    // остаются на земле, иначе персонаж уезжал бы вверх при ходьбе.
    // Нужно лишь как заглушка: у направлений с кадрами шаг рисуется самой анимацией.
    const fakeBob = moving && !this.driving && !this.hasWalk[this.character()][this.facing]
      ? Math.abs(Math.sin(this.walkTime * BOB_SPEED)) * BOB_AMPLITUDE
      : 0;

    this.shadow.setPosition(this.feet.x, this.feet.y - 3);
    this.player.setPosition(this.feet.x, this.feet.y - fakeBob);
    this.applyDepth();

    this.checkExits();
    if (this.exiting) return;
    this.checkZoneTriggers();
    this.checkStateTriggers();
    this.updateChase(delta);
    this.checkInteraction();
  }

  /**
   * Куда повернуть персонажа, чтобы он шёл в эту сторону. По диагонали
   * побеждает ось, по которой движение сильнее; при равенстве — вертикаль,
   * так спина и лицо читаются увереннее. Кадры профиля нарисованы смотрящими
   * вправо, влево идём отражением; для вида спереди и со спины отражение
   * обязательно снимать, иначе зеркалятся сигарета и шарф.
   */
  faceAlong(dx, dy) {
    this.facing = Math.abs(dy) >= Math.abs(dx) ? (dy < 0 ? 'up' : 'down') : 'side';
    this.player.setFlipX(this.facing === 'side' && dx < 0);
  }

  applyPose(moving) {
    const name = this.character();
    // За рулём цикл ходьбы не проигрывается: у машины на направление один кадр.
    if (!this.driving && moving && this.hasWalk[name][this.facing]) {
      this.player.anims.play(`${name}_walk_${this.facing}`, true);
      return;
    }
    this.player.anims.stop();
    this.player.setTexture(this.idleTexture(this.facing));
  }

  drawDebug() {
    this.debug.lineStyle(2, 0x00ff88, 0.9);
    this.debug.fillStyle(0x00ff88, 0.12);

    this.zones.forEach((zone) => {
      if (zone.type === 'rect') {
        this.debug.fillRect(zone.x, zone.y, zone.w, zone.h);
        this.debug.strokeRect(zone.x, zone.y, zone.w, zone.h);
      } else {
        const pts = zone.points.map(([x, y]) => new Phaser.Geom.Point(x, y));
        this.debug.fillPoints(pts, true);
        this.debug.strokePoints(pts, true);
      }
    });

    // Зоны выходов — отдельным цветом и подписью: без этого разметку
    // семи локаций лабиринта не снять.
    this.debugLabels = [];
    this.debug.lineStyle(2, 0xffcc00, 0.9);
    this.debug.fillStyle(0xffcc00, 0.12);
    (this.config.exits || []).forEach((exit) =>
      exit.zone && this.drawZoneLabel(exit.zone, exit.name || exit.to || '', '#ffcc00'));

    // Зоны взаимодействий и триггеров — третьим цветом: зелёный и жёлтый
    // уже заняты проходимыми зонами и выходами.
    this.debug.lineStyle(2, 0x33aaff, 0.9);
    this.debug.fillStyle(0x33aaff, 0.12);
    [...(this.config.interactions || []), ...(this.config.triggers || [])].forEach((cfg) =>
      cfg.zone && this.drawZoneLabel(cfg.zone, cfg.name || '', '#33aaff'));

    // Предметы своей зоны в scene.json не описывают — круг радиуса рисуется
    // тем же цветом, что и взаимодействия, которым он и служит.
    (this.config.items || []).forEach((cfg) => {
      const r = cfg.radius || ITEM_RADIUS;
      this.debug.fillCircle(cfg.x, cfg.y, r);
      this.debug.strokeCircle(cfg.x, cfg.y, r);
      const label = this.add.text(cfg.x, cfg.y, cfg.name || cfg.id || '', {
        fontFamily: 'monospace', fontSize: '12px', color: '#33aaff'
      }).setOrigin(0.5).setShadow(2, 2, '#000000', 0, true, true).setVisible(this.debug.visible);
      this.debugLabels.push(label);
    });
  }

  /** Прямоугольник или многоугольник зоны плюс подпись по центру — общий код для F1. */
  drawZoneLabel(zone, text, color) {
    let cx;
    let cy;
    if (zone.type === 'rect') {
      this.debug.fillRect(zone.x, zone.y, zone.w, zone.h);
      this.debug.strokeRect(zone.x, zone.y, zone.w, zone.h);
      cx = zone.x + zone.w / 2;
      cy = zone.y + zone.h / 2;
    } else {
      const pts = zone.points.map(([x, y]) => new Phaser.Geom.Point(x, y));
      this.debug.fillPoints(pts, true);
      this.debug.strokePoints(pts, true);
      cx = zone.points.reduce((s, p) => s + p[0], 0) / zone.points.length;
      cy = zone.points.reduce((s, p) => s + p[1], 0) / zone.points.length;
    }
    const label = this.add.text(cx, cy, text, {
      fontFamily: 'monospace', fontSize: '12px', color
    }).setOrigin(0.5).setShadow(2, 2, '#000000', 0, true, true).setVisible(this.debug.visible);
    this.debugLabels.push(label);
  }
}

// ------------------------------------------------------------ стелс-сцена

// Сколько игрок должен простоять за колонной, чтобы охранница взялась его
// искать. Мгновенное срабатывание читалось бы как случайность: игрок прошёл
// мимо колонны, а фаза сменилась.
const COVER_DELAY = 500;

// Как быстро глаз доводится до нужного угла. Взгляд не прыгает: и когда она
// возвращается к своему кругу, и когда оборачивается на грохот, поворот должен
// быть виден — иначе игрок не понимает, почему луч вдруг оказался на нём.
const GAZE_TURN = 7;

// Насколько короче луч, пока она говорит по телефону. Не ноль: смотреть в стол
// она всё равно смотрит, и подойти к ней вплотную нельзя.
const CALL_REACH = 0.3;

/** Точка внутри прямоугольника; margin расширяет его во все стороны. */
function inRect(rect, x, y, margin = 0) {
  return Boolean(rect)
    && x >= rect.x - margin && x <= rect.x + rect.w + margin
    && y >= rect.y - margin && y <= rect.y + rect.h + margin;
}

/**
 * Играбельная сцена, по которой шарят взглядом. Всё, что умеет обычная
 * `playable`, работает здесь как прежде: карта, ходьба, коллизии, реквизит.
 * Сверху — то, чего в движке не было:
 *
 *   — охранница с косыми глазами. Луч у каждого глаза свой, ходит по своему
 *     сектору и со своим периодом, поэтому просвет между лучами всё время
 *     едет: заученный однажды проход второй раз не сработает;
 *   — укрытия. Пока игрок в укрытии, взгляд его не берёт, а колонна или лавка
 *     рисуется поверх него — видно, что он спрятался, без всякой надписи;
 *   — запретная зона у выхода. До окрика в неё не пускает, попытка войти этот
 *     окрик и вызывает;
 *   — две фазы. Сначала предупреждение, потом охота. Вторая включается, когда
 *     игрок впервые встал за колонну: до этого охранница просто сидит.
 *
 * Провал возвращает в начало этой сцены, а не уровня: деньги, собранные в
 * раздевалке, остаются при игроке — так просил концепт уровня.
 */
class Stealth extends Field {
  init(data) {
    super.init(data);
    this.caught = false;
    this.escaped = false;
    this.elapsed = 0;
    this.coverTime = 0;
    this.crawling = false;

    // Телефон, грохот и машна живут в одних секундах со взглядом: всё, что
    // отвлекает охранницу, отмеряется от `elapsed`.
    this.calling = false;
    this.callLeft = 0;
    this.noiseZone = null;
    this.noiseUntil = 0;
    this.revealUntil = 0;
  }

  preload() {
    super.preload();
    const p = this.prefix();
    if (this.config.guard && !this.textures.exists(`${p}_guard`)) {
      this.load.image(`${p}_guard`, this.config.guard.image);
    }
    if (this.config.failImage && !this.textures.exists(`${p}_fail`)) {
      this.load.image(`${p}_fail`, this.config.failImage);
    }
  }

  create() {
    super.create();

    // Фаза 1 — охранница ещё не окликала, к выходу не пускает.
    // Фаза 2 — взгляд шарит по залу, выход открыт.
    // Попавшись, игрок возвращается сразу во вторую: окрик он уже слышал, и
    // заставлять его каждый раз заново тыкаться в запретную зону и вставать за
    // колонну значило бы наказывать не за то, на чём он погорел.
    this.warned = Boolean(this.ctx.state.flags[this.warnFlag()]);
    this.phase = this.config.startPhase || (this.warned ? 2 : 1);

    this.createGuard();

    // Лучи лежат на полу, поэтому рисуются сразу над картой и под всем, что на
    // полу стоит: колонна свет перекрывает, как и положено. ADD вместо обычной
    // заливки — иначе на тёплом полу это цветной треугольник, а не свет.
    this.beams = this.add.graphics().setDepth(-900).setBlendMode(Phaser.BlendModes.ADD);

    // Луч выходит из глаза, а глаз у неё выше линии пола: без обрезки верхняя
    // часть конуса ложится на стену за её спиной и читается как подсветка
    // стены, а не как взгляд, скользящий по полу. Обрезаем по той же линии,
    // на которой пол начинается.
    const floorTop = (this.config.gaze || {}).floorTop;
    if (floorTop) {
      const shape = this.make.graphics({ x: 0, y: 0 }, false);
      shape.fillRect(0, floorTop, WIDTH, HEIGHT - floorTop);
      this.beams.setMask(shape.createGeometryMask());
    }
    this.pupils = this.add.graphics().setDepth(this.config.guard.y + 1);
    // Подсветка укрытий от машны рисуется поверх всего: сами укрытия прячутся
    // за колонной и под лавкой, и на полу метку закрыл бы тот самый предмет,
    // на который она показывает.
    this.reveal = this.add.graphics().setDepth(91000);

    this.charges = (this.config.ability || {}).charges;   // null или пропуск — без счёта
    this.callLeft = (this.config.phone || {}).first || (this.config.phone || {}).every || 0;

    this.bubble = null;
    this.notice = null;

    // Метка укрытия висит над головой: без неё игрок не понимает, засчиталось
    // ли ему «за колонной», пока луч не проехал мимо.
    this.cover = this.add.text(0, 0, 'УКРЫТИЕ', {
      fontFamily: 'monospace', fontSize: '13px', color: '#9adf9a'
    }).setOrigin(0.5, 1).setDepth(93000).setVisible(false)
      .setShadow(2, 2, '#000000', 0, true, true);

    // Деньги из раздевалки видно и здесь, если сцена не скрывает кошелёк.
    if (this.config.showMoney !== false) {
      this.money = this.add.text(WIDTH - 16, 32, `${this.ctx.state.money} ₽`, {
        fontFamily: 'monospace', fontSize: '18px', color: '#ffe9a8'
      }).setOrigin(1, 0).setDepth(93000).setShadow(2, 2, '#000000', 0, true, true);
    }

    if (this.phase === 2) this.beams.setAlpha(1);
    else this.beams.setAlpha(0);
  }

  warnFlag() {
    return (this.config.guard || {}).flag || 'guard_warned';
  }

  /**
   * Охранница и её глаза. Глаза заданы точками на самой картинке — их можно
   * измерить один раз по генерации и не пересчитывать, когда охранницу
   * подвинут по залу или сменят ей рост.
   */
  createGuard() {
    const cfg = this.config.guard;
    const key = `${this.prefix()}_guard`;
    const source = this.textures.get(key).source[0];
    const height = cfg.height || source.height;
    const scale = height / source.height;
    const width = Math.round(source.width * scale);

    // Тень и подкраска у охранницы те же, что у реквизита: она такой же
    // предмет на этом полу, и выпадать из общего света ей нельзя. Но силуэт
    // ей не годится: на полу стоит стол, за которым она сидит, и тень должна
    // быть от стола — сама она до пола не достаёт. Размер пятна задаёт сцена.
    this.castShadowFor(key, { x: cfg.x, y: cfg.y, shadow: cfg.shadow }, width, height);

    this.guard = this.add.image(cfg.x, cfg.y, key).setOrigin(0.5, 1)
      .setDisplaySize(width, height).setDepth(cfg.y);
    const tint = (this.config.atmosphere || {}).propTint;
    if (tint) this.guard.setTint(Number(tint));

    const eyes = cfg.eyes || {};
    this.eyes = ['left', 'right'].map((side) => {
      const point = eyes[side];
      const sweep = (this.config.gaze || {})[side] || { from: 90, to: 90, period: 6 };
      return {
        // Луч выходит из белка и по нему же считается попадание: игрок должен
        // видеть ровно то, что его ловит.
        x: cfg.x - width / 2 + point[0] * scale,
        y: cfg.y - height + point[1] * scale,
        ball: (eyes.radius || 20) * scale,
        pupil: (eyes.pupil || 10) * scale,
        from: sweep.from,
        to: sweep.to,
        period: sweep.period,
        phase: sweep.phase || 0,
        angle: sweep.from
      };
    });
  }

  // ------------------------------------------------------------- взгляд

  /**
   * Куда смотрит каждый глаз в эту секунду.
   *
   * Свой круг у глаза плавный, с задержкой на краях: ровная пила читается как
   * работающий механизм, а живой взгляд у края сектора приостанавливается и
   * идёт обратно. Поверх круга есть две причины посмотреть не туда: грохот и
   * телефон. К любой цели глаз доводится, а не прыгает, — иначе игрок не
   * понимает, почему луч вдруг оказался на нём.
   */
  aimEyes(dt) {
    const noisy = this.noiseUntil > this.elapsed && this.noisePoint;

    this.eyes.forEach((eye) => {
      let target;
      if (noisy) {
        target = Phaser.Math.RadToDeg(
          Math.atan2(this.noisePoint.y - eye.y, this.noisePoint.x - eye.x));
      } else if (this.calling || this.introActive) {
        // Вниз, в стол: она слушает трубку, а не зал. На вступлении — то же
        // самое: она сидит над журналом и герой ей пока не интересен.
        target = 90;
      } else {
        const wave = (this.elapsed / eye.period) * Math.PI * 2 + eye.phase;
        target = eye.from + (eye.to - eye.from) * (0.5 - 0.5 * Math.cos(wave));
      }
      eye.angle = Phaser.Math.Linear(eye.angle, target, 1 - Math.exp(-GAZE_TURN * dt));
    });
  }

  /**
   * Насколько далеко достаёт луч сейчас. Пока она говорит по телефону, взгляд
   * падает в стол: луч укорачивается, и это единственное окно, в которое зал
   * переходится напрямую. Считается одним числом и для рисунка, и для поимки —
   * ловить должно ровно то, что игрок видит.
   */
  beamReach() {
    return this.config.gaze.length * (this.calling ? CALL_REACH : 1);
  }

  /**
   * Зрачки. Ходят по белку вслед за лучом — по замыслу автора уровня именно
   * глаза задают направление, а не наоборот. По вертикали ход вдвое короче:
   * охранница смотрит на пол сверху, и в этой проекции глаз почти не ездит
   * вверх-вниз.
   */
  drawPupils() {
    this.pupils.clear();
    this.eyes.forEach((eye) => {
      const angle = Phaser.Math.DegToRad(eye.angle);
      const reach = eye.ball - eye.pupil;
      this.pupils.fillStyle(0x14161c, 1);
      this.pupils.fillCircle(eye.x + Math.cos(angle) * reach,
                             eye.y + Math.sin(angle) * reach * 0.5, eye.pupil);
    });
  }

  /**
   * Лучи. Три вложенных конуса на глаз вместо одного: у луча появляется мягкий
   * край и светлая сердцевина. Плоская заливка одной прозрачности читается как
   * приклеенный треугольник, а не как свет.
   */
  drawBeams() {
    const gaze = this.config.gaze || {};
    const color = Number(gaze.color || 0xfff0c8);
    const alpha = gaze.alpha || 0.055;

    this.beams.clear();
    if (this.phase < 2) return;

    const reach = this.beamReach();
    this.eyes.forEach((eye) => {
      this.cone(eye, gaze.spread, reach, color, alpha);
      this.cone(eye, gaze.spread * 0.6, reach * 0.97, color, alpha);
      this.cone(eye, gaze.spread * 0.22, reach * 0.93, color, alpha);
    });
  }

  cone(eye, spread, length, color, alpha) {
    const points = [new Phaser.Geom.Point(eye.x, eye.y)];
    const steps = 12;
    for (let i = 0; i <= steps; i++) {
      const angle = Phaser.Math.DegToRad(eye.angle - spread + (2 * spread * i) / steps);
      points.push(new Phaser.Geom.Point(eye.x + Math.cos(angle) * length,
                                        eye.y + Math.sin(angle) * length));
    }
    this.beams.fillStyle(color, alpha);
    this.beams.fillPoints(points, true);
  }

  /** Точка в луче? Считается по внешнему краю конуса — по тому, что видно. */
  inBeam(eye, x, y) {
    const gaze = this.config.gaze;
    const dx = x - eye.x;
    const dy = y - eye.y;
    if (Math.hypot(dx, dy) > this.beamReach()) return false;

    const off = Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - Phaser.Math.DegToRad(eye.angle));
    return Math.abs(off) <= Phaser.Math.DegToRad(gaze.spread);
  }

  // ------------------------------------------------------------ укрытия

  /** Укрытие, в котором стоит игрок, или null. */
  coverAt(x, y) {
    return (this.config.hide || []).find((zone) => inRect(zone, x, y)) || null;
  }

  /**
   * Под лавку и за маты не встают, а залезают: там низко. Отдельной позы у
   * персонажа нет, поэтому спрайт кладётся набок — приём старый и в виде
   * сверху читается сразу, а рисовать ради него отдельное движение ригом
   * пришлось бы на каждого, кто сюда зайдёт.
   */
  setCrawling(on) {
    if (this.crawling === on) return;
    this.crawling = on;
    this.player.setAngle(on ? -90 : 0);
    // Тень-силуэт лежащего пришлось бы класть отдельно, а он и так под лавкой:
    // проще убрать, чем показывать стоящую тень под лежащим человеком.
    if (this.playerCast) this.playerCast.setVisible(!on);
  }

  // ------------------------------------------------- что отвлекает охранницу

  /**
   * Телефон на посту. Звонит сам, по расписанию: пока она говорит, взгляд
   * падает в стол. Это единственное окно, в которое зал переходится напрямую,
   * и оно задаёт сцене ритм — иначе игрок просто ждёт удачного расхождения
   * лучей, а ждать нечего.
   */
  tickPhone(dt) {
    const phone = this.config.phone;
    if (!phone || this.phase < 2) return;

    this.callLeft -= dt;
    if (this.callLeft > 0) return;

    if (this.calling) {
      this.calling = false;
      this.callLeft = phone.every;
      return;
    }
    this.calling = true;
    this.callLeft = phone.duration;
    this.say(phone.line || 'Алло? Да, слушаю…', phone.duration * 1000);
  }

  /**
   * Грохот: ведро уборщицы, стопка вёдер — всё, во что можно влететь. Оба луча
   * разворачиваются на шум, и место, которое только что было безопасным,
   * перестаёт им быть. Срабатывает на входе в зону, а не пока игрок в ней
   * стоит: греметь одним ведром без остановки нельзя.
   */
  checkNoise() {
    if (this.phase < 2) return;
    const zone = (this.config.noise || []).find((z) => inRect(z, this.feet.x, this.feet.y));

    if (!zone) {
      this.noiseZone = null;
      return;
    }
    if (this.noiseZone === zone) return;

    this.noiseZone = zone;
    this.noisePoint = { x: zone.x + zone.w / 2, y: zone.y + zone.h / 2 };
    this.noiseUntil = this.elapsed + (zone.hold || 2.5);
    this.say(zone.line || 'Кто там гремит?!', 1800);
  }

  /**
   * Машна на E. В разговоре она подсказывает верный ход, здесь — то же самое:
   * на несколько секунд подсвечивает укрытия. Ничего не замедляет и никого не
   * отвлекает: это подсказка, а не суперсила, иначе сцена проходится ею одной.
   */
  useAbility() {
    if (this.phase < 2 || this.caught || this.escaped) return;
    if (this.revealUntil > this.elapsed) return;
    if (this.charges !== null && this.charges !== undefined && this.charges <= 0) return;

    if (this.charges !== null && this.charges !== undefined) this.charges -= 1;
    this.revealUntil = this.elapsed + ((this.config.ability || {}).duration || 3);
  }

  /** На карте E — дымовая завеса у Кабжа, смарча у Гумуса, машна у Репкайна. */
  toggleDriving() {
    if (this.canSmokeScreen()) { this.triggerSmokeScreen(); return; }
    if (this.canSmarcha()) { this.triggerSmarcha(); return; }
    if (this.character() === 'repkine' || this.character() === 'repkine_k') {
      this.useAbility();
      return;
    }
    super.toggleDriving();
  }

  /** Отвлечь взгляд охранника/монстра в точку (x, y) — от шума или смарчи. */
  attractGuard(x, y, line, hold = 3.5) {
    if (this.phase < 2 || this.caught || this.escaped) return;
    this.noisePoint = { x, y };
    this.noiseUntil = this.elapsed + hold;
    this.say(line || 'Кто там?!', 2000);
  }

  /** Подсветка укрытий, пока действует машна. */
  drawReveal() {
    this.reveal.clear();
    if (this.revealUntil <= this.elapsed) return;

    // Гаснет к концу, а не пропадает разом: так видно, сколько осталось.
    const left = (this.revealUntil - this.elapsed);
    const alpha = Math.min(1, left) * 0.75;

    (this.config.hide || []).forEach((zone) => {
      this.reveal.lineStyle(2, 0x9adf9a, alpha);
      this.reveal.fillStyle(0x9adf9a, alpha * 0.18);
      this.reveal.fillRect(zone.x, zone.y, zone.w, zone.h);
      this.reveal.strokeRect(zone.x, zone.y, zone.w, zone.h);
    });
  }

  // Про машну в подсказке не написано намеренно — так же, как в раздевалке:
  // игрок должен догадаться до способности сам, а не прочитать про неё в
  // строке управления.

  /**
   * В запретную зону до окрика не пускаем. Отдельным списком, а не вырезом в
   * проходимых зонах: во второй фазе она открывается, и вырез пришлось бы
   * пересобирать на ходу.
   */
  isWalkable(x, y) {
    if (!super.isWalkable(x, y)) return false;
    return !(this.phase < 2 && inRect(this.config.forbidden, x, y));
  }

  // -------------------------------------------------------------- фазы

  /**
   * Окрик. Ловится не вход в зону — войти в неё нельзя, — а подход вплотную:
   * игрока остановило на границе, и это ровно тот момент, когда охранница
   * должна подать голос.
   */
  warn() {
    this.warned = true;
    this.ctx.state.flags[this.warnFlag()] = true;
    this.say(this.config.guard.line, 4200);
    this.notify(this.config.hint || 'Спрятаться за колонну', 5200);
  }

  /** Вторая фаза: охранница поднимает глаза и начинает шарить по залу. */
  startHunt() {
    this.phase = 2;
    this.hideBubble();
    this.say(this.config.guard.hunt || 'Ага! Знаю, что ты тут!', 2600);
    this.notify(this.config.huntHint || 'Не попадайся в луч', 4200);
    // Лучи проявляются, а не включаются щелчком: мгновенное появление читается
    // как сбой отрисовки.
    this.tweens.add({ targets: this.beams, alpha: { from: 0, to: 1 }, duration: 900 });
  }

  caughtByGuard() {
    this.caught = true;
    this.player.anims.stop();
    this.hideBubble();
    this.cover.setVisible(false);
    this.cameras.main.flash(240, 190, 40, 40);

    // Вспышка должна успеть прочитаться до чёрного экрана, иначе непонятно,
    // в какой момент его заметили.
    this.time.delayedCall(260, () => failScreen(this, {
      message: this.config.failMessage || 'Охранница тебя заметила',
      note: this.config.failNote || 'Из школы не вышел. Пробуем ещё раз.',
      hint: this.config.failHint || 'Пробел — от дверей раздевалки',
      image: this.config.failImage && `${this.prefix()}_fail`,
      imageHeight: this.config.failImageHeight,
      // Деньги и флаги остаются: чекпоинт после раздевалки, клянчить заново не
      // заставляем. Флаг окрика при этом переносит игрока сразу во вторую фазу.
      restart: () => this.scene.restart(this.data_)
    }));
  }

  escape() {
    this.escaped = true;
    this.cameras.main.fadeOut(450, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () =>
      startSceneAt(this, this.ctx, this.index + 1));
  }

  // -------------------------------------------------------------- реплики

  /**
   * Реплика охранницы. Своя, а не общая очередь `showBubble`: та отбирает
   * управление на время показа, а окрик и звонок телефона случаются посреди
   * игры и останавливать её не должны. Контур при этом общий — рисует его
   * `paintBubble`, тот же, что и у всех остальных реплик на карте.
   */
  say(text, ms) {
    this.hideBubble();

    const label = this.add.text(0, 0, text, {
      fontFamily: 'monospace', fontSize: '16px', color: '#14161c',
      wordWrap: { width: BUBBLE.maxWidth }
    });
    const panel = this.add.graphics();
    const head = this.guard.getBounds();
    paintBubble(panel, label, { x: head.centerX, y: head.top, tail: true });

    this.bubble = [panel, label];
    panel.setDepth(92000);
    label.setDepth(92001);

    this.bubbleTimer = this.time.delayedCall(ms, () => this.hideBubble());
  }

  hideBubble() {
    if (this.bubbleTimer) this.bubbleTimer.remove();
    if (!this.bubble) return;
    this.bubble.forEach((object) => object.destroy());
    this.bubble = null;
  }

  /** Подсказка внизу экрана: что делать дальше. Гаснет сама. */
  notify(text, ms) {
    if (this.notice) this.notice.destroy();
    // Убирает за собой сама подсказка, а не поле сцены: вторая подсказка
    // успевает появиться до того, как догорит первая, и по полю первая
    // погасила бы уже вторую.
    const label = this.add.text(WIDTH / 2, HEIGHT - 34, text, {
      fontFamily: 'monospace', fontSize: '17px', color: '#e6ebf5'
    }).setOrigin(0.5).setDepth(92000).setShadow(2, 2, '#000000', 0, true, true);
    this.notice = label;

    this.tweens.add({
      targets: label, alpha: { from: 0, to: 1 }, duration: 300,
      yoyo: true, hold: ms,
      onComplete: () => {
        if (this.notice === label) this.notice = null;
        label.destroy();
      }
    });
  }

  // --------------------------------------------------------------- кадр

  update(time, delta) {
    // После провала и на выходе управление отбирается: досматривать вспышку
    // и уходить в чёрный экран игрок должен без возможности ещё раз попасться.
    if (this.caught || this.escaped) return;
    super.update(time, delta);

    const dt = delta / 1000;
    this.elapsed += dt;
    if (!this.introActive) this.tickPhone(dt);
    this.aimEyes(dt);
    this.drawPupils();
    this.drawBeams();

    // Пока идёт вступление или разговор, зал живёт — глаза ходят, свет
    // играет, — но игрока не ловят и фазы не переключаются: он не управляет
    // и отвечать за то, куда его занесло, не может.
    if (this.introActive || this.busy) return;

    this.checkNoise();
    this.drawReveal();

    const cover = this.coverAt(this.feet.x, this.feet.y);
    const inSmoke = this.inSmoke(this.feet.x, this.feet.y);
    const hidden = Boolean(cover) || inSmoke;
    this.setCrawling(Boolean(cover && cover.crawl));
    // Спрайт повёрнут вокруг ступней, поэтому лежащее тело уезжает вбок от
    // своей точки. Возвращаем его обратно: игрок должен лежать серединой там,
    // где стоял, иначе укрытие приходится вымерять по невидимому краю.
    if (this.crawling) this.player.x += this.player.displayHeight / 2;
    this.cover.setVisible(hidden)
      .setPosition(this.feet.x, this.feet.y - this.player.displayHeight - 6);

    if (this.phase < 2) {
      if (!this.warned) {
        // Запас в 12 px — толщина «упёрся в невидимую стену»: игрока остановило
        // на границе зоны, внутрь он не попал, а окрик уже заслужил.
        if (inRect(this.config.forbidden, this.feet.x, this.feet.y, 12)) this.warn();
        return;
      }
      // Колонна включает охоту, лавка — нет: за лавкой прячутся уже от лучей.
      this.coverTime = cover && cover.activates ? this.coverTime + delta : 0;
      if (this.coverTime >= COVER_DELAY) this.startHunt();
      return;
    }

    if (!hidden && this.eyes.some((eye) => this.inBeam(eye, this.feet.x, this.feet.y))) {
      this.caughtByGuard();
      return;
    }
    if (this.config.exit && inRect(this.config.exit, this.feet.x, this.feet.y)) this.escape();
  }

  /** Отладка по F1: поверх проходимых зон — запретная, укрытия и выход. */
  drawDebug() {
    super.drawDebug();

    const outline = (rect, color) => {
      if (!rect) return;
      this.debug.lineStyle(2, color, 0.9);
      this.debug.fillStyle(color, 0.12);
      this.debug.fillRect(rect.x, rect.y, rect.w, rect.h);
      this.debug.strokeRect(rect.x, rect.y, rect.w, rect.h);
    };

    outline(this.config.forbidden, 0x4b6cff);
    outline(this.config.exit, 0x2ecc71);
    (this.config.hide || []).forEach((zone) => outline(zone, 0xffc83c));
    (this.config.noise || []).forEach((zone) => outline(zone, 0xff5a3c));
  }
}

/**
 * Улица до остановки: бег за челноком.
 *
 * Обычная играбельная карта плюс три вещи, которых нет больше нигде: идущие
 * своей дорогой прохожие, о которых спотыкаются; сам челнок, проезжающий по
 * дороге в глубине кадра; и взмах рукой, которым его останавливают.
 *
 * **Времени сцена не считает, и это решение, а не упрощение.** Единственная
 * валюта — счётчик спотыканий: два спотыкания, и на остановке челнок уже
 * отъезжает. Часов на экране нет, потому что таймер посреди зимней улицы
 * читается как аркадный уровень, а не как «бегу за автобусом»; сколько
 * осталось, игрок видит по самому челноку, который его обгоняет.
 *
 * **Взмах рукой снимает одно спотыкание.** Челнок останавливают рукой, и
 * водитель видит только того, кто вышел к самой кромке дороги, — а там тесно
 * от прохожих. Отсюда весь выбор сцены: отсидеться на широком тротуаре или
 * лезть к дороге за поблажкой. Обе половины правила — числа в `scene.json`.
 */
class Street extends Field {
  init(data) {
    super.init(data);
    // Сцена у Phaser переиспользуется, и всё, что живёт по ходу забега,
    // обнуляется здесь: спотыкание, доехавшее до следующей карты, оставило бы
    // игрока стоять на месте посреди чистого тротуара.
    this.walkers = [];
    this.bus = null;
    this.stunLeft = 0;
    this.bumpGrace = 0;
    this.hailedThisPass = false;
    this.missed = false;
  }

  preload() {
    super.preload();
    const p = this.prefix();

    // Цикл ходьбы прохожего — полоса кадров одной картинкой. Он нужен только
    // на этой улице, и заводить ради двух встречных запись в общем манифесте
    // персонажей незачем: там живут те, кем играют. Размер кадра приходится
    // называть в разметке — Phaser обязан знать его до загрузки файла.
    (this.config.walkers || []).forEach((cfg, i) => {
      const key = `${p}_walker_${i}`;
      if (this.textures.exists(key)) return;
      this.load.spritesheet(key, cfg.sheet, {
        frameWidth: (cfg.frame || {}).w, frameHeight: (cfg.frame || {}).h
      });
    });

    if (this.config.bus && !this.textures.exists(`${p}_bus`)) {
      this.load.image(`${p}_bus`, this.config.bus.image);
    }
    if (this.config.failImage && !this.textures.exists(`${p}_fail`)) {
      this.load.image(`${p}_fail`, this.config.failImage);
    }
  }

  create() {
    super.create();

    // Цель висит всю сцену, а не появляется по ходу, как у погони за горой:
    // игрок бежит за челноком с первого кадра и до конца уровня.
    if (this.config.goal) this.goalText.setText(this.config.goal).setVisible(true);

    this.createStreetWalkers();
    this.createBus();

    // Строка под целью: чего стоило спотыкание. Без неё правило «второго
    // челнок не подождёт» игрок узнаёт только на остановке, когда уже поздно.
    this.runHud = this.add.text(WIDTH / 2, 44, '', {
      fontFamily: 'monospace', fontSize: '15px', color: '#ffd0a0'
    }).setOrigin(0.5, 0).setShadow(2, 2, '#000000', 0, true, true).setDepth(92000);
    this.updateRunHud();

    // Реплика прохожего — своя пара объектов, а не общая очередь `showBubble`:
    // та отбирает управление на время показа, а здесь его и без неё нет, оно
    // вернётся по таймеру спотыкания. Контур при этом общий, `paintBubble`.
    this.sayPanel = this.add.graphics().setVisible(false).setDepth(93000);
    this.sayLabel = this.add.text(0, 0, '', {
      fontFamily: 'monospace', fontSize: '16px', color: '#14161c',
      wordWrap: { width: BUBBLE.maxWidth }
    }).setVisible(false).setDepth(93001);
    this.sayTimer = null;

    // Взмах рукой — своя F поверх общей: у `Field` она разбирает зоны
    // взаимодействия, а машут на бегу, у кромки дороги, где никакой зоны
    // взаимодействия нет. Порядок обработчиков значения не имеет, оба
    // проверяют своё условие и в чужом случае молчат.
    this.input.keyboard.on('keydown-F', () => this.tryHail());

    // Надпись в начале карты вместо вступления с наездом камеры. Игрок вышел с
    // площадки перед кафе и сразу бежит: отбирать у него управление ради титра
    // именно здесь нельзя — челнок уже идёт.
    if ((this.config.run || {}).announce) this.announce(this.config.run.announce);
  }

  /** Крупная надпись посреди экрана, которая гаснет сама и ничего не блокирует. */
  announce(text) {
    const label = this.add.text(WIDTH / 2, HEIGHT / 2 - 40, text, {
      fontFamily: 'monospace', fontSize: '34px', color: '#ffe9a8', align: 'center'
    }).setOrigin(0.5).setShadow(3, 3, '#000000', 0, true, true).setDepth(96000);
    this.tweens.add({
      targets: label, alpha: 0, delay: 1500, duration: 900,
      onComplete: () => label.destroy()
    });
  }

  // ------------------------------------------------------------- прохожие

  createStreetWalkers() {
    const p = this.prefix();
    const tint = (this.config.atmosphere || {}).propTint;

    this.walkers = (this.config.walkers || []).map((cfg, i) => {
      const key = `${p}_walker_${i}`;
      if (!this.textures.exists(key)) {
        console.warn(`[street] нет полосы кадров прохожего «${cfg.sheet}»`);
        return null;
      }
      const anim = `${key}_walk`;
      if (!this.anims.exists(anim)) {
        this.anims.create({
          key: anim, frames: this.anims.generateFrameNumbers(key, {}),
          frameRate: cfg.fps || 7, repeat: -1
        });
      }

      const path = (cfg.path || []).map((pt) => ({ x: pt.x, y: pt.y }));
      const start = path[0] || { x: 0, y: 0 };
      const sprite = this.add.sprite(start.x, start.y, key).setOrigin(0.5, 1);
      sprite.setScale((cfg.height || this.config.playerHeight || 96) / sprite.height);
      if (tint) sprite.setTint(Number(tint));
      sprite.anims.play(anim);

      // Тень такая же, как у игрока и реквизита: силуэт, отражённый вниз и
      // положенный по углу света. Круглое пятно рядом с правильными тенями
      // читается как «этот из другой игры».
      const light = this.config.light;
      const cast = light
        ? this.add.image(start.x, start.y, key).setOrigin(0.5, 0).setFlipY(true)
          .setTint(0x000000).setAlpha(light.alpha || 0.3)
          .setRotation(Phaser.Math.DegToRad(light.angle || 0))
        : null;

      return {
        cfg, sprite, cast, path,
        // Своё дробное место, отдельно от спрайта: тот стоит на целом пикселе,
        // и шаг, посчитанный от него, на частом кадре округляется обратно.
        x: start.x, y: start.y,
        leg: Math.min(1, path.length - 1), dir: 1
      };
    }).filter(Boolean);
  }

  updateStreetWalkers(delta) {
    this.walkers.forEach((w) => {
      if (w.path.length < 2) return;
      const target = w.path[w.leg];
      const dx = target.x - w.x;
      const dy = target.y - w.y;
      const dist = Math.hypot(dx, dy);
      const step = ((w.cfg.speed || 46) * delta) / 1000;

      if (dist <= step) {
        w.x = target.x;
        w.y = target.y;
        if (w.cfg.loop === 'pingpong') {
          // Ходит туда и обратно: дошёл до конца — развернулся. Так ходит тот,
          // кто топчется на одном участке, а не пересекает карту насквозь.
          const next = w.leg + w.dir;
          if (next < 0 || next >= w.path.length) w.dir = -w.dir;
          w.leg += w.dir;
        } else {
          // Прошёл карту насквозь — вернулся в начало пути. Точка начала стоит
          // за краем кадра, поэтому подмены не видно.
          w.leg += 1;
          if (w.leg >= w.path.length) {
            w.leg = 1;
            w.x = w.path[0].x;
            w.y = w.path[0].y;
          }
        }
      } else {
        w.x += (dx / dist) * step;
        w.y += (dy / dist) * step;
      }
      this.placeStreetWalker(w, dx, dy);
    });
  }

  /** Поставить прохожего в его точку: округление, глубина по ногам, тень. */
  placeStreetWalker(w, dx, dy) {
    const x = Math.round(w.x);
    const y = Math.round(w.y);
    w.sprite.setPosition(x, y).setDepth(y);
    // Кадры прохожих нарисованы идущими вправо, влево идём отражением: это
    // случайные встречные, несимметричных деталей, которые ловит зеркало, у
    // них нет — в отличие от портретов, где отражать запрещено.
    if (Math.abs(dx) > 0.01) w.sprite.setFlipX(dx < 0);
    if (!w.cast) return;
    w.cast.setTexture(w.sprite.frame.texture.key, w.sprite.frame.name);
    w.cast.setDisplaySize(w.sprite.displayWidth,
                          w.sprite.displayHeight * ((this.config.light || {}).length || 0.5));
    w.cast.setFlipX(w.sprite.flipX);
    w.cast.setPosition(x, y).setDepth(y - 3);
  }

  // ---------------------------------------------------------- спотыкание

  /**
   * Столкновение с прохожим. Прямоугольник считается по точкам под ногами:
   * у обоих это середина низа, и мерить встречу по картинкам значило бы
   * ловить касание шапок, которые в 3/4 висят над плечами другого.
   */
  checkBump(delta) {
    if (this.bumpGrace > 0) {
      this.bumpGrace -= delta;
      return;
    }
    for (const w of this.walkers) {
      const hit = w.cfg.hit || { w: 30, h: 18 };
      if (Math.abs(this.feet.x - w.x) <= hit.w / 2 && Math.abs(this.feet.y - w.y) <= hit.h / 2) {
        this.stumble(w);
        return;
      }
    }
  }

  stumble(w) {
    const run = this.config.run || {};
    this.stunLeft = run.ms || 1100;
    applyState(this.ctx.state, { counters: { [this.runCounter()]: '+1' } });
    this.updateStateDebug();
    this.updateRunHud();

    this.player.anims.stop();
    this.cameras.main.shake(180, 0.006);
    this.flash(run.text || 'Споткнулся!');
    if (w.cfg.say) this.sayOver(w.sprite, w.cfg.say);

    // Отбросить назад от прохожего обязательно: иначе игрок остаётся стоять
    // внутри него и спотыкается второй раз в тот же миг, как отпустит.
    // Отбрасывается он по той же оси, по которой встретились, и только если
    // там есть куда: у бордюра выталкивать в дорогу нельзя.
    const push = run.push || 18;
    const back = this.feet.y >= w.y ? 1 : -1;
    if (this.isWalkable(this.feet.x, this.feet.y + push * back)) this.feet.y += push * back;
    this.player.setPosition(this.feet.x, this.feet.y);
    this.shadow.setPosition(this.feet.x, this.feet.y - 3);
    this.applyDepth();
  }

  /** Встал и пошёл дальше. Запас неуязвимости — чтобы не влететь в того же. */
  recover() {
    this.stunLeft = 0;
    this.bumpGrace = (this.config.run || {}).grace || 700;
  }

  runCounter() {
    return (this.config.run || {}).counter || 'спотыкания';
  }

  updateRunHud() {
    if (!this.runHud) return;
    const n = this.ctx.state.counters[this.runCounter()] || 0;
    const text = n <= -1 ? 'Водитель тебя заметил — подождёт'
      : n === 0 ? ''
        : n === 1 ? 'Споткнулся один раз — ещё одно, и челнок уйдёт'
          : 'Челнок ждать не будет';
    this.runHud.setText(text).setVisible(Boolean(text));
  }

  /** Реплика над кем угодно, не забирая управления. Контур общий, как у всех. */
  sayOver(sprite, text) {
    this.sayLabel.setText(text).setVisible(true);
    this.sayPanel.setVisible(true);
    paintBubble(this.sayPanel, this.sayLabel,
                { x: sprite.x, y: sprite.y - sprite.displayHeight - 4, tail: true });
    if (this.sayTimer) this.sayTimer.remove();
    this.sayTimer = this.time.delayedCall(1600, () => {
      if (this.sayPanel && this.sayPanel.active) this.sayPanel.setVisible(false);
      if (this.sayLabel && this.sayLabel.active) this.sayLabel.setVisible(false);
    });
  }

  // ---------------------------------------------------------------- челнок

  createBus() {
    const cfg = this.config.bus;
    if (!cfg) return;
    const key = `${this.prefix()}_bus`;
    if (!this.textures.exists(key)) {
      console.warn(`[street] нет картинки челнока «${cfg.image}»`);
      return;
    }
    const source = this.textures.get(key).source[0];
    const height = cfg.height || source.height;
    const img = this.add.image(0, 0, key).setOrigin(0.5, 1)
      .setDisplaySize(Math.round((source.width * height) / source.height), height)
      .setFlipX(Boolean(cfg.flip));
    const tint = (this.config.atmosphere || {}).propTint;
    if (tint) img.setTint(Number(tint));

    // Челнок обязан уходить за то, что стоит к камере ближе него. Ларёк на
    // второй карте запечён в саму карту, и глубиной его не обойти: слой карты
    // лежит под всем, что на нём стоит, — автобус проехал бы поверх крыши.
    // Поэтому автобусу задаётся окно, за пределами которого его не видно: тот
    // же приём держит автобус за стеклом в сцене-кадре в кафе.
    if (cfg.clip) {
      const shape = this.make.graphics({ x: 0, y: 0 }, false);
      shape.fillRect(cfg.clip.x, cfg.clip.y, cfg.clip.w, cfg.clip.h);
      img.setMask(shape.createGeometryMask());
    }

    // Тень у автобуса такая же, как у всех на этой улице: силуэт, отражённый
    // вниз и положенный по углу света. Без неё жёлтый кузов на снегу читается
    // наклейкой — тем более на остановке, где он стоит рядом с игроком.
    const light = this.config.light;
    const cast = light && cfg.shadow !== 0
      ? this.add.image(0, 0, key).setOrigin(0.5, 0).setFlipY(true).setFlipX(Boolean(cfg.flip))
        .setTint(0x000000).setAlpha(light.alpha || 0.3)
        .setRotation(Phaser.Math.DegToRad(light.angle || 0))
        .setDisplaySize(img.displayWidth, height * (light.length || 0.5))
      : null;
    if (cast && cfg.clip) cast.setMask(img.mask);

    // Стоящий челнок ждёт у бордюра (`at`), проезжающий выезжает из-за края
    // кадра (`from`) и уходит за другой край.
    const start = cfg.at || cfg.from || { x: -400, y: 300 };
    this.bus = {
      cfg, img, cast, x: start.x, y: start.y,
      moving: false, gone: false, leaving: false,
      wait: cfg.delay === undefined ? 1400 : cfg.delay
    };
    this.placeBus();
  }

  placeBus() {
    const b = this.bus;
    const y = Math.round(b.y);
    const depth = b.cfg.depth === undefined ? y : b.cfg.depth;
    b.img.setPosition(Math.round(b.x), y).setDepth(depth);
    if (b.cast) b.cast.setPosition(Math.round(b.x), y).setDepth(depth - 3);
  }

  updateBus(delta) {
    if (!this.bus) return;
    if (this.bus.cfg.at) { this.updateWaitingBus(delta); return; }

    const b = this.bus;
    const cfg = b.cfg;
    if (!b.moving) {
      b.wait -= delta;
      if (b.wait > 0) return;
      // Новый проезд — новый шанс махнуть: за один проезд машут один раз.
      b.moving = true;
      b.x = cfg.from.x;
      b.y = cfg.from.y;
      this.hailedThisPass = false;
    }

    const dx = cfg.to.x - b.x;
    const dy = cfg.to.y - b.y;
    const dist = Math.hypot(dx, dy) || 1;
    const step = ((cfg.speed || 280) * delta) / 1000;
    if (dist <= step) {
      b.moving = false;
      b.wait = cfg.every || 12000;
      b.x = cfg.from.x;
      b.y = cfg.from.y;
      this.placeBus();
      return;
    }
    b.x += (dx / dist) * step;
    b.y += (dy / dist) * step;
    this.placeBus();
  }

  /**
   * Челнок на остановке. Стоит с открытой дверью — в неё и заходят, обычным
   * выходом с карты. Если спотыканий больше, чем прощается, он трогается ровно
   * в тот момент, когда игрок вышел на остановку: это и есть проигрыш забега.
   */
  updateWaitingBus(delta) {
    const b = this.bus;
    const leave = b.cfg.leave;
    if (!leave || b.gone) return;

    if (!b.leaving) {
      if (!checkCondition(this.ctx.state, leave.if)) return;
      b.leaving = true;
      // Точка отъезда обязана быть точкой: без неё шаг считался бы от
      // неопределённости, автобус уезжал бы в NaN и оставался на месте
      // навсегда, а игрок — без управления и без экрана провала.
      if (!leave.to || typeof leave.to.x !== 'number') {
        console.warn('[street] у отъезда челнока нет точки `to` — провал показывается сразу');
        b.gone = true;
        this.busMissed(leave);
        return;
      }
      b.wait = leave.delay === undefined ? 700 : leave.delay;
      // Управление отбирается сразу: смотреть, как челнок уходит, игрок должен
      // без права ещё что-то нажать — попытка кончена, и добежать уже нельзя.
      this.busy = true;
      this.goalText.setVisible(false);
      if (leave.flash) this.flash(leave.flash);
      return;
    }

    if (b.wait > 0) { b.wait -= delta; return; }

    const dx = leave.to.x - b.x;
    const dy = leave.to.y - b.y;
    const dist = Math.hypot(dx, dy);
    const step = ((leave.speed || 200) * delta) / 1000;
    if (dist <= step) {
      b.gone = true;
      this.busMissed(leave);
      return;
    }
    b.x += (dx / dist) * step;
    b.y += (dy / dist) * step;
    this.placeBus();
  }

  /** Челнок ушёл: тот же экран провала, что у охранницы и у раздевалки. */
  busMissed(leave) {
    this.missed = true;
    failScreen(this, {
      message: leave.message || 'Челнок ушёл без тебя',
      note: leave.note,
      hint: leave.hint || 'Пробел — попробовать ещё раз',
      image: this.config.failImage && `${this.prefix()}_fail`,
      imageHeight: this.config.failImageHeight,
      restart: () => {
        // Спотыкания обнуляются: вторая попытка иначе была бы заведомо
        // провальной — челнок уехал бы на той же карте по старому счёту.
        applyState(this.ctx.state, leave.set || { counters: { [this.runCounter()]: '0' } });
        // `place`, а не `to`: `to` у отъезда — это точка, куда уезжает автобус,
        // и вторым смыслом того же имени здесь однажды уже был пойман NaN.
        startSceneById(this, this.ctx, leave.place || this.config.id, leave.spawn);
      }
    });
  }

  // ----------------------------------------------------------- взмах рукой

  /**
   * Махать имеет смысл, только пока водитель видит: челнок в кадре, а игрок —
   * у самой кромки дороги. Отсюда и вся цена взмаха: кромка — самое тесное
   * место тротуара.
   */
  hailReady() {
    const hail = (this.config.bus || {}).hail;
    if (!hail || !this.bus || !this.bus.moving || this.hailedThisPass) return false;
    if (this.bus.x < 0 || this.bus.x > WIDTH) return false;
    return zoneContains(hail.zone, this.feet.x, this.feet.y);
  }

  tryHail() {
    if (this.busy || this.stunLeft > 0 || this.bubbleText.visible) return;
    // Зона взаимодействия важнее взмаха: если игрок стоит и у ларька, и у
    // дороги, F должна сделать то, что подписано подсказкой.
    if (this.currentInteraction || !this.hailReady()) return;

    const hail = this.config.bus.hail;
    this.hailedThisPass = true;
    applyState(this.ctx.state, hail.set || { counters: { [this.runCounter()]: '-1' } });
    this.updateStateDebug();
    this.updateRunHud();
    if (hail.flash) this.flash(hail.flash);
    if (hail.text) this.sayOver(this.player, hail.text);
  }

  // ------------------------------------------------------------------ кадр

  update(time, delta) {
    // Челнок ушёл — под чёрным экраном никакой улицы уже нет.
    if (this.missed) return;

    if (this.stunLeft > 0) {
      // Пока игрок поднимается, улица живёт: прохожий уходит своей дорогой,
      // челнок едет. Управления нет, и это единственная разница.
      this.stunLeft -= delta;
      if (this.stunLeft <= 0) this.recover();
      this.tickStreet(delta);
      return;
    }

    super.update(time, delta);
    this.tickStreet(delta);
    if (this.busy || this.introActive || this.exiting) return;

    this.checkBump(delta);
    // Подсказка про взмах ставится после `super.update`: там её каждый кадр
    // гасит разбор зон взаимодействия, и своя подсказка обязана быть последней.
    if (this.hailReady() && !this.currentInteraction) {
      this.actionHint.setText(this.config.bus.hail.hint || 'F — махнуть').setVisible(true);
    }
  }

  /** Прохожие и челнок. Идут и во время разговора — карта не должна замирать. */
  tickStreet(delta) {
    if (this.introActive) return;
    this.updateStreetWalkers(delta);
    this.updateBus(delta);
  }

  /** Отладка по F1: поверх проходимых зон — кромка для взмаха и путь прохожих. */
  drawDebug() {
    super.drawDebug();

    const hail = (this.config.bus || {}).hail;
    if (hail && hail.zone && hail.zone.type === 'rect') {
      this.debug.lineStyle(2, 0x7cc8ff, 0.9);
      this.debug.fillStyle(0x7cc8ff, 0.12);
      this.debug.fillRect(hail.zone.x, hail.zone.y, hail.zone.w, hail.zone.h);
      this.debug.strokeRect(hail.zone.x, hail.zone.y, hail.zone.w, hail.zone.h);
      this.drawZoneLabel(hail.zone, 'махнуть', '#7cc8ff');
    }

    this.debug.lineStyle(2, 0xff8ad8, 0.9);
    (this.config.walkers || []).forEach((cfg) => {
      const path = cfg.path || [];
      path.forEach((pt, i) => {
        if (i === 0) return;
        this.debug.lineBetween(path[i - 1].x, path[i - 1].y, pt.x, pt.y);
      });
    });
  }
}

// ------------------------------------------------ звук и скримеры для хоррора

/** Синтезатор звуков хоррор-сцены на чистом Web Audio API (без аудиофайлов). */
const HorrorAudio = {
  ctx: null,
  muted: false,
  noiseBuf: null,

  ensure() {
    if (this.muted) return null;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      if (!this.noiseBuf) {
        const len = Math.floor(this.ctx.sampleRate * 1.2);
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const ch = this.noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
      }
      return this.ctx;
    } catch (_) {
      return null;
    }
  },

  tone(freqA, freqB, dur, type, vol) {
    const c = this.ensure();
    if (!c) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freqA, t);
    if (freqB) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqB), t + dur);
    g.gain.setValueAtTime(vol || 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g).connect(c.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  },

  noise(dur, filterFreq, vol) {
    const c = this.ensure();
    if (!c || !this.noiseBuf) return;
    const t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(filterFreq || 800, t);
    const g = c.createGain();
    g.gain.setValueAtTime(vol || 0.15, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(c.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  },

  footstep() { this.noise(0.08, 320, 0.14); this.tone(95, 55, 0.08, 'triangle', 0.1); },
  flashlightClick() { this.tone(950, 320, 0.045, 'square', 0.09); },
  creak() { this.tone(240, 175, 0.28, 'sawtooth', 0.05); },
  heartbeat() {
    this.tone(72, 38, 0.12, 'sine', 0.22);
    setTimeout(() => this.tone(64, 34, 0.14, 'sine', 0.16), 140);
  },
  smokeHiss() { this.noise(0.65, 1600, 0.22); },
  smarcha() { this.tone(190, 85, 0.16, 'sawtooth', 0.12); this.noise(0.14, 650, 0.12); },
  scanPing() { this.tone(680, 1020, 0.14, 'sine', 0.09); },
  phantomSting() { this.tone(540, 190, 0.35, 'sawtooth', 0.16); this.noise(0.24, 1400, 0.14); },
  screamer() {
    this.tone(160, 42, 0.85, 'sawtooth', 0.32);
    this.tone(780, 520, 0.72, 'square', 0.18);
    this.noise(0.85, 1200, 0.35);
  }
};
if (typeof window !== 'undefined') window.HorrorAudio = HorrorAudio;

/** Полноэкранный скример с ударом камеры, глитч-полосами и резким звуком перед провалом. */
function playScreamer(scene, textureKey, onDone) {
  HorrorAudio.screamer();
  const layer = scene.add.container(0, 0).setDepth(95000);
  const bg = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0x050204, 1).setOrigin(0, 0);
  const img = scene.add.image(WIDTH / 2, HEIGHT / 2, textureKey).setScale(0.42);
  const flash = scene.add.rectangle(0, 0, WIDTH, HEIGHT, 0xff2222, 0.42).setOrigin(0, 0);
  const bars = [];
  for (let i = 0; i < 6; i++) {
    bars.push(scene.add.rectangle(WIDTH / 2, 90 + i * 110, WIDTH, 14, 0xffffff, 0.28));
  }
  layer.add([bg, img, flash, ...bars]);

  scene.cameras.main.shake(1050, 0.045);
  scene.tweens.add({ targets: img, scale: 1.38, duration: 120, ease: 'Back.Out' });

  let ticks = 0;
  const ev = scene.time.addEvent({
    delay: 65, repeat: 16,
    callback: () => {
      ticks++;
      img.setPosition(WIDTH / 2 + (Math.random() - 0.5) * 44, HEIGHT / 2 + (Math.random() - 0.5) * 34);
      img.setTint(ticks % 2 === 0 ? 0xffffff : 0xffb2b2);
      flash.setFillStyle(ticks % 3 === 0 ? 0xffffff : 0xd61a1a, ticks % 2 === 0 ? 0.34 : 0.08);
      bars.forEach((b) => {
        b.y = Math.random() * HEIGHT;
        b.width = 240 + Math.random() * WIDTH;
        b.alpha = 0.15 + Math.random() * 0.4;
      });
    }
  });

  scene.time.delayedCall(1200, () => {
    ev.remove(false);
    layer.destroy();
    if (onDone) onDone();
  });
}

// ------------------------------------------------ от первого лица: хоррор-коридор

/** Сцена от первого лица: шаги по тёмному коридору, фонарик, шкаф, способности и скримеры. */
class HorrorFP extends Phaser.Scene {
  init(data) {
    this.data_ = data;
    this.ctx = {
      manifest: data.manifest, levels: data.levels, level: data.level, state: data.state
    };
    this.config = data.config;
    this.index = data.index;
    this.spawnName = data.spawnName || null;
    this.fogLayers = [];
  }

  prefix() {
    return `${this.ctx.level.id}_${this.index}`;
  }

  preload() {
    const p = this.prefix();
    const layers = this.config.layers || {};
    [
      ['corridor', layers.corridor],
      ['door', layers.door],
      ['closet', layers.closet],
      ['monster_far', layers.monsterFar],
      ['monster_near', layers.monsterNear]
    ].forEach(([name, path]) => {
      const key = `${p}_${name}`;
      if (path && !this.textures.exists(key)) this.load.image(key, path);
    });
    for (const [id, path] of Object.entries(this.ctx.level.screamers || {})) {
      if (!id.startsWith('_') && !this.textures.exists(`screamer_${id}`)) {
        this.load.image(`screamer_${id}`, path);
      }
    }
    Object.entries(this.config.layers || {}).forEach(([id, path]) => {
      if (!id.startsWith('_') && !this.textures.exists(`${p}_${id}`)) {
        this.load.image(`${p}_${id}`, path);
      }
    });
  }

  availableCharacters() {
    return (this.ctx.level.characters || [])
      .filter((entry) => checkCondition(this.ctx.state, characterCondition(entry)))
      .map(characterId);
  }

  character() {
    return this.names[this.charIndex] || 'repkine';
  }

  create() {
    this.names = this.availableCharacters();
    if (!this.names.length) this.names = ['repkine'];
    this.bossMode = Boolean(this.config.forceBoss);
    const gumusIdx = this.names.indexOf('gumus');
    this.charIndex = this.bossMode && gumusIdx !== -1 ? gumusIdx : 0;

    this.maxStep = (this.config.steps || 5) - 1;
    this.step = this.bossMode ? 2 : (this.spawnName === 'from_room' ? this.maxStep : 0);
    this.hiding = false;
    this.flashlightOn = true;
    this.aimX = WIDTH / 2;
    this.aimY = HEIGHT / 2 - 40;
    this.threat = 'calm';
    this.threatClock = 0;
    this.doorLinger = 0;
    this.phantomShown = this.bossMode;
    this.magziAmbush = false;
    this.magziAmbushLevel = 1;
    this.magziAmbush1Done = false;
    this.magziAmbush2Done = false;
    this.step3FlickerDone = false;
    this.step7Chase = false;
    this.step7Timer = 0;
    this.smokeUntil = 0;
    this.scanUntil = 0;
    this.boostUntil = 0;
    this.cooldownUntil = {};
    this.dead = false;
    this.transitioning = false;
    this.heartbeatAt = 0;
    this.stepTimer = 0;

    // Состояние босс-файта с Чудовищем после спасения Гумуса.
    this.bossHp = 5;
    this.bossMaxHp = 5;
    const eCntAll = (this.ctx.state.items || []).filter(isEnergyItem).length;
    this.playerHp = eCntAll >= 4 ? 3 : 2;
    this.playerMaxHp = this.playerHp;
    this.bossPhase = 'stalk';
    this.bossTimer = 0;
    this.bossLaneX = [360, 640, 920];
    this.bossLane = 1;
    this.bossWeakUntil = 0;
    this.bossStunUntil = 0;

    makeSmokeTexture(this, 'smoke_fp', 96);
    makeGlowTexture(this, 'glow_fp', 256);
    makeFlashlightMaskTexture(this, 'fp_mask_on', WIDTH * 2, HEIGHT * 2, 185, 320, 0.96);
    makeFlashlightMaskTexture(this, 'fp_mask_off', WIDTH * 2, HEIGHT * 2, 34, 125, 0.94);

    const p = this.prefix();
    this.bg = this.add.image(WIDTH / 2, HEIGHT / 2, `${p}_corridor`).setDepth(0);
    this.monsterFar = this.add.image(WIDTH / 2, HEIGHT * 0.63, `${p}_monster_far`)
      .setOrigin(0.5, 1).setDepth(20).setVisible(false);
    this.monsterNear = this.add.image(WIDTH / 2, HEIGHT * 0.86, `${p}_monster_near`)
      .setOrigin(0.5, 1).setDepth(22).setVisible(false);

    // Пылинки и мягкий луч фонарика ПОД маской темноты — видны только в свете фонарика!
    if (this.textures.exists('dot')) {
      this.add.particles(0, 0, 'dot', {
        lifespan: { min: 3800, max: 6800 },
        speedX: { min: -10, max: 10 },
        speedY: { min: -12, max: 6 },
        scale: { min: 0.5, max: 1.3 },
        alpha: { start: 0.45, end: 0 },
        tint: [0xe8f0ff, 0xd8c8a8],
        frequency: 190, quantity: 1, maxAliveParticles: 34,
        emitZone: { type: 'random', source: new Phaser.Geom.Rectangle(0, 48, WIDTH, HEIGHT - 102) }
      }).setDepth(38);
    }
    this.beamGlow = this.add.image(this.aimX, this.aimY, 'glow_fp')
      .setBlendMode(Phaser.BlendModes.ADD).setTint(0xd8e8ff)
      .setDisplaySize(340, 340).setAlpha(0.14).setDepth(39);

    // Маска фонарика и темноты (слой 40), поверх них дым/смарча (45) и дверцы шкафа (50).
    this.darkOn = this.add.image(this.aimX, this.aimY, 'fp_mask_on').setDepth(40);
    this.darkOff = this.add.image(WIDTH / 2, HEIGHT / 2, 'fp_mask_off').setDepth(40).setVisible(false);
    this.redPulse = this.add.rectangle(0, 0, WIDTH, HEIGHT, 0xc81818, 0)
      .setOrigin(0, 0).setDepth(48);
    this.closet = this.add.image(0, 0, `${p}_closet`).setOrigin(0, 0)
      .setDisplaySize(WIDTH, HEIGHT).setDepth(50).setVisible(false);

    this.createHud();
    if (this.bossMode) this.createBossHud();
    this.bindInput();
    this.enterStep(true);
    this.cameras.main.fadeIn(400, 0, 0, 0);
  }

  /** Панель HP босса, здоровья команды и быстрых предметов (Энергос / Говно Аркадия). */
  createBossHud() {
    this.bossPanel = this.add.container(WIDTH / 2, 56).setDepth(72);
    const panelBg = this.add.rectangle(0, 0, 440, 48, 0x10080c, 0.88)
      .setOrigin(0.5, 0).setStrokeStyle(2, 0xc82828, 0.9);
    this.bossLabel = this.add.text(-206, 6, 'БОСС: ЧУДОВИЩЕ', {
      fontFamily: 'monospace', fontSize: '14px', color: '#ffb8b8'
    });
    this.playerHpLabel = this.add.text(206, 6, '', {
      fontFamily: 'monospace', fontSize: '14px', color: '#ffe9a8'
    }).setOrigin(1, 0);
    const barBg = this.add.rectangle(-206, 28, 412, 12, 0x2a1418, 1).setOrigin(0, 0);
    this.bossBarFill = this.add.rectangle(-206, 28, 412, 12, 0xd93030, 1).setOrigin(0, 0);
    this.bossPanel.add([panelBg, this.bossLabel, this.playerHpLabel, barBg, this.bossBarFill]);

    this.bossItemsRow = this.add.container(0, 0).setDepth(74);
    this.refreshBossHud();
  }

  refreshBossHud() {
    if (!this.bossMode || !this.bossPanel) return;
    const ratio = Math.max(0, this.bossHp / this.bossMaxHp);
    this.bossBarFill.setDisplaySize(Math.round(412 * ratio), 12);
    const weak = this.time.now < this.bossWeakUntil ? ' [×2 УРОН]' : '';
    this.bossLabel.setText(`БОСС: ЧУДОВИЩЕ (${this.bossHp}/${this.bossMaxHp})${weak}`);
    this.playerHpLabel.setText(`ОТРЯД: ${'♥'.repeat(this.playerHp)}${'♡'.repeat(Math.max(0, this.playerMaxHp - this.playerHp))}`);

    this.bossItemsRow.removeAll(true);
    const buttons = [];
    if (this.ctx.state.items.some((x) => x.startsWith('энергетик'))) {
      buttons.push(['[1] Энергос (+1 HP, буст)', () => this.useEnergyInFP(), 0x224a2c]);
    }
    if (this.ctx.state.items.includes('говно_аркадия')) {
      buttons.push(['[2] Говно Аркадия (-3 HP!)', () => this.throwArkadyInFP(), 0x5c361c]);
    }
    const startX = WIDTH / 2 - ((buttons.length - 1) * 145);
    buttons.forEach(([txt, fn, fill], idx) => {
      const bx = startX + idx * 290;
      const box = this.add.rectangle(bx, HEIGHT - 114, 260, 30, fill, 0.94)
        .setStrokeStyle(2, 0xe2b25c, 0.9).setInteractive({ useHandCursor: true });
      const lbl = this.add.text(bx, HEIGHT - 114, txt, {
        fontFamily: 'monospace', fontSize: '13px', color: '#fff3d0'
      }).setOrigin(0.5, 0.5);
      box.on('pointerdown', (p) => { if (!p.rightButtonDown()) fn(); });
      this.bossItemsRow.add([box, lbl]);
    });
  }

  createHud() {
    this.add.rectangle(0, 0, WIDTH, 48, 0x0c0a0f, 0.9).setOrigin(0, 0).setDepth(68);
    this.add.rectangle(0, 48, WIDTH, 2, 0x8c6d3b, 0.85).setOrigin(0, 0).setDepth(69);
    this.add.rectangle(0, HEIGHT - 54, WIDTH, 54, 0x0c0a0f, 0.92).setOrigin(0, 0).setDepth(68);
    this.add.rectangle(0, HEIGHT - 54, WIDTH, 2, 0x8c6d3b, 0.85).setOrigin(0, 0).setDepth(69);

    this.topLeft = this.add.text(16, 14, '', {
      fontFamily: 'monospace', fontSize: '15px', color: '#ebc575'
    }).setDepth(70).setShadow(2, 2, '#000000', 0, true, true);

    this.alertText = this.add.text(WIDTH / 2, 14, '', {
      fontFamily: 'monospace', fontSize: '16px', color: '#ff8a8a'
    }).setOrigin(0.5, 0).setDepth(70).setShadow(2, 2, '#000000', 0, true, true);

    this.topRight = this.add.text(WIDTH - 16, 14, '', {
      fontFamily: 'monospace', fontSize: '14px', color: '#d4cab8'
    }).setOrigin(1, 0).setDepth(70).setShadow(2, 2, '#000000', 0, true, true);

    this.scanPanel = this.add.container(WIDTH - 290, 62).setDepth(72).setVisible(false);
    const scanBg = this.add.rectangle(0, 0, 274, 92, 0x0c0a0f, 0.92)
      .setOrigin(0, 0).setStrokeStyle(2, 0xd9a852, 0.85);
    this.scanLabel = this.add.text(12, 10, '', {
      fontFamily: 'monospace', fontSize: '13px', color: '#f2e6cf', lineSpacing: 5
    });
    this.scanPanel.add([scanBg, this.scanLabel]);

    this.banner = this.add.text(WIDTH / 2, HEIGHT - 82, '', {
      fontFamily: 'monospace', fontSize: '17px', color: '#ffe5a3',
      backgroundColor: '#0c0a0fee', padding: { x: 12, y: 5 }
    }).setOrigin(0.5, 0.5).setDepth(74).setVisible(false);

    // Кликабельные кнопки снизу: управление и мышью, и клавиатурой работает одинаково.
    const defs = [
      ['W: Вперёд', 92, () => this.advanceStep(1)],
      ['S: Назад', 256, () => this.advanceStep(-1)],
      ['A/D: Шкаф', 430, () => this.toggleHide()],
      ['Пробел: Свет', 626, () => this.toggleFlashlight()],
      ['E: Навык', 826, () => this.useAbility()],
      ['C: Герой', 1006, () => this.switchCharacter()],
      ['M: Звук', 1172, () => this.toggleMute()]
    ];
    defs.forEach(([txt, x, fn]) => {
      const w = txt.length > 10 ? 174 : 148;
      const box = this.add.rectangle(x, HEIGHT - 27, w, 34, 0x16131c, 0.96)
        .setStrokeStyle(2, 0x4a3d2e, 0.95).setDepth(70)
        .setInteractive({ useHandCursor: true });
      const lbl = this.add.text(x, HEIGHT - 27, txt, {
        fontFamily: 'monospace', fontSize: '13px', color: '#f2e6cf'
      }).setOrigin(0.5, 0.5).setDepth(71);
      box.on('pointerover', () => box.setFillStyle(0x2a2018, 1).setStrokeStyle(2, 0xebc575, 1));
      box.on('pointerout', () => box.setFillStyle(0x16131c, 0.96).setStrokeStyle(2, 0x4a3d2e, 0.95));
      box.on('pointerdown', (p) => { if (!p.rightButtonDown()) fn(); });
      lbl.setDepth(71);
    });
  }

  bindInput() {
    this.cursors = this.input.keyboard.createCursorKeys();
    this.input.mouse.disableContextMenu();
    this.input.on('pointermove', (p) => {
      if (p.y < HEIGHT - 54) {
        this.aimX = Phaser.Math.Clamp(p.x, 40, WIDTH - 40);
        this.aimY = Phaser.Math.Clamp(p.y, 40, HEIGHT - 54);
      }
    });
    this.input.on('pointerdown', (p) => {
      HorrorAudio.ensure();
      if (p.rightButtonDown()) { this.toggleFlashlight(); return; }
      if (this.bossMode && p.y > 60 && p.y < HEIGHT - 60) {
        if (this.character() === 'gumus') this.useAbility();
        return;
      }
      if (this.step === this.maxStep && !this.hiding && p.y > 60 && p.y < HEIGHT - 60) {
        this.advanceStep(1);
      }
    });

    const on = (k, fn) => this.input.keyboard.on(`keydown-${k}`, fn);
    on('W', () => this.advanceStep(1));
    on('UP', () => this.advanceStep(1));
    on('S', () => this.advanceStep(-1));
    on('DOWN', () => this.advanceStep(-1));
    on('F', () => { if (this.step === this.maxStep) this.advanceStep(1); });
    on('A', () => this.toggleHide());
    on('D', () => this.toggleHide());
    on('H', () => this.toggleHide());
    on('SPACE', () => this.toggleFlashlight());
    on('C', () => this.switchCharacter());
    on('E', () => this.useAbility());
    on('ONE', () => { if (this.bossMode) this.useEnergyInFP(); });
    on('TWO', () => { if (this.bossMode) this.throwArkadyInFP(); });
    on('M', () => this.toggleMute());
    on('ESC', () => openScenePause(this));
  }

  showBanner(text, ms) {
    if (!this.banner || !this.banner.scene || !this.banner.active) return;
    this.banner.setText(text).setVisible(true);
    if (this.bannerTimer) this.bannerTimer.remove(false);
    this.bannerTimer = this.time.delayedCall(ms || 2400, () => { if (this.banner && this.banner.scene && this.banner.active) this.banner.setVisible(false); });
  }

  toggleMute() {
    HorrorAudio.muted = !HorrorAudio.muted;
    this.refreshHud();
  }

  toggleFlashlight(force) {
    if (this.dead || this.transitioning) return;
    HorrorAudio.ensure();
    this.flashlightOn = force === undefined ? !this.flashlightOn : Boolean(force);
    HorrorAudio.flashlightClick();
    this.darkOn.setVisible(this.flashlightOn);
    if (this.beamGlow) this.beamGlow.setVisible(this.flashlightOn);
    this.darkOff.setVisible(!this.flashlightOn);
    this.refreshHud();
  }

  toggleHide() {
    if (this.dead || this.transitioning) return;
    HorrorAudio.ensure();
    if (this.step === this.maxStep && !this.hiding) {
      this.showBanner('У самой двери шкафа нет — жми W или F, чтобы зайти!', 1800);
      return;
    }
    this.hiding = !this.hiding;
    HorrorAudio.creak();
    this.closet.setVisible(this.hiding);
    if (this.hiding) {
      this.showBanner(this.flashlightOn ? 'В шкафу! Выключи фонарик [Пробел]!' : 'Тихо сидим в шкафу…', 2000);
    }
    this.refreshHud();
  }

  switchCharacter() {
    if (this.dead || this.transitioning || this.names.length <= 1) return;
    HorrorAudio.ensure();
    this.charIndex = (this.charIndex + 1) % this.names.length;
    if (typeof window !== 'undefined' && window.GameAudio && window.GameAudio.switchChar) window.GameAudio.switchChar();
    const ch = this.character();
    const titles = { repkine: 'Репкайн (E — такт. скан)', cabj: 'Кабж (E — дымовая завеса)', gumus: 'Гумус (E — смарча)' };
    this.showBanner(`Переключен: ${titles[ch] || ch}`, 1700);
    this.refreshHud();
  }

  advanceStep(delta) {
    if (this.dead || this.transitioning) return;
    HorrorAudio.ensure();
    if (this.bossMode) {
      this.showBanner('Сначала разберитесь с Чудовищем! E за Гумуса — смарча, A/D — шкаф!', 1900);
      return;
    }
    if (this.hiding) {
      this.showBanner('Сначала выйди из шкафа [A/D]!', 1400);
      return;
    }
    if (delta > 0 && this.magziAmbush) {
      this.triggerScreamer('magzi', 'Магзи схватил тебя, пока ты пытался проскочить мимо!');
      return;
    }
    if (delta > 0 && this.threat === 'near') {
      this.triggerScreamer('monster', 'Ты бросился прямо в лапы Чудовищу!');
      return;
    }
    if (delta > 0 && this.threat === 'far') {
      this.setThreat('near');
      HorrorAudio.heartbeat();
      this.showBanner('ЧУДОВИЩЕ РЯДОМ! Прячься в шкаф [A/D] + гаси свет [Пробел] или дым Кабжа [C->E]!', 2300);
      return;
    }

    const next = this.step + delta;
    if (next < 0) {
      if (this.config.back && this.config.back.to) {
        this.transitioning = true;
        this.cameras.main.fadeOut(350, 0, 0, 0);
        this.cameras.main.once('camerafadeoutcomplete', () =>
          startSceneById(this, this.ctx, this.config.back.to, this.config.back.spawn));
      }
      return;
    }
    if (next > this.maxStep) {
      this.transitioning = true;
      HorrorAudio.creak();
      this.cameras.main.fadeOut(420, 0, 0, 0);
      this.cameras.main.once('camerafadeoutcomplete', () =>
        startSceneById(this, this.ctx, this.config.exit.to, this.config.exit.spawn));
      return;
    }

    this.step = next;
    if (this.step === this.maxStep && this.step7Chase) {
      this.step7Chase = false;
      this.redPulse.setAlpha(0);
    }
    HorrorAudio.footstep();
    this.enterStep(false);
  }

  enterStep(initial) {
    const p = this.prefix();
    if (this.bossMode) {
      this.bg.setTexture(`${p}_corridor`).setScale(1.12);
      this.monsterFar.setVisible(true).setPosition(this.bossLaneX[this.bossLane], HEIGHT * 0.64);
      this.monsterNear.setVisible(false);
      this.showBanner('БОСС-ФАЙТ! Жми E (или клик по Чудовищу) за Гумуса! От броска — шкаф [A/D] + гаси свет или дым [C->E]!', 4200);
      this.refreshHud();
      this.refreshBossHud();
      return;
    }
    const isDoor = this.step === this.maxStep;
    this.bg.setTexture(`${p}_${isDoor ? 'door' : 'corridor'}`);
    const baseScale = isDoor ? 1.0 : 1 + this.step * 0.038;
    this.bg.setScale(baseScale);
    if (!initial) {
      this.tweens.add({ targets: this.bg, scale: baseScale * 1.025, duration: 140, yoyo: true });
    }

    this.doorLinger = 0;
    this.stepTimer = 0;
    if (this.threat !== 'repelled' && this.threat !== 'far' && this.threat !== 'near') {
      this.setThreat('calm');
    }

    if (this.step === 0 && initial) {
      this.showBanner('Коридор длинный и тёмный: фонарик [Пробел], шкаф [A/D], скан [E], дым Кабжа [C -> E]', 3800);
    } else if (this.step === 2 && !this.magziAmbush1Done && !this.magziAmbush) {
      this.magziAmbush = true;
      this.magziAmbushLevel = 1;
      this.magziTimer = 0;
      this.playPhantomFlash('МАГЗИ В КОРИДОРЕ! Погаси фонарик [Пробел]!');
    } else if (this.step === 3 && !this.step3FlickerDone) {
      this.step3FlickerDone = true;
      HorrorAudio.creak();
      this.showBanner('Внутри шкафа кто-то стучит… Не стой на месте, иди дальше [W]!', 2600);
      if (this.flashlightOn) {
        this.darkOn.setAlpha(0.25);
        this.time.delayedCall(120, () => { if (this.flashlightOn) this.darkOn.setAlpha(0.95); });
        this.time.delayedCall(260, () => { if (this.flashlightOn) this.darkOn.setAlpha(0.2); });
        this.time.delayedCall(380, () => { if (this.flashlightOn) this.darkOn.setAlpha(0.95); });
      }
    } else if (this.step === 5 && !this.magziAmbush2Done && !this.magziAmbush) {
      this.magziAmbush = true;
      this.magziAmbushLevel = 2;
      this.magziTimer = 0;
      this.playPhantomFlash('МАГЗИ ИДЁТ НАПРОЛОМ! В шкаф [A/D] и погаси фонарик [Пробел]!');
    } else if (this.step === 7 && !isDoor) {
      this.step7Chase = true;
      this.step7Timer = 0;
      HorrorAudio.heartbeat();
      this.showBanner('ОНИ БЕГУТ ЗА СПИНОЙ!! ЖМИ W К ДВЕРИ ГУМУСА!', 2800);
    } else if (isDoor) {
      this.step7Chase = false;
      this.redPulse.setAlpha(0);
      this.showBanner('Дверь Гумуса! Видно синий свет телика — жми W или F!', 3000);
    }
    this.refreshHud();
  }

  playPhantomFlash(bannerText) {
    HorrorAudio.phantomSting();
    if (this.textures.exists('screamer_magzi')) {
      const ghost = this.add.image(WIDTH / 2, HEIGHT / 2, 'screamer_magzi')
        .setDepth(58).setAlpha(0.45).setScale(1.04);
      this.time.delayedCall(220, () => ghost.destroy());
    }
    this.cameras.main.shake(180, 0.015);
    this.showBanner(bannerText || 'МАГЗИ В КОРИДОРЕ! Гаси фонарик [Пробел] или прячься в шкаф [A/D]!', 2400);
  }

  setThreat(state) {
    this.threat = state;
    this.threatClock = 0;
    if (state === 'calm') this.stepTimer = 0;
    this.monsterFar.setVisible(state === 'far');
    this.monsterNear.setVisible(state === 'near');
    if (state !== 'near') this.redPulse.setAlpha(0);
    this.refreshHud();
  }

  useAbility() {
    if (this.dead || this.transitioning) return;
    HorrorAudio.ensure();
    const ch = this.character();
    const now = this.time.now;
    const boosted = now < (this.boostUntil || 0);
    if ((this.cooldownUntil[ch] || 0) > now) {
      const left = Math.ceil((this.cooldownUntil[ch] - now) / 1000);
      this.showBanner(`Способность перезаряжается (${left}с)…`, 1100);
      return;
    }

    if (ch === 'repkine') {
      this.cooldownUntil.repkine = now + (boosted ? 2000 : 6000);
      this.scanUntil = now + 4000;
      HorrorAudio.scanPing();
      if (this.bossMode) {
        this.bossWeakUntil = now + 5500;
        this.bossTimer = Math.max(0, this.bossTimer - 1.5);
        this.refreshBossHud();
        this.showBanner('Репкайн вычислил уязвимость — следующая смарча нанесёт ×2 урон!', 2300);
      } else {
        if (this.threat === 'far' || this.threat === 'near') this.threatClock = Math.max(0, this.threatClock - 2.2);
        this.showBanner('Репкайн просканировал коридор — шаг врага замедлен!', 2200);
      }
      this.refreshHud();
      return;
    }

    if (ch === 'cabj') {
      this.cooldownUntil.cabj = now + (boosted ? 2500 : 7000);
      this.smokeUntil = now + 5500;
      HorrorAudio.smokeHiss();
      this.spawnFPSmoke();
      if (this.bossMode) {
        this.stunBoss(3000);
        this.showBanner('Дымовая завеса ослепила Чудовище! Жми C -> E на Гумуса!', 2500);
      } else {
        this.setThreat('repelled');
        this.showBanner('Дымовая завеса! Чудовище: «Кхе-кхе… кто тут дымит?!»', 2800);
      }
      return;
    }

    if (ch === 'gumus') {
      this.cooldownUntil.gumus = now + (boosted ? 600 : 1800);
      HorrorAudio.smarcha();
      const targetX = this.bossMode ? this.bossLaneX[this.bossLane] : WIDTH / 2;
      const targetY = this.bossMode && this.bossPhase !== 'lunge' ? HEIGHT * 0.44 : HEIGHT * 0.52;
      const splat = this.textures.exists('vfx_smarcha')
        ? this.add.image(WIDTH / 2, HEIGHT - 80, 'vfx_smarcha').setRotation(-Math.PI / 2).setScale(0.45).setDepth(46)
        : this.add.circle(WIDTH / 2, HEIGHT - 80, 18, 0xb9e368, 0.92).setStrokeStyle(3, 0x3b5c24).setDepth(46);
      this.tweens.add({
        targets: splat, x: targetX, y: targetY, scale: 1.05, duration: 220,
        onComplete: () => {
          this.tweens.add({ targets: splat, alpha: 0, scale: 1.4, duration: 420, onComplete: () => splat.destroy() });
          if (this.bossMode) {
            const dmg = now < this.bossWeakUntil ? 2 : 1;
            this.bossWeakUntil = 0;
            this.hitBoss(dmg, dmg > 1 ? 'ХРР-ТЬФУ! КРИТ ×2! Чудовище: «ААА!! ГЛАЗА!!»' : 'Хрр-тьфу! Прямое попадание по Чудовищу!');
          }
        }
      });
      if (!this.bossMode) {
        this.setThreat('repelled');
        this.showBanner('Хрр-тьфу! Смарча отпугнула тварь!', 2200);
      }
    }
  }

  /** Оглушение босса: прерывает замах и переводит в безопасную паузу. */
  stunBoss(ms) {
    if (!this.bossMode || this.bossPhase === 'defeated') return;
    this.bossPhase = 'stunned';
    this.bossStunUntil = this.time.now + ms;
    this.monsterNear.setVisible(false);
    this.monsterFar.setVisible(true).setPosition(this.bossLaneX[this.bossLane], HEIGHT * 0.64).setTint(0x98b4c8);
    this.redPulse.setAlpha(0);
    this.refreshBossHud();
  }

  /** Урон боссу в режиме horror_fp (смарчой или предметом). */
  hitBoss(dmg, msg) {
    if (!this.bossMode || this.bossPhase === 'defeated' || this.dead) return;
    this.bossHp = Math.max(0, this.bossHp - dmg);
    const activeSprite = this.bossPhase === 'lunge' ? this.monsterNear : this.monsterFar;
    activeSprite.setTint(0xb8ff7a);
    this.cameras.main.shake(180, 0.018);
    this.time.delayedCall(260, () => {
      if (this.bossHp > 0 && activeSprite && activeSprite.active) activeSprite.clearTint();
    });
    this.refreshBossHud();
    if (msg) this.showBanner(msg, 2200);
    if (this.bossHp <= 0) this.defeatBoss();
  }

  /** Энергетик в босс-файте: +1 HP, снятие кд, ускорение на 10с. */
  useEnergyInFP() {
    if (!this.bossMode || this.dead || this.transitioning) return;
    const id = this.ctx.state.items.find((x) => x.startsWith('энергетик'));
    if (!id) return;
    applyState(this.ctx.state, { items: { remove: [id] } });
    this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 1);
    this.boostUntil = this.time.now + 10000;
    this.cooldownUntil = {};
    HorrorAudio.scanPing();
    this.refreshBossHud();
    this.showBanner('⚡ ЭНЕРГОС! +1 HP и быстрые перезарядки на 10с!', 2400);
  }

  /** Говно Аркадия в босс-файте: -3 HP и оглушение босса. */
  throwArkadyInFP() {
    if (!this.bossMode || this.dead || this.transitioning) return;
    if (!this.ctx.state.items.includes('говно_аркадия')) return;
    applyState(this.ctx.state, { items: { remove: ['говно_аркадия'] } });
    HorrorAudio.smarcha();
    const tx = this.bossLaneX[this.bossLane];
    const splat = this.textures.exists('vfx_arkady')
      ? this.add.image(WIDTH / 2, HEIGHT - 80, 'vfx_arkady').setDisplaySize(54, 54).setDepth(46)
      : this.add.circle(WIDTH / 2, HEIGHT - 80, 22, 0x6b401e, 0.96).setStrokeStyle(3, 0x2b1708).setDepth(46);
    this.tweens.add({
      targets: splat, x: tx, y: HEIGHT * 0.45, angle: 360, scale: 1.5, duration: 240,
      onComplete: () => {
        splat.destroy();
        if (this.textures.exists('vfx_boom')) {
          const bm = this.add.image(tx, HEIGHT * 0.45, 'vfx_boom').setDisplaySize(58, 58).setDepth(47);
          this.tweens.add({ targets: bm, displayWidth: 180, displayHeight: 180, alpha: 0, duration: 340, onComplete: () => bm.destroy() });
        }
        this.stunBoss(3500);
        this.hitBoss(3, 'ГОРДОСТЬ АРКАДИЯ (-3 HP)! Чудовище: «ФУУ!! ЧТО ЭТО ЗА КОШМАР?!»');
      }
    });
  }

  /** Победа над Чудовищем: выпадение Энергоса «Концлагерь» и возврат в комнату Гумуса. */
  defeatBoss() {
    this.bossPhase = 'defeated';
    this.transitioning = true;
    this.redPulse.setAlpha(0);
    HorrorAudio.creak();

    const dropId = 'энергетик_монстр';
    const eDef = getEnergyDef(dropId);
    if (eDef) {
      this.ctx.state.itemDefs[dropId] = {
        name: eDef.name, sprite: eDef.sprite, use: null, keep: true, carry: true
      };
    }
    applyState(this.ctx.state, { flags: ['чудовище_побеждено'], items: { add: [dropId] } });

    this.tweens.add({
      targets: [this.monsterFar, this.monsterNear],
      alpha: 0, y: HEIGHT * 0.8, duration: 900
    });
    this.showBanner('ЧУДОВИЩЕ ПОВЕРЖЕНО! Выпал Black Monster (в коллекцию энергонов)!', 3000);
    this.time.delayedCall(2200, () => {
      this.cameras.main.fadeOut(450, 0, 0, 0);
      this.cameras.main.once('camerafadeoutcomplete', () =>
        startSceneById(this, this.ctx, this.config.exit.to, this.config.exit.spawn));
    });
  }

  spawnFPSmoke() {
    for (let i = 0; i < 16; i++) {
      const p = this.add.image(WIDTH * (0.2 + Math.random() * 0.6), HEIGHT * (0.3 + Math.random() * 0.45), 'smoke_fp')
        .setDepth(45).setAlpha(0.75).setScale(1.2 + Math.random() * 1.4).setTint(0xdce2ec);
      this.tweens.add({
        targets: p,
        x: p.x + (Math.random() - 0.5) * 260,
        y: p.y - 40 - Math.random() * 90,
        scale: p.scale * 2.2,
        alpha: 0,
        duration: 2400 + Math.random() * 1200,
        onComplete: () => p.destroy()
      });
    }
  }

  triggerScreamer(who, message) {
    if (this.dead || this.transitioning) return;
    this.dead = true;
    this.hiding = false;
    this.closet.setVisible(false);
    this.monsterFar.setVisible(false);
    this.monsterNear.setVisible(false);
    const tex = this.textures.exists(`screamer_${who}`) ? `screamer_${who}` : 'screamer_monster';
    playScreamer(this, tex, () => {
      failScreen(this, {
        message: message || 'Тебя поймали в тёмном коридоре!',
        note: 'В шкафу гаси фонарик пробелом — или жми дым Кабжа на E.',
        hint: 'Пробел или клик — попробовать коридор снова',
        restart: () => this.scene.restart({ ...this.data_, spawnName: null })
      });
    });
  }

  refreshHud() {
    const stepText = this.bossMode
      ? `Босс-файт • Чудовище ${this.bossHp}/${this.bossMaxHp}`
      : (this.step === this.maxStep ? 'Дверь Гумуса (W / F — войти)' : `Коридор • Шаг ${this.step + 1}/${this.maxStep + 1}`);
    const lightTxt = this.flashlightOn ? 'Свет: ВКЛ' : 'Свет: ВЫКЛ';
    const hideTxt = this.hiding ? ' • В ШКАФУ' : '';
    const boostTxt = this.time.now < (this.boostUntil || 0) ? ' • ⚡БУСТ' : '';
    this.topLeft.setText(`${stepText} | ${lightTxt}${hideTxt}${boostTxt}`);

    const chNames = { repkine: 'Репкайн [Скан]', cabj: 'Кабж [Дым]', gumus: 'Гумус [Смарча]' };
    const snd = HorrorAudio.muted ? 'выкл' : 'вкл';
    this.topRight.setText(`${chNames[this.character()] || this.character()} | Звук(M): ${snd}`);

    if (this.bossMode) { this.alertText.setText(''); return; }

    if (this.threat === 'near') this.alertText.setText('ЧУДОВИЩЕ РЯДОМ! В шкаф + гаси свет или дым!');
    else if (this.threat === 'far') this.alertText.setText('Впереди шевелится тень…');
    else if (this.threat === 'repelled') this.alertText.setText('Путь ненадолго расчищен');
    else this.alertText.setText('');
  }

  update(time, delta) {
    if (this.dead || this.transitioning) return;
    const dt = delta / 1000;

    // Стрелки также могут двигать луч, если мышь не трогают.
    if (this.flashlightOn) {
      const swayX = Math.sin(time * 0.0022) * 5;
      const swayY = Math.cos(time * 0.0018) * 3;
      const lx = this.aimX + swayX;
      const ly = this.aimY + swayY;
      this.darkOn.setPosition(lx, ly);
      if (this.beamGlow) this.beamGlow.setPosition(lx, ly).setVisible(true);
      const stressed = this.threat === 'far' || this.threat === 'near' || this.magziAmbush;
      const dip = stressed && Math.sin(time * 0.031) > 0.88 ? 0.84 : 1;
      this.darkOn.setAlpha((0.95 + Math.sin(time * 0.017) * 0.03) * dip);
      this.darkOn.setScale(stressed && dip < 1 ? 0.96 : 1);
    }

    if (this.scanUntil > time) {
      this.scanPanel.setVisible(true);
      const sec = ((this.scanUntil - time) / 1000).toFixed(1);
      const dist = this.bossMode
        ? (this.bossPhase === 'lunge' ? 'ЗАМАХ — В ШКАФ!' : 'УЯЗВИМА ДЛЯ СМАРЧИ!')
        : { calm: 'ЧИСТО', repelled: 'ОТСТУПИЛО', far: '12 МЕТРОВ', near: 'В УПОР — УГРОЗА!' }[this.threat];
      this.scanLabel.setText(`ТАКТ. СКАН (${sec}с)\nСтатус: ${dist}\nШкаф: ${this.hiding ? 'спрятан' : 'снаружи'}`);
    } else {
      this.scanPanel.setVisible(false);
    }

    if (this.bossMode) {
      this.updateBoss(time, dt);
      return;
    }

    if (this.magziAmbush) {
      this.magziTimer += dt;
      this.redPulse.setAlpha(0.14 + Math.abs(Math.sin(time * 0.014)) * 0.18);
      if (time > this.heartbeatAt) {
        this.heartbeatAt = time + (this.magziAmbushLevel === 2 ? 480 : 600);
        HorrorAudio.heartbeat();
      }
      const limit = this.magziAmbushLevel === 2 ? 2.7 : 2.3;
      if (this.threat === 'repelled' || this.magziTimer >= limit) {
        const survived = this.magziAmbushLevel === 2
          ? ((this.hiding && !this.flashlightOn) || this.threat === 'repelled')
          : (!this.flashlightOn || this.threat === 'repelled');
        if (survived) {
          if (this.magziAmbushLevel === 2) this.magziAmbush2Done = true;
          else this.magziAmbush1Done = true;
          const usedSmoke = this.threat === 'repelled';
          if (usedSmoke) { this.smokeUntil = 0; this.setThreat('calm'); }
          this.magziAmbush = false;
          this.redPulse.setAlpha(0);
          this.stepTimer = 0;
          HorrorAudio.footstep();
          this.showBanner(
            usedSmoke
              ? 'Дым сбил Магзи с толку, но завеса рассеялась — дальше осторожнее!'
              : (this.magziAmbushLevel === 2
                ? 'Магзи прошмыгнул мимо шкафа, бормоча про 5G и театр…'
                : 'Магзи прошептал про 5G и прошёл мимо в темноте…'),
            2400
          );
        } else {
          this.triggerScreamer(
            'magzi',
            this.magziAmbushLevel === 2
              ? 'Магзи заметил тебя в коридоре — надо было залезть в шкаф и погасить свет!'
              : 'Магзи увидел луч фонарика и выскочил прямо на тебя!'
          );
        }
      }
      return;
    }

    if (this.step7Chase && this.step === 7) {
      this.step7Timer += dt;
      this.redPulse.setAlpha(0.18 + Math.abs(Math.sin(time * 0.018)) * 0.25);
      if (time > this.heartbeatAt) {
        this.heartbeatAt = time + 420;
        HorrorAudio.heartbeat();
      }
      if (this.threat === 'repelled' || (this.hiding && !this.flashlightOn)) {
        this.step7Chase = false;
        this.redPulse.setAlpha(0);
        this.showBanner('Вырвался! Беги в дверь Гумуса [W]!', 2000);
        return;
      }
      if (this.step7Timer >= 2.9) {
        this.triggerScreamer('monster', 'Чудовище нагнало тебя прямо перед дверью Гумуса!');
      }
      return;
    }

    if (this.threat === 'repelled') {
      if (time > this.smokeUntil) this.setThreat('calm');
      return;
    }

    this.stepTimer += dt;
    this.threatClock += dt * 1.25;

    if (this.threat === 'calm' && (this.step === 1 || this.step === 3 || this.step === 4 || this.step === 6)) {
      const wait = { 1: 0.7, 3: 3.2, 4: 0.5, 6: 0.4 }[this.step];
      if (this.stepTimer >= wait) this.setThreat('far');
    } else if (this.threat === 'far') {
      this.monsterFar.setScale(1 + Math.sin(time * 0.008) * 0.03);
      const escalate = this.step === 6 ? 1.35 : (this.step === 4 ? 1.5 : 1.8);
      if (this.threatClock >= escalate) {
        this.setThreat('near');
        HorrorAudio.heartbeat();
      }
    } else if (this.threat === 'near') {
      this.monsterNear.setScale(1 + Math.sin(time * 0.02) * 0.045);
      this.redPulse.setAlpha(0.16 + Math.abs(Math.sin(time * 0.012)) * 0.22);
      if (time > this.heartbeatAt) {
        this.heartbeatAt = time + 650;
        HorrorAudio.heartbeat();
      }
      const killAt = this.step === 6 ? 2.3 : (this.step === 4 ? 2.5 : 2.7);
      if (this.threatClock >= killAt) {
        if (this.hiding && !this.flashlightOn) {
          this.setThreat('repelled');
          this.smokeUntil = time + 4500;
          HorrorAudio.footstep();
          this.showBanner('Чудовище прошло мимо шкафа и ушло в темноту…', 2400);
        } else {
          const reason = this.hiding
            ? 'Чудовище заметило свет фонарика сквозь щели шкафа!'
            : 'Чудовище схватило тебя в тёмном коридоре!';
          this.triggerScreamer('monster', reason);
        }
      }
    } else if (this.step === this.maxStep) {
      this.doorLinger += dt;
      if (this.doorLinger >= 4.0 && this.doorLinger < 4.05 && this.flashlightOn) {
        HorrorAudio.creak();
        this.showBanner('За спиной шаги Магзи… быстрей входи [W / F]!', 2400);
      } else if (this.doorLinger >= 6.5 && this.flashlightOn && !this.hiding) {
        this.triggerScreamer('magzi', 'Магзи подкрался сзади у самой двери!');
      }
    }
  }

  /** Боевой цикл босса Чудовища: перемещение по коридору, телеграфируемый выпад и уклонение. */
  updateBoss(time, dt) {
    if (this.bossPhase === 'defeated') return;
    this.bossTimer += dt;

    if (this.bossPhase === 'stunned') {
      this.monsterFar.setScale(0.95 + Math.sin(time * 0.015) * 0.02);
      if (time >= this.bossStunUntil) {
        this.bossPhase = 'stalk';
        this.bossTimer = 0;
        this.bossLane = (this.bossLane + 1) % 3;
        this.monsterFar.clearTint().setPosition(this.bossLaneX[this.bossLane], HEIGHT * 0.64);
      }
      return;
    }

    if (this.bossPhase === 'stalk') {
      const tx = this.bossLaneX[this.bossLane];
      this.monsterFar.x = Phaser.Math.Linear(this.monsterFar.x, tx, Math.min(1, dt * 6));
      this.monsterFar.setScale(1 + Math.sin(time * 0.009) * 0.035);
      if (this.bossTimer >= 3.5) {
        this.bossPhase = 'lunge';
        this.bossTimer = 0;
        this.monsterFar.setVisible(false);
        this.monsterNear.setVisible(true).setPosition(this.bossLaneX[this.bossLane], HEIGHT * 0.86);
        HorrorAudio.heartbeat();
        this.showBanner('ЧУДОВИЩЕ БРОСАЕТСЯ! В шкаф [A/D] + гаси свет или дым [C->E]!', 2300);
      }
      return;
    }

    if (this.bossPhase === 'lunge') {
      this.monsterNear.setScale(1 + Math.sin(time * 0.024) * 0.05);
      this.redPulse.setAlpha(0.18 + Math.abs(Math.sin(time * 0.014)) * 0.24);
      if (time > this.heartbeatAt) {
        this.heartbeatAt = time + 550;
        HorrorAudio.heartbeat();
      }
      if (this.bossTimer >= 2.5) {
        this.redPulse.setAlpha(0);
        if (this.hiding && !this.flashlightOn) {
          this.stunBoss(2600);
          HorrorAudio.footstep();
          this.showBanner('Увернулись в шкафу! Жми E за Гумуса — бей смарчой!', 2200);
          return;
        }
        this.playerHp -= 1;
        HorrorAudio.phantomSting();
        this.cameras.main.shake(320, 0.03);
        if (this.hiding) {
          this.hiding = false;
          this.closet.setVisible(false);
        }
        this.refreshBossHud();
        if (this.playerHp <= 0) {
          this.triggerScreamer('monster', 'Чудовище одолело отряд в тёмном коридоре!');
          return;
        }
        this.bossPhase = 'stalk';
        this.bossTimer = 0;
        this.bossLane = (this.bossLane + 2) % 3;
        this.monsterNear.setVisible(false);
        this.monsterFar.setVisible(true).setPosition(this.bossLaneX[this.bossLane], HEIGHT * 0.64);
        this.showBanner(`Удар! Осталось ${this.playerHp} HP — в следующий раз в шкаф [A/D] без света!`, 2400);
      }
    }
  }
}

// ------------------------------------------------ финальный босс-файт: арена

/** Двойной босс-файт в театре Магзи: Гумус (смарча + рывок), Кабж (дым), Репкайн (скан) против Магзи и Чудовища. */
class BossArena extends Phaser.Scene {
  init(data) {
    this.data_ = data;
    this.ctx = {
      manifest: data.manifest, levels: data.levels, level: data.level, state: data.state
    };
    this.config = data.config;
    this.index = data.index;
  }

  prefix() {
    return `${this.ctx.level.id}_${this.index}`;
  }

  preload() {
    const p = this.prefix();
    if (!this.textures.exists(`${p}_map`)) this.load.image(`${p}_map`, this.config.map);
    if (!this.cache.json.exists(`${p}_collision`)) this.load.json(`${p}_collision`, this.config.collision);
    const bosses = this.config.bosses || {};
    if (bosses.magzi && !this.textures.exists(`${p}_boss_magzi`)) {
      this.load.image(`${p}_boss_magzi`, bosses.magzi.sprite);
    }
    if (bosses.monster && !this.textures.exists(`${p}_boss_monster`)) {
      this.load.image(`${p}_boss_monster`, bosses.monster.sprite);
    }
    for (const [id, path] of Object.entries(this.ctx.level.screamers || {})) {
      if (!id.startsWith('_') && !this.textures.exists(`screamer_${id}`)) {
        this.load.image(`screamer_${id}`, path);
      }
    }
    Object.entries(this.config.layers || {}).forEach(([id, path]) => {
      if (!id.startsWith('_') && !this.textures.exists(`${p}_${id}`)) {
        this.load.image(`${p}_${id}`, path);
      }
    });
  }

  character() {
    return this.names[this.charIndex] || 'gumus';
  }

  create() {
    const p = this.prefix();
    this.add.image(0, 0, `${p}_map`).setOrigin(0, 0).setDepth(-1000);
    this.zones = this.cache.json.get(`${p}_collision`).walkable;
    if (!this.textures.exists('smoke_fp')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0xffffff, 1).fillCircle(24, 24, 24).generateTexture('smoke_fp', 48, 48);
      g.destroy();
    }
    if (!this.textures.exists('shadow_arena')) makeShadowTexture(this, 'shadow_arena', 64, 24);

    // В финале всегда доступны трое: старт за Гумуса.
    this.names = ['gumus', 'repkine', 'cabj'].filter((id) => this.textures.exists(`${id}_idle_down`));
    if (!this.names.length) this.names = ['repkine'];
    this.charIndex = 0;

    // Сцена Phaser переиспользуется — сбрасываем все поля.
    this.result = 'playing';
    this.dead = false;
    this.won = false;
    this.phase2 = false;
    this.bearShield = Boolean((this.ctx.state.flags || {})['отдал_медведя']);
    this.arkadySuppressedFan = Boolean((this.ctx.state.flags || {})['магзи_обмазан']);
    this.arkadyPendingCommit = false;
    this.scanShots = 0;
    const eCntAll = (this.ctx.state.items || []).filter(isEnergyItem).length;
    this.playerHp = eCntAll >= 4 ? 3 : 2;
    this.playerMaxHp = this.playerHp;
    this.invulnUntil = 0;
    this.dashUntil = 0;
    this.dashCooldownUntil = 0;
    this.dashDir = { x: 1, y: 0 };
    this.boostUntil = 0;
    this.energyChargeUsed = false;
    this.weakUntil = 0;
    this.cooldownUntil = {};
    this.facing = 'side';
    this.flipX = false;
    this.feet = { x: 220, y: 550 };
    this.projectiles = [];
    this.enemyOrbs = [];
    this.smokeRings = [];
    this.heartbeatAt = 0;

    this.stageTint = this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x3a060e, 0.14)
      .setOrigin(0, 0).setDepth(50000);
    this.playerShadow = this.add.image(this.feet.x, this.feet.y, 'shadow_arena')
      .setOrigin(0.5, 0.5).setDepth(this.feet.y - 1);
    const ch0 = this.character();
    const idleH = this.textures.get(`${ch0}_idle_down`).source[0].height;
    this.playerScale = (this.config.playerHeight || 132) / idleH;
    this.player = this.add.sprite(this.feet.x, this.feet.y, `${ch0}_idle_side`)
      .setOrigin(0.5, 1).setScale(this.playerScale).setDepth(this.feet.y);

    const flags = this.ctx.state.flags || {};
    this.bossEnraged = Boolean(flags['босс_в_ярости']);
    const mBase = ((this.config.bosses || {}).magzi || {}).hp || 12;
    const mHp = (flags['магзи_обмазан'] ? Math.max(6, mBase - 4)
      : (flags['босс_ослаблен'] ? Math.max(7, mBase - 3) : mBase)) + (this.bossEnraged ? 2 : 0);
    const kHp = ((this.config.bosses || {}).monster || {}).hp || 14;

    this.magzi = {
      id: 'magzi', name: 'Магзи', maxHp: mHp, hp: mHp, x: 960, y: 415,
      castTimer: 1.6, castCount: 0, teleportTimer: 5.5, telegraphUntil: 0,
      stunUntil: 0, tauntTimer: 2.5,
      shadow: this.add.image(960, 415, 'shadow_arena').setScale(1.35, 1.1).setDepth(414),
      sprite: this.add.image(960, 415, `${p}_boss_magzi`).setOrigin(0.5, 1).setDepth(415),
      ring: this.textures.exists('glow')
        ? this.add.image(960, 355, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xff2255).setDisplaySize(130, 130).setAlpha(0).setDepth(416)
        : this.add.circle(960, 355, 42, 0xff2244, 0).setStrokeStyle(3, 0xff5577, 0).setDepth(416)
    };
    this.monster = {
      id: 'monster', name: 'Чудовище', maxHp: kHp, hp: kHp, x: 950, y: 605,
      state: 'stalk', timer: 2.2, dirX: -1, dirY: 0, stunUntil: 0,
      shadow: this.add.image(950, 605, 'shadow_arena').setScale(1.45, 1.15).setDepth(604),
      sprite: this.add.image(950, 605, `${p}_boss_monster`).setOrigin(0.5, 1).setDepth(605),
      telegraph: this.add.graphics().setDepth(300)
    };
    this.tauntText = this.add.text(960, 260, '', {
      fontFamily: 'monospace', fontSize: '15px', color: '#ffdede',
      backgroundColor: '#2a0912cc', padding: { x: 8, y: 4 }
    }).setOrigin(0.5, 1).setVisible(false).setDepth(90000);

    this.keys = this.input.keyboard.addKeys({
      up: 'W', down: 'S', left: 'A', right: 'D',
      upArrow: 'UP', downArrow: 'DOWN', leftArrow: 'LEFT', rightArrow: 'RIGHT'
    });
    const on = (k, fn) => this.input.keyboard.on(`keydown-${k}`, fn);
    on('SPACE', () => this.tryDash());
    on('SHIFT', () => this.tryDash());
    on('C', () => this.switchCharacter());
    on('E', () => this.useAbility(null));
    on('ONE', () => this.useEnergy());
    on('TWO', () => this.throwArkady());
    on('M', () => { HorrorAudio.muted = !HorrorAudio.muted; this.refreshHud(); });
    on('ESC', () => openScenePause(this));
    this.input.on('pointerdown', (ptr) => {
      if (ptr.leftButtonDown() && !this.dead && !this.won) {
        HorrorAudio.ensure();
        this.useAbility({ x: ptr.worldX, y: ptr.worldY });
      }
    });

    this.createHud();
    if (this.textures.exists('glow')) {
      this.spotL = this.add.image(340, 260, 'glow').setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xff3858).setDisplaySize(540, 620).setAlpha(0.2).setDepth(45000);
      this.spotR = this.add.image(940, 260, 'glow').setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xffb44a).setDisplaySize(540, 620).setAlpha(0.18).setDepth(45000);
      this.tweens.add({ targets: this.spotL, x: 520, alpha: { from: 0.16, to: 0.3 }, duration: 2900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.tweens.add({ targets: this.spotR, x: 760, alpha: { from: 0.14, to: 0.28 }, duration: 3300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    makeFogTexture(this, 'atmosphere_fog');
    const fogArena = this.add.tileSprite(0, HEIGHT - 200, WIDTH, 200, 'atmosphere_fog')
      .setOrigin(0, 0).setTint(0x4a2232).setAlpha(0.26).setDepth(48000);
    this.tweens.add({ targets: fogArena, tilePositionX: { from: 0, to: 512 }, duration: 26000, repeat: -1 });
    makeVignetteTexture(this, 'vignette', WIDTH, HEIGHT);
    this.add.image(0, 0, 'vignette').setOrigin(0, 0).setAlpha(0.56).setDepth(52000);
    this.showBanner('ФИНАЛ! Магзи и Чудовище озверели! E/ЛКМ — смарча, Пробел — рывок, C — смена героя!', 4200);
    HorrorAudio.ensure();
    HorrorAudio.phantomSting();
    this.cameras.main.fadeIn(350, 0, 0, 0);
  }

  createHud() {
    this.add.rectangle(0, 0, WIDTH, 66, 0x09050a, 0.82).setOrigin(0, 0).setDepth(91000);
    this.hpHud = this.add.text(14, 10, '', { fontFamily: 'monospace', fontSize: '18px', color: '#ff8ea1' }).setDepth(91001);
    this.charHud = this.add.text(14, 36, '', { fontFamily: 'monospace', fontSize: '13px', color: '#d8e4f0' }).setDepth(91001);

    this.magziLabel = this.add.text(WIDTH / 2 - 14, 10, 'МАГЗИ', {
      fontFamily: 'monospace', fontSize: '13px', color: '#ff9ab0'
    }).setOrigin(1, 0).setDepth(91001);
    this.add.rectangle(WIDTH / 2 - 210, 30, 196, 14, 0x260c14, 1).setOrigin(0, 0).setStrokeStyle(1, 0x6e2438).setDepth(91001);
    this.magziBar = this.add.rectangle(WIDTH / 2 - 208, 32, 192, 10, 0xe82e5c, 1).setOrigin(0, 0).setDepth(91002);

    this.monsterLabel = this.add.text(WIDTH / 2 + 14, 10, 'ЧУДОВИЩЕ', {
      fontFamily: 'monospace', fontSize: '13px', color: '#ffe0a8'
    }).setOrigin(0, 0).setDepth(91001);
    this.add.rectangle(WIDTH / 2 + 14, 30, 196, 14, 0x24160c, 1).setOrigin(0, 0).setStrokeStyle(1, 0x7a4c28).setDepth(91001);
    this.monsterBar = this.add.rectangle(WIDTH / 2 + 16, 32, 192, 10, 0xf27d3b, 1).setOrigin(0, 0).setDepth(91002);

    this.sndHud = this.add.text(WIDTH - 14, 12, '', {
      fontFamily: 'monospace', fontSize: '13px', color: '#a8b8c8'
    }).setOrigin(1, 0).setDepth(91001);

    this.add.rectangle(0, HEIGHT - 38, WIDTH, 38, 0x09050a, 0.82).setOrigin(0, 0).setDepth(91000);
    this.itemHud = this.add.text(WIDTH / 2, HEIGHT - 19, '', {
      fontFamily: 'monospace', fontSize: '13px', color: '#e6eff8'
    }).setOrigin(0.5, 0.5).setDepth(91001);

    this.banner = this.add.text(WIDTH / 2, 86, '', {
      fontFamily: 'monospace', fontSize: '17px', color: '#ffe79a',
      backgroundColor: '#1a0a12ee', padding: { x: 14, y: 7 },
      align: 'center', wordWrap: { width: WIDTH - 140 }
    }).setOrigin(0.5, 0).setDepth(92000).setVisible(false);
    this.refreshHud();
  }

  showBanner(text, ms) {
    if (!this.banner || !this.banner.scene || !this.banner.active) return;
    this.banner.setText(text).setVisible(true);
    if (this.bannerTimer) this.bannerTimer.remove(false);
    this.bannerTimer = this.time.delayedCall(ms || 2400, () => { if (this.banner && this.banner.scene && this.banner.active) this.banner.setVisible(false); });
  }

  refreshHud() {
    const hearts = '♥'.repeat(Math.max(0, this.playerHp)) + '♡'.repeat(Math.max(0, this.playerMaxHp - this.playerHp));
    const boost = this.time.now < this.boostUntil ? ' ⚡БУСТ' : '';
    this.hpHud.setText(`HP: ${hearts}${boost}`);
    const names = { gumus: 'Гумус [Смарча]', repkine: 'Репкайн [Скан ×2]', cabj: 'Кабж [Дым]' };
    this.charHud.setText(`Герой: ${names[this.character()] || this.character()}`);
    this.sndHud.setText(`Звук(M): ${HorrorAudio.muted ? 'выкл' : 'вкл'}`);

    this.magziLabel.setText(`МАГЗИ ${this.magzi.hp}/${this.magzi.maxHp}`);
    this.magziBar.width = Math.max(0, Math.round(192 * (this.magzi.hp / this.magzi.maxHp)));
    this.monsterLabel.setText(`ЧУДОВИЩЕ ${this.monster.hp}/${this.monster.maxHp}`);
    this.monsterBar.width = Math.max(0, Math.round(192 * (this.monster.hp / this.monster.maxHp)));

    const items = this.ctx.state.items || [];
    const eCnt = items.filter(isEnergyItem).length;
    const hasGift = items.includes('говно_аркадия');
    const parts = ['WASD — шаг', 'Пробел — рывок', 'E/ЛКМ — атака', 'C — герой'];
    if (eCnt > 0 && !this.energyChargeUsed) parts.push(`[1] Заряд коллекции (${eCnt}/${ENERGY_CATALOG.length})`);
    if (hasGift) parts.push('[2] Говно Аркадия (-4 HP всем!)');
    this.itemHud.setText(parts.join('  •  '));
  }

  switchCharacter() {
    if (this.dead || this.won || this.names.length <= 1) return;
    HorrorAudio.ensure();
    this.charIndex = (this.charIndex + 1) % this.names.length;
    if (typeof window !== 'undefined' && window.GameAudio && window.GameAudio.switchChar) window.GameAudio.switchChar();
    const ch = this.character();
    this.playerScale = (this.config.playerHeight || 132) / this.textures.get(`${ch}_idle_down`).source[0].height;
    this.player.setScale(this.playerScale).setTexture(`${ch}_idle_${this.facing}`);
    const tips = { gumus: 'Гумус — E/ЛКМ: смарча!', repkine: 'Репкайн — E: скан ×2 урон!', cabj: 'Кабж — E: дым (стирает 5G сферы!)' };
    this.showBanner(tips[ch] || ch, 1700);
    this.refreshHud();
  }

  tryDash() {
    if (this.dead || this.won) return;
    const now = this.time.now;
    if (now < this.dashCooldownUntil) return;
    HorrorAudio.ensure();
    const boosted = now < this.boostUntil;
    this.dashUntil = now + 220;
    this.invulnUntil = Math.max(this.invulnUntil, now + 380);
    this.dashCooldownUntil = now + (boosted ? 650 : 1150);
    if (typeof window !== 'undefined' && window.GameAudio && window.GameAudio.dash) window.GameAudio.dash();
    const ghost = this.add.image(this.feet.x, this.feet.y, this.player.texture.key)
      .setOrigin(0.5, 1).setScale(this.playerScale).setFlipX(this.flipX)
      .setTint(0x7feaff).setAlpha(0.55).setDepth(this.feet.y - 2);
    this.tweens.add({ targets: ghost, alpha: 0, duration: 260, onComplete: () => ghost.destroy() });
  }

  nearestBoss() {
    const alive = [this.magzi, this.monster].filter((b) => b.hp > 0);
    if (!alive.length) return null;
    alive.sort((a, b) => Phaser.Math.Distance.Between(this.feet.x, this.feet.y, a.x, a.y)
      - Phaser.Math.Distance.Between(this.feet.x, this.feet.y, b.x, b.y));
    return alive[0];
  }

  useAbility(aim) {
    if (this.dead || this.won) return;
    HorrorAudio.ensure();
    const ch = this.character();
    const now = this.time.now;
    const boosted = now < this.boostUntil;
    if ((this.cooldownUntil[ch] || 0) > now) {
      if (ch !== 'gumus') this.showBanner('Способность перезаряжается…', 900);
      return;
    }

    if (ch === 'repkine') {
      this.cooldownUntil.repkine = now + (boosted ? 2500 : 5500);
      this.scanShots = 3;
      this.weakUntil = now + 10000;
      HorrorAudio.scanPing();
      this.showBanner('Тактический скан! Следующие 3 смарчи Гумуса бьют ×2!', 2200);
      return;
    }

    if (ch === 'cabj') {
      this.cooldownUntil.cabj = now + (boosted ? 2500 : 5500);
      HorrorAudio.smokeHiss();
      if (this.textures.exists('smoke')) {
        for (let i = 0; i < 8; i++) {
          const ang = (Math.PI * 2 * i) / 8;
          const p = this.add.image(this.feet.x, this.feet.y - 36, 'smoke')
            .setTint(0xd4dde8).setScale(1.2).setAlpha(0.68).setDepth(45000);
          this.tweens.add({
            targets: p,
            x: this.feet.x + Math.cos(ang) * 210,
            y: this.feet.y - 36 + Math.sin(ang) * 165,
            scale: 4.2, alpha: 0, duration: 640,
            onComplete: () => p.destroy()
          });
        }
      } else {
        const ring = this.add.circle(this.feet.x, this.feet.y - 36, 20, 0xdce6f2, 0.45)
          .setStrokeStyle(3, 0xffffff, 0.7).setDepth(45000);
        this.tweens.add({ targets: ring, scale: 12, alpha: 0, duration: 600, onComplete: () => ring.destroy() });
      }
      let cleared = 0;
      this.enemyOrbs = this.enemyOrbs.filter((o) => {
        if (Phaser.Math.Distance.Between(this.feet.x, this.feet.y - 36, o.x, o.y) <= 250) {
          o.sprite.destroy();
          cleared++;
          return false;
        }
        return true;
      });
      [this.magzi, this.monster].forEach((b) => {
        if (b.hp > 0 && Phaser.Math.Distance.Between(this.feet.x, this.feet.y, b.x, b.y) <= 290) {
          b.stunUntil = now + 2600;
          if (b.id === 'monster') b.telegraph.clear();
        }
      });
      this.showBanner(cleared ? `Дымовая завеса стёрла ${cleared} сфер 5G и оглушила!` : 'Дымовая завеса!', 2000);
      return;
    }

    // gumus (default): aimed smarcha projectile
    this.cooldownUntil.gumus = now + (boosted ? 260 : 450);
    HorrorAudio.smarcha();
    const ox = this.feet.x;
    const oy = this.feet.y - 64;
    let tx = aim ? aim.x : 0;
    let ty = aim ? aim.y : 0;
    if (!aim) {
      const nb = this.nearestBoss();
      if (!nb) return;
      tx = nb.x; ty = nb.y - 60;
    }
    const ang = Math.atan2(ty - oy, tx - ox);
    const crit = this.scanShots > 0;
    if (crit) {
      this.scanShots -= 1;
      if (this.scanShots <= 0) this.weakUntil = 0;
    }
    const spKey = `${this.prefix()}_smarcha`;
    const texS = this.textures.exists(spKey) ? spKey : (this.textures.exists('vfx_smarcha') ? 'vfx_smarcha' : null);
    const blob = texS
      ? this.add.image(ox, oy, texS).setDisplaySize(crit ? 42 : 34, crit ? 22 : 18)
          .setRotation(ang).setTint(crit ? 0xf2ff99 : 0xffffff).setDepth(45000)
      : this.add.circle(ox, oy, crit ? 13 : 10, crit ? 0xd9ff6b : 0xb3e354, 0.96)
          .setStrokeStyle(3, 0x32521b).setDepth(45000);
    this.projectiles.push({
      x: ox, y: oy, vx: Math.cos(ang) * 600, vy: Math.sin(ang) * 600,
      dmg: crit ? 2 : 1, life: 2.2, sprite: blob
    });
  }

  useEnergy() {
    if (this.dead || this.won || this.energyChargeUsed) return;
    const eCnt = (this.ctx.state.items || []).filter(isEnergyItem).length;
    if (eCnt <= 0) return;
    this.energyChargeUsed = true;
    this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 1);
    this.boostUntil = this.time.now + 4500;
    this.cooldownUntil = {};
    HorrorAudio.scanPing();
    this.refreshHud();
    this.showBanner('⚡ ЗАРЯД КОЛЛЕКЦИИ! +1 HP, скорость и быстрая смарча на 4.5с (банки сохранены)!', 2400);
  }

  throwArkady() {
    if (this.result !== 'playing' || this.dead || this.won) return;
    if (!(this.ctx.state.items || []).includes('говно_аркадия')) return;
    // Не удаляем из профиля до победы — при смерти в бою подарок вернётся!
    const idx = this.ctx.state.items.indexOf('говно_аркадия');
    if (idx !== -1) this.ctx.state.items.splice(idx, 1);
    this.arkadyPendingCommit = true;
    HorrorAudio.smarcha();
    const bomb = this.textures.exists('vfx_arkady')
      ? this.add.image(this.feet.x, this.feet.y - 50, 'vfx_arkady').setDisplaySize(54, 54).setDepth(46000)
      : this.add.circle(this.feet.x, this.feet.y - 50, 20, 0x6b401e, 0.98).setStrokeStyle(3, 0x2a1608).setDepth(46000);
    this.tweens.add({
      targets: bomb, x: 760, y: 490, angle: 360, scale: 1.5, duration: 280,
      onComplete: () => {
        bomb.destroy();
        if (this.textures.exists('vfx_boom')) {
          const bm = this.add.image(760, 490, 'vfx_boom').setDisplaySize(64, 64).setDepth(46001);
          this.tweens.add({ targets: bm, displayWidth: 210, displayHeight: 210, alpha: 0, duration: 360, onComplete: () => bm.destroy() });
        }
        if (this.result !== 'playing' || this.dead || this.won) return;
        this.cameras.main.shake(300, 0.025);
        [this.magzi, this.monster].forEach((b) => {
          if (b.hp > 0) {
            b.stunUntil = this.time.now + 3500;
            if (b.id === 'monster') b.telegraph.clear();
            this.damageBoss(b, 4);
          }
        });
        this.showBanner('ГОРДОСТЬ АРКАДИЯ (-4 HP ВСЕМ)! Магзи: «ФУУУ!! ЭТО НЕ ПО СЦЕНАРИЮ!!»', 2800);
      }
    });
  }

  spawnSplat(x, y, color) {
    if (this.textures.exists('dot')) {
      const em = this.add.particles(x, y, 'dot', {
        lifespan: { min: 180, max: 320 },
        speed: { min: 50, max: 130 },
        scale: { start: 1.8, end: 0.2 },
        alpha: { start: 0.95, end: 0 },
        tint: [color, 0xffffff],
        frequency: -1
      }).setDepth(45001);
      em.explode(14, 0, 0);
      this.time.delayedCall(380, () => em.destroy());
      return;
    }
    for (let i = 0; i < 6; i++) {
      const p = this.add.circle(x, y, 4 + Math.random() * 4, color, 0.9).setDepth(45001);
      const a = Math.random() * Math.PI * 2;
      const d = 24 + Math.random() * 46;
      this.tweens.add({ targets: p, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, alpha: 0, duration: 280, onComplete: () => p.destroy() });
    }
  }

  damageBoss(b, dmg) {
    if (this.result !== 'playing' || this.dead || this.won || b.hp <= 0) return;
    b.hp = Math.max(0, b.hp - dmg);
    this.spawnSplat(b.x, b.y - 62, dmg > 1 ? 0xd9ff6b : 0xa5d649);
    b.sprite.setTint(0xc8ff88);
    this.cameras.main.shake(90, 0.008);
    this.time.delayedCall(150, () => {
      if (b.hp > 0 && b.sprite.active) b.sprite.clearTint();
    });
    if (b.hp <= 0) {
      if (b.ring) b.ring.setAlpha(0);
      if (b.telegraph) b.telegraph.clear();
      this.tweens.add({ targets: [b.sprite, b.shadow], alpha: 0, y: b.y + 40, duration: 550 });
      this.showBanner(`${b.name.toUpperCase()} ПОВЕРЖЕН${b.id === 'monster' ? 'О' : ''}!`, 2100);
    }
    this.refreshHud();

    const total = this.magzi.hp + this.monster.hp;
    const maxTotal = this.magzi.maxHp + this.monster.maxHp;
    if (!this.phase2 && total > 0 && (this.magzi.hp === 0 || this.monster.hp === 0 || total <= maxTotal / 2)) {
      this.triggerPhase2();
    }
    if (this.magzi.hp <= 0 && this.monster.hp <= 0) this.defeatDuo();
  }

  triggerPhase2() {
    this.phase2 = true;
    this.stageTint.setFillStyle(0x6e0818, 0.24);
    if (this.textures.exists('glow')) {
      const surge = this.add.image(WIDTH / 2, HEIGHT / 2, 'glow')
        .setBlendMode(Phaser.BlendModes.ADD).setTint(0xff2244)
        .setDisplaySize(220, 220).setAlpha(0.75).setDepth(50001);
      this.tweens.add({
        targets: surge, displayWidth: 1600, displayHeight: 1200, alpha: 0, duration: 680,
        onComplete: () => surge.destroy()
      });
    }
    const key = this.magzi.hp > 0 && this.textures.exists('screamer_magzi') ? 'screamer_magzi' : 'screamer_monster';
    if (this.textures.exists(key)) {
      const flash = this.add.image(WIDTH / 2, HEIGHT / 2, key).setDepth(85000).setAlpha(0.45).setScale(1.08);
      this.time.delayedCall(220, () => flash.destroy());
    }
    HorrorAudio.phantomSting();
    this.cameras.main.shake(300, 0.024);
    this.showBanner('ФАЗА 2: ОНИ ОЗВЕРЕЛИ! УКЛОНЯЙСЯ [WASD / ПРОБЕЛ] И ДОБИВАЙ СМАРЧОЙ!', 3000);
  }

  damagePlayer(srcId) {
    const now = this.time.now;
    if (this.result !== 'playing' || this.dead || this.won || now < this.invulnUntil) return;
    if (srcId === 'magzi' && this.bearShield) {
      this.bearShield = false;
      this.invulnUntil = now + 900;
      this.showBanner('Жёлтый медведь закрыл тебя от первого залпа 5G!', 2000);
      return;
    }
    this.playerHp -= 1;
    this.invulnUntil = now + 1150;
    HorrorAudio.phantomSting();
    this.cameras.main.shake(260, 0.028);
    this.player.setTint(0xff4455);
    this.time.delayedCall(220, () => { if (!this.dead && this.player.active) this.player.clearTint(); });
    this.refreshHud();
    if (this.playerHp <= 0) {
      this.result = 'lost';
      this.dead = true;
      if (this.arkadyPendingCommit && !(this.ctx.state.items || []).includes('говно_аркадия')) {
        this.ctx.state.items.push('говно_аркадия');
        this.arkadyPendingCommit = false;
      }
      this.monster.telegraph.clear();
      const sKey = this.textures.exists(`screamer_${srcId}`) ? `screamer_${srcId}` : 'screamer_monster';
      playScreamer(this, sKey, () => failScreen(this, {
        message: srcId === 'magzi'
          ? 'Магзи накрыл тебя волной 5G-спектакля!'
          : 'Чудовище нагнало Гумуса посреди театра!',
        note: 'Жми Пробел для рывка (неуязвимость), C→E за Кабжа чистит сферы, C→E за Репкайна даёт ×2 на 3 удара.',
        hint: 'Пробел или клик — повторить финальный бой',
        restart: () => this.scene.restart(this.data_)
      }));
    }
  }

  defeatDuo() {
    if (this.result !== 'playing' || this.won || this.dead) return;
    this.result = 'won';
    this.won = true;
    if (this.arkadyPendingCommit) {
      applyState(this.ctx.state, { items: { remove: ['говно_аркадия'] } });
      this.arkadyPendingCommit = false;
    }
    this.enemyOrbs.forEach((o) => o.sprite.destroy());
    this.enemyOrbs = [];
    this.monster.telegraph.clear();
    const dropId = 'энергетик_монстр';
    const eDef = getEnergyDef(dropId);
    if (eDef) {
      this.ctx.state.itemDefs[dropId] = {
        name: eDef.name, sprite: eDef.sprite, use: null, keep: true, carry: true
      };
    }
    applyState(this.ctx.state, {
      flags: ['чудовище_побеждено', 'магзи_пропустил'],
      items: { add: this.bossEnraged ? [dropId, 'память_дерзил_магзи'] : [dropId] }
    });
    if (this.bossEnraged && typeof window !== 'undefined' && window.GameUI) {
      window.GameUI.unlockAchievement('enraged_magzi');
    }
    HorrorAudio.creak();
    this.showBanner(
      this.bossEnraged
        ? 'МАГЗИ И ЧУДОВИЩЕ ПОВЕРЖЕНЫ! Выпал Black Monster + память «Аплодисменты Магзи»!'
        : 'МАГЗИ И ЧУДОВИЩЕ ПОВЕРЖЕНЫ! Выпал Black Monster (в коллекцию энергонов)!',
      3200
    );
    this.time.delayedCall(2500, () => {
      this.cameras.main.fadeOut(450, 0, 0, 0);
      this.cameras.main.once('camerafadeoutcomplete', () =>
        startSceneById(this, this.ctx, this.config.exit.to, this.config.exit.spawn));
    });
  }

  fireOrb(x, y, ang, speed) {
    const oKey = `${this.prefix()}_orb_5g`;
    const orb = this.textures.exists(oKey)
      ? this.add.image(x, y, oKey).setDisplaySize(30, 26).setDepth(44000)
      : this.add.circle(x, y, 10, 0xff3b6e, 0.96).setStrokeStyle(3, 0xffe4ec).setDepth(44000);
    if (this.textures.exists(oKey)) {
      this.tweens.add({ targets: orb, angle: 360, duration: 900, repeat: -1 });
    }
    this.enemyOrbs.push({ x, y, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, life: 4.5, sprite: orb });
  }

  update(time, delta) {
    if (this.dead || this.won) return;
    const dt = Math.min(0.05, delta / 1000);
    const boosted = time < this.boostUntil;

    let dx = 0; let dy = 0;
    if (this.keys.left.isDown || this.keys.leftArrow.isDown) dx -= 1;
    if (this.keys.right.isDown || this.keys.rightArrow.isDown) dx += 1;
    if (this.keys.up.isDown || this.keys.upArrow.isDown) dy -= 1;
    if (this.keys.down.isDown || this.keys.downArrow.isDown) dy += 1;
    if (dx || dy) {
      const l = Math.hypot(dx, dy);
      dx /= l; dy /= l;
      this.dashDir = { x: dx, y: dy };
    }
    const speed = time < this.dashUntil ? 620 : (boosted ? 325 : 240);
    const mx = time < this.dashUntil ? this.dashDir.x : dx;
    const my = time < this.dashUntil ? this.dashDir.y : dy;
    const nx = this.feet.x + mx * speed * dt;
    const ny = this.feet.y + my * speed * dt;
    if (this.zones.some((z) => zoneContains(z, nx, this.feet.y))) this.feet.x = nx;
    if (this.zones.some((z) => zoneContains(z, this.feet.x, ny))) this.feet.y = ny;

    const ch = this.character();
    if (mx || my) {
      if (Math.abs(mx) >= Math.abs(my)) { this.facing = 'side'; this.flipX = mx < 0; }
      else { this.facing = my < 0 ? 'up' : 'down'; this.flipX = false; }
      const animKey = `${ch}_walk_${this.facing}`;
      if (this.anims.exists(animKey)) this.player.anims.play(animKey, true);
    } else {
      this.player.anims.stop();
      this.player.setTexture(`${ch}_idle_${this.facing}`);
    }
    this.player.setPosition(Math.round(this.feet.x), Math.round(this.feet.y))
      .setFlipX(this.flipX).setDepth(this.feet.y)
      .setAlpha(time < this.invulnUntil && Math.floor(time / 70) % 2 === 0 ? 0.5 : 1);
    this.playerShadow.setPosition(Math.round(this.feet.x), Math.round(this.feet.y)).setDepth(this.feet.y - 1);

    this.updateMagzi(time, dt);
    this.updateMonster(time, dt);
    this.updateProjectiles(time, dt);
  }

  updateMagzi(time, dt) {
    const m = this.magzi;
    if (m.hp <= 0) return;
    if (time < m.stunUntil) {
      m.sprite.setTint(0x9cb8d4);
      m.ring.setAlpha(0);
      return;
    }
    if (time < this.weakUntil) m.sprite.setTint(0xfff08a);
    else if (m.sprite.tintTopLeft !== 0xc8ff88) m.sprite.clearTint();

    m.x += Math.sin(time * 0.0014) * (this.phase2 ? 75 : 48) * dt;
    m.x = Phaser.Math.Clamp(m.x, 220, 1100);
    m.y = 415 + Math.sin(time * 0.003) * 18;
    m.sprite.setPosition(Math.round(m.x), Math.round(m.y)).setDepth(m.y);
    m.shadow.setPosition(Math.round(m.x), Math.round(m.y)).setDepth(m.y - 1);
    m.ring.setPosition(m.x, m.y - 72);

    m.teleportTimer -= dt;
    if (m.teleportTimer <= 0) {
      m.teleportTimer = this.phase2 ? 4.8 : 6.5;
      this.spawnSplat(m.x, m.y - 60, 0xff4477);
      m.x = Phaser.Math.Between(280, 1080);
      this.spawnSplat(m.x, m.y - 60, 0xff99bb);
    }

    m.tauntTimer -= dt;
    if (m.tauntTimer <= 0) {
      m.tauntTimer = 5.2;
      const lines = ['РАЙ НА КОНЧИКАХ ПАЛЬЦЕВ!!', 'ВЫШЕЛ АРБИТРАЖНЫЙ СУД!!', 'ЭТО ВЫСОКИЙ ТЕАТР!!', 'ЭКРАНИРУЙСЯ ФОЛЬГОЙ!!'];
      this.tauntText.setText(lines[Math.floor(Math.random() * lines.length)])
        .setPosition(m.x, m.y - 144).setVisible(true);
      this.time.delayedCall(1900, () => { if (this.tauntText.active) this.tauntText.setVisible(false); });
    }

    m.castTimer -= dt;
    if (m.castTimer <= 0.55 && m.castTimer > 0) {
      m.ring.setAlpha(0.76).setDisplaySize(148, 148);
    } else if (m.castTimer <= 0) {
      m.ring.setAlpha(0);
      m.castTimer = (this.phase2 ? 1.45 : 1.98) * (this.bossEnraged ? 0.85 : 1);
      m.castCount++;
      const spd = (this.phase2 ? 345 : 305) * (this.bossEnraged ? 1.15 : 1);
      if (m.castCount % 3 === 0) {
        const n = this.phase2 ? 10 : (this.arkadySuppressedFan ? 3 : 8);
        for (let i = 0; i < n; i++) this.fireOrb(m.x, m.y - 72, (Math.PI * 2 * i) / n, spd * 0.88);
      } else {
        const base = Math.atan2(this.feet.y - 40 - (m.y - 72), this.feet.x - m.x);
        const spread = this.phase2 ? [-0.46, -0.23, 0, 0.23, 0.46]
          : (this.arkadySuppressedFan ? [0] : [-0.28, 0, 0.28]);
        spread.forEach((off) => this.fireOrb(m.x, m.y - 72, base + off, spd));
      }
    }
  }

  updateMonster(time, dt) {
    const k = this.monster;
    if (k.hp <= 0) return;
    if (time < k.stunUntil) {
      k.telegraph.clear();
      k.sprite.setTint(0x9cb8d4);
      return;
    }
    if (time < this.weakUntil) k.sprite.setTint(0xfff08a);
    else if (k.sprite.tintTopLeft !== 0xc8ff88) k.sprite.clearTint();

    k.timer -= dt;
    if (k.state === 'stalk') {
      const ang = Math.atan2(this.feet.y - k.y, this.feet.x - k.x);
      const spd = (this.phase2 ? 135 : 110) * (this.bossEnraged ? 1.18 : 1);
      k.x = Phaser.Math.Clamp(k.x + Math.cos(ang) * spd * dt, 75, WIDTH - 75);
      k.y = Phaser.Math.Clamp(k.y + Math.sin(ang) * spd * dt, 370, HEIGHT - 50);
      k.sprite.setFlipX(this.feet.x > k.x);
      if (k.timer <= 0) {
        k.state = 'windup';
        k.timer = Math.max(0.45, (this.phase2 ? 0.68 : 0.85) - (this.bossEnraged ? 0.1 : 0));
        k.dirX = Math.cos(ang); k.dirY = Math.sin(ang);
        HorrorAudio.heartbeat();
      }
    } else if (k.state === 'windup') {
      k.telegraph.clear().lineStyle(6, 0xff2233, 0.45 + Math.abs(Math.sin(time * 0.02)) * 0.4);
      k.telegraph.lineBetween(k.x, k.y - 16, k.x + k.dirX * 420, k.y - 16 + k.dirY * 420);
      if (k.timer <= 0) {
        k.telegraph.clear();
        k.state = 'dash';
        k.timer = 0.62;
      }
    } else if (k.state === 'dash') {
      k.x = Phaser.Math.Clamp(k.x + k.dirX * 560 * dt, 75, WIDTH - 75);
      k.y = Phaser.Math.Clamp(k.y + k.dirY * 560 * dt, 370, HEIGHT - 50);
      if (k.timer <= 0) { k.state = 'recover'; k.timer = 0.85; }
    } else if (k.state === 'recover') {
      if (k.timer <= 0) { k.state = 'stalk'; k.timer = this.phase2 ? 2.4 : 3.2; }
    }

    k.sprite.setPosition(Math.round(k.x), Math.round(k.y)).setDepth(k.y);
    k.shadow.setPosition(Math.round(k.x), Math.round(k.y)).setDepth(k.y - 1);
    if (Phaser.Math.Distance.Between(this.feet.x, this.feet.y, k.x, k.y) < 54) {
      this.damagePlayer('monster');
    }
  }

  updateProjectiles(time, dt) {
    this._trailTick = ((this._trailTick || 0) + 1) % 4;
    const spawnTrail = this._trailTick === 0 && this.textures.exists('dot');
    this.projectiles = this.projectiles.filter((p) => {
      p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt;
      p.sprite.setPosition(p.x, p.y);
      if (spawnTrail) {
        const dot = this.add.image(p.x, p.y, 'dot')
          .setDisplaySize(6, 6).setTint(p.dmg > 1 ? 0xf2ff88 : 0x9ce055).setAlpha(0.65).setDepth(44990);
        this.tweens.add({ targets: dot, alpha: 0, displayWidth: 1, displayHeight: 1, duration: 220, onComplete: () => dot.destroy() });
      }
      if (p.life <= 0 || p.x < -20 || p.x > WIDTH + 20 || p.y < -20 || p.y > HEIGHT + 20) {
        p.sprite.destroy(); return false;
      }
      for (const b of [this.magzi, this.monster]) {
        if (b.hp > 0 && Phaser.Math.Distance.Between(p.x, p.y, b.x, b.y - 68) < 56) {
          this.damageBoss(b, p.dmg);
          p.sprite.destroy();
          return false;
        }
      }
      return true;
    });

    this.enemyOrbs = this.enemyOrbs.filter((o) => {
      o.x += o.vx * dt; o.y += o.vy * dt; o.life -= dt;
      o.sprite.setPosition(o.x, o.y);
      if (spawnTrail) {
        const dot = this.add.image(o.x, o.y, 'dot')
          .setBlendMode(Phaser.BlendModes.ADD).setDisplaySize(6, 6).setTint(0xff4477).setAlpha(0.55).setDepth(43990);
        this.tweens.add({ targets: dot, alpha: 0, displayWidth: 1, displayHeight: 1, duration: 240, onComplete: () => dot.destroy() });
      }
      if (o.life <= 0 || o.x < -30 || o.x > WIDTH + 30 || o.y < -30 || o.y > HEIGHT + 30) {
        o.sprite.destroy(); return false;
      }
      if (Phaser.Math.Distance.Between(o.x, o.y, this.feet.x, this.feet.y - 44) < 30) {
        this.damagePlayer('magzi');
        o.sprite.destroy();
        return false;
      }
      return true;
    });
  }
}

// NightDrive вынесен в game/night_drive.js (псевдо-3D гонка OutRun)

// ------------------------------------------------ золотая траншея (бомбермен)

/**
 * Мини-игра в золотой траншее Казахстана: 13×9 клеток (64 px).
 * WASD / стрелки — ход, Пробел/E — динамитная шашка,
 * [1] Кабж (дым замораживает чабанов), [2] Гумус (смарча стопорит), Esc/P — пауза.
 * Нужно выбить 3 золотых самородка и вернуться к верёвочной лестнице в (1,1).
 */
class MineBomber extends Phaser.Scene {
  init(data) {
    this.ctx = {
      manifest: data.manifest, levels: data.levels, level: data.level, state: data.state
    };
    this.config = data.config || {};
    this.index = data.index;
  }

  prefix() {
    return `${this.ctx.level.id}_${this.index}`;
  }

  preload() {
    const p = this.prefix();
    const layers = this.config.layers || {};
    Object.entries(layers).forEach(([id, url]) => {
      const k = `${p}_${id}`;
      if (!this.textures.exists(k)) this.load.image(k, url);
    });
  }

  makeTextures() {
    if (!this.textures.exists('mb_floor')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x523c28, 1).fillRect(0, 0, 64, 64);
      let s = 4201;
      const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
      for (let y = 0; y < 64; y += 2) {
        for (let x = 0; x < 64; x += 2) {
          const r = rnd();
          if (r < 0.12) g.fillStyle(0x614830, 1).fillRect(x, y, 2, 2);
          else if (r < 0.2) g.fillStyle(0x43301f, 1).fillRect(x, y, 2, 2);
        }
      }
      g.lineStyle(1, 0x3b2a1c, 0.35).strokeRect(0, 0, 64, 64);
      g.generateTexture('mb_floor', 64, 64);
      g.destroy();
    }
    if (!this.textures.exists('mb_pillar')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0x2d211a, 1).fillRect(0, 0, 64, 64);
      g.fillStyle(0x5c3e26, 1).fillRect(4, 4, 56, 56);
      g.fillStyle(0x785334, 1).fillRect(6, 6, 52, 10).fillRect(6, 48, 52, 10);
      g.fillStyle(0x3a2819, 1).fillRect(10, 18, 44, 28);
      g.lineStyle(3, 0x8f6640, 0.8).lineBetween(10, 18, 54, 46).lineBetween(54, 18, 10, 46);
      g.lineStyle(2, 0x1b120d, 1).strokeRect(1, 1, 62, 62);
      g.generateTexture('mb_pillar', 64, 64);
      g.destroy();
    }
    if (!this.textures.exists('mb_bomb')) {
      const g = this.make.graphics({ x: 0, y: 0, add: false });
      g.fillStyle(0xc92c22, 1).fillRect(10, 12, 8, 22).fillRect(20, 10, 8, 24);
      g.fillStyle(0x221614, 1).fillRect(8, 18, 22, 4).fillRect(8, 28, 22, 4);
      g.lineStyle(2, 0xf2d16b, 1).lineBetween(19, 10, 26, 2);
      g.fillStyle(0xfff1a8, 1).fillCircle(26, 2, 3);
      g.generateTexture('mb_bomb', 38, 38);
      g.destroy();
    }
  }

  cellCenter(c, r) {
    return { x: this.ox + c * this.tile + this.tile / 2, y: this.oy + r * this.tile + this.tile / 2 };
  }

  posToCell(x, y) {
    return { c: Math.floor((x - this.ox) / this.tile), r: Math.floor((y - this.oy) / this.tile) };
  }

  create() {
    this.makeTextures();
    this.cols = 13;
    this.rows = 9;
    this.tile = 64;
    this.ox = Math.round((WIDTH - this.cols * this.tile) / 2); // 224
    this.oy = 96;
    const p = this.prefix();

    this.add.rectangle(0, 0, WIDTH, HEIGHT, 0x1a130e).setOrigin(0, 0).setDepth(-500);
    this.dead = false;
    this.won = false;
    this.paused = false;
    this.pausedAt = 0;
    this.hp = 2;
    this.gold = 0;
    this.goldGoal = 3;
    this.timeLeft = 95;
    this.hasHotCat = Boolean(((this.ctx.state && this.ctx.state.items) || []).includes('энергетик_хоткэт'));
    this.blastRange = this.hasHotCat ? 3 : 2;
    this.invulnUntil = 0;
    this.smokeCdUntil = 0;
    this.smarchaCdUntil = 0;
    this.exitOpen = false;
    this.bombs = [];
    this.pickups = [];
    this.smokeZones = [];
    this.smarchaPuddles = [];
    this.simTime = 0;
    this.grid = Array.from({ length: this.rows }, () => Array(this.cols).fill(0));
    this.rockSprites = {};
    this.goldHidden = new Set();
    this.hotCatCell = null;

    const flags = (this.ctx.state && this.ctx.state.flags) || {};
    const cnt = (this.ctx.state && this.ctx.state.counters) || {};
    const rockCells = [];
    const floorKey = this.textures.exists(`${p}_floor`) ? `${p}_floor` : 'mb_floor';
    const pillarKey = this.textures.exists(`${p}_pillar`) ? `${p}_pillar` : 'mb_pillar';
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const cc = this.cellCenter(c, r);
        this.add.image(cc.x, cc.y, floorKey).setDisplaySize(64, 64).setDepth(-100);
        const border = r === 0 || c === 0 || r === this.rows - 1 || c === this.cols - 1;
        const pillar = r % 2 === 0 && c % 2 === 0;
        if (border || pillar) {
          this.grid[r][c] = 1;
          this.add.image(cc.x, cc.y, pillarKey).setDisplaySize(64, 64).setDepth(cc.y);
          continue;
        }
        const safeSpawn = (c <= 2 && r <= 2);
        const safeEnemy = (c >= 10 && r <= 2) || (c <= 2 && r >= 6) || (c >= 10 && r >= 6);
        const openLane = (r === 3 && c >= 3 && c <= 9) || (r === 5 && c >= 3 && c <= 9)
          || (c === 5 && r >= 1 && r <= 7) || (c === 7 && r >= 1 && r <= 7)
          || (r === 1 && c >= 7) || (r === 7 && c <= 5) || (c === 11 && r >= 1 && r <= 7);
        if (!safeSpawn && !safeEnemy && !openLane) {
          this.grid[r][c] = 2;
          rockCells.push(`${c},${r}`);
        }
      }
    }
    // Детерминированное сохранение позиций находок в рамках текущего уровня (ретраи не мешают искать Hot Cat).
    const sortedRocks = [...rockCells];
    if (cnt.mine_seed === undefined) {
      cnt.mine_seed = Phaser.Math.Between(1, 9999);
    }
    let sSeed = cnt.mine_seed;
    const sRnd = () => { sSeed = (sSeed * 1664525 + 1013904223) >>> 0; return sSeed / 4294967296; };
    for (let i = sortedRocks.length - 1; i > 0; i--) {
      const j = Math.floor(sRnd() * (i + 1));
      [sortedRocks[i], sortedRocks[j]] = [sortedRocks[j], sortedRocks[i]];
    }
    const farRocks = sortedRocks.filter((k) => {
      const [c, r] = k.split(',').map(Number);
      return Math.abs(c - 1) + Math.abs(r - 1) >= 6;
    });
    const goldPool = farRocks.length >= this.goldGoal ? farRocks : sortedRocks;
    goldPool.slice(0, this.goldGoal).forEach((k) => this.goldHidden.add(k));
    const hotPool = sortedRocks.filter((k) => !this.goldHidden.has(k));
    if (!this.hasHotCat && hotPool.length > 0) {
      this.hotCatCell = hotPool[0];
    }
    const knowSector = Boolean(flags['журнал_изучен'] || flags['чабан_подсказал']);
    const knowExact = Boolean(flags['гвоздь_изучен']);
    sortedRocks.forEach((k) => {
      const [c, r] = k.split(',').map(Number);
      const cc = this.cellCenter(c, r);
      const hasGold = this.goldHidden.has(k);
      const isHotCat = k === this.hotCatCell;
      const sp = this.add.image(cc.x, cc.y, `${p}_rock`).setDisplaySize(58, 58).setDepth(cc.y);
      if (hasGold) {
        const gl = this.textures.exists('glint')
          ? this.add.image(cc.x + 12, cc.y - 10, 'glint').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffe670).setScale(0.95).setAlpha(0.9).setDepth(cc.y + 1)
          : this.add.circle(cc.x + 10, cc.y - 8, 5, 0xffe46b, 0.75).setDepth(cc.y + 1);
        this.tweens.add({ targets: gl, alpha: 0.15, scale: 1.4, angle: 45, duration: 700, yoyo: true, repeat: -1 });
        sp.spark = gl;
      } else if (isHotCat && knowExact) {
        const hc = this.textures.exists('glint')
          ? this.add.image(cc.x, cc.y - 12, 'glint').setBlendMode(Phaser.BlendModes.ADD).setTint(0xff7b29).setScale(1.15).setAlpha(0.95).setDepth(cc.y + 2)
          : this.add.circle(cc.x, cc.y - 10, 6, 0xff7b29, 0.88).setDepth(cc.y + 2);
        this.tweens.add({ targets: hc, alpha: 0.2, scale: 1.6, angle: 45, duration: 550, yoyo: true, repeat: -1 });
        sp.spark = hc;
      }
      this.rockSprites[k] = sp;
    });
    const angry = Boolean(flags['чабан_злой']);
    if (this.hotCatCell && knowSector && !knowExact) {
      const [hc, hr] = this.hotCatCell.split(',').map(Number);
      const qx = hc < this.cols / 2 ? 'запад' : 'восток';
      const qy = hr < this.rows / 2 ? 'север' : 'юг';
      this.time.delayedCall(900, () => { if (this.toastTxt && this.toastTxt.active) this.toast(`Журнал Кумысыча: Hot Cat лежит на ${qy}-${qx}е траншеи!${angry ? ' Чабаны злые!' : ''}`); });
    } else if (this.hotCatCell && knowExact) {
      this.time.delayedCall(900, () => { if (this.toastTxt && this.toastTxt.active) this.toast('Гвоздь показал жилу! Ищи оранжевый блик Hot Cat!'); });
    } else if (angry) {
      this.time.delayedCall(900, () => { if (this.toastTxt && this.toastTxt.active) this.toast('Чабаны злые после разговора у входа — бегают быстрее! Дым [1] и смарча [2] в помощь!'); });
    } else {
      this.time.delayedCall(900, () => { if (this.toastTxt && this.toastTxt.active) this.toast('Дед: Забирай 3 самородка и назад к выходу!'); });
    }

    // Выход (шахтный люк с лестницей и фонарём, открывается в (1,1) после 3 самородков).
    const ex = this.cellCenter(1, 1);
    const lKey = `${p}_ladder`;
    if (this.textures.exists(lKey)) {
      this.exitAura = this.textures.exists('glow')
        ? this.add.image(ex.x, ex.y, 'glow').setBlendMode(Phaser.BlendModes.ADD).setTint(0xffc966).setDisplaySize(96, 96).setAlpha(0.42).setDepth(18).setVisible(false)
        : null;
      this.exitRing = this.add.image(ex.x, ex.y, lKey).setDisplaySize(60, 56).setDepth(20).setVisible(false);
      if (this.exitAura) this.tweens.add({ targets: this.exitAura, alpha: { from: 0.22, to: 0.56 }, displayWidth: { from: 86, to: 114 }, displayHeight: { from: 86, to: 114 }, duration: 700, yoyo: true, repeat: -1 });
    } else {
      this.exitRing = this.add.circle(ex.x, ex.y, 26, 0xffd24a, 0.25)
        .setStrokeStyle(4, 0xffe97a, 0.95).setDepth(20).setVisible(false);
      this.tweens.add({ targets: this.exitRing, scale: 1.18, alpha: 0.65, duration: 600, yoyo: true, repeat: -1 });
    }
    this.exitLabel = this.add.text(ex.x, ex.y - 36, 'ВЫХОД ↑', {
      fontFamily: 'monospace', fontSize: '13px', color: '#ffe07a'
    }).setOrigin(0.5).setShadow(1, 1, '#000000', 2, true, true).setDepth(900).setVisible(false);

    // Игрок (Дед).
    const start = this.cellCenter(1, 1);
    this.px = start.x;
    this.py = start.y;
    const dedKey = this.textures.exists('ded_idle_down') ? 'ded_idle_down' : `${p}_chaban`;
    this.playerShadow = this.textures.exists('shadow')
      ? this.add.image(this.px, this.py + 18, 'shadow').setDisplaySize(44, 16).setAlpha(0.55).setDepth(this.py + 16)
      : null;
    this.player = this.add.sprite(this.px, this.py + 18, dedKey).setOrigin(0.5, 1);
    this.player.setScale(56 / this.player.height).setDepth(this.py + 18);

    // 4 патрулирующих чабана (усиленная сложность).
    this.enemies = [
      { c: 11, r: 1, dx: -1, dy: 0 },
      { c: 1, r: 7, dx: 1, dy: 0 },
      { c: 11, r: 7, dx: 0, dy: -1 },
      { c: 7, r: 5, dx: -1, dy: 0 }
    ].map((e) => {
      const ec = this.cellCenter(e.c, e.r);
      const shadow = this.textures.exists('shadow')
        ? this.add.image(ec.x, ec.y + 18, 'shadow').setDisplaySize(42, 15).setAlpha(0.52).setDepth(ec.y + 16)
        : null;
      const sp = this.add.image(ec.x, ec.y + 18, `${p}_chaban`).setOrigin(0.5, 1);
      sp.setScale(56 / sp.height).setDepth(ec.y + 18);
      const baseSpeed = angry ? 160 : 142;
      const chaseSpeed = angry ? 198 : 178;
      return { sp, shadow, x: ec.x, y: ec.y, dx: e.dx, dy: e.dy, stunUntil: 0, alive: true, baseSpeed, chaseSpeed };
    });

    // HUD + единое меню паузы + шахтная виньетка.
    makeVignetteTexture(this, 'vignette', WIDTH, HEIGHT);
    this.add.image(0, 0, 'vignette').setOrigin(0, 0).setAlpha(0.42).setDepth(8900);
    this.add.rectangle(0, 0, WIDTH, 68, 0x0c0a0f, 0.92).setOrigin(0, 0).setDepth(9000);
    this.add.rectangle(0, 68, WIDTH, 2, 0x8c6d3b, 0.85).setOrigin(0, 0).setDepth(9001);
    this.hpTxt = this.add.text(24, 20, '', { fontFamily: 'monospace', fontSize: '20px', color: '#ff8a8a' }).setDepth(9001);
    this.goldTxt = this.add.text(270, 20, '', { fontFamily: 'monospace', fontSize: '20px', color: '#ffe07a' }).setDepth(9001);
    this.cdTxt = this.add.text(WIDTH - 24, 20, '', { fontFamily: 'monospace', fontSize: '15px', color: '#b8d4ff' })
      .setOrigin(1, 0).setDepth(9001);
    this.toastTxt = this.add.text(WIDTH / 2, 72, '', {
      fontFamily: 'monospace', fontSize: '15px', color: '#ffe9a8', backgroundColor: '#120f0b'
    }).setOrigin(0.5, 0).setDepth(9050).setPadding(8, 2).setVisible(false);
    this.add.text(WIDTH / 2, HEIGHT - 22,
      'WASD / стрелки — ход  •  Пробел/E — шашка  •  1 — дым Кабжа  •  2 — смарча Гумуса  •  Esc — пауза', {
        fontFamily: 'monospace', fontSize: '13px', color: '#b8b0a0'
      }).setOrigin(0.5).setDepth(9001);

    this.makePauseMenu();
    this.keys = this.input.keyboard.addKeys({
      w: 'W', a: 'A', s: 'S', d: 'D', up: 'UP', left: 'LEFT', down: 'DOWN', right: 'RIGHT'
    });
    this.input.keyboard.removeAllListeners();
    this.input.keyboard.on('keydown-SPACE', () => this.onActionKey());
    this.input.keyboard.on('keydown-E', () => this.onActionKey());
    this.input.keyboard.on('keydown-ONE', () => this.castSmoke());
    this.input.keyboard.on('keydown-TWO', () => this.castSmarcha());
    this.input.keyboard.on('keydown-R', () => { if (this.dead || this.paused) { this.tweens.resumeAll(); this.scene.restart(); } });
    this.input.keyboard.on('keydown-M', () => { if (this.dead || this.paused) this.goMenu(); });
    this.input.keyboard.on('keydown-ESC', () => this.onPauseKey());
    this.input.keyboard.on('keydown-P', () => this.onPauseKey());
    this.input.keyboard.on('keydown-ENTER', () => { if (this.paused) this.togglePause(); });
    this.updateHud(this.time.now);
  }

  makePauseMenu() {
    this.pauseObjs = [];
    const back = this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x070a12, 0.78).setDepth(9600).setVisible(false);
    const box = this.add.rectangle(WIDTH / 2, HEIGHT / 2, 460, 260, 0x17120e, 0.96)
      .setStrokeStyle(2, 0xd8a84e).setDepth(9601).setVisible(false);
    const title = this.add.text(WIDTH / 2, HEIGHT / 2 - 90, 'ПАУЗА', {
      fontFamily: 'monospace', fontSize: '28px', color: '#ffe07a'
    }).setOrigin(0.5).setDepth(9602).setVisible(false);
    this.pauseObjs.push(back, box, title);
    const btn = (dy, label, cb) => {
      const bg = this.add.rectangle(WIDTH / 2, HEIGHT / 2 + dy, 360, 42, 0x2b2016, 1)
        .setStrokeStyle(2, 0x6b5033).setDepth(9602).setVisible(false).setInteractive({ useHandCursor: true });
      const tx = this.add.text(WIDTH / 2, HEIGHT / 2 + dy, label, {
        fontFamily: 'monospace', fontSize: '16px', color: '#fff3db'
      }).setOrigin(0.5).setDepth(9603).setVisible(false);
      bg.on('pointerover', () => bg.setFillStyle(0x3f2e1f));
      bg.on('pointerout', () => bg.setFillStyle(0x2b2016));
      bg.on('pointerdown', cb);
      this.pauseObjs.push(bg, tx);
    };
    btn(-26, 'Продолжить  [Esc]', () => this.togglePause());
    btn(28, 'Начать шахту заново  [R]', () => { this.tweens.resumeAll(); this.scene.restart(); });
    btn(82, 'Выйти в главное меню  [M]', () => this.goMenu());
  }

  onPauseKey() {
    if (this.dead || this.won) { this.goMenu(); return; }
    if (typeof window !== 'undefined' && window.GameUI) {
      this.paused = true;
      this.pausedAt = this.time.now;
      this.tweens.pauseAll();
      window.GameUI.openPause({
        sceneTitle: this.config.title || 'Золотая траншея',
        characters: ['ded', 'cabj', 'gumus'],
        onResume: () => this.resumeFromPause(),
        onRestart: () => { this.tweens.resumeAll(); this.scene.restart(); },
        onMenu: () => this.goMenu()
      });
    } else {
      this.togglePause();
    }
  }
  resumeFromPause() {
    if (!this.paused) return;
    this.paused = false;
    const d = Math.max(0, this.time.now - this.pausedAt);
    ['invulnUntil', 'smokeCdUntil', 'smarchaCdUntil'].forEach((k) => { if (this[k]) this[k] += d; });
    this.bombs.forEach((b) => { b.at += d; });
    this.enemies.forEach((e) => { if (e.stunUntil) e.stunUntil += d; });
    this.tweens.resumeAll();
  }
  goMenu() { this.tweens.resumeAll(); this.scene.start('menu', { manifest: this.ctx.manifest, levels: this.ctx.levels }); }

  togglePause() {
    this.paused = !this.paused;
    this.pauseObjs.forEach((o) => o.setVisible(this.paused));
    if (this.paused) { this.pausedAt = this.time.now; this.tweens.pauseAll(); }
    else {
      const d = Math.max(0, this.time.now - this.pausedAt);
      ['invulnUntil', 'smokeCdUntil', 'smarchaCdUntil'].forEach((k) => { if (this[k]) this[k] += d; });
      this.bombs.forEach((b) => { b.at += d; });
      this.enemies.forEach((e) => { if (e.stunUntil) e.stunUntil += d; });
      this.tweens.resumeAll();
    }
  }

  toast(text) {
    if (!this.toastTxt || !this.toastTxt.scene || !this.toastTxt.active) return;
    this.toastTxt.setText(text).setVisible(true);
    if (this._toastTimer) this._toastTimer.remove(false);
    this._toastTimer = this.time.delayedCall(2600, () => {
      if (this.toastTxt && this.toastTxt.scene && this.toastTxt.active && this.toastTxt.text === text) {
        this.toastTxt.setVisible(false);
      }
    });
  }

  onActionKey() {
    if (this.paused) { this.togglePause(); return; }
    if (this.dead) { this.scene.restart(); return; }
    if (this.won) return;
    this.placeBomb();
  }

  placeBomb() {
    if (this.bombs.length >= 2) return;
    const { c, r } = this.posToCell(this.px, this.py);
    if (this.bombs.some((b) => b.c === c && b.r === r)) return;
    const cc = this.cellCenter(c, r);
    const bKey = this.textures.exists(`${this.prefix()}_bomb`) ? `${this.prefix()}_bomb` : 'mb_bomb';
    const sp = this.add.image(cc.x, cc.y, bKey).setDepth(cc.y + 4);
    if (bKey !== 'mb_bomb') sp.setDisplaySize(24, 42);
    this.tweens.add({ targets: sp, scaleX: sp.scaleX * 1.14, scaleY: sp.scaleY * 1.14, duration: 220, yoyo: true, repeat: -1 });
    const spark = this.textures.exists('dot')
      ? this.add.particles(cc.x, cc.y - 22, 'dot', {
          lifespan: { min: 140, max: 280 },
          speedX: { min: -28, max: 28 },
          speedY: { min: -46, max: -16 },
          scale: { start: 1.1, end: 0.1 },
          alpha: { start: 0.95, end: 0 },
          tint: [0xfff28a, 0xff8c2b, 0xff3b22],
          blendMode: Phaser.BlendModes.ADD,
          frequency: 65, quantity: 1
        }).setDepth(cc.y + 6)
      : null;
    this.bombs.push({ c, r, sp, spark, at: this.time.now + 1800 });
  }

  castSmoke() {
    const now = this.time.now;
    if (this.paused || this.dead || this.won || now < this.smokeCdUntil) return;
    this.smokeCdUntil = now + 8000;
    if (typeof window !== 'undefined' && window.GameAudio) window.GameAudio.smoke();
    const { c, r } = this.posToCell(this.px, this.py);
    const cc = this.cellCenter(c, r);
    let cloud;
    if (this.textures.exists('smoke')) {
      cloud = this.add.container(cc.x, cc.y).setDepth(700);
      [[-32, -14], [30, -18], [0, 0], [-28, 22], [28, 20]].forEach(([dx, dy], i) => {
        const puff = this.add.image(dx, dy, 'smoke').setTint(0xcad4e0).setScale(2.1 + (i % 2) * 0.4).setAlpha(0.48);
        cloud.add(puff);
      });
      this.tweens.add({ targets: cloud, alpha: 0.62, scale: 1.08, duration: 900, yoyo: true, repeat: -1 });
    } else {
      cloud = this.add.circle(cc.x, cc.y, this.tile * 1.55, 0xcad4e0, 0.48).setDepth(700);
    }
    const zone = { c, r, until: this.simTime + 3.6, obj: cloud };
    this.smokeZones.push(zone);
    this.toast('Кабж пустил дым! Чабаны внутри ослепли.');
  }

  castSmarcha() {
    const now = this.time.now;
    if (this.paused || this.dead || this.won || now < this.smarchaCdUntil) return;
    this.smarchaCdUntil = now + 6000;
    if (typeof window !== 'undefined' && window.GameAudio) window.GameAudio.smarcha();
    const { c, r } = this.posToCell(this.px, this.py);
    const cc = this.cellCenter(c, r);
    const pud = this.textures.exists('vfx_smarcha_puddle')
      ? this.add.image(cc.x, cc.y + 8, 'vfx_smarcha_puddle').setDisplaySize(58, 34).setDepth(10)
      : this.add.ellipse(cc.x, cc.y + 8, 52, 30, 0x9ce055, 0.85).setStrokeStyle(2, 0x3b5c24).setDepth(10);
    const entry = { c, r, until: this.simTime + 5.0, obj: pud };
    this.smarchaPuddles.push(entry);
    this.toast('Хрр-тьфу! Чабаны вязнут в смарче Гумуса.');
  }

  explodeBomb(b) {
    if (b.spark) b.spark.destroy();
    b.sp.destroy();
    if (typeof window !== 'undefined' && window.GameAudio) window.GameAudio.blast();
    else if (typeof HorrorAudio !== 'undefined' && HorrorAudio.tone) HorrorAudio.tone(150, 42, 0.28, 'sawtooth', 0.22);
    this.cameras.main.shake(180, 0.009);
    const blastCells = [{ c: b.c, r: b.r }];
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dc, dr]) => {
      for (let d = 1; d <= this.blastRange; d++) {
        const nc = b.c + dc * d;
        const nr = b.r + dr * d;
        if (nr < 0 || nc < 0 || nr >= this.rows || nc >= this.cols || this.grid[nr][nc] === 1) break;
        blastCells.push({ c: nc, r: nr });
        if (this.grid[nr][nc] === 2) {
          this.breakRock(nc, nr);
          break;
        }
      }
    });
    const pCell = this.posToCell(this.px, this.py);
    const boomKey = `${this.prefix()}_boom`;
    blastCells.forEach(({ c, r }) => {
      const cc = this.cellCenter(c, r);
      const fl = this.textures.exists(boomKey)
        ? this.add.image(cc.x, cc.y, boomKey).setDisplaySize(64, 64).setDepth(650)
        : this.add.rectangle(cc.x, cc.y, 58, 58, 0xffaa33, 0.88).setDepth(650);
      this.tweens.add({ targets: fl, alpha: 0, displayWidth: 96, displayHeight: 96, duration: 340, onComplete: () => fl.destroy() });
      if (pCell.c === c && pCell.r === r && this.time.now >= this.invulnUntil) this.hurtPlayer();
      this.enemies.forEach((e) => {
        if (!e.alive) return;
        const ec = this.posToCell(e.x, e.y);
        if (ec.c === c && ec.r === r) {
          e.alive = false;
          if (e.shadow) e.shadow.destroy();
          this.tweens.add({
            targets: e.sp, y: e.sp.y - 120, angle: 360, alpha: 0, duration: 480,
            onComplete: () => e.sp.destroy()
          });
          this.toast('Айбай!! Чабан улетел в степь!');
        }
      });
    });
  }

  breakRock(c, r) {
    const k = `${c},${r}`;
    this.grid[r][c] = 0;
    const sp = this.rockSprites[k];
    if (sp) { if (sp.spark) sp.spark.destroy(); sp.destroy(); delete this.rockSprites[k]; }
    const cc = this.cellCenter(c, r);
    if (this.textures.exists('dot')) {
      const em = this.add.particles(cc.x, cc.y, 'dot', {
        lifespan: { min: 260, max: 520 },
        speed: { min: 45, max: 145 },
        gravityY: 220,
        scale: { start: 1.7, end: 0.4 },
        alpha: { start: 0.95, end: 0 },
        tint: [0x8c6d4f, 0x5e4532, 0xb8966e],
        frequency: -1
      }).setDepth(660);
      em.explode(12, 0, 0);
      this.time.delayedCall(560, () => em.destroy());
    }
    const p = this.prefix();
    if (this.goldHidden.has(k)) {
      this.goldHidden.delete(k);
      const gsp = this.add.image(cc.x, cc.y, `${p}_gold`).setDisplaySize(38, 38).setDepth(40);
      this.tweens.add({ targets: gsp, y: cc.y - 6, duration: 500, yoyo: true, repeat: -1 });
      this.pickups.push({ kind: 'gold', c, r, sp: gsp });
    } else if (this.hotCatCell === k) {
      this.hotCatCell = null;
      const hsp = this.add.image(cc.x, cc.y, `${p}_hot_cat`).setDisplaySize(28, 40).setDepth(40);
      this.tweens.add({ targets: hsp, y: cc.y - 6, duration: 500, yoyo: true, repeat: -1 });
      this.pickups.push({ kind: 'hot_cat', c, r, sp: hsp });
    }
  }

  hurtPlayer() {
    this.hp -= 1;
    this.invulnUntil = this.time.now + 1400;
    this.cameras.main.shake(220, 0.012);
    if (this.hp <= 0) {
      this.dead = true;
      if (this.ctx && this.ctx.state) this.ctx.state._runDeaths = (this.ctx.state._runDeaths || 0) + 1;
      if (typeof window !== 'undefined' && window.GameAudio) window.GameAudio.fail();
      if (typeof window !== 'undefined' && window.GameTracker) {
        window.GameTracker.track('death', { levelId: this.ctx.level.id, sceneId: this.config.id, payload: { reason: 'mine_bomberman' } });
      }
      this.add.rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x090504, 0.78).setDepth(9500);
      this.add.text(WIDTH / 2, HEIGHT / 2 - 20, 'ЗАВАЛИЛО В ТРАНШЕЕ', {
        fontFamily: 'monospace', fontSize: '30px', color: '#ff7a7a'
      }).setOrigin(0.5).setDepth(9501);
      this.add.text(WIDTH / 2, HEIGHT / 2 + 28, 'Нажми R или Пробел, чтобы начать заново', {
        fontFamily: 'monospace', fontSize: '18px', color: '#f0e2cc'
      }).setOrigin(0.5).setDepth(9501);
    }
  }

  canWalk(x, y, pad = 16) {
    const pts = [[x - pad, y - pad], [x + pad, y - pad], [x - pad, y + pad], [x + pad, y + pad]];
    return pts.every(([qx, qy]) => {
      const { c, r } = this.posToCell(qx, qy);
      if (r < 0 || c < 0 || r >= this.rows || c >= this.cols) return false;
      return this.grid[r][c] === 0;
    });
  }

  canSeePlayer(ec, pc) {
    if (ec.c === pc.c) {
      const dist = Math.abs(pc.r - ec.r);
      if (dist > 0 && dist <= 5) {
        const step = pc.r > ec.r ? 1 : -1;
        for (let r = ec.r + step; r !== pc.r; r += step) {
          if (this.grid[r][ec.c] !== 0) return false;
        }
        return { dx: 0, dy: step };
      }
    } else if (ec.r === pc.r) {
      const dist = Math.abs(pc.c - ec.c);
      if (dist > 0 && dist <= 5) {
        const step = pc.c > ec.c ? 1 : -1;
        for (let c = ec.c + step; c !== pc.c; c += step) {
          if (this.grid[ec.r][c] !== 0) return false;
        }
        return { dx: step, dy: 0 };
      }
    }
    return null;
  }

  update(time, delta) {
    const dt = Math.min(delta / 1000, 0.05);
    if (this.dead || this.won || this.paused) return;
    this.simTime += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) { this.hp = 1; this.hurtPlayer(); return; }
    this.smokeZones = this.smokeZones.filter((z) => {
      if (this.simTime >= z.until) { z.obj.destroy(); return false; }
      return true;
    });
    this.smarchaPuddles = this.smarchaPuddles.filter((z) => {
      if (this.simTime >= z.until) { z.obj.destroy(); return false; }
      return true;
    });

    // Движение Деда.
    let mx = 0; let my = 0;
    if (this.keys.a.isDown || this.keys.left.isDown) mx -= 1;
    if (this.keys.d.isDown || this.keys.right.isDown) mx += 1;
    if (this.keys.w.isDown || this.keys.up.isDown) my -= 1;
    if (this.keys.s.isDown || this.keys.down.isDown) my += 1;
    const sp = 210;
    if (mx && my) { mx *= 0.707; my *= 0.707; }
    const nx = this.px + mx * sp * dt;
    const ny = this.py + my * sp * dt;
    if (this.canWalk(nx, this.py)) this.px = nx;
    if (this.canWalk(this.px, ny)) this.py = ny;
    if (mx < 0) this.player.setFlipX(true);
    else if (mx > 0) this.player.setFlipX(false);
    this.player.setPosition(this.px, this.py + 18).setDepth(this.py + 18);
    this.player.setAlpha(time < this.invulnUntil ? (Math.floor(time / 90) % 2 ? 0.35 : 1) : 1);
    if (this.playerShadow) this.playerShadow.setPosition(this.px, this.py + 18).setDepth(this.py + 16);

    // Подбор золота и Hot Cat.
    const pc = this.posToCell(this.px, this.py);
    this.pickups = this.pickups.filter((pk) => {
      if (pk.c === pc.c && pk.r === pc.r) {
        pk.sp.destroy();
        if (pk.kind === 'gold') {
          this.gold += 1;
          this.toast(`Золотой самородок ${this.gold}/${this.goldGoal}!`);
          if (this.gold >= this.goldGoal && !this.exitOpen) {
            this.exitOpen = true;
            this.exitRing.setVisible(true);
            if (this.exitAura) this.exitAura.setVisible(true);
            this.exitLabel.setVisible(true);
            this.toast('Всё золото собрано! Беги к выходу в (1,1)!');
          }
        } else if (pk.kind === 'hot_cat') {
          this.hasHotCat = true;
          this.blastRange = 3;
          const eDef = getEnergyDef('энергетик_хоткэт');
          if (eDef) {
            this.ctx.state.itemDefs['энергетик_хоткэт'] = {
              name: eDef.name, sprite: eDef.sprite, use: null, keep: true, carry: true
            };
          }
          applyState(this.ctx.state, { items: { add: ['энергетик_хоткэт'] } });
          this.ctx.state.done['item/энергетик_хоткэт'] = true;
          this.toast('⚡ Hot Cat! Радиус шашки увеличен до 3!');
        }
        return false;
      }
      return true;
    });

    if (this.exitOpen && pc.c === 1 && pc.r === 1) {
      this.won = true;
      applyState(this.ctx.state, { flags: ['золото_собрано'] });
      startSceneAt(this, this.ctx, this.index + 1);
      return;
    }

    // Бомбы.
    const ready = this.bombs.filter((b) => time >= b.at);
    this.bombs = this.bombs.filter((b) => time < b.at);
    ready.forEach((b) => this.explodeBomb(b));

    // Патруль чабанов.
    this.enemies.forEach((e) => {
      if (!e.alive) return;
      const ec = this.posToCell(e.x, e.y);
      const inSmoke = this.smokeZones.some((z) => Math.abs(ec.c - z.c) <= 1 && Math.abs(ec.r - z.r) <= 1);
      if (this.smarchaPuddles.some((z) => z.c === ec.c && z.r === ec.r)) e.stunUntil = time + 2400;
      if (!inSmoke && time >= e.stunUntil) {
        const sight = this.canSeePlayer(ec, pc);
        let spd = e.baseSpeed;
        if (sight) { e.dx = sight.dx; e.dy = sight.dy; spd = e.chaseSpeed; }
        const tx = e.x + e.dx * spd * dt;
        const ty = e.y + e.dy * spd * dt;
        if (this.canWalk(tx, ty, 15)) { e.x = tx; e.y = ty; }
        else {
          const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) =>
            this.canWalk(e.x + dx * 20, e.y + dy * 20, 15));
          if (dirs.length) {
            const pick = Phaser.Utils.Array.GetRandom(dirs);
            e.dx = pick[0]; e.dy = pick[1];
          }
        }
      }
      e.sp.setPosition(e.x, e.y + 18).setDepth(e.y + 18);
      if (e.shadow) e.shadow.setPosition(e.x, e.y + 18).setDepth(e.y + 16);
      e.sp.setTint(time < e.stunUntil ? 0x9ce055 : (inSmoke ? 0x9aa4b2 : 0xffffff));
      if (Math.hypot(e.x - this.px, e.y - this.py) < 34 && time >= this.invulnUntil) this.hurtPlayer();
    });

    this.updateHud(time);
  }

  updateHud(time) {
    this.hpTxt.setText(`ДЕД: ${'♥'.repeat(Math.max(0, this.hp))}${'♡'.repeat(Math.max(0, 2 - this.hp))}`);
    this.goldTxt.setText(`ЗОЛОТО: ${this.gold}/${this.goldGoal}  ⏱${Math.ceil(this.timeLeft)}с${this.exitOpen ? ' (К ВЫХОДУ!)' : ''}`);
    const sLeft = Math.max(0, (this.smokeCdUntil - time) / 1000);
    const mLeft = Math.max(0, (this.smarchaCdUntil - time) / 1000);
    this.cdTxt.setText(`[1] ДЫМ: ${sLeft > 0 ? sLeft.toFixed(1) + 'с' : 'ГОТОВО'}   [2] СМАРЧА: ${mLeft > 0 ? mLeft.toFixed(1) + 'с' : 'ГОТОВО'}`);
  }
}

// CamelChase вынесен в game/camel_shooter.js (FP степной шутер)

// ------------------------------------------------------ действия и эффекты

/** Описание действия из манифеста: лист кадров, якоря, события. */
function actionMeta(manifest, character, action) {
  return ((manifest.characters[character] || {}).actions || {})[action] || null;
}

/** Смещение кадра относительно точки опоры: за него спрайт ставится на землю. */
function actionOrigin(meta, anchorName, flip) {
  const base = (meta.anchors || {})[anchorName || 'ground'];
  if (!base) return { x: meta.width / 2, y: meta.height };
  return { x: flip ? meta.width - base[0][0] : base[0][0], y: base[0][1] };
}

/**
 * Эффекты действия: дым на якоре и события по кадрам.
 *
 * Вешаются на любой спрайт — и на актёра сцены, и на самого игрока. Якоря
 * посчитаны от левого верхнего угла кадра, поэтому спрайт обязан быть с
 * origin (0, 0).
 *
 * Дым не повторяет анимацию в коде: он висит на кончике сигареты и едет за
 * рукой сам. События (`events`) задают моменты — на каком кадре тлеет уголёк,
 * на каком выдох. Время знает анимация, а не сцена: иначе при правке движения
 * дым разъехался бы с ней.
 */
function attachActionEffects(scene, sprite, meta, flip) {
  const anchors = meta.anchors || {};

  /** Якорь кадра -> точка на экране с учётом масштаба и отражения. */
  const at = (name, frame) => {
    const track = anchors[name];
    if (!track) return null;
    const [x, y] = track[Math.min(frame, track.length - 1)];
    const sx = sprite.scaleX || 1;
    const sy = sprite.scaleY || 1;
    return { x: sprite.x + (flip ? meta.width - x : x) * sx, y: sprite.y + y * sy };
  };

  // Дым включается сам, если действию есть за что зацепиться: курит тот,
  // у кого в кадре есть сигарета.
  const source = 'cigarette';
  const smoking = Boolean(anchors[source]);
  const parts = [];
  const fxDepth = Math.max(sprite.depth + 4, 1200);

  let wisp = null;
  let breath = null;
  let ember = null;
  let thoughtToggle = 0;

  if (smoking) {
    wisp = scene.add.particles(0, 0, 'smoke', {
      lifespan: { min: 1600, max: 2400 },
      speedX: { min: -18, max: -2 },
      speedY: { min: -34, max: -20 },
      accelerationX: { min: -10, max: 0 },
      scale: { start: 0.18, end: 1.1 },
      alpha: { start: 0.5, end: 0, ease: 'Quad.easeIn' },
      rotate: { min: -25, max: 25 },
      tint: 0x9299a3,
      frequency: 120,
      quantity: 1,
      maxAliveParticles: 24
    }).setDepth(fxDepth);
    breath = scene.add.particles(0, 0, 'smoke', {
      lifespan: { min: 900, max: 1500 },
      speedX: { min: -20, max: 20 },
      speedY: { min: -26, max: -9 },
      scale: { start: 0.18, end: 1.4 },
      alpha: { start: 0.24, end: 0 },
      tint: 0xb4bac4,
      frequency: -1,
      maxAliveParticles: 18
    }).setDepth(fxDepth);
    ember = scene.add.image(0, 0, 'glow').setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xff7a2a).setDisplaySize(8, 8).setAlpha(0).setDepth(fxDepth + 1);
    parts.push(wisp, breath, ember);
  }

  const onFrame = (frame) => {
    const point = at(source, frame);
    if (point) {
      if (wisp) wisp.setPosition(point.x, point.y);
      if (ember) ember.setPosition(point.x, point.y);
    }
    for (const event of meta.events || []) {
      if (event.frame !== frame) continue;
      if (event.type === 'puff' && breath) {
        const from = at(event.anchor || source, frame) || point;
        if (from) breath.emitParticleAt(from.x, from.y, event.count || 4);
      }
      if (event.type === 'ember' && ember) {
        scene.tweens.add({ targets: ember, alpha: { from: 0.85, to: 0 }, duration: 700 });
      }
      if (event.type === 'glint' && scene.textures.exists('glint')) {
        const from = at(event.anchor, frame);
        if (from) {
          const g = scene.add.image(from.x, from.y, 'glint')
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(Number(event.color || 0xfff2b8))
            .setScale(0.2).setDepth(fxDepth + 2);
          scene.tweens.add({
            targets: g, scale: 1.35, angle: 45, alpha: { from: 1, to: 0 }, duration: 340,
            ease: 'Cubic.Out', onComplete: () => g.destroy()
          });
        }
      }
      if (event.type === 'thought') {
        const from = at(event.anchor, frame);
        if (from) {
          const glyph = (thoughtToggle++ % 2 === 0) ? '?' : '…';
          const t = scene.add.text(from.x + 8, from.y - 4, glyph, {
            fontFamily: 'monospace', fontSize: '15px', color: '#e8c273', fontStyle: 'bold'
          }).setOrigin(0.5).setShadow(1, 1, '#000000', 2, true, true).setDepth(fxDepth + 2);
          scene.tweens.add({
            targets: t, y: t.y - 24, alpha: 0, duration: 1050, ease: 'Sine.easeOut',
            onComplete: () => t.destroy()
          });
        }
      }
      if (event.type === 'yawn') {
        const from = at(event.anchor, frame);
        if (from) {
          const t = scene.add.text(from.x + 10, from.y - 6, 'z', {
            fontFamily: 'monospace', fontSize: '13px', color: '#a6c2de'
          }).setOrigin(0.5).setShadow(1, 1, '#000000', 2, true, true).setDepth(fxDepth + 2);
          scene.tweens.add({
            targets: t, x: t.x + 10, y: t.y - 22, alpha: 0, duration: 920, ease: 'Sine.easeOut',
            onComplete: () => t.destroy()
          });
        }
      }
      if (event.type === 'spark' && scene.textures.exists('dot')) {
        const from = at(event.anchor, frame);
        if (from) {
          const sp = scene.add.particles(from.x, from.y, 'dot', {
            lifespan: { min: 150, max: 280 },
            speed: { min: 18, max: 62 },
            scale: { start: 1.0, end: 0.2 },
            alpha: { start: 1, end: 0 },
            tint: [0xfff08a, 0xff9426, 0xff3b1a],
            blendMode: Phaser.BlendModes.ADD,
            frequency: -1
          }).setDepth(fxDepth + 2);
          sp.explode(7, 0, 0);
          scene.time.delayedCall(340, () => sp.destroy());
        }
      }
    }
  };

  // Кадр анимации нумеруется с единицы, а якоря и события — с нуля.
  const listener = (_anim, frame) => onFrame(frame.index - 1);
  sprite.on('animationupdate', listener);
  onFrame(0);

  return {
    detach() {
      sprite.off('animationupdate', listener);
      parts.forEach((part) => part.destroy());
    }
  };
}

/**
 * Актёр — посторонний персонаж, занятый своим делом на карте: сидит и курит,
 * подтягивается. Игрока это не касается, у него свои действия на том же спрайте.
 *
 * Описание в scene.json:
 *   "actors": [
 *     { "character": "cabj", "action": "smoke_sit", "x": 300, "y": 560 },
 *     { "character": "cabj", "x": 520, "y": 400, "facing": "down" }
 *   ]
 *
 * Записи без `action` — просто стоящий человек: кадр покоя того же персонажа,
 * ростом со сцену (`playerHeight`). Своего действия на всякий случай ждать
 * нельзя: Кабж на снежной горе ничем не занят, он там стоит.
 */
function addActor(scene, manifest, cfg) {
  if (!cfg.action) return addStandingActor(scene, cfg);
  const meta = actionMeta(manifest, cfg.character, cfg.action);
  if (!meta) {
    // Опечатка в сцене не должна ронять уровень: актёра просто не будет.
    console.warn(`[actors] у ${cfg.character} нет действия ${cfg.action}`);
    return null;
  }

  const key = `${cfg.character}_action_${cfg.action}`;
  const sprite = scene.add.sprite(0, 0, key).setOrigin(0, 0).setFlipX(!!cfg.flip);
  const idleTexKey = `${cfg.character}_idle_down`;
  const scale = cfg.scale !== undefined
    ? cfg.scale
    : (scene.config.playerHeight && scene.textures.exists(idleTexKey)
      ? scene.config.playerHeight / scene.textures.get(idleTexKey).source[0].height
      : 1);
  sprite.setScale(scale);

  // Ставится не углом картинки, а точкой опоры: в сцене удобно сказать
  // «посадить вот сюда на землю», не зная размеров кадра.
  const origin = actionOrigin(meta, cfg.anchor, cfg.flip);
  sprite.setPosition(Math.round(cfg.x - origin.x * scale), Math.round(cfg.y - origin.y * scale));
  sprite.setDepth(cfg.y);

  if (cfg.depth !== undefined) sprite.setDepth(cfg.depth);

  const effects = attachActionEffects(scene, sprite, meta, Boolean(cfg.flip));
  sprite.play(key);

  return {
    sprite,
    destroy() {
      effects.detach();
      sprite.destroy();
    }
  };
}

/**
 * Стоящий на карте персонаж: тот же кадр покоя, что у игрока, и тот же рост,
 * который сцена задала полем `playerHeight`. Отдельная функция, потому что
 * ставится он не якорем действия, а низом спрайта — размеров кадра сцене
 * знать не нужно, как и в случае с предметами.
 */
function addStandingActor(scene, cfg) {
  const key = `${cfg.character}_idle_${cfg.facing || 'down'}`;
  if (!scene.textures.exists(key)) {
    console.warn(`[actors] нет кадра покоя «${key}»`);
    return null;
  }
  const sprite = scene.add.sprite(cfg.x, cfg.y, key)
    .setOrigin(0.5, 1).setDepth(cfg.y).setFlipX(!!cfg.flip);
  if (scene.config.playerHeight) {
    sprite.setScale(scene.config.playerHeight / sprite.height);
  }
  // Глубина по умолчанию считается по ногам, как у всех. Но стоящий на
  // предмете стоит выше него, а ногами оказывается «дальше» — и уходит под
  // него. Кабж на снежной горе именно такой случай, поэтому глубину можно
  // назвать руками.
  if (cfg.depth !== undefined) sprite.setDepth(cfg.depth);
  const baseSY = sprite.scaleY;
  const breathTween = scene.tweens.add({
    targets: sprite,
    scaleY: baseSY * 1.018,
    duration: 1300 + Math.round(Math.random() * 380),
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut'
  });
  return {
    sprite,
    destroy: () => {
      if (breathTween) breathTween.remove();
      sprite.destroy();
    }
  };
}

/**
 * Предмет на карте — лежит на земле, пока не подобран. Спрайт ставится тем
 * же приёмом, что персонаж и актёры: низом в точку `x, y`. Отсутствие
 * текстуры (опечатка в пути или предмет ещё не нарисован) — не повод ронять
 * сцену: предупреждение в консоль, а предмет просто не появляется.
 */
function addItem(scene, prefix, cfg) {
  const key = `${prefix}_item_${cfg.id}`;
  if (!scene.textures.exists(key)) {
    console.warn(`[items] нет спрайта «${cfg.sprite}» для предмета «${cfg.id}»`);
    return null;
  }
  const sprite = scene.add.sprite(cfg.x, cfg.y, key).setOrigin(0.5, 1).setDepth(cfg.y);
  const lvlId = scene.ctx && scene.ctx.level ? scene.ctx.level.id : '';
  const targetH = cfg.height || (lvlId !== 'repkine' && sprite.height > 48 ? (isEnergyItem(cfg.id) ? 34 : 42) : 0);
  if (targetH && sprite.height) sprite.setScale(targetH / sprite.height);
  return { cfg, sprite, destroy: () => sprite.destroy() };
}

// ---------------------------------------------------------------- утилиты

/** Имя клавиши для Phaser: цифры называются словами. */
function keyNameForDigit(id) {
  const digits = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];
  return digits[id] || 'ZERO';
}

/** Белая точка: из неё делаются звёзды и листья. */
function makeDotTexture(scene, key, size) {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, size, size);
  const ctx = texture.getContext();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);
  texture.refresh();
}

/**
 * Клуб дыма: несколько перекрывающихся долей вместо ровного круга — идеальный
 * круг читается как шарик, а не как дым. Текстура рисуется один раз и весит
 * ноль: она не грузится по сети, а считается на месте.
 */
function makeSmokeTexture(scene, key, size) {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, size, size);
  const ctx = texture.getContext();

  const blob = (cx, cy, r, a) => {
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(255,255,255,${a * 0.45})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  };

  blob(size * 0.50, size * 0.54, size * 0.46, 0.85);
  blob(size * 0.36, size * 0.42, size * 0.30, 0.50);
  blob(size * 0.66, size * 0.46, size * 0.26, 0.45);

  texture.refresh();
  // Глобальный pixelArt ставит NEAREST, и мягкий край рассыпался бы ступеньками.
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/** Круглое свечение с мягким краем: фары, светлячки, дым. */
function makeGlowTexture(scene, key, size) {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, size, size);
  const ctx = texture.getContext();
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  texture.refresh();
  // Глобальный pixelArt ставит NEAREST, из-за чего мягкий край рассыпается ступеньками.
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/**
 * Затемнение по краям кадра. Рисуется в текстуру один раз: это единственный
 * дешёвый способ собрать разнородные слои в одну картинку — глаз читает общий
 * перепад яркости как общий свет, а не как шесть разных генераций.
 */
function makeVignetteTexture(scene, key, width, height) {
  if (scene.textures.exists(key)) return;

  const texture = scene.textures.createCanvas(key, width, height);
  const ctx = texture.getContext();
  const radius = Math.hypot(width, height) / 2;
  const gradient = ctx.createRadialGradient(width / 2, height / 2, radius * 0.42,
                                            width / 2, height / 2, radius);
  gradient.addColorStop(0, 'rgba(6, 8, 14, 0)');
  gradient.addColorStop(0.7, 'rgba(6, 8, 14, 0.45)');
  gradient.addColorStop(1, 'rgba(6, 8, 14, 1)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/** Четырёхлучевой блик для очков, ключей, бутылки и подбора предметов. */
function makeGlintTexture(scene, key, size) {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, size, size);
  const ctx = texture.getContext();
  const c = size / 2;
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(c, c, 0, c, c, c);
  g.addColorStop(0, 'rgba(255, 255, 240, 1)');
  g.addColorStop(0.35, 'rgba(255, 232, 160, 0.55)');
  g.addColorStop(1, 'rgba(255, 220, 120, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.fillRect(c - 1, 1, 2, size - 2);
  ctx.fillRect(1, c - 1, size - 2, 2);
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/**
 * Полоса мягкого стелющегося тумана для tileSprite в createAtmosphere.
 */
function makeFogTexture(scene, key) {
  if (scene.textures.exists(key)) return;
  const w = 512, h = 220;
  const texture = scene.textures.createCanvas(key, w, h);
  const ctx = texture.getContext();
  ctx.clearRect(0, 0, w, h);
  const puffs = [
    [64, 150, 120, 68, 0.34],
    [190, 130, 140, 76, 0.28],
    [340, 156, 150, 70, 0.36],
    [460, 136, 118, 66, 0.30],
    [256, 185, 220, 56, 0.26]
  ];
  for (const [cx, cy, rx, ry, a] of puffs) {
    for (const off of [-w, 0, w]) {
      ctx.save();
      ctx.translate(cx + off, cy);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, rx);
      g.addColorStop(0, `rgba(220, 232, 248, ${a})`);
      g.addColorStop(0.55, `rgba(180, 198, 224, ${a * 0.45})`);
      g.addColorStop(1, 'rgba(180, 198, 224, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/**
 * Мягкая овальная тень радиальным градиентом.
 * Рисуется в текстуру один раз: градиент на каждом кадре обошёлся бы дорого.
 */
function makeShadowTexture(scene, key, width, height) {
  if (scene.textures.exists(key)) return;

  const texture = scene.textures.createCanvas(key, width, height);
  const ctx = texture.getContext();
  const gradient = ctx.createRadialGradient(width / 2, height / 2, 0, width / 2, height / 2, width / 2);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 0.45)');
  gradient.addColorStop(0.55, 'rgba(0, 0, 0, 0.28)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(1, height / width);
  ctx.translate(-width / 2, -height / 2);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, width);
  ctx.restore();

  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/** Предварительно отрисованная маска темноты с мягким отверстием фонарика для 60fps сцены horror_fp. */
function makeFlashlightMaskTexture(scene, key, width, height, innerR, outerR, darkness) {
  if (scene.textures.exists(key)) return;
  const texture = scene.textures.createCanvas(key, width, height);
  const ctx = texture.getContext();
  const cx = width / 2;
  const cy = height / 2;
  const g = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
  g.addColorStop(0, 'rgba(4, 5, 10, 0)');
  g.addColorStop(0.65, `rgba(4, 5, 10, ${darkness * 0.6})`);
  g.addColorStop(1, `rgba(4, 5, 10, ${darkness})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, width, height);
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

/**
 * Точка внутри зоны — общий формат для проходимости, выходов, взаимодействий
 * и триггеров: `rect` либо `poly`. Отсутствующая зона не содержит ничего.
 */
function zoneContains(zone, x, y) {
  if (!zone) return false;
  if (zone.type === 'rect') {
    return x >= zone.x && x <= zone.x + zone.w && y >= zone.y && y <= zone.y + zone.h;
  }
  return pointInPolygon(x, y, zone.points);
}

/** Луч вправо: нечётное число пересечений — точка внутри. */
function pointInPolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    const intersects = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

// ---------------------------------------------------------------- запуск

const noCache = { cache: 'no-store' };
const loadJson = (path) => fetch(path, noCache).then((r) => r.json());

// Манифест, список уровней и описания сцен читаются до старта: от них зависит,
// что грузить и что показывать. Файлы правятся часто — все читаются мимо кеша.
Promise.all([loadJson('animations.json'), loadJson('levels.json')])
  .then(([manifest, registry]) =>
    Promise.all(registry.levels.map((path) =>
      loadJson(path).then((level) =>
        Promise.all((level.scenes || []).map(loadJson))
          .then((scenes) => ({ ...level, scenes })))))
      .then((levels) => ({ manifest, levels })))
  .then(({ manifest, levels }) => {
    buildItemCatalog(levels);
    // Экземпляр вынесен в window намеренно: так сцены видно из консоли браузера,
    // что нужно для отладки и автоматических проверок.
    window.game = new Phaser.Game({
      type: Phaser.AUTO,
      width: WIDTH,
      height: HEIGHT,
      parent: 'game',
      backgroundColor: '#0b0d11',
      pixelArt: true,
      roundPixels: true,
      scale: {
        mode: Phaser.Scale.FIT,
        autoCenter: Phaser.Scale.CENTER_BOTH
      },
      // active: false — иначе Phaser запустит сцены сам, без данных в init.
      scene: [
        new Preload({ key: 'preload', active: false }),
        new Menu({ key: 'menu', active: false }),
        new Cutscene({ key: 'cutscene', active: false }),
        new Still({ key: 'still', active: false }),
        new Dialog({ key: 'dialog', active: false }),
        new Field({ key: 'field', active: false }),
        new Stealth({ key: 'stealth', active: false }),
        new Street({ key: 'street', active: false }),
        new HorrorFP({ key: 'horror_fp', active: false }),
        new BossArena({ key: 'boss_arena', active: false }),
        new window.NightDrive({ key: 'night_drive', active: false }),
        new MineBomber({ key: 'bomberman', active: false }),
        new window.CamelChase({ key: 'camel_chase', active: false }),
        new window.CartRush({ key: 'cart_rush', active: false })
      ]
    });
    window.game.scene.start('preload', { manifest, levels });
  });
