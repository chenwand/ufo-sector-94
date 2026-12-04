// UFO: SECTOR 94 — Classic 1994 Morale, Panic, Psionics & Dropship Flight Engine (Pure ES Module)
import { MAP_SIZE, TERRAIN } from './constants.js';
import { findPath } from './pathfinding.js';

export const MORALE_THRESHOLDS = {
  PANIC_CHECK: 45,
  CRITICAL: 25,
};

export function ensureMoraleFields(unit) {
  if (typeof unit.morale !== 'number') unit.morale = 100;
  if (typeof unit.bravery !== 'number') {
    // Veterans / squad leaders have higher bravery
    const pid = unit.portraitId || unit.id;
    unit.bravery = pid === 'sol_1' ? 80 : pid === 'sol_2' ? 72 : pid === 'sol_3' ? 68 : 62;
  }
  if (!unit.panicState) unit.panicState = null;
}

export function adjustMorale(unit, delta) {
  if (!unit || !unit.alive || unit.team !== 'xcom') return 0;
  ensureMoraleFields(unit);
  const prev = unit.morale;
  unit.morale = Math.max(0, Math.min(100, Math.round(unit.morale + delta)));
  return unit.morale - prev;
}

export function applySquadMoraleEvent(units, eventType, targetUnit = null) {
  const changes = [];
  const xcom = units.filter((u) => u.team === 'xcom' && u.alive);

  if (eventType === 'ally_killed') {
    for (const u of xcom) {
      ensureMoraleFields(u);
      const loss = u.bravery >= 75 ? -15 : -22;
      const d = adjustMorale(u, loss);
      if (d !== 0) changes.push({ unit: u, delta: d });
    }
  } else if (eventType === 'alien_killed') {
    const isMajor = Boolean(targetUnit?.isLeader || targetUnit?.species === 'chryssalid');
    const gain = isMajor ? 18 : 10;
    for (const u of xcom) {
      const d = adjustMorale(u, gain);
      if (d !== 0) changes.push({ unit: u, delta: d });
    }
  } else if (eventType === 'heavy_wound' && targetUnit) {
    const d = adjustMorale(targetUnit, -14);
    if (d !== 0) changes.push({ unit: targetUnit, delta: d });
  } else if (eventType === 'chryssalid_spotted') {
    for (const u of xcom) {
      ensureMoraleFields(u);
      const loss = u.bravery >= 75 ? -8 : -13;
      const d = adjustMorale(u, loss);
      if (d !== 0) changes.push({ unit: u, delta: d });
    }
  } else if (eventType === 'psi_panic' && targetUnit) {
    const d = adjustMorale(targetUnit, -24);
    if (d !== 0) changes.push({ unit: targetUnit, delta: d });
  }

  return changes;
}

export function isOnDropshipRamp(grid, x, y) {
  return grid[y]?.[x]?.terrain === TERRAIN.SKYRANGER;
}

export function resolvePsiAttack(attacker, target) {
  ensureMoraleFields(target);
  const chance = Math.max(18, Math.min(82, Math.round(80 - target.bravery * 0.6)));
  const roll = Math.random() * 100;
  const hit = roll <= chance;
  if (!hit) {
    return { hit: false, chance, moraleLoss: 0, shaken: false };
  }
  const delta = adjustMorale(target, -24);
  const shaken = target.morale < 38;
  if (shaken) {
    target.psiShaken = true;
  }
  return { hit: true, chance, moraleLoss: Math.abs(delta), shaken };
}

// Evaluates panic checks at the start of the X-COM turn.
// Returns an array of panic events for the UI/renderer to animate in order:
// { unit, type: 'freeze' | 'berserk' | 'flee' | 'dropship_ignition' | 'calm', path?, target? }
export function evaluateTurnStartPanic(grid, units, hasDropship = true, lzCenter = null) {
  const events = [];
  const xcom = units.filter((u) => u.team === 'xcom' && u.alive);
  const visibleAliens = units.filter(
    (u) => u.team === 'alien' && u.alive && grid[u.y]?.[u.x]?.visible
  );

  const lzTarget = lzCenter || { x: 4, y: MAP_SIZE - 5 };

  for (const u of xcom) {
    ensureMoraleFields(u);
    u.panicState = null;

    if (u.psiShaken) {
      u.psiShaken = false;
      u.tu = Math.max(8, Math.floor(u.tu * 0.7));
    }

    // Passive morale recovery when not broken
    if (u.morale >= MORALE_THRESHOLDS.PANIC_CHECK) {
      adjustMorale(u, 6);
      continue;
    }

    // Bravery check!
    const deficit = (MORALE_THRESHOLDS.PANIC_CHECK - u.morale) / MORALE_THRESHOLDS.PANIC_CHECK;
    const braveryFactor = Math.max(0.35, 1.15 - u.bravery / 110);
    const panicChance = Math.min(0.88, Math.max(0.18, deficit * braveryFactor));
    if (Math.random() > panicChance) {
      adjustMorale(u, 5);
      continue;
    }

    // Soldier panicked! Choose classic 1994 reaction
    const roll = Math.random();
    if (hasDropship && isOnDropshipRamp(grid, u.x, u.y)) {
      // Already on Falcão-1 ramp while panicking -> engages engines!
      u.panicState = 'dropship_ignition';
      u.tu = 0;
      events.push({ unit: u, type: 'dropship_ignition' });
    } else if (roll < (hasDropship ? 0.52 : 0.35)) {
      // FLEE towards Falcão-1 (or away from aliens)
      u.panicState = 'flee';
      const pathRes = hasDropship
        ? findPath(grid, units, u.x, u.y, lzTarget.x, lzTarget.y, u.id, 18)
        : null;
      const budget = Math.floor(u.tu * 0.75);
      const steps = pathRes?.path?.filter((st) => st.cumTu <= budget) || [];
      events.push({ unit: u, type: 'flee', path: steps });
    } else if (roll < 0.78 && visibleAliens.length > 0 && u.ammo > 0) {
      // BERSERK: wild snap shot at nearest visible alien!
      u.panicState = 'berserk';
      const nearest = visibleAliens.reduce((best, a) => {
        const d = Math.hypot(a.x - u.x, a.y - u.y);
        return !best || d < best.d ? { a, d } : best;
      }, null);
      events.push({ unit: u, type: 'berserk', target: nearest.a });
    } else {
      // FREEZE in terror
      u.panicState = 'freeze';
      u.tu = Math.max(4, Math.floor(u.tu * 0.35));
      events.push({ unit: u, type: 'freeze' });
    }
  }

  return events;
}

// ============================================================
// ALIEN MORALE, TELEPATHIC BREAKDOWN & BATTLEFIELD ESCAPE
// ============================================================
export function getAlienBravery(alien) {
  if (typeof alien.bravery === 'number') return alien.bravery;
  if (alien.species === 'chryssalid') return 100;
  if (alien.isLeader || alien.species === 'sectoid_leader') return 90;
  if (alien.species === 'muton') return 85;
  if (alien.species === 'floater') return 64;
  return 52;
}

export function applyAlienMoraleEvent(units, eventType, targetUnit = null) {
  const aliens = units.filter((u) => u.team === 'alien' && u.alive);
  if (eventType === 'alien_killed') {
    const isLeader = Boolean(targetUnit?.isLeader || targetUnit?.species === 'sectoid_leader');
    const isHeavy = targetUnit?.species === 'muton' || targetUnit?.species === 'chryssalid';
    const baseLoss = isLeader ? -34 : isHeavy ? -18 : -12;
    for (const a of aliens) {
      if (a.species === 'chryssalid') continue; // Pure apex predator: fearless!
      if (typeof a.morale !== 'number') a.morale = 100;
      const mult = a.species === 'muton' ? 0.7 : 1.0;
      a.morale = Math.max(0, Math.min(100, Math.round(a.morale + baseLoss * mult)));
    }
    return { leaderKilled: isLeader };
  }
  if (eventType === 'alien_wounded' && targetUnit && targetUnit.team === 'alien' && targetUnit.alive) {
    if (targetUnit.species === 'chryssalid') return { leaderKilled: false };
    if (typeof targetUnit.morale !== 'number') targetUnit.morale = 100;
    if (targetUnit.hp < targetUnit.maxHp * 0.45) {
      targetUnit.morale = Math.max(0, targetUnit.morale - 20);
    }
  }
  return { leaderKilled: false };
}

export function isAtMapEscapeEdge(x, y, biome = 'farm_night') {
  if (biome === 'base_s94') {
    return x >= MAP_SIZE - 4 && y <= 4;
  }
  return x <= 1 || x >= MAP_SIZE - 2 || y <= 1 || y >= MAP_SIZE - 2;
}

export function evaluateAlienPanic(grid, units, alien, biome = 'farm_night') {
  if (!alien || !alien.alive || alien.team !== 'alien') return null;
  if (alien.species === 'chryssalid') return null; // Fearless predator!
  if (typeof alien.morale !== 'number') alien.morale = 100;

  if (alien.morale >= 48) {
    alien.morale = Math.min(100, alien.morale + 5);
    alien.panicState = null;
    return null;
  }

  const bravery = getAlienBravery(alien);
  const deficit = (48 - alien.morale) / 48;
  const braveryFactor = Math.max(0.3, 1.25 - bravery / 100);
  const panicChance = Math.min(0.85, Math.max(0.22, deficit * braveryFactor));
  if (Math.random() > panicChance) {
    alien.morale = Math.min(100, alien.morale + 6);
    alien.panicState = null;
    return null;
  }

  const xcom = units.filter((u) => u.team === 'xcom' && u.alive);

  // Mutons tend to go Berserk instead of fleeing
  if (alien.species === 'muton' && Math.random() < 0.62 && alien.ammo > 0) {
    const visibleSoldiers = xcom.filter((s) => grid[alien.y]?.[alien.x]?.visible && Math.hypot(s.x - alien.x, s.y - alien.y) <= 12);
    if (visibleSoldiers.length > 0) {
      alien.panicState = 'berserk';
      return { type: 'berserk', target: visibleSoldiers[0] };
    }
  }

  // Otherwise Flee towards the nearest escape edge (or freeze if cornered)
  if (Math.random() < 0.78) {
    alien.panicState = 'flee';
    const candidates =
      biome === 'base_s94'
        ? [
            { x: MAP_SIZE - 3, y: 2 },
            { x: MAP_SIZE - 2, y: 3 },
          ]
        : [
            { x: 1, y: alien.y },
            { x: MAP_SIZE - 2, y: alien.y },
            { x: alien.x, y: 1 },
            { x: alien.x, y: MAP_SIZE - 2 },
            { x: MAP_SIZE - 2, y: 1 },
            { x: 1, y: 1 },
          ];

    // Pick closest escape point that is furthest from X-COM average position
    let bestPath = null;
    let bestScore = -Infinity;
    const avgX = xcom.length ? xcom.reduce((s, u) => s + u.x, 0) / xcom.length : 4;
    const avgY = xcom.length ? xcom.reduce((s, u) => s + u.y, 0) / xcom.length : MAP_SIZE - 5;

    for (const c of candidates) {
      const pathRes = findPath(grid, units, alien.x, alien.y, c.x, c.y, alien.id, 22);
      if (!pathRes || pathRes.path.length === 0) continue;
      const distFromXcom = Math.hypot(c.x - avgX, c.y - avgY);
      const score = distFromXcom - pathRes.path.length * 0.85;
      if (score > bestScore) {
        bestScore = score;
        bestPath = pathRes.path;
      }
    }

    const steps = bestPath ? bestPath.filter((st) => st.cumTu <= alien.tu) : [];
    return { type: 'flee', path: steps };
  }

  alien.panicState = 'freeze';
  alien.tu = 0;
  return { type: 'freeze' };
}

// Civilian AI in Village Terror Missions: flee toward Falcão-1 extraction ramp!
export function planCivilianMove(grid, units, civ, lzCenter = { x: 4, y: MAP_SIZE - 5 }) {
  if (!civ || !civ.alive || civ.team !== 'civilian') return null;
  const pathRes = findPath(grid, units, civ.x, civ.y, lzCenter.x, lzCenter.y, civ.id, 26);
  if (!pathRes || pathRes.path.length === 0) return null;
  const budget = Math.min(24, civ.tu || 24);
  const steps = pathRes.path.filter((st) => st.cumTu <= budget);
  return steps.length > 0 ? steps : null;
}
