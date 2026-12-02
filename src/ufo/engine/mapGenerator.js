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
    biome: rawBiome = null,
    alienCount = 6,
    accuracyBonus = 0,
    fromInterception = false,
  } = options;
  const biome = rawBiome || (missionKind === 'final_bunker' ? 'bunker_1962' : 'farm_night');
  const rng = mulberry32(seed);
  const grid = [];

  const baseTerrain = biome === 'bunker_1962' ? TERRAIN.CONCRETE : TERRAIN.GRASS;
  for (let y = 0; y < MAP_SIZE; y++) {
    const row = [];
    for (let x = 0; x < MAP_SIZE; x++) {
      row.push(createTile(baseTerrain, OBJECT.NONE, Math.floor(rng() * 4)));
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

  // 1. Roads / Corridors by biome
  if (biome === 'blackout_town') {
    // Wide 1994 dark asphalt crossroads + concrete sidewalks
    for (let x = 0; x < MAP_SIZE; x++) {
      setTile(x, 10, TERRAIN.CONCRETE, null);
      setTile(x, 11, TERRAIN.ASPHALT, null);
      setTile(x, 12, TERRAIN.ASPHALT, null);
      setTile(x, 13, TERRAIN.ASPHALT, null);
      setTile(x, 14, TERRAIN.CONCRETE, null);
    }
    for (let y = 0; y < MAP_SIZE; y++) {
      setTile(9, y, TERRAIN.ASPHALT, null);
      setTile(10, y, TERRAIN.ASPHALT, null);
    }
  } else if (biome === 'bunker_1962') {
    // Cold War subterranean access corridor in dark asphalt/concrete
    for (let x = 1; x < MAP_SIZE - 1; x++) {
      setTile(x, 12, TERRAIN.ASPHALT, null);
      setTile(x, 13, TERRAIN.ASPHALT, null);
    }
  } else {
    // Dirt farm road cutting from South-West to East
    for (let x = 1; x < MAP_SIZE - 1; x++) {
      const roadY = 12 + Math.round(Math.sin(x * 0.35) * 1.1);
      setTile(x, roadY, TERRAIN.DIRT, null);
      setTile(x, roadY + 1, TERRAIN.DIRT, null);
    }
  }

  // 2. Dropship Falcão-1 LZ (Bottom-Left: x: 1..5, y: 16..20)
  for (let y = 16; y <= 20; y++) {
    for (let x = 1; x <= 5; x++) {
      const isPad = x >= 2 && x <= 4 && y >= 17 && y <= 19;
      setTile(
        x,
        y,
        isPad ? TERRAIN.SKYRANGER : biome === 'farm_night' ? TERRAIN.DIRT : TERRAIN.CONCRETE,
        OBJECT.NONE
      );
    }
  }
  // Supply crate near LZ edge
  setTile(5, 19, null, OBJECT.CRATE);

  // 3. Top-Left Building (Barn in farm, Store/Post in blackout_town, Guard Bunker in bunker_1962)
  const bldgFloor = biome === 'farm_night' ? TERRAIN.WOOD_FLOOR : TERRAIN.CONCRETE;
  const bldgWall = biome === 'bunker_1962' ? OBJECT.WALL_STONE : OBJECT.WALL_BARN;
  for (let y = 3; y <= 8; y++) {
    for (let x = 2; x <= 7; x++) {
      const isEdge = x === 2 || x === 7 || y === 3 || y === 8;
      const isDoor = (x === 5 && y === 8) || (x === 7 && y === 5);
      if (isEdge && !isDoor) {
        setTile(x, y, bldgFloor, bldgWall);
      } else {
        setTile(x, y, bldgFloor, OBJECT.NONE);
      }
    }
  }
  if (biome === 'farm_night') {
    setTile(3, 4, TERRAIN.WOOD_FLOOR, OBJECT.HAY_BALE);
    setTile(4, 4, TERRAIN.WOOD_FLOOR, OBJECT.HAY_BALE);
    setTile(8, 7, TERRAIN.GRASS, OBJECT.HAY_BALE);
    setTile(8, 8, TERRAIN.GRASS, OBJECT.HAY_BALE);
  } else {
    setTile(3, 4, TERRAIN.CONCRETE, OBJECT.CRATE);
    setTile(4, 4, TERRAIN.CONCRETE, OBJECT.CRATE);
    setTile(8, 7, null, OBJECT.CRATE);
  }

  // 4. Tactical Cover & Biome Hero Props across center
  if (biome === 'blackout_town') {
    // Urban curbs, parked 1994 vehicles, crates & street lamps
    setTile(7, 12, TERRAIN.ASPHALT, OBJECT.CAR);
    setTile(13, 13, TERRAIN.ASPHALT, OBJECT.CAR);
    setTile(10, 7, TERRAIN.ASPHALT, OBJECT.CAR);
    setTile(8, 10, TERRAIN.CONCRETE, OBJECT.LAMP_POST);
    setTile(12, 10, TERRAIN.CONCRETE, OBJECT.LAMP_POST);
    setTile(6, 14, TERRAIN.CONCRETE, OBJECT.LAMP_POST);
    setTile(14, 14, TERRAIN.CONCRETE, OBJECT.LAMP_POST);
    setTile(8, 16, TERRAIN.CONCRETE, OBJECT.CRATE);
    setTile(11, 15, TERRAIN.CONCRETE, OBJECT.WALL_STONE);
    setTile(12, 15, TERRAIN.CONCRETE, OBJECT.WALL_STONE);
    setTile(12, 8, TERRAIN.CONCRETE, OBJECT.CRATE);
  } else if (biome === 'bunker_1962') {
    // Military concrete barricades, supply crates & floodlights
    for (let x = 3; x <= 8; x++) {
      if (x !== 5 && x !== 6) setTile(x, 11, TERRAIN.CONCRETE, OBJECT.WALL_STONE);
    }
    for (let y = 14; y <= 18; y++) {
      if (y !== 16) setTile(8, y, TERRAIN.CONCRETE, OBJECT.WALL_STONE);
    }
    setTile(9, 15, TERRAIN.CONCRETE, OBJECT.CRATE);
    setTile(10, 15, TERRAIN.CONCRETE, OBJECT.CRATE);
    setTile(12, 15, TERRAIN.CONCRETE, OBJECT.WALL_STONE);
    setTile(10, 8, TERRAIN.CONCRETE, OBJECT.WALL_STONE);
    setTile(11, 8, TERRAIN.CONCRETE, OBJECT.CRATE);
    setTile(8, 9, TERRAIN.CONCRETE, OBJECT.LAMP_POST);
    setTile(12, 11, TERRAIN.CONCRETE, OBJECT.LAMP_POST);
    setTile(6, 15, TERRAIN.CONCRETE, OBJECT.LAMP_POST);
    setTile(11, 5, TERRAIN.CONCRETE, OBJECT.LAMP_POST);
  } else {
    // Classic farm stone walls, wooden fences, tractor & yard lamps
    for (let x = 2; x <= 9; x++) {
      if (x !== 5 && x !== 6) setTile(x, 11, null, OBJECT.FENCE);
    }
    for (let y = 14; y <= 18; y++) {
      if (y !== 16) setTile(8, y, null, OBJECT.WALL_STONE);
    }
    for (let x = 9; x <= 13; x++) {
      if (x !== 11) setTile(x, 15, null, OBJECT.WALL_STONE);
    }
    setTile(10, 8, null, OBJECT.WALL_STONE);
    setTile(11, 8, null, OBJECT.WALL_STONE);
    setTile(11, 9, null, OBJECT.HAY_BALE);
    // Hero farm props: red tractor + barn yard lamp & road lamp
    setTile(9, 13, TERRAIN.DIRT, OBJECT.TRACTOR);
    setTile(8, 9, TERRAIN.GRASS, OBJECT.LAMP_POST);
    setTile(6, 15, TERRAIN.DIRT, OBJECT.LAMP_POST);
  }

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
  // Centerpiece inside saucer / inner chamber: Glowing Power Core or the 1962 Emerald Monolith!
  setTile(16, 6, TERRAIN.UFO_FLOOR, biome === 'bunker_1962' ? OBJECT.MONOLITH : OBJECT.UFO_CORE);
  // Glowing alien consoles inside the saucer for interior cover & HD-2D detail
  setTile(15, 7, TERRAIN.UFO_FLOOR, OBJECT.UFO_CONSOLE);
  setTile(17, 7, TERRAIN.UFO_FLOOR, OBJECT.UFO_CONSOLE);
  if (biome === 'bunker_1962') {
    setTile(15, 4, TERRAIN.UFO_FLOOR, OBJECT.UFO_CONSOLE);
    setTile(17, 4, TERRAIN.UFO_FLOOR, OBJECT.UFO_CONSOLE);
  }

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

  // 6. Scatter biome-appropriate props in open areas (avoiding LZ, building, roads, UFO)
  const scatterCandidates = [
    [1, 1], [3, 1], [9, 2], [10, 3], [11, 5],
    [1, 10], [1, 14], [12, 11], [14, 14], [15, 16],
    [18, 13], [19, 15], [17, 18], [13, 19], [10, 19],
    [20, 11], [20, 18], [7, 19], [11, 17],
  ];
  for (const [tx, ty] of scatterCandidates) {
    const t = grid[ty]?.[tx];
    if (!t || t.object !== OBJECT.NONE) continue;
    if (biome === 'bunker_1962') {
      if (t.terrain === TERRAIN.CONCRETE && rng() < 0.42) {
        setTile(tx, ty, null, rng() < 0.65 ? OBJECT.CRATE : OBJECT.WALL_STONE);
      }
    } else if (biome === 'blackout_town') {
      if (t.terrain === TERRAIN.GRASS && rng() < 0.58) {
        setTile(tx, ty, null, rng() < 0.72 ? OBJECT.TREE : OBJECT.CRATE);
      }
    } else if (t.terrain === TERRAIN.GRASS && rng() < 0.72) {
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
    biome,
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
