import {
  MAP_SIZE,
  TERRAIN,
  OBJECT,
  OBJECT_PROPS,
  WEAPONS,
  GRENADE_SPEC,
  STUN_SPEC,
  getShotTuCost,
} from './constants.js';
import { inBounds, computeHitChance, canUnitSeeUnit, getDirection } from './visibility.js';

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function dropUnitLoot(tile, unit) {
  if (!tile.loot) tile.loot = [];
  const dropWeaponId =
    unit.weaponId && unit.weaponId !== 'bio_acid' && WEAPONS[unit.weaponId] ? unit.weaponId : null;
  const dropGrenades = unit.team === 'xcom' ? unit.grenades || 0 : 0;
  const dropMedikits = unit.team === 'xcom' ? unit.medikits || 0 : 0;
  if (dropWeaponId || dropGrenades > 0 || dropMedikits > 0) {
    tile.loot.push({
      weaponId: dropWeaponId,
      weaponName: dropWeaponId ? WEAPONS[dropWeaponId].name : null,
      grenades: dropGrenades,
      medikits: dropMedikits,
      fromTeam: unit.team,
    });
  }
}

// Classic 1994 Stun Rod attack: deals non-lethal stun; if stun >= remaining HP, alien is captured ALIVE!
export function applyStunAttack(grid, attacker, target, stats) {
  if (!target.alive) return { captured: false, stunDmg: 0 };
  attacker.facing = getDirection(attacker.x, attacker.y, target.x, target.y);
  const stunDmg = randInt(STUN_SPEC.minStun, STUN_SPEC.maxStun);
  target.stun = (target.stun || 0) + stunDmg;

  if (target.stun >= target.hp) {
    target.alive = false;
    target.captured = true;
    target.tu = 0;
    const tile = grid[target.y][target.x];
    tile.corpses.push({
      team: target.team,
      name: `${target.name} (CAPTURADO)`,
      suitColor: '#38bdf8',
      isLeader: target.isLeader || false,
      captured: true,
    });
    dropUnitLoot(tile, target);
    if (attacker) attacker.kills = (attacker.kills || 0) + 1;
    if (stats && target.team === 'alien') {
      stats.aliensCaptured = (stats.aliensCaptured || 0) + 1;
    }
    return { captured: true, stunDmg, totalStun: target.stun };
  }

  return { captured: false, stunDmg, totalStun: target.stun };
}

// Collect field loot (fallen ally gear or alien Plasma weapons!)
export function collectTileLoot(grid, unit, tx, ty) {
  const tile = grid[ty]?.[tx];
  if (!tile || !tile.loot || tile.loot.length === 0) return null;
  const picked = [];
  const WEAPON_TIER = {
    rifle: 1,
    cannon: 2,
    plasma_pistol: 3,
    laser: 4,
    plasma_rifle: 5,
    heavy_plasma: 6,
  };

  for (const item of tile.loot) {
    if (item.grenades > 0) {
      unit.grenades = (unit.grenades || 0) + item.grenades;
      picked.push(`+${item.grenades} Granada(s)`);
    }
    if (item.medikits > 0) {
      unit.medikits = (unit.medikits || 0) + item.medikits;
      picked.push(`+${item.medikits} Medikit`);
    }
    if (item.weaponId && WEAPONS[item.weaponId]) {
      const curTier = WEAPON_TIER[unit.weaponId] || 1;
      const newTier = WEAPON_TIER[item.weaponId] || 1;
      if (newTier > curTier || item.fromTeam === 'alien') {
        unit.weaponId = item.weaponId;
        unit.ammo = WEAPONS[item.weaponId].maxAmmo;
        picked.push(WEAPONS[item.weaponId].name);
      }
    }
  }
  tile.loot = [];
  return picked.length > 0 ? picked : ['Equipamento recolhido'];
}

export function damageObject(grid, x, y, damage, stats) {
  if (!inBounds(x, y)) return { destroyed: false, explosive: false };
  const tile = grid[y][x];
  const props = OBJECT_PROPS[tile.object];
  if (!props || !props.destructible) return { destroyed: false, explosive: false };

  tile.objectHp -= damage;
  if (tile.objectHp <= 0) {
    const label = props.label || 'Estrutura';
    const wasExplosive = Boolean(props.explosive);
    const wasFlammable = Boolean(props.flammable);
    tile.object = OBJECT.RUBBLE;
    tile.objectHp = 0;
    tile.terrain = TERRAIN.SCORCH;
    tile.smoke = Math.min(4, tile.smoke + 3);
    if (wasFlammable) {
      tile.fire = Math.min(4, Math.max(tile.fire, 3));
    }
    if (stats) stats.objectsDestroyed++;
    return { destroyed: true, explosive: wasExplosive, flammable: wasFlammable, label };
  }
  if (props.flammable && damage >= 24 && Math.random() < 0.45) {
    tile.fire = Math.min(4, Math.max(tile.fire, 2));
    tile.smoke = Math.min(4, tile.smoke + 1);
  }
  return { destroyed: false, explosive: false, flammable: Boolean(props.flammable), label: props.label };
}

export function applyUnitDamage(grid, unit, damage, attacker, stats) {
  if (!unit.alive) return { killed: false, actualDamage: 0 };
  unit.hp = Math.max(0, unit.hp - damage);
  if (unit.hp <= 0) {
    unit.alive = false;
    unit.tu = 0;
    const tile = grid[unit.y][unit.x];
    tile.corpses.push({
      team: unit.team,
      name: unit.name,
      suitColor: unit.suitColor || '#7d8a7e',
      isLeader: unit.isLeader || false,
    });
    if (unit.team !== 'civilian') dropUnitLoot(tile, unit);
    if (attacker) attacker.kills = (attacker.kills || 0) + 1;
    if (stats) {
      if (unit.team === 'alien') stats.aliensKilled++;
      else if (unit.team === 'civilian') stats.civiliansLost = (stats.civiliansLost || 0) + 1;
      else stats.soldiersLost++;
    }
    return { killed: true, actualDamage: damage };
  }
  return { killed: false, actualDamage: damage };
}

// Resolve a single ballistic projectile (hit or stray miss!)
export function resolveSingleShot(grid, units, shooter, targetX, targetY, modeKey, stats) {
  const weapon = WEAPONS[shooter.weaponId];
  const mode = weapon.modes[modeKey];
  const targetUnit = units.find((u) => u.alive && u.x === targetX && u.y === targetY);

  shooter.facing = getDirection(shooter.x, shooter.y, targetX, targetY);

  const { chance, blocked } = computeHitChance(grid, shooter, targetX, targetY, modeKey, targetUnit);
  const roll = Math.random() * 100;
  const rawDmg = randInt(mode.minDmg, mode.maxDmg);

  if (stats && shooter.team === 'xcom') stats.shotsFired++;

  // Determine exact trajectory: if hit, goes straight to target; if miss, deviates!
  let endX = targetX;
  let endY = targetY;
  let isDirectHit = !blocked && roll <= chance;

  if (!isDirectHit) {
    // Classic X-COM stray bullet angle deviation
    const dx = targetX - shooter.x;
    const dy = targetY - shooter.y;
    const dist = Math.max(1.5, Math.hypot(dx, dy));
    const baseAngle = Math.atan2(dy, dx);
    const spread = (Math.random() < 0.5 ? -1 : 1) * (0.12 + Math.random() * 0.24);
    const travelDist = Math.min(13, dist + 2.5);
    endX = Math.max(0, Math.min(MAP_SIZE - 1, Math.round(shooter.x + Math.cos(baseAngle + spread) * travelDist)));
    endY = Math.max(0, Math.min(MAP_SIZE - 1, Math.round(shooter.y + Math.sin(baseAngle + spread) * travelDist)));
  }

  // Trace ray from shooter to (endX, endY) to see what the projectile actually hits first
  const totalDist = Math.max(0.5, Math.hypot(endX - shooter.x, endY - shooter.y));
  const steps = Math.ceil(totalDist * 4);
  let lastX = shooter.x;
  let lastY = shooter.y;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const cx = Math.floor(shooter.x + 0.5 + (endX - shooter.x) * t);
    const cy = Math.floor(shooter.y + 0.5 + (endY - shooter.y) * t);
    if (!inBounds(cx, cy)) break;
    if (cx === lastX && cy === lastY && i < steps) continue;
    lastX = cx;
    lastY = cy;

    // 1. Check if we hit a unit along the path
    const hitUnit = units.find((u) => u.alive && u.id !== shooter.id && u.x === cx && u.y === cy);
    if (hitUnit) {
      if (isDirectHit && cx === targetX && cy === targetY) {
        if (stats && shooter.team === 'xcom') stats.shotsHit++;
        const res = applyUnitDamage(grid, hitUnit, rawDmg, shooter, stats);
        return {
          from: { x: shooter.x, y: shooter.y },
          to: { x: cx, y: cy },
          weapon,
          hitType: 'unit',
          hitUnit,
          damage: rawDmg,
          killed: res.killed,
          missed: false,
        };
      } else if (!isDirectHit && Math.random() < 0.45) {
        // Stray shot accidentally hit someone!
        const strayDmg = Math.round(rawDmg * 0.85);
        const res = applyUnitDamage(grid, hitUnit, strayDmg, shooter, stats);
        return {
          from: { x: shooter.x, y: shooter.y },
          to: { x: cx, y: cy },
          weapon,
          hitType: 'unit',
          hitUnit,
          damage: strayDmg,
          killed: res.killed,
          missed: false,
          strayHit: true,
        };
      }
    }

    // 2. Check if we hit a solid wall / obstacle along the path
    const tile = grid[cy][cx];
    const props = OBJECT_PROPS[tile.object];
    if (props?.blocksLOS || (cx === targetX && cy === targetY && !targetUnit && props?.destructible)) {
      const objDmg = rawDmg + (weapon.wallBonusDmg || 0);
      const objRes = damageObject(grid, cx, cy, objDmg, stats);
      return {
        from: { x: shooter.x, y: shooter.y },
        to: { x: cx, y: cy },
        weapon,
        hitType: 'object',
        damage: objDmg,
        destroyedObject: objRes.destroyed ? objRes.label : null,
        chainExplosion: objRes.explosive ? { x: cx, y: cy } : null,
        missed: Boolean(targetUnit),
      };
    }

    // Low cover can intercept missed shots!
    if (!isDirectHit && props?.cover >= 20 && props?.destructible && Math.random() < 0.55) {
      const objDmg = rawDmg + (weapon.wallBonusDmg || 0);
      const objRes = damageObject(grid, cx, cy, objDmg, stats);
      return {
        from: { x: shooter.x, y: shooter.y },
        to: { x: cx, y: cy },
        weapon,
        hitType: 'object',
        damage: objDmg,
        destroyedObject: objRes.destroyed ? objRes.label : null,
        chainExplosion: objRes.explosive ? { x: cx, y: cy } : null,
        missed: true,
      };
    }
  }

  // Shot landed on ground / missed into the night
  return {
    from: { x: shooter.x, y: shooter.y },
    to: { x: endX, y: endY },
    weapon,
    hitType: 'ground',
    damage: 0,
    missed: true,
  };
}

// Resolve tactical Smoke Grenade: deploys thick obscuring smoke cloud (+35% cover!)
export function resolveSmokeGrenade(grid, centerX, centerY, radius = 2.5) {
  const rCeil = Math.ceil(radius);
  let tilesSmoked = 0;
  for (let y = centerY - rCeil; y <= centerY + rCeil; y++) {
    for (let x = centerX - rCeil; x <= centerX + rCeil; x++) {
      if (!inBounds(x, y)) continue;
      const d = Math.hypot(x - centerX, y - centerY);
      if (d > radius) continue;
      grid[y][x].smoke = Math.min(4, Math.max(grid[y][x].smoke || 0, d <= 1.4 ? 4 : 3));
      tilesSmoked++;
    }
  }
  return { center: { x: centerX, y: centerY }, radius, tilesSmoked };
}

// Resolve grenade or UFO core chain explosion
export function resolveExplosion(grid, units, centerX, centerY, attacker, stats, radius = GRENADE_SPEC.radius, minDmg = GRENADE_SPEC.minDmg, maxDmg = GRENADE_SPEC.maxDmg) {
  const affectedUnits = [];
  const destroyedObjects = [];
  const chainExplosions = [];
  const rCeil = Math.ceil(radius);

  for (let y = centerY - rCeil; y <= centerY + rCeil; y++) {
    for (let x = centerX - rCeil; x <= centerX + rCeil; x++) {
      if (!inBounds(x, y)) continue;
      const dist = Math.hypot(x - centerX, y - centerY);
      if (dist > radius) continue;

      const falloff = Math.max(0.35, 1 - dist / (radius + 0.8));
      const dmg = Math.round(randInt(minDmg, maxDmg) * falloff);
      const tile = grid[y][x];

      // Scorch, thick smoke & lingering fire!
      if (dist <= 1.45) tile.terrain = TERRAIN.SCORCH;
      // Heavy explosions (e.g. UFO reactor detonation) can blow open the roof!
      if (maxDmg >= 80 && dist <= 1.25 && tile.roof) {
        tile.roof = false;
      }
      tile.smoke = Math.min(4, tile.smoke + (dist <= 1.25 ? 4 : 2));
      const objProps = OBJECT_PROPS[tile.object];
      if (dist <= 1.25 || (objProps?.flammable && dist <= radius) || (dist <= 1.85 && Math.random() < 0.55)) {
        tile.fire = Math.min(4, Math.max(tile.fire, dist <= 1.0 ? 4 : 2));
      }

      // Damage cover/walls
      const objRes = damageObject(grid, x, y, Math.round(dmg * 1.15), stats);
      if (objRes.destroyed) {
        destroyedObjects.push({ x, y, label: objRes.label });
        if (objRes.explosive && !(x === centerX && y === centerY)) {
          chainExplosions.push({ x, y });
        }
      }

      // Damage units
      const unit = units.find((u) => u.alive && u.x === x && u.y === y);
      if (unit) {
        const res = applyUnitDamage(grid, unit, dmg, attacker, stats);
        affectedUnits.push({ unit, damage: dmg, killed: res.killed });
      }
    }
  }

  return {
    center: { x: centerX, y: centerY },
    radius,
    affectedUnits,
    destroyedObjects,
    chainExplosions,
  };
}

// Classic X-COM Reaction Fire check when a unit moves or performs an action
export function findReactionShooter(grid, units, mover) {
  if (!mover.alive) return null;

  const enemies = units.filter((u) => u.alive && u.team !== mover.team);
  let bestReactor = null;
  let bestScore = 0;

  for (const obs of enemies) {
    const weapon = WEAPONS[obs.weaponId];
    if (!weapon?.modes?.snap) continue;
    const snapTu = getShotTuCost(obs, 'snap');
    if (obs.tu < snapTu) continue;
    if (!weapon.infiniteAmmo && obs.ammo <= 0) continue;
    if (!canUnitSeeUnit(grid, obs, mover)) continue;

    // Classic X-COM Reactions * remaining TU ratio
    const obsScore = obs.reactions * obs.tu;
    const moverScore = mover.reactions * Math.max(mover.tu, 12) * (0.72 + Math.random() * 0.45);

    if (obsScore > moverScore && obsScore > bestScore) {
      bestScore = obsScore;
      bestReactor = obs;
    }
  }

  return bestReactor;
}

// Advance fire burn damage, fire spread to flammable tiles, smoke plumes, and flare duration each round
export function processEnvironmentTick(grid, units, stats) {
  const burnEvents = [];
  const spreadCoords = [];

  for (let y = 0; y < MAP_SIZE; y++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const tile = grid[y][x];

      if (tile.flare > 0) {
        tile.flare = Math.max(0, tile.flare - 1);
      }

      if (tile.fire > 0) {
        // Burning tile damages any unit standing in it
        const unit = units.find((u) => u.alive && u.x === x && u.y === y);
        if (unit) {
          const dmg = randInt(8, 15);
          const res = applyUnitDamage(grid, unit, dmg, null, stats);
          burnEvents.push({ unit, damage: dmg, killed: res.killed });
        }

        // Fire damages flammable structure on same tile
        const props = OBJECT_PROPS[tile.object];
        if (props?.flammable) {
          damageObject(grid, x, y, 14, stats);
        }

        // Emit fresh dark smoke plume while burning
        tile.smoke = Math.min(4, Math.max(tile.smoke, tile.fire));

        // Chance to spread to adjacent flammable cover (hay, barn wood, fences, trees)
        if (tile.fire >= 2) {
          const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
          for (const [dx, dy] of dirs) {
            const nx = x + dx;
            const ny = y + dy;
            if (!inBounds(nx, ny)) continue;
            const nt = grid[ny][nx];
            if (nt.fire === 0 && OBJECT_PROPS[nt.object]?.flammable && Math.random() < 0.22) {
              spreadCoords.push([nx, ny]);
            }
          }
        }

        // Gradually die down (leaving smoldering scorch & smoke)
        if (Math.random() < 0.48) {
          tile.fire = Math.max(0, tile.fire - 1);
          if (tile.fire === 0) tile.terrain = TERRAIN.SCORCH;
        }
      } else if (tile.smoke > 0) {
        tile.smoke = Math.max(0, tile.smoke - 1);
      }
    }
  }

  for (const [sx, sy] of spreadCoords) {
    grid[sy][sx].fire = 2;
    grid[sy][sx].smoke = Math.max(grid[sy][sx].smoke, 2);
  }

  return burnEvents;
}

