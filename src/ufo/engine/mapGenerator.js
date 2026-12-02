import {
  MAP_SIZE,
  TERRAIN,
  OBJECT,
  OBJECT_PROPS,
  WEAPONS,
  INITIAL_SQUAD_TEMPLATES,
} from './constants.js';

// Simple seeded PRNG for repeatable yet fresh crash site variations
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
    corpses: [],
  };
}

export function generateCrashSiteMission(seed = Date.now(), options = {}) {
  const {
    customSquad = null,
    missionKind = 'crash_site', // 'crash_site' | 'landed_ufo' | 'final_bunker'
    alienCount = 6,
    accuracyBonus = 0,
    fromInterception = false,
  } = options;
  const rng = mulberry32(seed);
  const grid = [];

  for (let y = 0; y < MAP_SIZE; y++) {
    const row = [];
    for (let x = 0; x < MAP_SIZE; x++) {
      row.push(createTile(TERRAIN.GRASS, OBJECT.NONE, Math.floor(rng() * 4)));
    }
    grid.push(row);
  }

  const setTile = (x, y, terrain, object = OBJECT.NONE) => {
    if (x < 0 || y < 0 || x >= MAP_SIZE || y >= MAP_SIZE) return;
    const t = grid[y][x];
    if (terrain) t.terrain = terrain;
    if (object !== null) {
      t.object = object;
      const props = OBJECT_PROPS[object] || OBJECT_PROPS[OBJECT.NONE];
      t.objectHp = props.hp || 0;
      t.maxObjectHp = props.hp || 0;
    }
  };

  // 1. Dirt farm road cutting from South-West to East
  for (let x = 1; x < MAP_SIZE - 1; x++) {
    const roadY = 12 + Math.round(Math.sin(x * 0.35) * 1.1);
    setTile(x, roadY, TERRAIN.DIRT, null);
    setTile(x, roadY + 1, TERRAIN.DIRT, null);
  }

  // 2. Skyranger LZ (Bottom-Left: x: 1..5, y: 16..20)
  for (let y = 16; y <= 20; y++) {
    for (let x = 1; x <= 5; x++) {
      const isPad = x >= 2 && x <= 4 && y >= 17 && y <= 19;
      setTile(x, y, isPad ? TERRAIN.SKYRANGER : TERRAIN.DIRT, OBJECT.NONE);
    }
  }

  // 3. Old Wooden Barn (Top-Left: x: 2..7, y: 3..8)
  for (let y = 3; y <= 8; y++) {
    for (let x = 2; x <= 7; x++) {
      const isEdge = x === 2 || x === 7 || y === 3 || y === 8;
      const isDoor = (x === 5 && y === 8) || (x === 7 && y === 5);
      if (isEdge && !isDoor) {
        setTile(x, y, TERRAIN.WOOD_FLOOR, OBJECT.WALL_BARN);
      } else {
        setTile(x, y, TERRAIN.WOOD_FLOOR, OBJECT.NONE);
      }
    }
  }
  // Hay bales inside/outside barn
  setTile(3, 4, TERRAIN.WOOD_FLOOR, OBJECT.HAY_BALE);
  setTile(4, 4, TERRAIN.WOOD_FLOOR, OBJECT.HAY_BALE);
  setTile(8, 7, TERRAIN.GRASS, OBJECT.HAY_BALE);
  setTile(8, 8, TERRAIN.GRASS, OBJECT.HAY_BALE);

  // 4. Farm stone walls & wooden fences (tactical cover across center)
  for (let x = 2; x <= 9; x++) {
    if (x !== 5 && x !== 6) setTile(x, 11, null, OBJECT.FENCE);
  }
  for (let y = 14; y <= 18; y++) {
    if (y !== 16) setTile(8, y, null, OBJECT.WALL_STONE);
  }
  for (let x = 9; x <= 13; x++) {
    if (x !== 11) setTile(x, 15, null, OBJECT.WALL_STONE);
  }
  // Low stone cover near center orchard
  setTile(10, 8, null, OBJECT.WALL_STONE);
  setTile(11, 8, null, OBJECT.WALL_STONE);
  setTile(11, 9, null, OBJECT.HAY_BALE);

  // 5. Crashed Alien Scout UFO (Top-Right: center at x=16, y=6)
  // Scorch crash skid marks approaching from East/South-East
  for (let y = 2; y <= 10; y++) {
    for (let x = 12; x <= 20; x++) {
      const dist = Math.hypot(x - 16, y - 6);
      if (dist <= 4.6 && dist > 3.2) {
        setTile(x, y, rng() < 0.65 ? TERRAIN.SCORCH : TERRAIN.DIRT, OBJECT.NONE);
      }
    }
  }
  // UFO Saucer structure (octagonal footprint: x 13..19, y 3..9)
  for (let y = 3; y <= 9; y++) {
    for (let x = 13; x <= 19; x++) {
      const dx = Math.abs(x - 16);
      const dy = Math.abs(y - 6);
      // Cut corners for saucer octagon shape
      if (dx === 3 && dy === 3) continue;

      const isHull = dx === 3 || dy === 3 || (dx === 2 && dy === 2);
      // South-facing alien airlock door at (16, 9) and West breach/door at (13, 6)
      const isSouthDoor = x === 16 && y === 9;
      const isWestBreach = x === 13 && y === 6;

      if (isSouthDoor) {
        setTile(x, y, TERRAIN.UFO_FLOOR, OBJECT.UFO_DOOR_CLOSED);
      } else if (isWestBreach) {
        if (missionKind === 'landed_ufo') {
          setTile(x, y, TERRAIN.UFO_FLOOR, OBJECT.UFO_WALL); // Intact landed saucer!
        } else {
          setTile(x, y, TERRAIN.SCORCH, OBJECT.RUBBLE); // Crash breach!
        }
      } else if (isHull) {
        setTile(x, y, TERRAIN.UFO_FLOOR, OBJECT.UFO_WALL);
      } else {
        setTile(x, y, TERRAIN.UFO_FLOOR, OBJECT.NONE);
      }
    }
  }
  // Glowing alien power core in the center of the saucer
  setTile(16, 6, TERRAIN.UFO_FLOOR, OBJECT.UFO_CORE);

  // Atmospheric UFO crash site fires & rising smoke plumes!
  const crashFires =
    missionKind === 'landed_ufo'
      ? [[16, 10, 0, 1]] // Eerie landing exhaust haze only
      : missionKind === 'final_bunker'
      ? [
          [13, 6, 3, 3],
          [12, 7, 2, 2],
          [18, 9, 3, 3],
          [14, 10, 2, 2],
          [19, 6, 2, 2],
        ]
      : [
          [13, 6, 3, 3], // Breach smoking & burning
          [12, 7, 2, 2], // Scorched grass burning near crash
          [18, 9, 2, 2], // South-east hull debris fire
          [14, 10, 1, 2], // Smoldering crater edge
        ];
  for (const [fx, fy, fireLvl, smokeLvl] of crashFires) {
    if (grid[fy]?.[fx]) {
      grid[fy][fx].fire = fireLvl;
      grid[fy][fx].smoke = smokeLvl;
    }
  }

  // 6. Scatter trees & hay bales in open areas (avoiding LZ, barn, road, UFO)
  const treeCandidates = [
    [1, 1], [3, 1], [9, 2], [10, 3], [11, 5],
    [1, 10], [1, 14], [12, 11], [14, 14], [15, 16],
    [18, 13], [19, 15], [17, 18], [13, 19], [10, 19],
    [20, 11], [20, 18], [7, 19], [11, 17],
  ];
  for (const [tx, ty] of treeCandidates) {
    const t = grid[ty]?.[tx];
    if (t && t.terrain === TERRAIN.GRASS && t.object === OBJECT.NONE && rng() < 0.72) {
      setTile(tx, ty, null, rng() < 0.8 ? OBJECT.TREE : OBJECT.HAY_BALE);
    }
  }

  // 7. Spawn X-COM / Divisão S-94 Squad on/around Dropship LZ
  const squadSpawns = [
    { x: 2, y: 18 },
    { x: 3, y: 19 },
    { x: 4, y: 18 },
    { x: 3, y: 17 },
  ];

  const squadSource =
    Array.isArray(customSquad) && customSquad.length > 0
      ? customSquad.slice(0, 4)
      : INITIAL_SQUAD_TEMPLATES;

  const units = squadSource.map((tpl, idx) => {
    const pos = squadSpawns[idx % squadSpawns.length];
    const weaponId = WEAPONS[tpl.weaponId] ? tpl.weaponId : 'rifle';
    const weapon = WEAPONS[weaponId];
    return {
      ...tpl,
      portraitId: tpl.portraitId || tpl.id,
      weaponId,
      team: 'xcom',
      x: pos.x,
      y: pos.y,
      facing: 1, // Facing North-East toward farm/UFO
      hp: tpl.maxHp,
      tu: tpl.maxTu,
      accuracy: (tpl.accuracy || 66) + accuracyBonus,
      ammo: weapon.maxAmmo,
      grenades: tpl.grenades ?? 2,
      medikits: tpl.medikits ?? 0,
      flares: tpl.flares ?? 2,
      kneeling: false,
      alive: true,
      reservedTuMode: 'none', // 'none' | 'snap' | 'aimed'
      kills: 0,
    };
  });

  // 8. Spawn Sectoid Alien Garrison (4–8 Sectoids scaled by UFO / Mission type)
  const allAlienSpawns = [
    // Inside the UFO saucer (leader always included!)
    { x: 17, y: 5, isLeader: true, name: missionKind === 'final_bunker' ? 'Comandante do Monólito' : 'Sectoid Líder' },
    { x: 15, y: 5, isLeader: false, name: 'Sectoid Engenheiro' },
    // Guarding UFO perimeter
    { x: 14, y: 11, isLeader: false, name: 'Sectoid Soldado' },
    // Near the barn / orchard ambush
    { x: 5, y: 6, isLeader: false, name: 'Sectoid Batedor' },
    { x: 10, y: 9, isLeader: false, name: 'Sectoid Soldado' },
    { x: 18, y: 11, isLeader: false, name: 'Sectoid Patrulha' },
    // Heavy / Landed UFO reinforcements
    { x: 16, y: 4, isLeader: missionKind === 'final_bunker', name: missionKind === 'final_bunker' ? 'Guarda Psíquico' : 'Sectoid Veterano' },
    { x: 9, y: 5, isLeader: false, name: 'Sectoid Caçador' },
  ];

  const count = Math.max(3, Math.min(allAlienSpawns.length, alienCount));
  const alienSpawns = allAlienSpawns.slice(0, count);

  alienSpawns.forEach((sp, i) => {
    // Ensure spawn tile is passable
    setTile(sp.x, sp.y, null, OBJECT.NONE);
    const weaponId = sp.isLeader ? 'plasma_rifle' : 'plasma_pistol';
    const weapon = WEAPONS[weaponId];
    const baseHp = sp.isLeader ? 54 : 38;
    const bonusHp = missionKind === 'final_bunker' ? 10 : missionKind === 'landed_ufo' ? 5 : 0;
    const maxHp = baseHp + bonusHp;
    const startHp =
      missionKind === 'crash_site' && fromInterception && !sp.isLeader && i % 2 === 1
        ? Math.round(maxHp * 0.78)
        : maxHp;
    const maxTu = sp.isLeader ? 60 : 54;
    units.push({
      id: `alien_${i + 1}`,
      name: sp.name,
      rank: sp.isLeader ? 'LDR' : 'SCT',
      role: sp.isLeader ? 'Comandante OVNI' : 'Infantaria Alien',
      team: 'alien',
      isLeader: sp.isLeader,
      x: sp.x,
      y: sp.y,
      facing: 5, // Facing South-West toward LZ
      hp: startHp,
      maxHp,
      tu: maxTu,
      maxTu,
      accuracy: sp.isLeader ? 66 : 56,
      reactions: sp.isLeader ? 56 : 46,
      weaponId,
      ammo: weapon.maxAmmo,
      grenades: 0,
      medikits: 0,
      kneeling: false,
      alive: true,
      reservedTuMode: 'none',
      kills: 0,
      lastKnownTarget: null,
      patrolAnchor: { x: sp.x, y: sp.y },
    });
  });

  return {
    seed,
    grid,
    units,
    turn: 1,
    activeTeam: 'xcom',
    stats: {
      shotsFired: 0,
      shotsHit: 0,
      aliensKilled: 0,
      totalAliens: alienSpawns.length,
      soldiersLost: 0,
      reactionShots: 0,
      objectsDestroyed: 0,
    },
  };
}
