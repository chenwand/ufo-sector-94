import { MAP_SIZE, OBJECT_PROPS, VISION_RADIUS, WEAPONS, FLARE_SPEC } from './constants.js';

export function inBounds(x, y) {
  return x >= 0 && y >= 0 && x < MAP_SIZE && y < MAP_SIZE;
}

export function getDirection(fromX, fromY, toX, toY) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  if (dx === 0 && dy === 0) return 0;
  // 8 directions clockwise starting from North (0 = N, 1 = NE, 2 = E, ..., 7 = NW)
  const angle = Math.atan2(dy, dx); // -PI..PI, 0 = East
  const octant = Math.round(((angle + Math.PI * 2 + Math.PI / 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
  return octant;
}

// Fine-step raycast checking if LOS is clear from (x1,y1) to (x2,y2).
// Blocking tiles at the target tile itself are STILL visible (so you can see walls/trees/doors),
// only intermediate tiles block LOS.
export function hasLineOfSight(grid, x1, y1, x2, y2, maxDist = VISION_RADIUS.XCOM) {
  if (!inBounds(x1, y1) || !inBounds(x2, y2)) return false;
  const dist = Math.hypot(x2 - x1, y2 - y1);
  if (dist > maxDist) return false;
  if (dist < 0.01) return true;

  const steps = Math.ceil(dist * 4);
  let lastX = x1;
  let lastY = y1;

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const cx = Math.floor(x1 + 0.5 + (x2 - x1) * t);
    const cy = Math.floor(y1 + 0.5 + (y2 - y1) * t);
    if (cx === x2 && cy === y2) break;
    if (cx === lastX && cy === lastY) continue;
    lastX = cx;
    lastY = cy;

    if (!inBounds(cx, cy)) return false;
    const tile = grid[cy][cx];
    const props = OBJECT_PROPS[tile.object];
    if (props?.blocksLOS) {
      return false;
    }
  }
  return true;
}

// Recompute Fog of War visibility for all X-COM units
export function recomputeVisibility(grid, units) {
  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      grid[y][x].visible = false;
    }
  }

  const xcomUnits = units.filter((u) => u.team === 'xcom' && u.alive);

  for (const unit of xcomUnits) {
    const elevBonus = (grid[unit.y]?.[unit.x]?.elevation || 0) >= 1 ? 2 : 0;
    const radius = VISION_RADIUS.XCOM + elevBonus;
    const rCeil = Math.ceil(radius);
    const minY = Math.max(0, unit.y - rCeil);
    const maxY = Math.min(MAP_SIZE - 1, unit.y + rCeil);
    const minX = Math.max(0, unit.x - rCeil);
    const maxX = Math.min(MAP_SIZE - 1, unit.x + rCeil);

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (grid[y][x].visible) continue;
        if (hasLineOfSight(grid, unit.x, unit.y, x, y, radius)) {
          grid[y][x].visible = true;
          grid[y][x].explored = true;
        }
      }
    }
  }

  // Burning Electro-Flares reveal surrounding dark night tiles!
  for (let fy = 0; fy < MAP_SIZE; fy++) {
    for (let fx = 0; fx < MAP_SIZE; fx++) {
      if (grid[fy][fx].flare > 0) {
        const fr = FLARE_SPEC.lightRadius;
        const rCeil = Math.ceil(fr);
        for (let y = Math.max(0, fy - rCeil); y <= Math.min(MAP_SIZE - 1, fy + rCeil); y++) {
          for (let x = Math.max(0, fx - rCeil); x <= Math.min(MAP_SIZE - 1, fx + rCeil); x++) {
            if (grid[y][x].visible) continue;
            if (hasLineOfSight(grid, fx, fy, x, y, fr)) {
              grid[y][x].visible = true;
              grid[y][x].explored = true;
            }
          }
        }
      }
    }
  }
}

export function canUnitSeeUnit(grid, observer, target) {
  if (!observer.alive || !target.alive) return false;
  const elevBonus = (grid[observer.y]?.[observer.x]?.elevation || 0) >= 1 ? 2 : 0;
  const maxDist = (observer.team === 'xcom' ? VISION_RADIUS.XCOM : VISION_RADIUS.ALIEN) + elevBonus;
  return hasLineOfSight(grid, observer.x, observer.y, target.x, target.y, maxDist);
}

// Compute cover penalty (%) along line of fire from shooter to target
export function getCoverPenalty(grid, shooterX, shooterY, targetX, targetY) {
  const dist = Math.hypot(targetX - shooterX, targetY - shooterY);
  if (dist < 1.5) return 0;

  const steps = Math.ceil(dist * 3);
  let maxCover = 0;
  let seen = new Set();

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const cx = Math.floor(shooterX + 0.5 + (targetX - shooterX) * t);
    const cy = Math.floor(shooterY + 0.5 + (targetY - shooterY) * t);
    if ((cx === shooterX && cy === shooterY) || (cx === targetX && cy === targetY)) continue;
    const key = `${cx},${cy}`;
    if (seen.has(key)) continue;
    seen.add(key);

    if (!inBounds(cx, cy)) continue;
    const tile = grid[cy][cx];
    const props = OBJECT_PROPS[tile.object];
    if (props?.blocksLOS) {
      return 100; // Full wall block
    }
    if (props?.cover > 0) {
      // Cover adjacent to target gives full cover value; midway obstacles give half
      const distToTarget = Math.hypot(targetX - cx, targetY - cy);
      const effectiveCover = distToTarget <= 1.6 ? props.cover : Math.round(props.cover * 0.5);
      if (effectiveCover > maxCover) maxCover = effectiveCover;
    }
    if (tile.smoke > 0) {
      maxCover = Math.max(maxCover, tile.smoke >= 3 ? 35 : 20);
    }
  }

  return maxCover;
}

export function computeHitChance(grid, shooter, targetX, targetY, modeKey, targetUnit = null) {
  const weapon = WEAPONS[shooter.weaponId];
  const mode = weapon?.modes?.[modeKey];
  if (!mode) return { chance: 0, blocked: true, cover: 0, dist: 0 };

  const dist = Math.hypot(targetX - shooter.x, targetY - shooter.y);
  const cover = getCoverPenalty(grid, shooter.x, shooter.y, targetX, targetY);

  if (cover >= 100 && targetUnit) {
    return { chance: 0, blocked: true, cover: 100, dist: Math.round(dist * 10) / 10 };
  }

  // Classic X-COM formula inspired calculation
  let chance = shooter.accuracy * mode.accMult;

  // Kneeling bonus (+15%)
  if (shooter.kneeling) chance += 15;

  // High ground tactical advantage (+15% shooting down, -10% shooting up)
  const shooterElev = grid[shooter.y]?.[shooter.x]?.elevation || 0;
  const targetElev = grid[targetY]?.[targetX]?.elevation || 0;
  let elevationMod = 0;
  if (shooterElev > targetElev) elevationMod = 15;
  else if (shooterElev < targetElev) elevationMod = -10;
  chance += elevationMod;

  // Distance falloff (point-blank bonus, long-range penalty)
  if (dist <= 3) {
    chance += (3.5 - dist) * 5;
  } else {
    chance -= (dist - 3) * 3.2;
  }

  // Cover, species autopsy bonus & target stance penalties
  if (targetUnit) {
    chance -= cover;
    if (targetUnit.kneeling) chance -= 12;
    if (targetUnit.species === 'chryssalid' && shooter.chryssalidAccBonus) {
      chance += shooter.chryssalidAccBonus;
    }
  } else {
    // Shooting terrain/wall directly is slightly easier
    chance += 12;
  }

  const finalChance = Math.max(5, Math.min(95, Math.round(chance)));
  return {
    chance: finalChance,
    blocked: false,
    cover,
    elevationMod,
    dist: Math.round(dist * 10) / 10,
  };
}

// Inspect directional cover around a walkable tile (for tactical cover shield preview before moving!)
export function getTileCoverInfo(grid, x, y) {
  if (!inBounds(x, y)) return { bestCover: 0, dirs: [] };
  const tile = grid[y][x];
  if (OBJECT_PROPS[tile.object]?.blocksMove) return { bestCover: 0, dirs: [] };

  const checks = [
    { dx: 0, dy: -1, side: 'N' },
    { dx: 1, dy: 0, side: 'E' },
    { dx: 0, dy: 1, side: 'S' },
    { dx: -1, dy: 0, side: 'W' },
  ];

  const dirs = [];
  let bestCover = 0;

  for (const c of checks) {
    const nx = x + c.dx;
    const ny = y + c.dy;
    if (!inBounds(nx, ny)) continue;
    const nTile = grid[ny][nx];
    if (!nTile.explored) continue;
    const props = OBJECT_PROPS[nTile.object];
    if (props && props.cover >= 20) {
      const full = Boolean(props.blocksLOS || props.cover >= 100);
      dirs.push({
        dx: c.dx,
        dy: c.dy,
        side: c.side,
        cover: full ? 100 : props.cover,
        full,
        label: props.label || 'Cobertura',
      });
      if ((full ? 100 : props.cover) > bestCover) {
        bestCover = full ? 100 : props.cover;
      }
    }
  }

  return { bestCover, dirs };
}

// Ballistic arc & roof check for grenades and flares:
// - Throwing across a sealed roof (outside -> inside, inside -> outside, or inside -> inside)
//   requires a clear low-angle line of sight (e.g. through an open UFO door or hull breach).
// - Throwing over a sealed UFO structure from outside to the far side is also blocked by the dome.
export function canThrowTo(grid, fromX, fromY, toX, toY, maxRange) {
  if (!inBounds(fromX, fromY) || !inBounds(toX, toY)) {
    return { ok: false, reason: 'OUT_OF_BOUNDS', label: 'FORA DO MAPA' };
  }
  const startTile = grid[fromY][fromX];
  const endTile = grid[toY][toX];
  const effectiveMaxRange =
    (startTile.elevation || 0) > (endTile.elevation || 0) ? maxRange + 2 : maxRange;
  const dist = Math.hypot(toX - fromX, toY - fromY);
  if (dist > effectiveMaxRange) {
    return { ok: false, reason: 'OUT_OF_RANGE', label: 'FORA DE ALCANCE' };
  }
  if (dist < 0.01) {
    return { ok: true };
  }

  const involvesRoof = Boolean(startTile.roof || endTile.roof);

  if (involvesRoof) {
    const clearLowArc = hasLineOfSight(grid, fromX, fromY, toX, toY, effectiveMaxRange + 0.5);
    if (!clearLowArc) {
      return {
        ok: false,
        reason: 'BLOCKED_BY_ROOF',
        label: endTile.roof && !startTile.roof ? 'TETO DO OVNI BLOQUEIA' : 'TETO BLOQUEIA ARREMESSO',
      };
    }
    return { ok: true };
  }

  // Both start and target are outdoors: prevent lobbing over a tall sealed UFO hull/dome
  const steps = Math.ceil(dist * 3);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const cx = Math.floor(fromX + 0.5 + (toX - fromX) * t);
    const cy = Math.floor(fromY + 0.5 + (toY - fromY) * t);
    if ((cx === fromX && cy === fromY) || (cx === toX && cy === toY)) continue;
    if (!inBounds(cx, cy)) continue;
    if (grid[cy][cx].roof) {
      return {
        ok: false,
        reason: 'BLOCKED_BY_ROOF',
        label: 'CASCO/TETO BLOQUEIA',
      };
    }
  }

  return { ok: true };
}
