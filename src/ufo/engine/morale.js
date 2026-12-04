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
export function evaluateTurnStartPanic(grid, units, hasDropship = true) {
  const events = [];
  const xcom = units.filter((u) => u.team === 'xcom' && u.alive);
  const visibleAliens = units.filter(
    (u) => u.team === 'alien' && u.alive && grid[u.y]?.[u.x]?.visible
  );

  const lzTarget = { x: 4, y: MAP_SIZE - 5 };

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
