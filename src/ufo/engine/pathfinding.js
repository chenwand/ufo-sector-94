import { OBJECT, OBJECT_PROPS, TERRAIN, TU_COSTS } from './constants.js';
import { inBounds } from './visibility.js';

export function isTileWalkable(grid, units, x, y, ignoreUnitId = null, allowClosedDoors = false) {
  if (!inBounds(x, y)) return false;
  const tile = grid[y][x];
  if (tile.terrain === TERRAIN.WATER) return false;
  const props = OBJECT_PROPS[tile.object];
  if (props?.blocksMove && !(allowClosedDoors && tile.object === OBJECT.UFO_DOOR_CLOSED)) {
    return false;
  }

  for (const u of units) {
    if (u.alive && u.id !== ignoreUnitId && u.x === x && u.y === y) {
      return false;
    }
  }
  return true;
}

const DIRS = [
  { dx: 0, dy: -1, cost: TU_COSTS.MOVE_ORTHO },
  { dx: 1, dy: 0, cost: TU_COSTS.MOVE_ORTHO },
  { dx: 0, dy: 1, cost: TU_COSTS.MOVE_ORTHO },
  { dx: -1, dy: 0, cost: TU_COSTS.MOVE_ORTHO },
  { dx: 1, dy: -1, cost: TU_COSTS.MOVE_DIAG },
  { dx: 1, dy: 1, cost: TU_COSTS.MOVE_DIAG },
  { dx: -1, dy: 1, cost: TU_COSTS.MOVE_DIAG },
  { dx: -1, dy: -1, cost: TU_COSTS.MOVE_DIAG },
];

// A* pathfinding returning list of steps [{x, y, stepTu, cumTu}] and totalTu
export function findPath(grid, units, startX, startY, goalX, goalY, ignoreUnitId = null, maxSteps = 40) {
  if (!inBounds(goalX, goalY)) return null;
  if (startX === goalX && startY === goalY) return { path: [], totalTu: 0 };
  if (!isTileWalkable(grid, units, goalX, goalY, ignoreUnitId, true)) return null;

  const key = (x, y) => `${x},${y}`;
  const mover = ignoreUnitId ? units.find((u) => u.id === ignoreUnitId) : null;
  const canFly = mover?.species === 'floater';
  const open = [{ x: startX, y: startY, g: 0, f: Math.hypot(goalX - startX, goalY - startY) * 4 }];
  const cameFrom = new Map();
  const gScore = new Map([[key(startX, startY), 0]]);
  const closed = new Set();

  let iterations = 0;

  while (open.length > 0 && iterations < 600) {
    iterations++;
    // Pick lowest f
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const current = open.splice(bestIdx, 1)[0];
    const cKey = key(current.x, current.y);

    if (current.x === goalX && current.y === goalY) {
      // Reconstruct path
      const rev = [];
      let curr = { x: goalX, y: goalY };
      while (!(curr.x === startX && curr.y === startY)) {
        const ck = key(curr.x, curr.y);
        const prev = cameFrom.get(ck);
        const stepTu = gScore.get(ck) - gScore.get(key(prev.x, prev.y));
        rev.push({ x: curr.x, y: curr.y, stepTu, cumTu: gScore.get(ck) });
        curr = prev;
      }
      rev.reverse();
      if (rev.length > maxSteps) return null;
      return { path: rev, totalTu: gScore.get(key(goalX, goalY)) };
    }

    closed.add(cKey);

    for (const d of DIRS) {
      const nx = current.x + d.dx;
      const ny = current.y + d.dy;
      const nKey = key(nx, ny);
      if (closed.has(nKey)) continue;
      if (!isTileWalkable(grid, units, nx, ny, ignoreUnitId, true)) continue;

      // Elevation check: changing levels (0 <-> 1) requires a ramp (except Floaters who hover!)
      const curTile = grid[current.y][current.x];
      const nextTile = grid[ny][nx];
      const curElev = curTile.elevation || 0;
      const nextElev = nextTile.elevation || 0;
      if (curElev !== nextElev && !canFly) {
        if (!curTile.isRamp && !nextTile.isRamp) continue;
        // Don't climb/descend diagonally onto a mezzanine edge
        if (d.dx !== 0 && d.dy !== 0) continue;
      }

      // Prevent diagonal corner cutting through solid walls/objects
      if (d.dx !== 0 && d.dy !== 0) {
        const adj1 = grid[current.y]?.[current.x + d.dx];
        const adj2 = grid[current.y + d.dy]?.[current.x];
        if (
          OBJECT_PROPS[adj1?.object]?.blocksMove ||
          OBJECT_PROPS[adj2?.object]?.blocksMove
        ) {
          continue;
        }
      }

      // Rubble costs +1 extra TU; climbing up a ramp costs +2 extra TU; auto-opening a closed UFO door costs +4 TU
      let extraCost = nextTile.object === 'rubble' ? 1 : 0;
      if (nextTile.object === OBJECT.UFO_DOOR_CLOSED) extraCost += TU_COSTS.DOOR;
      if (nextElev > curElev && !canFly) extraCost += 2;
      const tentativeG = current.g + d.cost + extraCost;
      const existingG = gScore.get(nKey);

      if (existingG === undefined || tentativeG < existingG) {
        cameFrom.set(nKey, { x: current.x, y: current.y });
        gScore.set(nKey, tentativeG);
        const h = Math.hypot(goalX - nx, goalY - ny) * TU_COSTS.MOVE_ORTHO;
        const idx = open.findIndex((n) => n.x === nx && n.y === ny);
        if (idx >= 0) {
          open[idx].g = tentativeG;
          open[idx].f = tentativeG + h;
        } else {
          open.push({ x: nx, y: ny, g: tentativeG, f: tentativeG + h });
        }
      }
    }
  }

  return null;
}
