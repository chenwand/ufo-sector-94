// UFO: SECTOR 94 — Real-Time (No-Pause) Tactical Simulation Engine (Pure ES Module)
// Reuses the exact same 28x28 maps, weapons, cover, LOS, elevation, morale, and win/loss rules!
import {
  MAP_SIZE,
  OBJECT,
  OBJECT_PROPS,
  TERRAIN,
  WEAPONS,
  getShotTuCost,
} from './constants.js';
import {
  inBounds,
  getDirection,
  canUnitSeeUnit,
  recomputeVisibility,
  getTileCoverInfo,
  hasLineOfSight,
} from './visibility.js';
import { findPath, isTileWalkable } from './pathfinding.js';
import { resolveSingleShot, processEnvironmentTick } from './combat.js';
import { applySquadMoraleEvent, applyAlienMoraleEvent, isOnDropshipRamp } from './morale.js';

const MOVE_SPEED_BASE = 3.2; // tiles/sec for average soldier (scales gently with maxTu)
const ENV_TICK_INTERVAL = 6.0; // seconds between fire/smoke/flare ticks (1 turn equivalent)
const VIS_TICK_INTERVAL = 0.16; // seconds between Fog of War updates when units move
const AI_THINK_INTERVAL = 0.75; // seconds between pathfinding/tactical re-evaluations

export function getWeaponCooldownSec(unit, modeKey = 'snap') {
  const tuCost = getShotTuCost(unit, modeKey);
  if (tuCost >= 900) return 1.1;
  // Convert TU cost into snappy real-time cadence (e.g. 16 TU -> 0.67s, 25 TU -> 1.05s)
  return Math.max(0.42, Math.min(1.65, tuCost * 0.042));
}

export function getUnitSpeed(unit) {
  const tuScale = Math.max(0.82, Math.min(1.22, (unit.maxTu || 60) / 60));
  const crouchMult = unit.kneeling ? 0.62 : 1.0;
  const speciesMult =
    unit.species === 'chryssalid'
      ? 1.28
      : unit.species === 'floater'
      ? 1.12
      : unit.team === 'civilian'
      ? 0.92
      : 1.0;
  return MOVE_SPEED_BASE * tuScale * crouchMult * speciesMult;
}

export function createRealtimeState(gameState, leaderId) {
  const rtUnits = new Map();
  for (const u of gameState.units) {
    rtUnits.set(u.id, {
      rx: u.x,
      ry: u.y,
      cooldown: 0,
      reloadTimer: 0,
      aiTimer: Math.random() * 0.45,
      path: [],
      moving: false,
      lastHurtTime: -10,
      alertPos: null,
      patrolTimer: 1.5 + Math.random() * 2.5,
    });
  }
  return {
    leaderId,
    stance: 'engage', // 'regroup' (Q) | 'engage' (E)
    elapsed: 0,
    envTimer: 0,
    visTimer: 0,
    visDirty: true,
    rtUnits,
    lastNoisePos: null,
    lastNoiseTime: -10,
  };
}

function ensureRtUnit(rt, u) {
  let info = rt.rtUnits.get(u.id);
  if (!info) {
    info = {
      rx: u.x,
      ry: u.y,
      cooldown: 0,
      reloadTimer: 0,
      aiTimer: 0.2,
      path: [],
      moving: false,
      lastHurtTime: -10,
      alertPos: null,
      patrolTimer: 2,
    };
    rt.rtUnits.set(u.id, info);
  }
  return info;
}

function isGridStepPassable(grid, units, unit, nx, ny) {
  if (!inBounds(nx, ny)) return false;
  const cur = grid[unit.y][unit.x];
  const next = grid[ny][nx];
  if (next.terrain === TERRAIN.WATER) return false;
  // Auto-open closed UFO doors when walking into them in Real-Time!
  if (next.object === OBJECT.UFO_DOOR_CLOSED) {
    next.object = OBJECT.UFO_DOOR_OPEN;
  }
  if (!isTileWalkable(grid, units, nx, ny, unit.id)) return false;
  if (unit.species !== 'floater' && (cur.elevation || 0) !== (next.elevation || 0)) {
    if (!cur.isRamp && !next.isRamp) return false;
  }
  return true;
}

function advanceUnitAlongRtPath(grid, units, unit, info, dt, events) {
  if (!info.path || info.path.length === 0) {
    info.moving = false;
    return false;
  }
  const target = info.path[0];
  // Auto-open closed UFO doors along path
  const nextTile = grid[target.y]?.[target.x];
  if (nextTile?.object === OBJECT.UFO_DOOR_CLOSED) {
    nextTile.object = OBJECT.UFO_DOOR_OPEN;
    events.doorOpened = true;
  }
  // If another unit stepped onto the next tile, abort and replan next tick
  const blockedByUnit = units.some(
    (other) => other.alive && other.id !== unit.id && other.x === target.x && other.y === target.y
  );
  if (blockedByUnit || (nextTile && OBJECT_PROPS[nextTile.object]?.blocksMove)) {
    info.path = [];
    info.moving = false;
    return false;
  }

  const dx = target.x - info.rx;
  const dy = target.y - info.ry;
  const dist = Math.hypot(dx, dy);
  const step = getUnitSpeed(unit) * dt;
  unit.facing = getDirection(info.rx, info.ry, target.x, target.y);
  info.moving = true;

  if (dist <= step) {
    info.rx = target.x;
    info.ry = target.y;
    const tileChanged = unit.x !== target.x || unit.y !== target.y;
    unit.x = target.x;
    unit.y = target.y;
    info.path.shift();
    if (info.path.length === 0) info.moving = false;
    return tileChanged;
  } else {
    info.rx += (dx / dist) * step;
    info.ry += (dy / dist) * step;
    const gx = Math.round(info.rx);
    const gy = Math.round(info.ry);
    if (inBounds(gx, gy) && (gx !== unit.x || gy !== unit.y)) {
      const occ = units.some((o) => o.alive && o.id !== unit.id && o.x === gx && o.y === gy);
      if (!occ) {
        unit.x = gx;
        unit.y = gy;
        return true;
      }
    }
  }
  return false;
}

function findNearbyCoverTile(grid, units, unit, anchorX, anchorY, threatX, threatY, maxRadius = 4) {
  let best = null;
  let bestScore = -Infinity;
  for (let dy = -maxRadius; dy <= maxRadius; dy++) {
    for (let dx = -maxRadius; dx <= maxRadius; dx++) {
      const tx = anchorX + dx;
      const ty = anchorY + dy;
      if (!inBounds(tx, ty)) continue;
      if (!isTileWalkable(grid, units, tx, ty, unit.id)) continue;
      // Keep minimum spacing from allies so followers never stack on each other
      const tooCloseToAlly = units.some(
        (o) =>
          o.alive &&
          o.team === unit.team &&
          o.id !== unit.id &&
          Math.hypot(o.x - tx, o.y - ty) < 1.5
      );
      if (tooCloseToAlly) continue;

      const cov = getTileCoverInfo(grid, tx, ty);
      let score = cov.bestCover * 0.6 - Math.hypot(tx - unit.x, ty - unit.y) * 4;
      if (grid[ty][tx].elevation >= 1) score += 16;
      if (threatX != null && threatY != null) {
        if (hasLineOfSight(grid, tx, ty, threatX, threatY, 13)) score += 18;
      }
      if (score > bestScore) {
        bestScore = score;
        best = { x: tx, y: ty };
      }
    }
  }
  return best;
}

function fireRealtimeWeapon(gameState, rt, shooter, targetX, targetY, isMoving, events) {
  const info = ensureRtUnit(rt, shooter);
  const weapon = WEAPONS[shooter.weaponId];
  if (!weapon) return false;
  if (info.cooldown > 0 || info.reloadTimer > 0) return false;

  if (!weapon.infiniteAmmo && shooter.ammo <= 0) {
    info.reloadTimer = 1.45;
    events.popups.push({ x: shooter.x, y: shooter.y, text: 'RECARREGANDO...', color: '#7ce8ff' });
    return false;
  }

  const modeKey = weapon.modes?.snap ? 'snap' : Object.keys(weapon.modes)[0];
  info.cooldown = getWeaponCooldownSec(shooter, modeKey);
  if (!weapon.infiniteAmmo) shooter.ammo = Math.max(0, shooter.ammo - 1);

  // Light accuracy penalty when firing while moving!
  const origAcc = shooter.accuracy;
  if (isMoving) shooter.accuracy = Math.max(15, origAcc - 15);
  const shotRes = resolveSingleShot(
    gameState.grid,
    gameState.units,
    shooter,
    targetX,
    targetY,
    modeKey,
    gameState.stats
  );
  shooter.accuracy = origAcc;

  // Broadcast gunfire noise so nearby aliens investigate!
  rt.lastNoisePos = { x: shooter.x, y: shooter.y };
  rt.lastNoiseTime = rt.elapsed;

  events.shots.push({ shooter, shotRes, weapon });

  if (shotRes.hitType === 'unit' && shotRes.hitUnit) {
    const hu = shotRes.hitUnit;
    const huInfo = ensureRtUnit(rt, hu);
    huInfo.lastHurtTime = rt.elapsed;
    if (shotRes.killed) {
      if (hu.team === 'alien') {
        applySquadMoraleEvent(gameState.units, 'alien_killed', hu);
        applyAlienMoraleEvent(gameState.units, 'alien_killed', hu);
      } else if (hu.team === 'xcom') {
        applySquadMoraleEvent(gameState.units, 'ally_killed', hu);
      }
    } else {
      if (hu.team === 'xcom' && shotRes.damage >= 18) {
        applySquadMoraleEvent(gameState.units, 'heavy_wound', hu);
      } else if (hu.team === 'alien') {
        applyAlienMoraleEvent(gameState.units, 'alien_wounded', hu);
      }
    }
  }

  if (shotRes.destroyedObject) {
    rt.visDirty = true;
  }
  if (shotRes.chainExplosion) {
    events.chainExplosions.push({ x: shotRes.chainExplosion.x, y: shotRes.chainExplosion.y, shooter });
  }
  return true;
}

// Execute one continuous Real-Time simulation frame (dt in seconds, clamped for stability)
export function stepRealtimeTick(gameState, rt, input, rawDt) {
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  rt.elapsed += dt;
  rt.envTimer += dt;
  rt.visTimer += dt;

  const events = {
    shots: [],
    popups: [],
    burnEvents: [],
    chainExplosions: [],
    doorOpened: false,
    leaderSwitched: null,
    civilianRescued: [],
  };

  const { grid, units } = gameState;

  // 1. Update cooldowns & reload timers for all alive units
  for (const u of units) {
    if (!u.alive) continue;
    const info = ensureRtUnit(rt, u);
    if (info.cooldown > 0) info.cooldown = Math.max(0, info.cooldown - dt);
    if (info.reloadTimer > 0) {
      info.reloadTimer = Math.max(0, info.reloadTimer - dt);
      if (info.reloadTimer === 0) {
        const w = WEAPONS[u.weaponId];
        if (w && !w.infiniteAmmo) {
          u.ammo = w.maxAmmo;
          events.popups.push({ x: u.x, y: u.y, text: 'RECARREGADO!', color: '#69db7c' });
        }
      }
    }
    // Keep TU visually synced with weapon readiness so HUD bars remain intuitive!
    const maxCd = getWeaponCooldownSec(u, 'snap');
    u.tu = Math.round(u.maxTu * (1 - Math.min(1, info.cooldown / maxCd)));
  }

  // 2. Ensure Leader is alive — if dead, automatically hand control to nearest alive X-COM soldier!
  let leader = units.find((u) => u.id === rt.leaderId && u.team === 'xcom' && u.alive);
  if (!leader) {
    const prevInfo = rt.rtUnits.get(rt.leaderId);
    const refX = prevInfo?.rx ?? 4;
    const refY = prevInfo?.ry ?? MAP_SIZE - 5;
    const aliveXcom = units.filter((u) => u.team === 'xcom' && u.alive);
    if (aliveXcom.length > 0) {
      leader = aliveXcom.reduce((best, s) => {
        const d = Math.hypot(s.x - refX, s.y - refY);
        return !best || d < best.d ? { s, d } : best;
      }, null).s;
      rt.leaderId = leader.id;
      events.leaderSwitched = leader;
    }
  }

  // 3. Direct Real-Time Leader Movement (WASD / Arrows OR click-to-move path)
  if (leader) {
    const lInfo = ensureRtUnit(rt, leader);
    const mx = input.moveX || 0;
    const my = input.moveY || 0;
    if (Math.abs(mx) > 0.05 || Math.abs(my) > 0.05) {
      lInfo.path = [];
      const len = Math.hypot(mx, my);
      const nxDir = mx / len;
      const nyDir = my / len;
      const speed = getUnitSpeed(leader);
      const nextRx = lInfo.rx + nxDir * speed * dt;
      const nextRy = lInfo.ry + nyDir * speed * dt;
      const candX = Math.round(nextRx);
      const candY = Math.round(nextRy);
      leader.facing = getDirection(0, 0, nxDir, nyDir);

      if (candX === leader.x && candY === leader.y) {
        lInfo.rx = nextRx;
        lInfo.ry = nextRy;
        lInfo.moving = true;
      } else if (isGridStepPassable(grid, units, leader, candX, candY)) {
        lInfo.rx = nextRx;
        lInfo.ry = nextRy;
        leader.x = candX;
        leader.y = candY;
        lInfo.moving = true;
        rt.visDirty = true;
      } else {
        // Slide along X or Y axis cleanly when brushing against a wall
        if (candX !== leader.x && isGridStepPassable(grid, units, leader, candX, leader.y)) {
          lInfo.rx = nextRx;
          leader.x = candX;
          lInfo.moving = true;
          rt.visDirty = true;
        } else if (candY !== leader.y && isGridStepPassable(grid, units, leader, leader.x, candY)) {
          lInfo.ry = nextRy;
          leader.y = candY;
          lInfo.moving = true;
          rt.visDirty = true;
        } else {
          lInfo.moving = false;
        }
      }
    } else if (lInfo.path.length > 0) {
      const changed = advanceUnitAlongRtPath(grid, units, leader, lInfo, dt, events);
      if (changed) rt.visDirty = true;
    } else {
      lInfo.moving = false;
    }

    // Leader Real-Time Firing toward cursor tile
    if (input.fireTarget && inBounds(input.fireTarget.x, input.fireTarget.y)) {
      fireRealtimeWeapon(
        gameState,
        rt,
        leader,
        input.fireTarget.x,
        input.fireTarget.y,
        lInfo.moving,
        events
      );
    }
  }

  // 4. Autonomous Squad Followers (maintain spacing, seek cover, auto-fire on visible aliens!)
  const aliveAliens = units.filter((u) => u.team === 'alien' && u.alive);
  const followers = units.filter((u) => u.team === 'xcom' && u.alive && u.id !== rt.leaderId);
  let pathBudget = 2; // Cap A* calls per frame so 60fps stays silky smooth!

  for (const fol of followers) {
    const fInfo = ensureRtUnit(rt, fol);
    fInfo.aiTimer -= dt;

    // Auto-fire at nearest visible alien in LOS!
    const visAliens = aliveAliens.filter((a) => canUnitSeeUnit(grid, fol, a));
    if (visAliens.length > 0 && fInfo.cooldown <= 0 && fInfo.reloadTimer <= 0) {
      const target = visAliens.reduce((best, a) => {
        const d = Math.hypot(a.x - fol.x, a.y - fol.y);
        return !best || d < best.d ? { a, d } : best;
      }, null).a;
      fireRealtimeWeapon(gameState, rt, fol, target.x, target.y, fInfo.moving, events);
    }

    // Re-evaluate movement/cover periodically (budgeted to prevent frame spikes)
    if (fInfo.aiTimer <= 0 && leader && pathBudget > 0) {
      fInfo.aiTimer = AI_THINK_INTERVAL + Math.random() * 0.35;
      const distToLeader = Math.hypot(fol.x - leader.x, fol.y - leader.y);
      const leaderInfo = ensureRtUnit(rt, leader);

      if (rt.stance === 'regroup') {
        // Q: Regroup / stay tight around Leader with minimum spacing >= 1.6 tiles
        if (distToLeader > 2.8) {
          const spot = findNearbyCoverTile(grid, units, fol, leader.x, leader.y, null, null, 2);
          if (spot) {
            pathBudget--;
            const res = findPath(grid, units, fol.x, fol.y, spot.x, spot.y, fol.id, 18);
            fInfo.path = res?.path?.slice(0, 6) || [];
          }
        } else {
          fInfo.path = [];
        }
      } else {
        // E: Engage / Free Fire — follow Leader if far, otherwise take tactical cover when stopping or spotting aliens!
        if (distToLeader > 6.5) {
          const spot = findNearbyCoverTile(
            grid,
            units,
            fol,
            leader.x,
            leader.y,
            visAliens[0]?.x ?? null,
            visAliens[0]?.y ?? null,
            3
          );
          if (spot) {
            pathBudget--;
            const res = findPath(grid, units, fol.x, fol.y, spot.x, spot.y, fol.id, 20);
            fInfo.path = res?.path?.slice(0, 6) || [];
          }
        } else if (!leaderInfo.moving || visAliens.length > 0) {
          const curCov = getTileCoverInfo(grid, fol.x, fol.y).bestCover;
          if (curCov < 20) {
            const covSpot = findNearbyCoverTile(
              grid,
              units,
              fol,
              fol.x,
              fol.y,
              visAliens[0]?.x ?? null,
              visAliens[0]?.y ?? null,
              3
            );
            if (covSpot && (covSpot.x !== fol.x || covSpot.y !== fol.y)) {
              pathBudget--;
              const res = findPath(grid, units, fol.x, fol.y, covSpot.x, covSpot.y, fol.id, 10);
              fInfo.path = res?.path || [];
            }
          }
        }
      }
    }

    if (fInfo.path.length > 0) {
      const changed = advanceUnitAlongRtPath(grid, units, fol, fInfo, dt, events);
      if (changed) rt.visDirty = true;
    }
  }

  // 5. Continuous Alien AI (patrol, react to sight/sound, seek cover when hurt, fire on cooldown)
  const humanTargets = units.filter((u) => (u.team === 'xcom' || u.team === 'civilian') && u.alive);
  for (const alien of aliveAliens) {
    if (!alien.alive) continue;
    const aInfo = ensureRtUnit(rt, alien);
    aInfo.aiTimer -= dt;
    aInfo.patrolTimer -= dt;

    const visHumans = humanTargets.filter((h) => canUnitSeeUnit(grid, alien, h));
    if (visHumans.length > 0) {
      const target = visHumans.reduce((best, h) => {
        const d = Math.hypot(h.x - alien.x, h.y - alien.y);
        return !best || d < best.d ? { h, d } : best;
      }, null).h;
      aInfo.alertPos = { x: target.x, y: target.y };

      if (aInfo.cooldown <= 0 && aInfo.reloadTimer <= 0) {
        // Chryssalid prefers closing distance before spitting bio-acid
        const distToT = Math.hypot(target.x - alien.x, target.y - alien.y);
        if (alien.species !== 'chryssalid' || distToT <= 5.5) {
          fireRealtimeWeapon(gameState, rt, alien, target.x, target.y, aInfo.moving, events);
        }
      }
    }

    if (aInfo.aiTimer <= 0 && pathBudget > 0) {
      aInfo.aiTimer = AI_THINK_INTERVAL + 0.3 + Math.random() * 0.45;
      const recentlyHurt = rt.elapsed - aInfo.lastHurtTime < 3.5;

      if (alien.species === 'chryssalid' && humanTargets.length > 0) {
        // Aggressive apex predator relentlessly rushes nearest human!
        const nearest = humanTargets.reduce((best, h) => {
          const d = Math.hypot(h.x - alien.x, h.y - alien.y);
          return !best || d < best.d ? { h, d } : best;
        }, null);
        if (nearest && nearest.d <= 18 && nearest.d > 1.6) {
          pathBudget--;
          const res = findPath(grid, units, alien.x, alien.y, nearest.h.x, nearest.h.y, alien.id, 18);
          aInfo.path = res?.path?.slice(0, 5) || [];
        }
      } else if (recentlyHurt) {
        // Take cover when damaged!
        const covSpot = findNearbyCoverTile(grid, units, alien, alien.x, alien.y, aInfo.alertPos?.x, aInfo.alertPos?.y, 4);
        if (covSpot && (covSpot.x !== alien.x || covSpot.y !== alien.y)) {
          pathBudget--;
          const res = findPath(grid, units, alien.x, alien.y, covSpot.x, covSpot.y, alien.id, 10);
          aInfo.path = res?.path?.slice(0, 5) || [];
        }
      } else if (visHumans.length === 0) {
        // Investigate last spotted position or recent gunfire sound
        const soundFresh = rt.lastNoisePos && rt.elapsed - rt.lastNoiseTime < 7.0;
        const goal = aInfo.alertPos || (soundFresh ? rt.lastNoisePos : null);
        if (goal && Math.hypot(goal.x - alien.x, goal.y - alien.y) <= 16) {
          pathBudget--;
          const res = findPath(grid, units, alien.x, alien.y, goal.x, goal.y, alien.id, 16);
          aInfo.path = res?.path?.slice(0, 4) || [];
        } else if (aInfo.patrolTimer <= 0 && alien.patrolAnchor) {
          aInfo.patrolTimer = 3.5 + Math.random() * 3.0;
          const px = Math.max(1, Math.min(MAP_SIZE - 2, alien.patrolAnchor.x + Math.round((Math.random() - 0.5) * 6)));
          const py = Math.max(1, Math.min(MAP_SIZE - 2, alien.patrolAnchor.y + Math.round((Math.random() - 0.5) * 6)));
          pathBudget--;
          const res = findPath(grid, units, alien.x, alien.y, px, py, alien.id, 10);
          aInfo.path = res?.path?.slice(0, 4) || [];
        }
      }
    }

    if (aInfo.path.length > 0) {
      advanceUnitAlongRtPath(grid, units, alien, aInfo, dt, events);
    }
  }

  // 6. Continuous Civilian Fleeing in Terror Missions
  const civilians = units.filter((u) => u.team === 'civilian' && u.alive);
  for (const civ of civilians) {
    const cInfo = ensureRtUnit(rt, civ);
    cInfo.aiTimer -= dt;
    if (cInfo.aiTimer <= 0 && cInfo.path.length === 0 && pathBudget > 0) {
      cInfo.aiTimer = 1.2 + Math.random() * 0.4;
      pathBudget--;
      const lz = gameState.lz || { x: 4, y: MAP_SIZE - 5 };
      const res = findPath(grid, units, civ.x, civ.y, lz.x, lz.y, civ.id, 24);
      cInfo.path = res?.path?.slice(0, 5) || [];
    }
    if (cInfo.path.length > 0) {
      advanceUnitAlongRtPath(grid, units, civ, cInfo, dt, events);
    }
    if (civ.alive && gameState.hasDropship && isOnDropshipRamp(grid, civ.x, civ.y)) {
      civ.alive = false;
      civ.rescued = true;
      gameState.stats.civiliansSaved = (gameState.stats.civiliansSaved || 0) + 1;
      events.civilianRescued.push(civ);
    }
  }

  // 7. Throttled Fog of War recomputation (fast & battery-friendly!)
  if (rt.visDirty && rt.visTimer >= VIS_TICK_INTERVAL) {
    recomputeVisibility(grid, units);
    rt.visDirty = false;
    rt.visTimer = 0;
  }

  // 8. Continuous Environment Tick (Fire, Smoke, Flares every 6s)
  if (rt.envTimer >= ENV_TICK_INTERVAL) {
    rt.envTimer -= ENV_TICK_INTERVAL;
    gameState.turn += 1;
    const burns = processEnvironmentTick(grid, units, gameState.stats);
    if (burns?.length) events.burnEvents.push(...burns);
  }

  return events;
}
