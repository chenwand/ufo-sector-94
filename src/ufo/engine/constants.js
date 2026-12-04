// UFO: SECTOR 94 - Core Tactical Constants & Definitions (1994 X-COM Inspired)

export const MAP_SIZE = 28;
export const TILE_W = 64;
export const TILE_H = 32;

export const TERRAIN = {
  GRASS: 'grass',
  DIRT: 'dirt',
  WOOD_FLOOR: 'wood_floor',
  UFO_FLOOR: 'ufo_floor',
  SKYRANGER: 'skyranger',
  SCORCH: 'scorch',
  ASPHALT: 'asphalt',
  CONCRETE: 'concrete',
  WATER: 'water',
  BRIDGE: 'bridge',
};

export const OBJECT = {
  NONE: 'none',
  WALL_BARN: 'wall_barn',
  WALL_STONE: 'wall_stone',
  FENCE: 'fence',
  HAY_BALE: 'hay_bale',
  TREE: 'tree',
  UFO_WALL: 'ufo_wall',
  UFO_DOOR_CLOSED: 'ufo_door_closed',
  UFO_DOOR_OPEN: 'ufo_door_open',
  UFO_CORE: 'ufo_core',
  UFO_CONSOLE: 'ufo_console',
  TRACTOR: 'tractor',
  CAR: 'car',
  LAMP_POST: 'lamp_post',
  CRATE: 'crate',
  MONOLITH: 'monolith',
  RUBBLE: 'rubble',
};

// Properties for map objects (cover, line of sight, destructibility)
export const OBJECT_PROPS = {
  [OBJECT.NONE]: {
    blocksMove: false,
    blocksLOS: false,
    cover: 0, // hit penalty %
    hp: 0,
    destructible: false,
    height: 0,
  },
  [OBJECT.WALL_BARN]: {
    blocksMove: true,
    blocksLOS: true,
    cover: 100,
    hp: 35,
    destructible: true,
    flammable: true,
    height: 36,
    label: 'Parede do Celeiro',
  },
  [OBJECT.WALL_STONE]: {
    blocksMove: true,
    blocksLOS: false,
    cover: 35,
    hp: 55,
    destructible: true,
    height: 16,
    label: 'Muro de Pedra',
  },
  [OBJECT.FENCE]: {
    blocksMove: true,
    blocksLOS: false,
    cover: 20,
    hp: 15,
    destructible: true,
    flammable: true,
    height: 12,
    label: 'Cerca de Madeira',
  },
  [OBJECT.HAY_BALE]: {
    blocksMove: true,
    blocksLOS: false,
    cover: 30,
    hp: 20,
    destructible: true,
    flammable: true,
    height: 15,
    label: 'Fardo de Feno',
  },
  [OBJECT.TREE]: {
    blocksMove: true,
    blocksLOS: true,
    cover: 45,
    hp: 30,
    destructible: true,
    flammable: true,
    height: 44,
    label: 'Árvore',
  },
  [OBJECT.UFO_WALL]: {
    blocksMove: true,
    blocksLOS: true,
    cover: 100,
    hp: 95,
    destructible: true,
    height: 40,
    label: 'Casco do OVNI',
  },
  [OBJECT.UFO_DOOR_CLOSED]: {
    blocksMove: true,
    blocksLOS: true,
    cover: 100,
    hp: 50,
    destructible: true,
    height: 38,
    interactive: true,
    label: 'Porta do OVNI (Fechada)',
  },
  [OBJECT.UFO_DOOR_OPEN]: {
    blocksMove: false,
    blocksLOS: false,
    cover: 0,
    hp: 50,
    destructible: false,
    height: 6,
    interactive: true,
    label: 'Porta do OVNI (Aberta)',
  },
  [OBJECT.UFO_CORE]: {
    blocksMove: true,
    blocksLOS: false,
    cover: 25,
    hp: 40,
    destructible: true,
    explosive: true,
    height: 26,
    label: 'Reator Alienígena',
  },
  [OBJECT.UFO_CONSOLE]: {
    blocksMove: true,
    blocksLOS: false,
    cover: 24,
    hp: 35,
    destructible: true,
    height: 22,
    label: 'Console Alienígena',
  },
  [OBJECT.TRACTOR]: {
    blocksMove: true,
    blocksLOS: false,
    cover: 38,
    hp: 85,
    destructible: true,
    explosive: true,
    height: 26,
    label: 'Trator Agrícola',
  },
  [OBJECT.CAR]: {
    blocksMove: true,
    blocksLOS: false,
    cover: 34,
    hp: 70,
    destructible: true,
    explosive: true,
    height: 22,
    label: 'Veículo Abandonado',
  },
  [OBJECT.LAMP_POST]: {
    blocksMove: true,
    blocksLOS: false,
    cover: 10,
    hp: 25,
    destructible: true,
    height: 44,
    label: 'Poste de Luz',
  },
  [OBJECT.CRATE]: {
    blocksMove: true,
    blocksLOS: false,
    cover: 28,
    hp: 45,
    destructible: true,
    height: 18,
    label: 'Caixa Militar S-94',
  },
  [OBJECT.MONOLITH]: {
    blocksMove: true,
    blocksLOS: true,
    cover: 60,
    hp: 999,
    destructible: false,
    height: 52,
    label: 'Monólito de 1962',
  },
  [OBJECT.RUBBLE]: {
    blocksMove: false,
    blocksLOS: false,
    cover: 10,
    hp: 0,
    destructible: false,
    height: 5,
    label: 'Escombros',
  },
};

export const TU_COSTS = {
  MOVE_ORTHO: 4,
  MOVE_DIAG: 6,
  TURN: 1,
  KNEEL: 4,
  DOOR: 4,
  RELOAD: 15,
  GRENADE: 25,
  FLARE: 15,
  MEDIKIT: 18,
};

export const WEAPONS = {
  rifle: {
    id: 'rifle',
    name: 'Rifle de Assalto',
    shortName: 'RIFLE',
    maxAmmo: 20,
    projectileColor: '#ffe066',
    projectileType: 'bullet',
    sound: 'rifle',
    modes: {
      snap: { label: 'Snap', tuPct: 0.25, minTu: 14, accMult: 0.68, shots: 1, minDmg: 22, maxDmg: 34 },
      aimed: { label: 'Aimed', tuPct: 0.65, minTu: 34, accMult: 1.12, shots: 1, minDmg: 28, maxDmg: 42 },
      auto: { label: 'Auto', tuPct: 0.35, minTu: 20, accMult: 0.42, shots: 3, minDmg: 20, maxDmg: 30 },
    },
  },
  cannon: {
    id: 'cannon',
    name: 'Canhão Pesado AP',
    shortName: 'CANNON',
    maxAmmo: 6,
    projectileColor: '#ff922b',
    projectileType: 'heavy',
    sound: 'cannon',
    wallBonusDmg: 25,
    modes: {
      snap: { label: 'Snap', tuPct: 0.33, minTu: 18, accMult: 0.64, shots: 1, minDmg: 36, maxDmg: 56 },
      aimed: { label: 'Aimed', tuPct: 0.72, minTu: 38, accMult: 1.05, shots: 1, minDmg: 42, maxDmg: 64 },
    },
  },
  laser: {
    id: 'laser',
    name: 'Rifle Laser X-01',
    shortName: 'LASER',
    maxAmmo: 999, // Infinite battery!
    infiniteAmmo: true,
    projectileColor: '#ff3b30',
    projectileType: 'laser',
    sound: 'laser',
    modes: {
      snap: { label: 'Snap', tuPct: 0.25, minTu: 14, accMult: 0.76, shots: 1, minDmg: 26, maxDmg: 40 },
      aimed: { label: 'Aimed', tuPct: 0.55, minTu: 30, accMult: 1.18, shots: 1, minDmg: 32, maxDmg: 48 },
      auto: { label: 'Auto', tuPct: 0.35, minTu: 20, accMult: 0.48, shots: 3, minDmg: 22, maxDmg: 34 },
    },
  },
  plasma_pistol: {
    id: 'plasma_pistol',
    name: 'Pistola de Plasma',
    shortName: 'PLASMA',
    maxAmmo: 26,
    projectileColor: '#39ff14',
    projectileType: 'plasma',
    sound: 'plasma',
    modes: {
      snap: { label: 'Snap', tuPct: 0.3, minTu: 15, accMult: 0.62, shots: 1, minDmg: 24, maxDmg: 38 },
      aimed: { label: 'Aimed', tuPct: 0.6, minTu: 30, accMult: 0.98, shots: 1, minDmg: 28, maxDmg: 44 },
    },
  },
  plasma_rifle: {
    id: 'plasma_rifle',
    name: 'Rifle de Plasma',
    shortName: 'PLASMA-R',
    maxAmmo: 28,
    projectileColor: '#00ff9d',
    projectileType: 'plasma',
    sound: 'plasma',
    modes: {
      snap: { label: 'Snap', tuPct: 0.3, minTu: 16, accMult: 0.68, shots: 1, minDmg: 30, maxDmg: 46 },
      aimed: { label: 'Aimed', tuPct: 0.6, minTu: 32, accMult: 1.05, shots: 1, minDmg: 36, maxDmg: 52 },
      auto: { label: 'Auto', tuPct: 0.42, minTu: 24, accMult: 0.44, shots: 3, minDmg: 26, maxDmg: 38 },
    },
  },
  bio_acid: {
    id: 'bio_acid',
    name: 'Jato Bio-Ácido',
    shortName: 'ÁCIDO',
    maxAmmo: 999,
    infiniteAmmo: true,
    projectileColor: '#7dff2a',
    projectileType: 'plasma',
    sound: 'plasma',
    wallBonusDmg: 15,
    modes: {
      snap: { label: 'Snap', tuPct: 0.22, minTu: 14, accMult: 0.78, shots: 1, minDmg: 34, maxDmg: 52 },
      aimed: { label: 'Aimed', tuPct: 0.44, minTu: 26, accMult: 1.08, shots: 1, minDmg: 40, maxDmg: 58 },
    },
  },
};

export const GRENADE_SPEC = {
  name: 'Granada Frag',
  tuCost: TU_COSTS.GRENADE,
  maxRange: 9,
  radius: 2.35,
  minDmg: 48,
  maxDmg: 78,
};

export const FLARE_SPEC = {
  name: 'Sinalizador (Flare)',
  tuCost: TU_COSTS.FLARE,
  maxRange: 10,
  lightRadius: 5.5,
  durationTurns: 6,
};

export const VISION_RADIUS = {
  XCOM: 9.5,
  ALIEN: 9.0,
};

export const INITIAL_SQUAD_TEMPLATES = [
  {
    id: 'sol_1',
    name: 'Sgt. Vance',
    rank: 'SGT',
    role: 'Líder de Esquadrão',
    maxHp: 62,
    maxTu: 62,
    accuracy: 72,
    reactions: 58,
    weaponId: 'rifle',
    grenades: 2,
    medikits: 0,
    suitColor: '#3a6ea5',
    visorColor: '#7ce8ff',
    hairColor: '#5c4033',
  },
  {
    id: 'sol_2',
    name: 'Cpl. Kowalski',
    rank: 'CPL',
    role: 'Armas Pesadas',
    maxHp: 68,
    maxTu: 56,
    accuracy: 66,
    reactions: 46,
    weaponId: 'cannon',
    grenades: 2,
    medikits: 0,
    suitColor: '#4c7a4c',
    visorColor: '#ffd43b',
    hairColor: '#d4a259',
  },
  {
    id: 'sol_3',
    name: 'Pvt. Tanaka',
    rank: 'PVT',
    role: 'Atiradora Laser',
    maxHp: 56,
    maxTu: 64,
    accuracy: 78,
    reactions: 62,
    weaponId: 'laser',
    grenades: 1,
    medikits: 0,
    suitColor: '#5c548a',
    visorColor: '#ff6b6b',
    hairColor: '#1a1a24',
  },
  {
    id: 'sol_4',
    name: 'Pvt. Silva',
    rank: 'PVT',
    role: 'Batedor / Médico',
    maxHp: 58,
    maxTu: 68,
    accuracy: 68,
    reactions: 64,
    weaponId: 'rifle',
    grenades: 2,
    medikits: 2,
    suitColor: '#3b7a8c',
    visorColor: '#69db7c',
    hairColor: '#2b1d14',
  },
];

export const STUN_SPEC = {
  tuCost: 14,
  range: 1.5,
  minStun: 42,
  maxStun: 68,
};

export const SMOKE_SPEC = {
  tuCost: 20,
  maxRange: 11,
  radius: 2.5,
  duration: 4,
};

export const LOOT_TU_COST = 6;

export function getShotTuCost(unit, modeKey) {
  const weapon = WEAPONS[unit.weaponId];
  const mode = weapon?.modes?.[modeKey];
  if (!mode) return 999;
  return Math.max(mode.minTu, Math.round(unit.maxTu * mode.tuPct));
}
