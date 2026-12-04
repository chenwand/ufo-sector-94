import { OBJECT_PROPS, WEAPONS, getShotTuCost } from './constants.js';
import { canUnitSeeUnit, computeHitChance, inBounds } from './visibility.js';
import { findPath, isTileWalkable } from './pathfinding.js';

// Score a tile for tactical cover against a threat position
function scoreCoverTile(grid, x, y, threatX, threatY) {
  let score = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (const [dx, dy] of dirs) {
    const nx = x + dx;
    const ny = y + dy;
    if (!inBounds(nx, ny)) continue;
    const props = OBJECT_PROPS[grid[ny][nx].object];
    if (props && props.cover >= 20) {
      // Bonus if cover is between this tile and the threat
      const tileDist = Math.hypot(threatX - x, threatY - y);
      const coverDist = Math.hypot(threatX - nx, threatY - ny);
      if (coverDist < tileDist) score += props.cover >= 100 ? 18 : 25;
      else score += 6;
    }
  }
  return score;
}

// Compute a list of atomic actions for a single alien's turn:
// Each action: { type: 'move', path: [...] } | { type: 'shoot', targetX, targetY, modeKey }
export function planAlienAction(grid, units, alien) {
  if (!alien.alive || alien.tu < 4) return null;

  const weapon = WEAPONS[alien.weaponId];
  const snapTu = getShotTuCost(alien, 'snap');
  const aimedTu = getShotTuCost(alien, 'aimed');

  // 1. Find all visible alive human targets (X-COM soldiers + Civilians in Terror Missions!)
  const xcomUnits = units.filter((u) => (u.team === 'xcom' || u.team === 'civilian') && u.alive);
  const visibleTargets = xcomUnits.filter((s) => canUnitSeeUnit(grid, alien, s));

  // Sectoid Leader Psionic Panic Attack (classic 1994 telepathic link via any spotting alien!)
  if (
    alien.isLeader &&
    alien.species === 'sectoid_leader' &&
    !alien.psiUsedThisTurn &&
    alien.tu >= 18 &&
    xcomUnits.length > 0
  ) {
    const aliveAliens = units.filter((u) => u.team === 'alien' && u.alive);
    const spottedByHive = xcomUnits.filter(
      (s) =>
        Math.hypot(s.x - alien.x, s.y - alien.y) <= 16 &&
        aliveAliens.some((a) => canUnitSeeUnit(grid, a, s))
    );
    if (spottedByHive.length > 0) {
      const psiChance = visibleTargets.length === 0 ? 0.85 : 0.45;
      if (Math.random() < psiChance) {
        // Target the most vulnerable mind (lowest bravery + morale)
        const psiTarget = spottedByHive.reduce((best, s) => {
          const score = (s.bravery ?? 65) + (s.morale ?? 100) * 0.5;
          const bestScore = (best.bravery ?? 65) + (best.morale ?? 100) * 0.5;
          return score < bestScore ? s : best;
        }, spottedByHive[0]);
        return {
          type: 'psi_panic',
          targetId: psiTarget.id,
          targetX: psiTarget.x,
          targetY: psiTarget.y,
        };
      }
    }
  }

  // Dedicated aggressive predator AI for the giant Predador Carmesim (chryssalid)!
  if (alien.species === 'chryssalid') {
    const nearest = xcomUnits.reduce((best, s) => {
      const d = Math.hypot(s.x - alien.x, s.y - alien.y);
      return !best || d < best.d ? { s, d } : best;
    }, null);

    if (visibleTargets.length > 0) {
      const closestVis = visibleTargets.reduce((best, s) => {
        const d = Math.hypot(s.x - alien.x, s.y - alien.y);
        return !best || d < best.d ? { s, d } : best;
      }, null);
      const target = closestVis.s;
      alien.lastKnownTarget = { x: target.x, y: target.y };

      // If far (> 4.5 tiles) and has plenty of TU, rush aggressively to close distance BEFORE striking!
      if (closestVis.d > 4.5 && alien.tu >= snapTu + 12) {
        const rushBudget = Math.min(36, alien.tu - snapTu);
        const res = findPath(grid, units, alien.x, alien.y, target.x, target.y, alien.id, 18);
        if (res && res.path.length > 1) {
          const steps = res.path.slice(0, -1).filter((st) => st.cumTu <= rushBudget);
          if (steps.length > 0) {
            return { type: 'move', path: steps };
          }
        }
      }

      // Close or ready to spit bio-acid!
      const info = computeHitChance(grid, alien, target.x, target.y, 'snap', target);
      if (!info.blocked) {
        if (closestVis.d <= 5.5 && alien.tu >= snapTu) {
          return { type: 'shoot', targetX: target.x, targetY: target.y, modeKey: 'snap' };
        }
        if (alien.tu >= aimedTu) {
          return { type: 'shoot', targetX: target.x, targetY: target.y, modeKey: 'aimed' };
        }
        if (alien.tu >= snapTu) {
          return { type: 'shoot', targetX: target.x, targetY: target.y, modeKey: 'snap' };
        }
      }
    }

    // Predator scent tracking: hunts nearest soldier within 20 tiles relentlessly!
    const huntBudget = Math.min(36, Math.max(0, alien.tu - 6));
    if (huntBudget >= 6 && nearest && nearest.d <= 20) {
      const res = findPath(grid, units, alien.x, alien.y, nearest.s.x, nearest.s.y, alien.id, 20);
      if (res && res.path.length > 1) {
        const steps = res.path.slice(0, -1).filter((st) => st.cumTu <= huntBudget);
        if (steps.length > 0) {
          return { type: 'move', path: steps };
        }
      }
    }
    return null;
  }

  if (visibleTargets.length > 0) {
    // Pick best target (highest hit chance / closest)
    let bestTarget = null;
    let bestChance = -1;
    for (const t of visibleTargets) {
      const info = computeHitChance(grid, alien, t.x, t.y, 'snap', t);
      if (!info.blocked && info.chance > bestChance) {
        bestChance = info.chance;
        bestTarget = t;
      }
    }

    if (bestTarget) {
      alien.lastKnownTarget = { x: bestTarget.x, y: bestTarget.y };

      // Decide whether to shoot if we have ammo & TU
      if (alien.ammo > 0) {
        if (alien.tu >= aimedTu && bestChance < 55 && Math.random() < 0.6) {
          return { type: 'shoot', targetX: bestTarget.x, targetY: bestTarget.y, modeKey: 'aimed' };
        }
        if (alien.tu >= snapTu) {
          // Sometimes take an auto burst if Sectoid Leader is close
          const dist = Math.hypot(bestTarget.x - alien.x, bestTarget.y - alien.y);
          if (weapon.modes.auto && dist <= 5.5 && alien.tu >= getShotTuCost(alien, 'auto') && alien.ammo >= 3) {
            return { type: 'shoot', targetX: bestTarget.x, targetY: bestTarget.y, modeKey: 'auto' };
          }
          return { type: 'shoot', targetX: bestTarget.x, targetY: bestTarget.y, modeKey: 'snap' };
        }
      }

      // If we can't shoot (or already shot and have spare TU), step into nearby cover
      const maxMoveTu = Math.max(0, alien.tu - snapTu); // Keep reaction TU if possible
      if (maxMoveTu >= 8) {
        let bestTile = null;
        let bestScore = scoreCoverTile(grid, alien.x, alien.y, bestTarget.x, bestTarget.y) + 4;
        for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const nx = alien.x + dx;
            const ny = alien.y + dy;
            if (!isTileWalkable(grid, units, nx, ny, alien.id)) continue;
            const res = findPath(grid, units, alien.x, alien.y, nx, ny, alien.id, 6);
            if (!res || res.totalTu > maxMoveTu || res.path.length === 0) continue;
            const sc = scoreCoverTile(grid, nx, ny, bestTarget.x, bestTarget.y);
            if (sc > bestScore) {
              bestScore = sc;
              bestTile = res;
            }
          }
        }
        if (bestTile) {
          return { type: 'move', path: bestTile.path };
        }
      }
      return null;
    }
  }

  // 2. No visible targets -> Patrol cautiously or advance toward last known / nearest soldier
  // Reserve enough TU for a Reaction Fire ambush!
  const spendBudget = Math.min(22, Math.max(0, alien.tu - snapTu - 2));
  if (spendBudget < 6) return null;

  // Leaders guard the UFO interior unless provoked
  let goal = alien.lastKnownTarget;
  if (!goal && !alien.isLeader) {
    // 55% patrol near anchor, 45% creep cautiously toward nearest soldier
    if (Math.random() < 0.45 && xcomUnits.length > 0) {
      const nearest = xcomUnits.reduce((best, s) => {
        const d = Math.hypot(s.x - alien.x, s.y - alien.y);
        return !best || d < best.d ? { s, d } : best;
      }, null);
      if (nearest && nearest.d < 15) {
        goal = { x: nearest.s.x, y: nearest.s.y };
      }
    }
  }

  if (goal) {
    // Pick a walkable tile partway toward goal
    const dx = Math.sign(goal.x - alien.x);
    const dy = Math.sign(goal.y - alien.y);
    for (let stepDist = 4; stepDist >= 1; stepDist--) {
      const tx = Math.max(0, Math.min(grid[0].length - 1, alien.x + dx * stepDist));
      const ty = Math.max(0, Math.min(grid.length - 1, alien.y + dy * stepDist));
      if (!isTileWalkable(grid, units, tx, ty, alien.id)) continue;
      const res = findPath(grid, units, alien.x, alien.y, tx, ty, alien.id, 6);
      if (res && res.path.length > 0 && res.totalTu <= spendBudget) {
        return { type: 'move', path: res.path };
      }
    }
  }

  // Random short patrol near patrolAnchor
  const anchor = alien.patrolAnchor || { x: alien.x, y: alien.y };
  for (let attempt = 0; attempt < 6; attempt++) {
    const tx = anchor.x + Math.floor(Math.random() * 5) - 2;
    const ty = anchor.y + Math.floor(Math.random() * 5) - 2;
    if (tx === alien.x && ty === alien.y) continue;
    if (!isTileWalkable(grid, units, tx, ty, alien.id)) continue;
    const res = findPath(grid, units, alien.x, alien.y, tx, ty, alien.id, 5);
    if (res && res.path.length > 0 && res.totalTu <= spendBudget) {
      return { type: 'move', path: res.path };
    }
  }

  return null;
}
