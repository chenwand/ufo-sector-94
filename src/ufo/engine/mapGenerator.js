import {
  MAP_SIZE,
  TERRAIN,
  OBJECT,
  OBJECT_PROPS,
  WEAPONS,
  INITIAL_SQUAD_TEMPLATES,
} from './constants.js';

// Simple seeded PRNG: same seed => same map (repeatable yet fresh variations)
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createTile(terrain = TERRAIN.GRASS, object = OBJECT.NONE, variant = 0) {
  const props = OBJECT_PROPS[object] || OBJECT_PROPS[OBJECT.NONE];
  return {
    terrain,
    object,
    objectHp: props.hp || 0,
    maxObjectHp: props.hp || 0,
    variant,
    visible: false,
    explored: false,
    smoke: 0,
    fire: 0,
    flare: 0,
    roof: false,
    elevation: 0,
    isRamp: false,
    corpses: [],
    loot: [],
  };
}

const inBounds = (x, y) => x >= 0 && y >= 0 && x < MAP_SIZE && y < MAP_SIZE;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);

// 4 possible Dropship Landing Zones across the 4 corners of the 28x28 map!
const LZ_CORNERS = [
  { corner: 'SW', x: 4, y: MAP_SIZE - 5, shipX: 0.8, shipY: MAP_SIZE - 2.6 },
  { corner: 'SE', x: MAP_SIZE - 5, y: MAP_SIZE - 5, shipX: MAP_SIZE - 1.8, shipY: MAP_SIZE - 2.6 },
  { corner: 'NW', x: 4, y: 4, shipX: 0.8, shipY: 1.8 },
  { corner: 'NE', x: MAP_SIZE - 5, y: 4, shipX: MAP_SIZE - 1.8, shipY: 1.8 },
];

const CIVILIAN_TEMPLATES = [
  { name: 'Civil: Sr. Almeida', spriteKey: 'civilian', scale: 1.0 },
  { name: 'Civil: Dona Marta', spriteKey: 'civilian_f', scale: 0.96 },
  { name: 'Civil: Lucas (Criança)', spriteKey: 'civilian_c', scale: 0.82 },
  { name: 'Civil: Enf. Beatriz', spriteKey: 'civilian_f', scale: 0.96 },
  { name: 'Civil: Sofia (Criança)', spriteKey: 'civilian_c', scale: 0.8 },
];

// UFO hull radius per class (7x7 Scout, 9x9 Harvester, 11x11 Heavy Transport!)
const UFO_RADIUS = { small: 3, medium: 4, large: 5 };
const UFO_CLASS_BY_TYPE = { scout: 'small', harvester: 'medium', heavy_transport: 'large' };

const OUTSIDE_NAMES = [
  'Sectoid Batedor',
  'Sectoid Soldado',
  'Sectoid Patrulha',
  'Sectoid Soldado',
  'Sectoid Veterano',
  'Sectoid Caçador',
];

// Builds one candidate map. Returns { mission, valid } so the caller can retry with another seed.
function buildMission(seed, options) {
  const {
    customSquad = null,
    missionKind = 'crash_site', // 'crash_site' | 'landed_ufo' | 'final_bunker'
    biome: rawBiome = null,
    ufoTypeId = null,
    ufoClass: rawClass = null,
    alienCount = 6,
    accuracyBonus = 0,
    chryssalidBonus = 0,
    fromInterception = false,
    breakoutSpecies = null,
  } = options;

  const biome = rawBiome || (missionKind === 'final_bunker' ? 'bunker_1962' : 'farm_night');
  const rng = mulberry32(seed);
  const rint = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];

  let ufoClass =
    rawClass ||
    UFO_CLASS_BY_TYPE[ufoTypeId] ||
    (missionKind === 'final_bunker' ? 'large' : pick(['small', 'medium', 'large']));
  if (biome === 'bunker_1962' && ufoClass === 'small') ufoClass = 'medium';
  const r = UFO_RADIUS[ufoClass];

  // ---------- Base terrain ----------
  const baseTerrain =
    biome === 'bunker_1962' || biome === 'dam_industrial' ? TERRAIN.CONCRETE : TERRAIN.GRASS;
  const grid = [];
  for (let y = 0; y < MAP_SIZE; y++) {
    const row = [];
    for (let x = 0; x < MAP_SIZE; x++) {
      row.push(createTile(baseTerrain, OBJECT.NONE, Math.floor(rng() * 4)));
    }
    grid.push(row);
  }

  const setTile = (x, y, terrain, object = OBJECT.NONE) => {
    if (!inBounds(x, y)) return;
    const t = grid[y][x];
    if (terrain) t.terrain = terrain;
    if (object !== null) {
      t.object = object;
      const props = OBJECT_PROPS[object] || OBJECT_PROPS[OBJECT.NONE];
      t.objectHp = props.hp || 0;
      t.maxObjectHp = props.hp || 0;
    }
  };

  // ---------- Footprint reservation (0 free, 1 block/road, 2 hard: LZ + UFO) ----------
  const R = Array.from({ length: MAP_SIZE }, () => Array(MAP_SIZE).fill(0));
  const mark = (x0, y0, x1, y1, v) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (inBounds(x, y)) R[y][x] = Math.max(R[y][x], v);
      }
    }
  };
  const rectFree = (x, y, w, h, margin) => {
    for (let yy = y - margin; yy <= y + h - 1 + margin; yy++) {
      for (let xx = x - margin; xx <= x + w - 1 + margin; xx++) {
        if (inBounds(xx, yy) && R[yy][xx] !== 0) return false;
      }
    }
    return true;
  };
  const tryPlace = (w, h, margin = 1, tries = 60) => {
    for (let i = 0; i < tries; i++) {
      const x = rint(1, MAP_SIZE - 1 - w);
      const y = rint(1, MAP_SIZE - 1 - h);
      if (rectFree(x, y, w, h, margin)) {
        mark(x, y, x + w - 1, y + h - 1, 1);
        return { x, y, w, h };
      }
    }
    return null;
  };
  const propOk = (x, y) =>
    inBounds(x, y) &&
    R[y][x] !== 2 &&
    grid[y][x].object === OBJECT.NONE &&
    grid[y][x].terrain !== TERRAIN.SKYRANGER &&
    grid[y][x].terrain !== TERRAIN.UFO_FLOOR &&
    grid[y][x].terrain !== TERRAIN.WATER &&
    grid[y][x].terrain !== TERRAIN.BRIDGE;
  const putProp = (x, y, object, terrain = null) => {
    if (!propOk(x, y)) return false;
    setTile(x, y, terrain, object);
    return true;
  };

  // ---------- 1. Roads / corridors (biome flavour) ----------
  const roadTiles = [];
  let damCanalY = 15;
  if (biome === 'blackout_town') {
    const ry = rint(11, 15);
    const rx = rint(11, 17);
    for (let x = 0; x < MAP_SIZE; x++) {
      setTile(x, ry - 1, TERRAIN.CONCRETE, null);
      for (let k = 0; k < 3; k++) {
        setTile(x, ry + k, TERRAIN.ASPHALT, null);
        roadTiles.push({ x, y: ry + k });
      }
      setTile(x, ry + 3, TERRAIN.CONCRETE, null);
    }
    for (let y = 0; y < MAP_SIZE; y++) {
      for (let k = 0; k < 2; k++) {
        if (grid[y][rx + k].terrain !== TERRAIN.ASPHALT) {
          setTile(rx + k, y, TERRAIN.ASPHALT, null);
          roadTiles.push({ x: rx + k, y });
        }
      }
    }
    mark(0, ry - 1, MAP_SIZE - 1, ry + 3, 1);
    mark(rx, 0, rx + 1, MAP_SIZE - 1, 1);
  } else if (biome === 'dam_industrial') {
    // Hydroelectric spillway canal cutting across the dam with 2 tactical steel bridges!
    damCanalY = rint(15, 16);
    const bridgeW = rint(5, 9);
    const bridgeE = rint(17, 21);
    for (let x = 0; x < MAP_SIZE; x++) {
      const isBridge =
        (x >= bridgeW && x <= bridgeW + 1) || (x >= bridgeE && x <= bridgeE + 1);
      setTile(x, damCanalY, isBridge ? TERRAIN.BRIDGE : TERRAIN.WATER, OBJECT.NONE);
      setTile(x, damCanalY + 1, isBridge ? TERRAIN.BRIDGE : TERRAIN.WATER, OBJECT.NONE);
    }
    // Service road along the south bank connecting LZ to both bridges
    for (let x = 1; x < MAP_SIZE - 1; x++) {
      setTile(x, damCanalY + 2, TERRAIN.ASPHALT, null);
      roadTiles.push({ x, y: damCanalY + 2 });
    }
    mark(0, damCanalY, MAP_SIZE - 1, damCanalY + 1, 2); // Never overwrite canal or bridges!
    mark(bridgeW - 1, damCanalY - 1, bridgeW + 2, damCanalY + 2, 2); // Keep both bridge approaches open!
    mark(bridgeE - 1, damCanalY - 1, bridgeE + 2, damCanalY + 2, 2);
    mark(0, damCanalY + 2, MAP_SIZE - 1, damCanalY + 2, 1);
  } else if (biome === 'base_s94') {
    // Underground Base S-94: 100% indoor concrete & tactical corridors connecting 4 wings!
    for (let y = 0; y < MAP_SIZE; y++) {
      for (let x = 0; x < MAP_SIZE; x++) {
        setTile(x, y, TERRAIN.CONCRETE, OBJECT.NONE);
        grid[y][x].roof = true;
      }
    }
    // Outer subterranean bunker perimeter walls
    for (let i = 0; i < MAP_SIZE; i++) {
      setTile(i, 0, TERRAIN.CONCRETE, OBJECT.WALL_STONE);
      setTile(i, MAP_SIZE - 1, TERRAIN.CONCRETE, OBJECT.WALL_STONE);
      setTile(0, i, TERRAIN.CONCRETE, OBJECT.WALL_STONE);
      setTile(MAP_SIZE - 1, i, TERRAIN.CONCRETE, OBJECT.WALL_STONE);
    }
    // Main tactical cross corridors (3 tiles wide so squad & aliens can flank!)
    for (let x = 1; x < MAP_SIZE - 1; x++) {
      for (let y = 13; y <= 15; y++) setTile(x, y, TERRAIN.ASPHALT, OBJECT.NONE);
    }
    for (let y = 1; y < MAP_SIZE - 1; y++) {
      for (let x = 12; x <= 14; x++) setTile(x, y, TERRAIN.ASPHALT, OBJECT.NONE);
    }
    mark(1, 12, MAP_SIZE - 2, 16, 1);
    mark(11, 1, 15, MAP_SIZE - 2, 1);

    // NW Wing: Dr. Helena's Xenobiology Lab (x=2..10, y=2..10)
    for (let y = 2; y <= 10; y++) {
      for (let x = 2; x <= 10; x++) {
        const edge = x === 2 || x === 10 || y === 2 || y === 10;
        const door = (x === 10 && (y === 5 || y === 6)) || (y === 10 && (x === 5 || x === 6));
        setTile(x, y, TERRAIN.UFO_FLOOR, edge && !door ? OBJECT.WALL_STONE : OBJECT.NONE);
      }
    }
    setTile(4, 4, TERRAIN.UFO_FLOOR, OBJECT.UFO_CONSOLE);
    setTile(8, 4, TERRAIN.UFO_FLOOR, OBJECT.UFO_CONSOLE);
    setTile(4, 8, TERRAIN.UFO_FLOOR, OBJECT.CRATE);
    mark(2, 2, 10, 10, 2);

    // SE Wing: Base S-94 Power Reactor & Engineering Bay (x=17..25, y=18..25)
    for (let y = 18; y <= 25; y++) {
      for (let x = 17; x <= 25; x++) {
        const edge = x === 17 || x === 25 || y === 18 || y === 25;
        const door = (x === 17 && (y === 21 || y === 22)) || (y === 18 && (x === 20 || x === 21));
        setTile(x, y, TERRAIN.UFO_FLOOR, edge && !door ? OBJECT.WALL_STONE : OBJECT.NONE);
      }
    }
    setTile(21, 21, TERRAIN.UFO_FLOOR, OBJECT.UFO_CORE);
    setTile(19, 20, TERRAIN.UFO_FLOOR, OBJECT.UFO_CONSOLE);
    setTile(23, 23, TERRAIN.UFO_FLOOR, OBJECT.CRATE);
    mark(17, 18, 25, 25, 2);
  } else if (biome === 'bunker_1962') {
    const ry = rint(12, 15);
    for (let x = 1; x < MAP_SIZE - 1; x++) {
      setTile(x, ry, TERRAIN.ASPHALT, null);
      setTile(x, ry + 1, TERRAIN.ASPHALT, null);
    }
    mark(0, ry, MAP_SIZE - 1, ry + 1, 1);
  } else {
    const baseY = rint(12, 16);
    const phase = rng() * 6;
    for (let x = 0; x < MAP_SIZE; x++) {
      const roadY = baseY + Math.round(Math.sin(x * 0.3 + phase) * 1.4);
      setTile(x, roadY, TERRAIN.DIRT, null);
      setTile(x, roadY + 1, TERRAIN.DIRT, null);
    }
  }

  // ---------- 2. Dynamic Dropship LZ (any of the 4 map corners — skipped indoors in Base S-94!) ----------
  const lzPool =
    biome === 'base_s94'
      ? [LZ_CORNERS[0]]
      : biome === 'dam_industrial'
      ? [LZ_CORNERS[0], LZ_CORNERS[1]] // South bank of the hydroelectric canal
      : LZ_CORNERS;
  const lzPick = pick(lzPool);
  const LZ_CENTER = { x: lzPick.x, y: lzPick.y };
  const SQUAD_SPAWNS = [
    { x: LZ_CENTER.x - 1, y: LZ_CENTER.y },
    { x: LZ_CENTER.x, y: LZ_CENTER.y + 1 },
    { x: LZ_CENTER.x + 1, y: LZ_CENTER.y },
    { x: LZ_CENTER.x, y: LZ_CENTER.y - 1 },
    { x: LZ_CENTER.x + 1, y: LZ_CENTER.y + 1 },
    { x: LZ_CENTER.x - 1, y: LZ_CENTER.y - 1 },
  ];

  const lzGround = biome === 'farm_night' ? TERRAIN.DIRT : TERRAIN.CONCRETE;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const lx = LZ_CENTER.x + dx;
      const ly = LZ_CENTER.y + dy;
      if (!inBounds(lx, ly)) continue;
      const isPad = biome !== 'base_s94' && Math.abs(dx) <= 1 && Math.abs(dy) <= 1;
      setTile(lx, ly, isPad ? TERRAIN.SKYRANGER : lzGround, OBJECT.NONE);
    }
  }
  mark(
    Math.max(0, LZ_CENTER.x - 4),
    Math.max(0, LZ_CENTER.y - 4),
    Math.min(MAP_SIZE - 1, LZ_CENTER.x + 4),
    Math.min(MAP_SIZE - 1, LZ_CENTER.y + 4),
    2
  );
  if (inBounds(LZ_CENTER.x + 2, LZ_CENTER.y + 2)) {
    putProp(LZ_CENTER.x + 2, LZ_CENTER.y + 2, OBJECT.CRATE);
  }

  // ---------- 3. UFO / Chamber OR Terror Site Plaza OR Containment Breach ----------
  const isTerrorSite = missionKind === 'terror_site';
  const isBreakout = missionKind === 'containment_breach';
  const skipUfo = isTerrorSite || isBreakout;
  let cx = LZ_CENTER.x < MAP_SIZE / 2 ? MAP_SIZE - 8 : 7;
  let cy = LZ_CENTER.y < MAP_SIZE / 2 ? MAP_SIZE - 8 : 7;
  {
    let placed = false;
    const minTy = r + 1;
    const maxTy =
      biome === 'dam_industrial' ? Math.min(11, damCanalY - r - 2) : MAP_SIZE - 2 - r;
    for (let i = 0; i < 100 && !placed; i++) {
      const tx = rint(r + 2, MAP_SIZE - 2 - r);
      const ty = rint(minTy, Math.max(minTy, maxTy));
      if (dist(tx, ty, LZ_CENTER.x, LZ_CENTER.y) >= 14 + r * 0.6) {
        cx = tx;
        cy = ty;
        placed = true;
      }
    }
  }
  const doorSide = rng() < 0.5 ? 'S' : 'W';
  const doorVec = doorSide === 'S' ? { x: 0, y: 1 } : { x: -1, y: 0 };
  const backVec = { x: -doorVec.x, y: -doorVec.y };
  const perpVec = doorSide === 'S' ? { x: 1, y: 0 } : { x: 0, y: 1 };
  const doorPos = { x: cx + doorVec.x * r, y: cy + doorVec.y * r };
  // Medium (Harvester) and Large (Heavy Transport) ships have a 2nd flank door!
  const secondDoorPos =
    ufoClass === 'medium' || ufoClass === 'large'
      ? doorSide === 'S'
        ? { x: cx - r, y: cy }
        : { x: cx, y: cy + r }
      : null;

  // Scorch marks around the hull (heavy when crashed, light skid marks when landed)
  if (biome !== 'bunker_1962') {
    const scorchChance = missionKind === 'crash_site' ? 0.65 : 0.3;
    for (let y = cy - r - 2; y <= cy + r + 2; y++) {
      for (let x = cx - r - 2; x <= cx + r + 2; x++) {
        if (!inBounds(x, y) || R[y][x] === 2) continue;
        const d = dist(x, y, cx, cy);
        if (d <= r + 1.6 && d > r + 0.2) {
          setTile(x, y, rng() < scorchChance ? TERRAIN.SCORCH : TERRAIN.DIRT, OBJECT.NONE);
        }
      }
    }
  }

  const isHull = (dx, dy) => {
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    return ax === r || ay === r || (r >= 3 && ax === r - 1 && ay === r - 1);
  };
  const isInterior = (dx, dy) => {
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    return ax < r && ay < r && !(r >= 3 && ax === r - 1 && ay === r - 1);
  };

  // Crash breach: random side that is NOT one of the doors
  let breachPos = null;
  if (missionKind === 'crash_site') {
    const sides = [
      { x: cx, y: cy - r },
      { x: cx + r, y: cy },
    ];
    breachPos = pick(sides);
  }

  if (!skipUfo) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) === r && Math.abs(dy) === r) continue; // octagon cut corner
        const x = cx + dx;
        const y = cy + dy;
        if (!inBounds(x, y)) continue;
        const isDoor =
          (x === doorPos.x && y === doorPos.y) ||
          (secondDoorPos && x === secondDoorPos.x && y === secondDoorPos.y);
        if (isDoor) {
          setTile(x, y, TERRAIN.UFO_FLOOR, OBJECT.UFO_DOOR_CLOSED);
          grid[y][x].roof = true;
        } else if (breachPos && x === breachPos.x && y === breachPos.y) {
          setTile(x, y, TERRAIN.SCORCH, OBJECT.RUBBLE);
          grid[y][x].roof = false;
        } else if (isHull(dx, dy)) {
          setTile(x, y, TERRAIN.UFO_FLOOR, OBJECT.UFO_WALL);
          grid[y][x].roof = true;
        } else {
          setTile(x, y, TERRAIN.UFO_FLOOR, OBJECT.NONE);
          // Intact landed UFOs have a 100% sealed roof; crash sites have a torn roof right behind the breach
          const nearBreach =
            missionKind === 'crash_site' &&
            breachPos &&
            Math.hypot(x - breachPos.x, y - breachPos.y) <= 1.25;
          grid[y][x].roof = !nearBreach;
        }
      }
    }
    mark(cx - r - 2, cy - r - 2, cx + r + 2, cy + r + 2, 2);
  } else {
    // Terror Site: burning town square with scorched craters instead of a landed UFO!
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (!inBounds(x, y)) continue;
        setTile(x, y, TERRAIN.ASPHALT, OBJECT.NONE);
        if (Math.abs(dx) + Math.abs(dy) === 2 && rng() < 0.5) {
          grid[y][x].fire = 2;
          grid[y][x].smoke = 3;
        }
      }
    }
    putProp(cx, cy, OBJECT.CAR, TERRAIN.SCORCH);
    grid[cy][cx].fire = 3;
    grid[cy][cx].smoke = 3;
  }

  // Architecture-specific interiors:
  // - Scout (small): 1 central reactor + 2 consoles
  // - Harvester (medium): internal dividing bulkhead + harvest consoles + 1 reactor
  // - Heavy Transport (large): twin reactors + command bridge consoles + alien cargo bay crates!
  if (skipUfo) {
    // No UFO interior cores/consoles in Terror Site or Containment Breach
  } else if (biome === 'bunker_1962') {
    // Upgraded Alien Underground Base: Central Signal Monolith + Twin Psi-Reactors + Inner Guard Pillars!
    setTile(cx, cy, TERRAIN.UFO_FLOOR, OBJECT.MONOLITH);
    for (const side of [-1, 1]) {
      const rx = cx + perpVec.x * side * 2;
      const ry = cy + perpVec.y * side * 2;
      if (inBounds(rx, ry) && isInterior(rx - cx, ry - cy)) {
        setTile(rx, ry, TERRAIN.UFO_FLOOR, OBJECT.UFO_CORE);
      }
      const px = cx + doorVec.x * 2 + perpVec.x * side * 2;
      const py = cy + doorVec.y * 2 + perpVec.y * side * 2;
      if (inBounds(px, py) && isInterior(px - cx, py - cy)) {
        setTile(px, py, TERRAIN.UFO_FLOOR, OBJECT.UFO_WALL);
      }
    }
  } else if (ufoClass === 'large') {
    // Twin UFO Power Cores (chain-explosion dream!)
    setTile(cx + perpVec.x * 2, cy + perpVec.y * 2, TERRAIN.UFO_FLOOR, OBJECT.UFO_CORE);
    setTile(cx - perpVec.x * 2, cy - perpVec.y * 2, TERRAIN.UFO_FLOOR, OBJECT.UFO_CORE);
    // Internal bulkhead pillars separating bridge and cargo bay
    for (const side of [-1, 1]) {
      const px = cx + backVec.x + perpVec.x * side * 2;
      const py = cy + backVec.y + perpVec.y * side * 2;
      if (inBounds(px, py) && isInterior(px - cx, py - cy)) {
        setTile(px, py, TERRAIN.UFO_FLOOR, OBJECT.UFO_WALL);
      }
      const crateX = cx + doorVec.x * 2 + perpVec.x * side * 2;
      const crateY = cy + doorVec.y * 2 + perpVec.y * side * 2;
      if (inBounds(crateX, crateY) && isInterior(crateX - cx, crateY - cy)) {
        setTile(crateX, crateY, TERRAIN.UFO_FLOOR, OBJECT.CRATE);
      }
    }
  } else {
    setTile(cx, cy, TERRAIN.UFO_FLOOR, OBJECT.UFO_CORE);
    if (ufoClass === 'medium') {
      // Harvester interior divider pillars
      for (const side of [-1, 1]) {
        const px = cx + doorVec.x + perpVec.x * side * 2;
        const py = cy + doorVec.y + perpVec.y * side * 2;
        if (inBounds(px, py) && isInterior(px - cx, py - cy)) {
          setTile(px, py, TERRAIN.UFO_FLOOR, OBJECT.UFO_WALL);
        }
      }
    }
  }

  const consoleSpots = [
    { x: cx + backVec.x * 2 + perpVec.x, y: cy + backVec.y * 2 + perpVec.y },
    { x: cx + backVec.x * 2 - perpVec.x, y: cy + backVec.y * 2 - perpVec.y },
    { x: cx + backVec.x + perpVec.x, y: cy + backVec.y + perpVec.y },
    { x: cx + backVec.x - perpVec.x, y: cy + backVec.y - perpVec.y },
  ];
  for (const c of consoleSpots) {
    if (!skipUfo && inBounds(c.x, c.y) && isInterior(c.x - cx, c.y - cy) && grid[c.y][c.x].object === OBJECT.NONE) {
      setTile(c.x, c.y, TERRAIN.UFO_FLOOR, OBJECT.UFO_CONSOLE);
    }
  }

  // Fires & smoke around the wreck
  const lightFire = (x, y, fire, smoke) => {
    if (inBounds(x, y) && grid[y][x].object !== OBJECT.UFO_WALL && grid[y][x].terrain !== TERRAIN.SKYRANGER) {
      grid[y][x].fire = Math.max(grid[y][x].fire, fire);
      grid[y][x].smoke = Math.max(grid[y][x].smoke, smoke);
    }
  };
  if (missionKind === 'crash_site' && breachPos) {
    lightFire(breachPos.x, breachPos.y, 3, 3);
    for (let i = 0; i < 3; i++) {
      const ang = rng() * Math.PI * 2;
      lightFire(
        Math.round(cx + Math.cos(ang) * (r + 1.2)),
        Math.round(cy + Math.sin(ang) * (r + 1.2)),
        rint(1, 2),
        2
      );
    }
  } else if (missionKind === 'landed_ufo') {
    lightFire(doorPos.x + doorVec.x, doorPos.y + doorVec.y, 0, 1);
  } else if (missionKind === 'final_bunker') {
    for (let i = 0; i < 4; i++) {
      const ang = rng() * Math.PI * 2;
      lightFire(
        Math.round(cx + Math.cos(ang) * (r + 1.4)),
        Math.round(cy + Math.sin(ang) * (r + 1.4)),
        rint(2, 3),
        3
      );
    }
  }

  // ---------- 4. Modular scenery blocks (placed anywhere free, never blocking the landing) ----------
  let building = null;
  const placeBuilding = (minW, maxW, minH, maxH) => {
    const w = rint(minW, maxW);
    const h = rint(minH, maxH);
    const spot = tryPlace(w, h, 1);
    if (!spot) return null;
    const floor = biome === 'farm_night' ? TERRAIN.WOOD_FLOOR : TERRAIN.CONCRETE;
    const wall = biome === 'bunker_1962' || biome === 'dam_industrial' ? OBJECT.WALL_STONE : OBJECT.WALL_BARN;
    const doorBottom = { x: spot.x + rint(1, w - 2), y: spot.y + h - 1 };
    const sideX = rng() < 0.5 ? spot.x : spot.x + w - 1;
    const doorSideTile = { x: sideX, y: spot.y + rint(1, h - 2) };
    for (let y = spot.y; y < spot.y + h; y++) {
      for (let x = spot.x; x < spot.x + w; x++) {
        const edge = x === spot.x || x === spot.x + w - 1 || y === spot.y || y === spot.y + h - 1;
        const isDoor =
          (x === doorBottom.x && y === doorBottom.y) || (x === doorSideTile.x && y === doorSideTile.y);
        setTile(x, y, floor, edge && !isDoor ? wall : OBJECT.NONE);
      }
    }
    const props = biome === 'farm_night' ? OBJECT.HAY_BALE : OBJECT.CRATE;
    for (let i = 0; i < 2; i++) {
      const px = rint(spot.x + 1, spot.x + w - 2);
      const py = rint(spot.y + 1, spot.y + h - 2);
      // keep a walkable cell directly inside each door
      const nearDoor =
        (Math.abs(px - doorBottom.x) <= 0 && py === doorBottom.y - 1) ||
        (Math.abs(py - doorSideTile.y) <= 0 && Math.abs(px - (sideX === spot.x ? spot.x + 1 : spot.x + w - 2)) <= 0);
      if (!nearDoor) putProp(px, py, props);
    }
    return spot;
  };

  const placePen = () => {
    const w = rint(4, 6);
    const h = rint(3, 5);
    const spot = tryPlace(w, h, 1);
    if (!spot) return;
    const gap = { x: spot.x + rint(1, w - 2), y: spot.y + h - 1 };
    for (let y = spot.y; y < spot.y + h; y++) {
      for (let x = spot.x; x < spot.x + w; x++) {
        const edge = x === spot.x || x === spot.x + w - 1 || y === spot.y || y === spot.y + h - 1;
        if (edge && !(x === gap.x && y === gap.y)) putProp(x, y, OBJECT.FENCE);
      }
    }
    putProp(spot.x + 1, spot.y + 1, OBJECT.HAY_BALE);
    if (rng() < 0.6) putProp(spot.x + w - 2, spot.y + h - 2, OBJECT.HAY_BALE);
  };

  const placeOrchard = () => {
    const w = rint(4, 6);
    const h = rint(3, 4);
    const spot = tryPlace(w, h, 1);
    if (!spot) return;
    for (let j = 0; j < h; j += 2) {
      for (let i = 0; i < w; i += 2) {
        if (rng() < 0.85) putProp(spot.x + i, spot.y + j, OBJECT.TREE);
      }
    }
  };

  const placeWallLine = (object = OBJECT.WALL_STONE) => {
    const len = rint(4, 7);
    const horizontal = rng() < 0.5;
    const spot = tryPlace(horizontal ? len : 1, horizontal ? 1 : len, 1);
    if (!spot) return;
    const gapIdx = rint(1, len - 2);
    for (let i = 0; i < len; i++) {
      if (i === gapIdx) continue;
      putProp(spot.x + (horizontal ? i : 0), spot.y + (horizontal ? 0 : i), object);
    }
  };

  const placeCrateCluster = () => {
    const spot = tryPlace(3, 2, 1);
    if (!spot) return;
    for (let i = 0; i < 3; i++) {
      if (rng() < 0.75) putProp(spot.x + rint(0, 2), spot.y + rint(0, 1), OBJECT.CRATE);
    }
  };

  const placeTractor = () => {
    const spot = tryPlace(2, 2, 1);
    if (!spot) return;
    putProp(spot.x, spot.y, OBJECT.TRACTOR);
    putProp(spot.x + 1, spot.y + 1, OBJECT.HAY_BALE);
  };

  const placeCars = (n) => {
    for (let i = 0; i < n && roadTiles.length; i++) {
      const t = pick(roadTiles);
      if (propOk(t.x, t.y)) putProp(t.x, t.y, OBJECT.CAR);
    }
  };

  const placeLamps = (n) => {
    for (let i = 0; i < n; i++) {
      for (let tries = 0; tries < 30; tries++) {
        const x = rint(1, MAP_SIZE - 2);
        const y = rint(1, MAP_SIZE - 2);
        const t = grid[y][x];
        const okTerrain =
          biome === 'blackout_town'
            ? t.terrain === TERRAIN.CONCRETE
            : biome === 'bunker_1962'
            ? t.terrain === TERRAIN.CONCRETE || t.terrain === TERRAIN.ASPHALT
            : t.terrain === TERRAIN.GRASS || t.terrain === TERRAIN.DIRT;
        if (okTerrain && putProp(x, y, OBJECT.LAMP_POST)) break;
      }
    }
  };

  const scatter = (n, pickObject) => {
    for (let i = 0; i < n; i++) {
      const x = rint(1, MAP_SIZE - 2);
      const y = rint(1, MAP_SIZE - 2);
      if (R[y][x] !== 0) continue;
      const t = grid[y][x];
      const obj = pickObject(t);
      if (obj) putProp(x, y, obj);
    }
  };

  // Elevated tactical mezzanine / watchtower platform (elevation = 1) with ramp access!
  const placeMezzanine = (w = 3, h = 3, terrain = TERRAIN.CONCRETE) => {
    const rect = tryPlace(w + 2, h + 2, 1, 55);
    if (!rect) return null;
    const px = rect.x + 1;
    const py = rect.y + 1;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        setTile(px + dx, py + dy, terrain, OBJECT.NONE);
        grid[py + dy][px + dx].elevation = 1;
        grid[py + dy][px + dx].isRamp = false;
      }
    }
    // Place 2 orthogonal access ramps on opposite sides so squads & aliens can flank!
    const ramp1 = { x: px + Math.floor(w / 2), y: py + h };
    const ramp2 = { x: px - 1, y: py + Math.floor(h / 2) };
    for (const rp of [ramp1, ramp2]) {
      if (inBounds(rp.x, rp.y)) {
        setTile(rp.x, rp.y, terrain, OBJECT.NONE);
        grid[rp.y][rp.x].elevation = 0;
        grid[rp.y][rp.x].isRamp = true;
      }
    }
    // Optional waist-high crate cover on one corner of the mezzanine
    if (w >= 3 && h >= 3) {
      setTile(px + w - 1, py, terrain, OBJECT.CRATE);
      grid[py][px + w - 1].elevation = 1;
    }
    return { x: px, y: py, w, h };
  };

  if (biome === 'blackout_town') {
    building = placeBuilding(5, 7, 4, 6);
    placeBuilding(4, 5, 4, 5);
    placeMezzanine(3, 3, TERRAIN.CONCRETE);
    placeCars(3);
    placeWallLine();
    placeCrateCluster();
    placeCrateCluster();
    placeLamps(4);
    scatter(40, (t) => (t.terrain === TERRAIN.GRASS && rng() < 0.3 ? (rng() < 0.75 ? OBJECT.TREE : OBJECT.CRATE) : null));
  } else if (biome === 'dam_industrial') {
    building = placeBuilding(5, 6, 4, 5);
    placeMezzanine(3, 3, TERRAIN.CONCRETE);
    placeMezzanine(3, 2, TERRAIN.CONCRETE);
    placeCars(2);
    placeWallLine();
    placeWallLine();
    placeCrateCluster();
    placeCrateCluster();
    placeCrateCluster();
    placeLamps(4);
    scatter(36, (t) =>
      t.terrain === TERRAIN.CONCRETE && rng() < 0.25 ? (rng() < 0.7 ? OBJECT.CRATE : OBJECT.WALL_STONE) : null
    );
  } else if (biome === 'base_s94') {
    // Elevated tactical security catwalk + crates & corridor lamps inside Base S-94!
    placeMezzanine(3, 3, TERRAIN.UFO_FLOOR);
    placeCrateCluster();
    placeCrateCluster();
    placeLamps(4);
    scatter(22, (t) =>
      t.terrain === TERRAIN.CONCRETE && rng() < 0.22 ? OBJECT.CRATE : null
    );
  } else if (biome === 'bunker_1962') {
    building = placeBuilding(5, 6, 4, 5);
    placeMezzanine(3, 3, TERRAIN.UFO_FLOOR);
    placeMezzanine(3, 2, TERRAIN.UFO_FLOOR);
    placeWallLine();
    placeWallLine();
    placeWallLine();
    placeCrateCluster();
    placeCrateCluster();
    placeCrateCluster();
    placeLamps(3);
    scatter(40, (t) =>
      t.terrain === TERRAIN.CONCRETE && rng() < 0.25 ? (rng() < 0.65 ? OBJECT.CRATE : OBJECT.WALL_STONE) : null
    );
  } else {
    building = placeBuilding(5, 7, 4, 6);
    placeMezzanine(3, 2, TERRAIN.CONCRETE);
    placePen();
    placeOrchard();
    placeWallLine();
    placeWallLine();
    placeTractor();
    placeLamps(2);
    scatter(50, (t) =>
      t.terrain === TERRAIN.GRASS && rng() < 0.4 ? (rng() < 0.8 ? OBJECT.TREE : OBJECT.HAY_BALE) : null
    );
  }

  // ---------- 5. Reachability from the landing zone (4-neighbour flood fill respecting ramps!) ----------
  const passable = (x, y) => {
    const t = grid[y][x];
    if (t.terrain === TERRAIN.WATER) return false;
    if (t.object === OBJECT.NONE) return true;
    if (t.object === OBJECT.UFO_DOOR_CLOSED || t.object === OBJECT.RUBBLE) return true;
    const props = OBJECT_PROPS[t.object];
    return !(props && props.blocksMove);
  };
  const reach = Array.from({ length: MAP_SIZE }, () => Array(MAP_SIZE).fill(false));
  {
    const queue = [{ x: LZ_CENTER.x, y: LZ_CENTER.y }];
    reach[LZ_CENTER.y][LZ_CENTER.x] = true;
    while (queue.length) {
      const c = queue.shift();
      const ct = grid[c.y][c.x];
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = c.x + ox;
        const ny = c.y + oy;
        if (inBounds(nx, ny) && !reach[ny][nx] && passable(nx, ny)) {
          const nt = grid[ny][nx];
          if ((ct.elevation || 0) !== (nt.elevation || 0) && !ct.isRamp && !nt.isRamp) continue;
          reach[ny][nx] = true;
          queue.push({ x: nx, y: ny });
        }
      }
    }
  }

  // ---------- 6. Squad ----------
  const squadSource =
    Array.isArray(customSquad) && customSquad.length > 0
      ? customSquad.slice(0, 4)
      : INITIAL_SQUAD_TEMPLATES;

  const units = squadSource.map((tpl, idx) => {
    const pos = SQUAD_SPAWNS[idx % SQUAD_SPAWNS.length];
    const weaponId = WEAPONS[tpl.weaponId] ? tpl.weaponId : 'rifle';
    const weapon = WEAPONS[weaponId];
    const portraitId = tpl.portraitId || tpl.id;
    return {
      ...tpl,
      portraitId,
      gender: tpl.gender || (portraitId === 'sol_3' ? 'f' : 'm'),
      chitinUpgraded: Boolean(tpl.chitinUpgraded),
      weaponId,
      team: 'xcom',
      x: pos.x,
      y: pos.y,
      facing: 1,
      hp: tpl.maxHp,
      tu: tpl.maxTu,
      accuracy: (tpl.accuracy || 66) + accuracyBonus,
      chryssalidAccBonus: chryssalidBonus,
      ammo: weapon.maxAmmo,
      grenades: tpl.grenades ?? 2,
      smokeGrenades: tpl.smokeGrenades ?? 2,
      medikits: tpl.medikits ?? 0,
      flares: tpl.flares ?? 2,
      kneeling: false,
      alive: true,
      morale: 100,
      bravery: tpl.bravery ?? (portraitId === 'sol_1' ? 80 : portraitId === 'sol_2' ? 72 : portraitId === 'sol_3' ? 68 : 62),
      panicState: null,
      reservedTuMode: 'none',
      kills: 0,
    };
  });

  // ---------- 7. Alien garrison placed relative to the UFO (never fixed coordinates) ----------
  const count = isBreakout ? Math.max(1, Math.min(2, alienCount)) : Math.max(3, Math.min(8, alienCount));
  const taken = [];
  const farFromTaken = (x, y, gap) => taken.every((t) => dist(x, y, t.x, t.y) >= gap);
  const walkableFloor = (x, y) =>
    reach[y][x] &&
    grid[y][x].terrain !== TERRAIN.WATER &&
    grid[y][x].object === OBJECT.NONE &&
    grid[y][x].terrain !== TERRAIN.SKYRANGER &&
    grid[y][x].fire === 0;

  const interior = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (inBounds(x, y) && isInterior(dx, dy) && walkableFloor(x, y)) interior.push({ x, y });
    }
  }
  interior.sort((a, b) => dist(a.x, a.y, cx, cy) - dist(b.x, b.y, cx, cy) + (rng() - 0.5) * 0.6);

  const insideTarget =
    missionKind === 'landed_ufo'
      ? Math.ceil(count * 0.55)
      : missionKind === 'final_bunker'
      ? Math.ceil(count * 0.5)
      : Math.ceil(count * 0.4);
  const insideCount = Math.min(interior.length, insideTarget, Math.max(1, count - 1));

  const alienSpawns = [];
  const bunker = missionKind === 'final_bunker';
  for (let i = 0; i < insideCount; i++) {
    const spot = interior[i];
    taken.push(spot);
    alienSpawns.push({
      x: spot.x,
      y: spot.y,
      isLeader: i === 0 || (bunker && i === 1),
      name:
        i === 0
          ? bunker
            ? 'Comandante do Monólito'
            : 'Sectoid Líder'
          : bunker && i === 1
          ? 'Guarda Psíquico'
          : 'Sectoid Engenheiro',
    });
  }

  const outsideNeeded = count - alienSpawns.length;
  // One ambusher inside the farm building / store when available
  if (building && outsideNeeded >= 2) {
    const cells = [];
    for (let y = building.y + 1; y < building.y + building.h - 1; y++) {
      for (let x = building.x + 1; x < building.x + building.w - 1; x++) {
        if (walkableFloor(x, y)) cells.push({ x, y });
      }
    }
    if (cells.length) {
      const spot = pick(cells);
      taken.push(spot);
      alienSpawns.push({ x: spot.x, y: spot.y, isLeader: false, name: OUTSIDE_NAMES[0] });
    }
  }

  const gatherOutside = (minR, maxR, minLz, gap) => {
    const cand = [];
    for (let y = 0; y < MAP_SIZE; y++) {
      for (let x = 0; x < MAP_SIZE; x++) {
        const d = dist(x, y, cx, cy);
        if (
          walkableFloor(x, y) &&
          grid[y][x].terrain !== TERRAIN.UFO_FLOOR &&
          d >= minR &&
          d <= maxR &&
          dist(x, y, LZ_CENTER.x, LZ_CENTER.y) >= minLz &&
          farFromTaken(x, y, gap)
        ) {
          cand.push({ x, y });
        }
      }
    }
    return cand;
  };

  let guard = 0;
  while (alienSpawns.length < count && guard++ < 40) {
    let cand = gatherOutside(r + 2, r + 8, 9, 2.5);
    if (!cand.length) cand = gatherOutside(r + 1, r + 12, 8, 1.5);
    if (!cand.length) cand = gatherOutside(r + 1, 30, 6, 1);
    if (!cand.length) break;
    const spot = pick(cand);
    taken.push(spot);
    alienSpawns.push({
      x: spot.x,
      y: spot.y,
      isLeader: false,
      name: OUTSIDE_NAMES[(alienSpawns.length - 1) % OUTSIDE_NAMES.length],
    });
  }

  alienSpawns.forEach((sp, i) => {
    // Mix in Act 2/3 Mutons & Floaters on medium/large UFOs or non-farm biomes!
    let species = sp.isLeader ? 'sectoid_leader' : 'sectoid';
    let displayName = sp.name;
    let role = sp.isLeader ? 'Comandante OVNI' : 'Infantaria Alien';
    let rank = sp.isLeader ? 'LDR' : 'SCT';
    let weaponId = sp.isLeader ? 'plasma_rifle' : 'plasma_pistol';
    let baseHp = sp.isLeader ? 54 : 38;
    let maxTu = sp.isLeader ? 60 : 54;
    let accuracy = sp.isLeader ? 66 : 56;
    let reactions = sp.isLeader ? 56 : 46;
    let scale = 1.0;

    const allowHeavyAliens = ufoClass !== 'small' || biome !== 'farm_night';
    const forcedSpecies = isBreakout && breakoutSpecies && i === 0 ? breakoutSpecies : null;
    const spawnCrimsonBoss =
      forcedSpecies === 'chryssalid' ||
      (!forcedSpecies &&
        !sp.isLeader &&
        i === alienSpawns.length - 1 &&
        (allowHeavyAliens || alienSpawns.length >= 5));

    if (spawnCrimsonBoss) {
      species = 'chryssalid';
      displayName = isBreakout ? 'Fugitivo: Predador Carmesim' : 'Predador Carmesim';
      role = 'Monstro Insetoide Alfa';
      rank = 'ALF';
      weaponId = 'bio_acid';
      baseHp = 86;
      maxTu = 66;
      accuracy = 64;
      reactions = 58;
      scale = 1.42;
    } else if (forcedSpecies === 'muton' || (!forcedSpecies && !sp.isLeader && allowHeavyAliens && i % 3 === 1)) {
      species = 'muton';
      displayName = isBreakout ? 'Fugitivo: Muton Bruto' : 'Muton Bruto';
      role = 'Infantaria Pesada Alien';
      rank = 'MTN';
      weaponId = 'plasma_rifle';
      baseHp = 74;
      maxTu = 52;
      accuracy = 60;
      reactions = 44;
      scale = 1.12;
    } else if (forcedSpecies === 'floater' || (!forcedSpecies && !sp.isLeader && allowHeavyAliens && i % 3 === 2)) {
      species = 'floater';
      displayName = isBreakout ? 'Fugitivo: Floater Ciborgue' : 'Floater Ciborgue';
      role = 'Batedor Flutuante';
      rank = 'FLT';
      weaponId = 'plasma_rifle';
      baseHp = 46;
      maxTu = 64;
      accuracy = 58;
      reactions = 52;
    } else if (forcedSpecies === 'sectoid_leader') {
      species = 'sectoid_leader';
      displayName = 'Fugitivo: Sectoid Líder';
      role = 'Comandante Psiônico';
      rank = 'LDR';
      weaponId = 'plasma_rifle';
      baseHp = 54;
      maxTu = 60;
      accuracy = 66;
      reactions = 56;
    }

    const weapon = WEAPONS[weaponId];
    const bonusHp = missionKind === 'final_bunker' ? 10 : missionKind === 'landed_ufo' ? 5 : 0;
    const maxHp = baseHp + bonusHp;
    const startHp =
      missionKind === 'crash_site' && fromInterception && !sp.isLeader && i % 2 === 1
        ? Math.round(maxHp * 0.78)
        : maxHp;
    units.push({
      id: `alien_${i + 1}`,
      name: displayName,
      rank,
      role,
      species,
      scale,
      team: 'alien',
      isLeader: sp.isLeader,
      x: sp.x,
      y: sp.y,
      facing: 5,
      hp: startHp,
      maxHp,
      tu: maxTu,
      maxTu,
      accuracy,
      reactions,
      weaponId,
      ammo: weapon.maxAmmo,
      grenades: 0,
      medikits: 0,
      kneeling: false,
      alive: true,
      morale: 100,
      bravery:
        species === 'chryssalid'
          ? 100
          : sp.isLeader
          ? 90
          : species === 'muton'
          ? 85
          : species === 'floater'
          ? 64
          : 52,
      panicState: null,
      psiUsedThisTurn: false,
      reservedTuMode: 'none',
      kills: 0,
      lastKnownTarget: null,
      patrolAnchor: { x: sp.x, y: sp.y },
    });
  });

  // Spawn 5 Terrified Town Civilians in Village Terror Missions!
  let civilianCount = 0;
  if (isTerrorSite) {
    for (let ci = 0; ci < 5; ci++) {
      for (let tries = 0; tries < 60; tries++) {
        const vx = rint(2, MAP_SIZE - 3);
        const vy = rint(2, MAP_SIZE - 3);
        if (
          walkableFloor(vx, vy) &&
          dist(vx, vy, LZ_CENTER.x, LZ_CENTER.y) >= 6 &&
          !units.some((u) => u.x === vx && u.y === vy)
        ) {
          const ctpl = CIVILIAN_TEMPLATES[ci % CIVILIAN_TEMPLATES.length];
          units.push({
            id: `civ_${ci + 1}`,
            name: ctpl.name,
            species: ctpl.spriteKey,
            scale: ctpl.scale,
            team: 'civilian',
            x: vx,
            y: vy,
            facing: rint(0, 7),
            hp: 26,
            maxHp: 26,
            tu: 44,
            maxTu: 44,
            accuracy: 0,
            reactions: 20,
            weaponId: 'rifle',
            ammo: 0,
            grenades: 0,
            smokeGrenades: 0,
            medikits: 0,
            kneeling: false,
            alive: true,
            rescued: false,
            morale: 60,
            bravery: 40,
            panicState: null,
            reservedTuMode: 'none',
            kills: 0,
          });
          civilianCount++;
          break;
        }
      }
    }
  }

  const mission = {
    seed,
    biome,
    missionKind,
    hasDropship: biome !== 'base_s94',
    lz: { ...lzPick },
    dropshipPanic: null, // { unitId, unitName, turnsLeft } when a panicking soldier fires up Falcão-1!
    chryssalidSpotted: false,
    grid,
    units,
    ufo: skipUfo ? null : { cx, cy, r, ufoClass, doorSide, missionKind, breachPos, doorPos, secondDoorPos },
    landmarks: {
      building: building
        ? { x: building.x + building.w / 2 - 0.5, y: building.y + building.h / 2 - 0.5 }
        : null,
    },
    turn: 1,
    activeTeam: 'xcom',
    stats: {
      shotsFired: 0,
      shotsHit: 0,
      aliensKilled: 0,
      aliensCaptured: 0,
      aliensFled: 0,
      totalAliens: alienSpawns.length,
      civiliansSaved: 0,
      civiliansLost: 0,
      totalCivilians: civilianCount,
      soldiersLost: 0,
      reactionShots: 0,
      objectsDestroyed: 0,
    },
  };

  // Valid when every alien stands on a tile the squad can reach (UFO door counts as passable)
  const valid = isBreakout
    ? alienSpawns.length >= 1
    : alienSpawns.length >= Math.min(count, 3) && (isTerrorSite ? civilianCount >= 3 : insideCount >= 1);
  return { mission, valid };
}

export function generateCrashSiteMission(seed = Date.now(), options = {}) {
  let last = null;
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = buildMission(seed + attempt * 7919, options);
    last = res;
    if (res.valid) return res.mission;
  }
  return last.mission;
}
