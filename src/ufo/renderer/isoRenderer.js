import {
  MAP_SIZE,
  TILE_W,
  TILE_H,
  TERRAIN,
  OBJECT,
  GRENADE_SPEC,
  FLARE_SPEC,
} from '../engine/constants.js';
import { pixelAtlas } from './pixelAtlas.js';
import { ART_MANIFEST, assetUrl } from './artManifest.js';
import { getTileCoverInfo } from '../engine/visibility.js';

// Preload crisp transparent PNG character sprites (4-directional front + back poses + Chitin Armor M/F!)
const hdSpriteCache = {};
const propSpriteCache = {};
let falcaoSpriteImg = null;
if (typeof Image !== 'undefined') {
  const unitKeys = [
    'sol_1', 'sol_2', 'sol_3', 'sol_4', 'chitin_m', 'chitin_f',
    'sectoid', 'sectoid_leader', 'muton', 'floater', 'chryssalid',
  ];
  const poses = ['idle', 'walk1', 'walk2', 'kneel', 'shoot', 'back_idle', 'back_walk1', 'back_walk2', 'back_shoot'];
  const walk6Extra = ['walk3', 'walk4', 'walk5', 'walk6', 'back_walk3', 'back_walk4', 'back_walk5', 'back_walk6'];
  for (const key of unitKeys) {
    const unitPoses = ART_MANIFEST.walk6Units?.[key] ? [...poses, ...walk6Extra] : poses;
    for (const pose of unitPoses) {
      const img = new Image();
      const file = pose === 'idle' ? `${key}.png` : `${key}_${pose}.png`;
      img.src = assetUrl(`ufo-art/sprites/${file}`);
      hdSpriteCache[`${key}_${pose}`] = img;
    }
  }
  if (ART_MANIFEST.falcao1) {
    falcaoSpriteImg = new Image();
    falcaoSpriteImg.src = assetUrl('ufo-art/sprites/falcao1.png');
  }
  for (const ck of ['civilian', 'civilian_f', 'civilian_c']) {
    const civImg = new Image();
    civImg.src = assetUrl(`ufo-art/sprites/${ck}.png`);
    hdSpriteCache[`${ck}_idle`] = civImg;
  }
  for (const [propKey, enabled] of Object.entries(ART_MANIFEST.props)) {
    if (enabled) {
      const img = new Image();
      img.src = assetUrl(`ufo-art/sprites/prop_${propKey}.png`);
      propSpriteCache[propKey] = img;
    }
  }
}

function getHdSprite(unit, pose = 'idle') {
  if (unit.team === 'civilian') {
    const key = `${unit.species || 'civilian'}_idle`;
    const img = hdSpriteCache[key] || hdSpriteCache.civilian_idle;
    return img && img.complete && img.naturalWidth > 0 ? img : null;
  }
  let key;
  if (unit.team === 'xcom') {
    if (unit.chitinUpgraded) {
      const isFemale = unit.gender === 'f' || (unit.portraitId || unit.id) === 'sol_3';
      key = isFemale ? 'chitin_f' : 'chitin_m';
    } else {
      key = unit.portraitId || unit.id;
    }
  } else {
    key = unit.species || (unit.isLeader ? 'sectoid_leader' : 'sectoid');
  }
  const img = hdSpriteCache[`${key}_${pose}`] || hdSpriteCache[`${key}_idle`];
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

export function gridToIso(gx, gy) {
  return {
    x: (gx - gy) * (TILE_W / 2),
    y: (gx + gy) * (TILE_H / 2),
  };
}

export function gridToScreen(gx, gy, camera, width, height) {
  const iso = gridToIso(gx, gy);
  return {
    x: (iso.x + camera.x) * camera.zoom + width / 2,
    y: (iso.y + camera.y) * camera.zoom + height / 2,
  };
}

export function screenToGrid(sx, sy, camera, width, height) {
  const isoX = (sx - width / 2) / camera.zoom - camera.x;
  const isoY = (sy - height / 2) / camera.zoom - camera.y;
  const u = isoX / (TILE_W / 2);
  const v = isoY / (TILE_H / 2);
  const gx = Math.floor((u + v) / 2);
  const gy = Math.floor((v - u) / 2);
  return { x: gx, y: gy };
}

function drawDiamond(ctx, x, y, fill, stroke = null, lineWidth = 1) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + TILE_W / 2, y + TILE_H / 2);
  ctx.lineTo(x, y + TILE_H);
  ctx.lineTo(x - TILE_W / 2, y + TILE_H / 2);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

// Convert 8-way grid facing (0=N, 1=NE, 2=E, ..., 7=NW) into screen isometric angle
function facingToIsoAngle(facing) {
  const dirs = [
    [0, -1],
    [1, -1],
    [1, 0],
    [1, 1],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [-1, -1],
  ];
  const [dx, dy] = dirs[((facing % 8) + 8) % 8];
  const isoX = (dx - dy) * (TILE_W / 2);
  const isoY = (dx + dy) * (TILE_H / 2);
  return Math.atan2(isoY, isoX);
}

// Soft projected directional moonlight shadow on ground
function drawProjectedShadow(ctx, x, y, objType) {
  const cx = x;
  const cy = y + TILE_H / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(2, 4, 10, 0.42)';
  if (objType === OBJECT.TREE) {
    ctx.beginPath();
    ctx.ellipse(cx + 12, cy + 4, 22, 10, -0.15, 0, Math.PI * 2);
    ctx.fill();
  } else if (
    objType === OBJECT.WALL_BARN ||
    objType === OBJECT.UFO_WALL ||
    objType === OBJECT.UFO_DOOR_CLOSED
  ) {
    ctx.beginPath();
    ctx.moveTo(x + 2, y + TILE_H);
    ctx.lineTo(x + TILE_W / 2 + 12, y + TILE_H / 2 + 4);
    ctx.lineTo(x + TILE_W / 2 + 24, y + TILE_H / 2 + 10);
    ctx.lineTo(x + 12, y + TILE_H + 8);
    ctx.closePath();
    ctx.fill();
  } else if (objType === OBJECT.WALL_STONE || objType === OBJECT.HAY_BALE) {
    ctx.beginPath();
    ctx.ellipse(cx + 6, cy + 4, 16, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCorpse(ctx, x, y, corpse, visible) {
  const cx = x;
  const cy = y + TILE_H / 2 + 2;
  ctx.save();
  ctx.globalAlpha = visible ? 0.92 : 0.42;
  if (corpse.team === 'alien') {
    ctx.fillStyle = 'rgba(42, 220, 100, 0.48)';
    ctx.beginPath();
    ctx.ellipse(cx - 2, cy + 2, 10, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6c7c72';
    ctx.fillRect(cx - 11, cy - 3, 14, 5);
    ctx.fillStyle = '#9db0a4';
    ctx.fillRect(cx + 3, cy - 4, 7, 6);
    ctx.fillStyle = '#070a0d';
    ctx.fillRect(cx + 6, cy - 2, 2, 2);
  } else {
    ctx.fillStyle = 'rgba(180, 28, 36, 0.45)';
    ctx.beginPath();
    ctx.ellipse(cx - 2, cy + 2, 9, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = corpse.suitColor || '#3a6ea5';
    ctx.fillRect(cx - 11, cy - 3, 15, 6);
    ctx.fillStyle = '#cfd8e3';
    ctx.fillRect(cx + 4, cy - 4, 6, 6);
  }
  ctx.restore();
}

function drawSoldierSprite(ctx, x, y, unit, isSelected, isMoving, isShooting, time) {
  const cx = x;
  const cy = y + TILE_H / 2 + 3;
  const crouchOffset = unit.kneeling ? 8 : 0;

  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 1, 12, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Iconic 1994 X-COM bright pulsing yellow selection frame
  if (isSelected) {
    const pulse = 0.55 + 0.45 * Math.sin(time * 0.008);
    drawDiamond(ctx, x, y, `rgba(255, 224, 66, 0.12)`, `rgba(255, 224, 66, ${0.65 + pulse * 0.35})`, 2);
    // Floating yellow tactical chevron overhead
    const arrowY = cy - 52 + crouchOffset + Math.sin(time * 0.008) * 2.5;
    ctx.fillStyle = '#ffe042';
    ctx.beginPath();
    ctx.moveTo(cx, arrowY + 7);
    ctx.lineTo(cx - 5, arrowY);
    ctx.lineTo(cx + 5, arrowY);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // Pick crisp 4-directional animated PNG sprite (front + back views!)
  const facingAway = unit.facing === 0 || unit.facing === 1 || unit.facing === 7;
  const facingLeft = unit.facing === 7 || (unit.facing >= 4 && unit.facing <= 6);
  const sKey = !unit.chitinUpgraded ? unit.portraitId || unit.id : '';
  const hasWalk6 = Boolean(ART_MANIFEST.walk6Units?.[sKey]);
  let basePose = 'idle';
  if (isShooting) basePose = 'shoot';
  else if (isMoving) {
    basePose = hasWalk6
      ? ['walk1', 'walk2', 'walk3', 'walk4', 'walk5', 'walk6'][Math.floor(time / 75) % 6]
      : ['walk1', 'idle', 'walk2', 'idle'][Math.floor(time / 85) % 4];
  } else if (unit.kneeling) basePose = 'kneel';
  const animPose = facingAway ? `back_${basePose === 'kneel' ? 'idle' : basePose}` : basePose;

  const hdImg = getHdSprite(unit, animPose);
  const strideWave = isMoving && !hasWalk6 ? Math.abs(Math.sin(time * 0.022)) : 0;
  const idleBob = isMoving ? (hasWalk6 ? 0 : -strideWave * 3.0) : Math.sin(time * 0.003 + unit.x) * 0.5;
  if (hdImg) {
    const drawSize = 54;
    const stretchY = isMoving && !hasWalk6 ? 0.97 + strideWave * 0.055 : 1;
    const stretchX = isMoving && !hasWalk6 ? 1.03 - strideWave * 0.045 : 1;
    const drawH = Math.round((basePose === 'kneel' && facingAway ? drawSize * 0.84 : drawSize) * stretchY);
    const drawW = Math.round(drawSize * stretchX);
    ctx.save();
    ctx.translate(Math.round(cx), Math.round(cy + 3 + idleBob));
    if (facingLeft) ctx.scale(-1, 1);
    ctx.drawImage(hdImg, -drawW / 2, -drawH, drawW, drawH);
    ctx.restore();
  } else {
    let pose = 'stand';
    if (unit.kneeling) pose = 'kneel';
    else if (isMoving && Math.floor(time / 110) % 2 === 0) pose = 'walk';
    const sprite = pixelAtlas.getSoldier(unit, pose, facingLeft);
    ctx.drawImage(sprite, Math.round(cx - sprite.width / 2), Math.round(cy - sprite.height + 5 + idleBob));
  }

  // Crisp overhead micro-bars (HP + TU)
  const barW = 26;
  const barX = Math.round(cx - barW / 2);
  const barY = Math.round(cy - 44 + crouchOffset);
  ctx.fillStyle = 'rgba(4, 7, 12, 0.85)';
  ctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
  ctx.fillStyle = '#ff4d4f';
  ctx.fillRect(barX, barY, Math.round(barW * Math.max(0, unit.hp / unit.maxHp)), 2);
  ctx.fillStyle = '#52e052';
  ctx.fillRect(barX, barY + 3, Math.round(barW * Math.max(0, unit.tu / unit.maxTu)), 2);
}

function drawSectoidSprite(ctx, x, y, unit, isMoving, isShooting, time) {
  const cx = x;
  const cy = y + TILE_H / 2 + 3;

  // Shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.beginPath();
  ctx.ellipse(cx, cy + 1, 11, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle crimson hostile ring
  drawDiamond(ctx, x, y, 'rgba(255, 50, 50, 0.08)', 'rgba(255, 72, 72, 0.58)', 1.3);

  const facingAway = unit.facing === 0 || unit.facing === 1 || unit.facing === 7;
  const facingLeft = unit.facing === 7 || (unit.facing >= 4 && unit.facing <= 6);
  let basePose = 'idle';
  if (isShooting) basePose = 'shoot';
  else if (isMoving) basePose = ['walk1', 'idle', 'walk2', 'idle'][Math.floor(time / 90) % 4];
  const animPose = facingAway ? `back_${basePose}` : basePose;

  const uScale = unit.scale || 1;
  const hdImg = getHdSprite(unit, animPose);
  const bob = isMoving ? -Math.abs(Math.sin(time * 0.024)) * 2.5 : Math.sin(time * 0.005 + unit.x * 2) * 0.8;
  if (hdImg) {
    const drawSize = Math.round(52 * uScale);
    ctx.save();
    ctx.translate(Math.round(cx), Math.round(cy + 3 + bob));
    if (facingLeft) ctx.scale(-1, 1);
    ctx.drawImage(hdImg, -drawSize / 2, -drawSize, drawSize, drawSize);
    ctx.restore();
  } else {
    const pose = isMoving && Math.floor(time / 115) % 2 === 0 ? 'walk' : 'stand';
    const sprite = pixelAtlas.getSectoid(unit.isLeader, pose, facingLeft);
    ctx.drawImage(sprite, Math.round(cx - sprite.width / 2), Math.round(cy - sprite.height + 6 + bob));
  }

  // Glowing green plasma tip aura on Sectoid weapon (or crimson-acid aura on giant predator)
  const plasmaX = facingLeft ? cx - 15 * uScale : cx + 15 * uScale;
  const plasmaY = cy - 17 * uScale + bob;
  ctx.save();
  ctx.fillStyle = unit.species === 'chryssalid' ? 'rgba(255, 65, 65, 0.35)' : 'rgba(57, 255, 20, 0.35)';
  ctx.beginPath();
  ctx.arc(plasmaX, plasmaY, 5 * uScale, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Enemy HP bar
  const barW = Math.round(24 * Math.min(1.25, uScale));
  const barX = Math.round(cx - barW / 2);
  const barY = Math.round(cy - 43 * uScale);
  ctx.fillStyle = 'rgba(4, 7, 12, 0.88)';
  ctx.fillRect(barX - 1, barY - 1, barW + 2, 5);
  ctx.fillStyle = unit.isLeader ? '#ff922b' : '#ff3b30';
  ctx.fillRect(barX, barY, Math.round(barW * Math.max(0, unit.hp / unit.maxHp)), 3);
}

// ============================================================
// MAIN ISOMETRIC + LEMOMO-INSPIRED HD-2D LIGHTING RENDERER
// ============================================================
export function renderBattlescape(ctx, width, height, state, uiState, fxState, time) {
  const { grid, units } = state;
  const {
    camera,
    selectedUnitId,
    hoveredTile,
    actionMode,
    previewPath,
    reservedTu,
    hitPreview,
  } = uiState;

  ctx.imageSmoothingEnabled = false;

  // Deep midnight rural sky backdrop with subtle horizon glow
  const bgGrad = ctx.createRadialGradient(width * 0.55, height * 0.35, 30, width * 0.5, height * 0.5, Math.max(width, height) * 0.8);
  bgGrad.addColorStop(0, '#0f1826');
  bgGrad.addColorStop(0.6, '#080c14');
  bgGrad.addColorStop(1, '#04060a');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  const shakeAmt = (fxState?.shake2d || 0) * 32;
  const shakeX = shakeAmt > 0.3 ? (Math.random() - 0.5) * shakeAmt : 0;
  const shakeY = shakeAmt > 0.3 ? (Math.random() - 0.5) * shakeAmt : 0;
  ctx.translate(width / 2 + shakeX, height / 2 + shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(camera.x, camera.y);

  const selectedUnit = units.find((u) => u.id === selectedUnitId && u.alive);

  const animUnitPos = new Map();
  if (fxState?.movingUnits && fxState.movingUnits.size > 0) {
    for (const [id, mp] of fxState.movingUnits.entries()) {
      const gx = mp.gx ?? mp.x;
      const gy = mp.gy ?? mp.y;
      if (Number.isFinite(gx) && Number.isFinite(gy)) {
        animUnitPos.set(id, { gx, gy, moving: Boolean(mp.moving) });
      }
    }
  } else if (fxState?.movingUnit) {
    animUnitPos.set(fxState.movingUnit.id, {
      gx: fxState.movingUnit.gx,
      gy: fxState.movingUnit.gy,
      moving: true,
    });
  }

  // Collect dynamic light sources to composite in our HD-2D additive light pass!
  const dynamicLights = [];

  // PASS 1: Painter's Algorithm — Terrain, Shadows, Objects, Units, Smoke
  for (let sum = 0; sum <= (MAP_SIZE - 1) * 2; sum++) {
    for (let x = 0; x < MAP_SIZE; x++) {
      const y = sum - x;
      if (y < 0 || y >= MAP_SIZE) continue;

      const tile = grid[y][x];
      const pos = gridToIso(x, y);

      if (!tile.explored) {
        // Unexplored night Fog of War with subtle tactical radar lattice
        drawDiamond(ctx, pos.x, pos.y, '#070a10', 'rgba(30, 44, 62, 0.2)', 0.5);
        continue;
      }

      // Elevated mezzanine platform support walls (2D Classic parity with 2.5D!)
      const elevPx = tile.elevation >= 1 ? 20 : 0;
      if (elevPx > 0) {
        const hw = TILE_W / 2;
        const hh = TILE_H / 2;
        // Left face
        ctx.fillStyle = tile.visible ? '#202a38' : '#10151d';
        ctx.beginPath();
        ctx.moveTo(pos.x - hw, pos.y + hh - elevPx);
        ctx.lineTo(pos.x, pos.y + TILE_H - elevPx);
        ctx.lineTo(pos.x, pos.y + TILE_H);
        ctx.lineTo(pos.x - hw, pos.y + hh);
        ctx.closePath();
        ctx.fill();
        // Right face
        ctx.fillStyle = tile.visible ? '#2c394d' : '#161c26';
        ctx.beginPath();
        ctx.moveTo(pos.x + hw, pos.y + hh - elevPx);
        ctx.lineTo(pos.x, pos.y + TILE_H - elevPx);
        ctx.lineTo(pos.x, pos.y + TILE_H);
        ctx.lineTo(pos.x + hw, pos.y + hh);
        ctx.closePath();
        ctx.fill();
        pos.y -= elevPx;
      }

      // Draw pre-baked Bayer-dithered pixel-art terrain tile
      const tileCanvas = pixelAtlas.getTerrain(tile.terrain, tile.variant, tile.visible);
      ctx.drawImage(tileCanvas, pos.x - TILE_W / 2, pos.y);

      if (elevPx > 0) {
        drawDiamond(ctx, pos.x, pos.y, null, tile.visible ? 'rgba(230, 177, 46, 0.65)' : 'rgba(120, 95, 35, 0.35)', 1.3);
      } else if (tile.isRamp) {
        // Tactical ramp steps visual indicator
        ctx.strokeStyle = tile.visible ? '#e6b12e' : '#6c5824';
        ctx.lineWidth = 1.6;
        for (let s = -1; s <= 1; s++) {
          ctx.beginPath();
          ctx.moveTo(pos.x - 10, pos.y + TILE_H / 2 + s * 4);
          ctx.lineTo(pos.x + 10, pos.y + TILE_H / 2 + s * 4);
          ctx.stroke();
        }
      }

      // Subtle tactical grid edge on visible tiles
      drawDiamond(
        ctx,
        pos.x,
        pos.y,
        null,
        tile.visible ? 'rgba(130, 195, 175, 0.11)' : 'rgba(55, 70, 90, 0.07)',
        0.8
      );

      // Register ambient beacon lights (Skyranger LZ amber & UFO Core/Door emerald)
      if (tile.visible) {
        if (tile.terrain === TERRAIN.SKYRANGER && x === 3 && y === 18) {
          dynamicLights.push({
            x: pos.x,
            y: pos.y + TILE_H / 2,
            r: 95,
            color: '255, 196, 61',
            alpha: 0.14 + 0.04 * Math.sin(time * 0.004),
          });
        } else if (tile.object === OBJECT.UFO_CORE) {
          dynamicLights.push({
            x: pos.x,
            y: pos.y + TILE_H / 2 - 14,
            r: 145 + Math.sin(time * 0.006) * 14,
            color: '64, 255, 152',
            alpha: 0.28 + 0.06 * Math.sin(time * 0.006),
          });
        } else if (tile.object === OBJECT.UFO_DOOR_OPEN || tile.object === OBJECT.UFO_DOOR_CLOSED) {
          dynamicLights.push({
            x: pos.x,
            y: pos.y + TILE_H / 2 - 10,
            r: 72,
            color: '72, 245, 228',
            alpha: tile.object === OBJECT.UFO_DOOR_OPEN ? 0.2 : 0.11,
          });
        }
      }

      // Grenade AoE highlight
      if (actionMode === 'grenade' && hoveredTile && tile.explored) {
        const dist = Math.hypot(x - hoveredTile.x, y - hoveredTile.y);
        if (dist <= GRENADE_SPEC.radius) {
          drawDiamond(ctx, pos.x, pos.y, 'rgba(255, 82, 42, 0.28)', 'rgba(255, 155, 70, 0.72)', 1.2);
        }
      }

      // Hovered tile reticle (+ directional cover indicator in move mode!)
      if (hoveredTile && hoveredTile.x === x && hoveredTile.y === y) {
        const cursorColor = actionMode !== 'move' ? '#ff4d4f' : '#69f0ae';
        drawDiamond(ctx, pos.x, pos.y, `${cursorColor}26`, cursorColor, 2);

        if (actionMode === 'move') {
          const cov = getTileCoverInfo(grid, x, y);
          if (cov.dirs.length > 0) {
            const txt = cov.bestCover >= 100 ? '🛡 TOTAL' : `🛡 -${cov.bestCover}%`;
            const col = cov.bestCover >= 100 ? '#5cecff' : '#ffd43b';
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            const bw = txt.length * 6.5 + 8;
            ctx.fillStyle = 'rgba(5, 8, 14, 0.9)';
            ctx.fillRect(pos.x - bw / 2, pos.y + TILE_H + 3, bw, 14);
            ctx.strokeStyle = col;
            ctx.lineWidth = 1;
            ctx.strokeRect(pos.x - bw / 2, pos.y + TILE_H + 3, bw, 14);
            ctx.fillStyle = col;
            ctx.fillText(txt, pos.x, pos.y + TILE_H + 13);
          }
        }
      }

      // A* Movement Path Preview Dots
      if (actionMode === 'move' && previewPath?.path?.length && selectedUnit) {
        const stepIdx = previewPath.path.findIndex((p) => p.x === x && p.y === y);
        if (stepIdx >= 0) {
          const step = previewPath.path[stepIdx];
          const remainingAfter = selectedUnit.tu - step.cumTu;
          let dotCol = '#4ef068';
          if (remainingAfter < 0) dotCol = '#ff4d4f';
          else if (remainingAfter < reservedTu) dotCol = '#ffa940';

          const isLast = stepIdx === previewPath.path.length - 1;
          ctx.fillStyle = '#000';
          ctx.beginPath();
          ctx.arc(pos.x, pos.y + TILE_H / 2, isLast ? 6.5 : 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = dotCol;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y + TILE_H / 2, isLast ? 5 : 3, 0, Math.PI * 2);
          ctx.fill();

          if (isLast) {
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#000';
            ctx.fillText(`${step.cumTu} TU`, pos.x + 1, pos.y + TILE_H / 2 - 9);
            ctx.fillStyle = dotCol;
            ctx.fillText(`${step.cumTu} TU`, pos.x, pos.y + TILE_H / 2 - 10);
          }
        }
      }

      // Projected ground shadows for structures
      if (tile.object !== OBJECT.NONE && tile.visible) {
        drawProjectedShadow(ctx, pos.x, pos.y, tile.object);
      }

      // Corpses on floor
      for (const c of tile.corpses) {
        drawCorpse(ctx, pos.x, pos.y, c, tile.visible);
      }

      // Dropped field loot indicator (2D Classic parity with 2.5D!)
      if (tile.explored && tile.loot?.length > 0) {
        const bob = Math.sin(time * 0.005 + x) * 2.5;
        ctx.save();
        ctx.fillStyle = 'rgba(12, 18, 28, 0.9)';
        ctx.fillRect(pos.x - 12, pos.y + 4 + bob, 24, 15);
        ctx.strokeStyle = '#ffd43b';
        ctx.lineWidth = 1;
        ctx.strokeRect(pos.x - 12, pos.y + 4 + bob, 24, 15);
        ctx.font = '11px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd43b';
        ctx.fillText('🎒', pos.x, pos.y + 15 + bob);
        ctx.restore();
      }

      // Pre-baked pixel-art 3D structure
      if (tile.object !== OBJECT.NONE) {
        if (tile.object === OBJECT.UFO_DOOR_OPEN) {
          drawDiamond(ctx, pos.x, pos.y, tile.visible ? '#1c3e40' : '#112224', '#4dffb8', 1.4);
        } else {
          const propImg = propSpriteCache[tile.object];
          if (propImg && propImg.complete && propImg.naturalWidth > 0) {
            ctx.save();
            if (!tile.visible) ctx.globalAlpha = 0.45;
            const drawH = tile.object === OBJECT.MONOLITH || tile.object === OBJECT.LAMP_POST ? 72 : 56;
            const drawW = Math.round(drawH * (propImg.naturalWidth / propImg.naturalHeight));
            ctx.drawImage(propImg, Math.round(pos.x - drawW / 2), Math.round(pos.y + TILE_H - drawH + 4), drawW, drawH);
            ctx.restore();
          } else {
            const objCanvas = pixelAtlas.getObject(tile.object, tile.visible);
            ctx.drawImage(objCanvas, pos.x - 32, pos.y + TILE_H - 76);
            if (tile.object === OBJECT.UFO_WALL && tile.visible) {
              const uClass = state.ufo?.ufoClass || 'small';
              const rimCol =
                uClass === 'large'
                  ? 'rgba(192,132,252,0.58)'
                  : uClass === 'medium'
                  ? 'rgba(92,255,157,0.58)'
                  : 'rgba(56,189,248,0.58)';
              drawDiamond(ctx, pos.x, pos.y - 26, null, rimCol, 1.6);
            } else if (tile.object === OBJECT.UFO_DOOR_CLOSED) {
              const pulse = 0.55 + 0.45 * Math.sin(time * 0.006);
              const doorCol = tile.visible
                ? `rgba(57, 255, 160, ${0.72 + pulse * 0.25})`
                : 'rgba(42, 140, 100, 0.45)';
              drawDiamond(ctx, pos.x, pos.y - 26, null, doorCol, 2.2);
              // Bright vertical airlock energy seam
              ctx.strokeStyle = doorCol;
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.moveTo(pos.x, pos.y - 22);
              ctx.lineTo(pos.x, pos.y + 8);
              ctx.stroke();
              if (tile.visible) {
                dynamicLights.push({
                  x: pos.x,
                  y: pos.y - 8,
                  r: 78,
                  color: '57, 255, 160',
                  alpha: 0.22 + pulse * 0.06,
                });
              }
            }
          }

          // Animated pulsing plasma orb above the UFO Power Core or 1962 Monolith glow!
          if (tile.object === OBJECT.UFO_CORE) {
            const pulse = 0.5 + 0.5 * Math.sin(time * 0.006);
            const orbX = pos.x;
            const orbY = pos.y + TILE_H / 2 - 22 + Math.sin(time * 0.004) * 2;
            ctx.fillStyle = tile.visible ? '#5cff9d' : '#1f5e3a';
            ctx.beginPath();
            ctx.arc(orbX, orbY, 7 + pulse * 1.6, 0, Math.PI * 2);
            ctx.fill();
            if (tile.visible) {
              const uClass = state.ufo?.ufoClass || 'small';
              const coreRgb =
                uClass === 'large'
                  ? '192, 132, 252'
                  : uClass === 'medium'
                  ? '57, 255, 158'
                  : '56, 232, 255';
              dynamicLights.push({
                x: orbX,
                y: orbY,
                r: uClass === 'large' ? 160 : uClass === 'medium' ? 135 : 115,
                color: coreRgb,
                alpha: 0.28 + pulse * 0.08,
              });
              ctx.fillStyle = '#e8fff0';
              ctx.fillRect(orbX - 3, orbY - 3, 4, 4);
              ctx.strokeStyle = `rgba(${coreRgb}, 0.78)`;
              ctx.lineWidth = 1.5;
              ctx.beginPath();
              ctx.ellipse(orbX, orbY, 13, 5, Math.sin(time * 0.003) * 0.4, 0, Math.PI * 2);
              ctx.stroke();
            }
          } else if (tile.object === OBJECT.MONOLITH && tile.visible) {
            dynamicLights.push({
              x: pos.x,
              y: pos.y - 18,
              r: 145,
              color: '68, 255, 155',
              alpha: 0.3 + 0.06 * Math.sin(time * 0.005),
            });
          } else if (tile.object === OBJECT.LAMP_POST && tile.visible) {
            dynamicLights.push({
              x: pos.x + 8,
              y: pos.y - 24,
              r: 95,
              color: '255, 198, 102',
              alpha: 0.24,
            });
          }

          // Damage cracks on weakened structures
          if (tile.visible && tile.maxObjectHp > 0 && tile.objectHp < tile.maxObjectHp * 0.72) {
            ctx.strokeStyle = 'rgba(5, 5, 8, 0.85)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(pos.x - 9, pos.y - 6);
            ctx.lineTo(pos.x - 2, pos.y + 2);
            ctx.lineTo(pos.x + 6, pos.y - 2);
            ctx.stroke();
          }
        }
      }

      // Stationary units (and dying units playing their 440ms tip-over fall animation)
      for (const u of units) {
        const deathAnim = fxState?.deathAnims?.get(u.id);
        const isDying = Boolean(!u.alive && deathAnim && time - deathAnim.start < 440);
        if ((!u.alive && !isDying) || animUnitPos.has(u.id)) continue;
        if (u.x !== x || u.y !== y) continue;
        if (u.team === 'alien' && !tile.visible) continue;

        const rStart = fxState?.recoils?.get(u.id);
        const shooting = Boolean(rStart && time - rStart < 210);
        if (isDying) {
          const dp = Math.min(1, (time - deathAnim.start) / 440);
          const eased = 1 - Math.pow(1 - dp, 2);
          ctx.save();
          ctx.globalAlpha = 1 - dp * 0.85;
          ctx.translate(pos.x, pos.y + TILE_H / 2);
          ctx.rotate(eased * Math.PI * 0.48);
          ctx.translate(-pos.x, -(pos.y + TILE_H / 2));
          if (u.team === 'xcom') {
            drawSoldierSprite(ctx, pos.x, pos.y, u, false, false, false, time);
          } else {
            drawSectoidSprite(ctx, pos.x, pos.y, u, false, false, time);
          }
          ctx.restore();
        } else if (u.team === 'xcom') {
          drawSoldierSprite(ctx, pos.x, pos.y, u, u.id === selectedUnitId, false, shooting, time);
        } else {
          drawSectoidSprite(ctx, pos.x, pos.y, u, false, shooting, time);
        }

        // Crisp 2D Hit Impact Flash synced with 2.5D emissive hit flash!
        const hitStart = fxState?.hitFlashes?.get(u.id);
        if (!isDying && hitStart && time - hitStart < 230) {
          const fp = 1 - (time - hitStart) / 230;
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = fp > 0.5 ? `rgba(255, 255, 255, ${0.65 * fp})` : `rgba(255, 65, 65, ${0.65 * fp})`;
          ctx.beginPath();
          ctx.arc(pos.x, pos.y - 6, 18, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Smoothly walking unit(s) interpolated across tiles (Turn-Based single + Real-Time multi!)
      const movingList = [];
      if (fxState?.movingUnits && fxState.movingUnits.size > 0) {
        for (const [id, mp] of fxState.movingUnits.entries()) {
          movingList.push({ id, gx: mp.gx, gy: mp.gy, moving: mp.moving });
        }
      } else if (fxState?.movingUnit) {
        movingList.push({ ...fxState.movingUnit, moving: true });
      }
      for (const mu of movingList) {
        if (Math.round(mu.gx) === x && Math.round(mu.gy) === y) {
          const unitObj = units.find((u) => u.id === mu.id);
          if (unitObj && unitObj.alive) {
            const tileVis = grid[Math.round(mu.gy)]?.[Math.round(mu.gx)]?.visible;
            if (unitObj.team === 'xcom' || tileVis) {
              const mPos = gridToIso(mu.gx, mu.gy);
              const mTile = grid[Math.round(mu.gy)]?.[Math.round(mu.gx)];
              if (mTile?.elevation >= 1) mPos.y -= 20;
              else if (mTile?.isRamp) mPos.y -= 8;
              const rStart = fxState?.recoils?.get(unitObj.id);
              const shooting = Boolean(rStart && time - rStart < 210);
              if (unitObj.team === 'xcom') {
                drawSoldierSprite(ctx, mPos.x, mPos.y, unitObj, unitObj.id === selectedUnitId, Boolean(mu.moving), shooting, time);
              } else {
                drawSectoidSprite(ctx, mPos.x, mPos.y, unitObj, Boolean(mu.moving), shooting, time);
              }
            }
          }
        }
      }

      // Layered flickering pixel flames & rising smoke clouds
      if (tile.visible) {
        if (tile.fire > 0) {
          const flick = Math.floor(time / 90 + x + y) % 3;
          const fh = 12 + tile.fire * 4 + flick * 2;
          ctx.fillStyle = '#c92418';
          ctx.fillRect(pos.x - 9, pos.y + 14 - fh, 18, fh);
          ctx.fillStyle = '#ff7b1c';
          ctx.fillRect(pos.x - 6, pos.y + 15 - fh * 0.78, 12, fh * 0.78);
          ctx.fillStyle = '#ffe066';
          ctx.fillRect(pos.x - 3, pos.y + 15 - fh * 0.48, 6, fh * 0.48);
          dynamicLights.push({
            x: pos.x,
            y: pos.y + 10,
            r: 82 + flick * 6,
            color: '255, 118, 32',
            alpha: 0.25 + tile.fire * 0.04,
          });
        }
        if (tile.flare > 0) {
          ctx.fillStyle = '#ff4d4f';
          ctx.fillRect(pos.x - 4, pos.y + 13, 8, 3);
          ctx.fillStyle = '#fff3bf';
          ctx.fillRect(pos.x + 2, pos.y + 11, 3, 3);
          dynamicLights.push({
            x: pos.x,
            y: pos.y + 14,
            r: 135,
            color: '255, 85, 62',
            alpha: 0.28 + 0.06 * Math.sin(time * 0.02 + x),
          });
        }
        if (tile.smoke > 0) {
          const drift = Math.sin(time * 0.002 + x + y) * 4;
          const rise = ((time * 0.015 + x * 9 + y * 5) % 16);
          ctx.fillStyle = `rgba(145, 160, 178, ${Math.min(0.45, tile.smoke * 0.12)})`;
          ctx.fillRect(pos.x - 11 + drift, pos.y - 2 - rise * 0.6, 22, 13);
          ctx.fillStyle = `rgba(195, 208, 220, ${Math.min(0.32, tile.smoke * 0.09)})`;
          ctx.fillRect(pos.x - 7 - drift * 0.5, pos.y - 10 - rise, 14, 10);
        }
      }
    }
  }

  // Parked Falcão-1 Dropship (2D Isometric Sync on dynamic LZ edge — hidden indoors in Base S-94!)
  if (state.hasDropship !== false && state.biome !== 'base_s94') {
    const ds = gridToIso(state.lz?.shipX ?? 0.8, state.lz?.shipY ?? MAP_SIZE - 2.5);
    if (falcaoSpriteImg && falcaoSpriteImg.complete && falcaoSpriteImg.naturalWidth > 0) {
      ctx.drawImage(falcaoSpriteImg, Math.round(ds.x - 125), Math.round(ds.y - 118), 250, 186);
    } else {
      ctx.save();
      ctx.translate(Math.round(ds.x), Math.round(ds.y));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 12, 48, 22, -0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f4d5e';
      ctx.beginPath();
      ctx.moveTo(-36, 4);
      ctx.lineTo(12, -20);
      ctx.lineTo(42, -6);
      ctx.lineTo(-8, 18);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1d2430';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#e6b12e';
      ctx.fillRect(-16, -2, 26, 4);
      ctx.fillStyle = '#22b8cf';
      ctx.fillRect(-26, -6, 14, 7);
      const blink = Math.sin(time * 0.006) > 0.2;
      ctx.fillStyle = blink ? '#ff3b30' : '#661a18';
      ctx.fillRect(-34, 8, 4, 4);
      ctx.fillStyle = !blink ? '#5cff9d' : '#1b5936';
      ctx.fillRect(14, -22, 4, 4);
      ctx.restore();
    }
  }

  // PASS 2: Lemomo-style HD-2D Dynamic Night Lighting (Flashlight Cones, UFO Glow, Muzzle Flashes!)
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Soldier tactical flashlight / night-vision cones
  for (const u of units) {
    if (!u.alive || u.team !== 'xcom') continue;
    const uPos = animUnitPos.has(u.id)
      ? gridToIso(animUnitPos.get(u.id).gx, animUnitPos.get(u.id).gy)
      : gridToIso(u.x, u.y);
    const sx = uPos.x;
    const sy = uPos.y + TILE_H / 2 - 14;
    const ang = facingToIsoAngle(u.facing);
    const coneLen = u.id === selectedUnitId ? 155 : 105;
    const spread = 0.42;

    const coneGrad = ctx.createRadialGradient(sx, sy, 6, sx, sy, coneLen);
    coneGrad.addColorStop(0, u.id === selectedUnitId ? 'rgba(180, 225, 255, 0.18)' : 'rgba(150, 205, 245, 0.09)');
    coneGrad.addColorStop(1, 'rgba(120, 180, 230, 0)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.arc(sx, sy, coneLen, ang - spread, ang + spread);
    ctx.closePath();
    ctx.fill();
  }

  // Dynamic projectile & muzzle flash light blooms!
  if (fxState?.projectiles?.length) {
    for (const p of fxState.projectiles) {
      const fromIso = gridToIso(p.from.x, p.from.y);
      const toIso = gridToIso(p.to.x, p.to.y);
      const hx = fromIso.x + (toIso.x - fromIso.x) * p.progress;
      const hy = fromIso.y + TILE_H / 2 - 15 + (toIso.y - fromIso.y) * p.progress;
      const rgb =
        p.type === 'plasma'
          ? '57, 255, 90'
          : p.type === 'laser'
          ? '255, 65, 65'
          : '255, 200, 90';
      // Muzzle flash near shooter early in shot
      if (p.progress < 0.35 && p.type !== 'grenade') {
        dynamicLights.push({ x: fromIso.x, y: fromIso.y, r: 95, color: rgb, alpha: 0.35 * (1 - p.progress / 0.35) });
      }
      // Travelling projectile light
      if (p.type !== 'grenade') {
        dynamicLights.push({ x: hx, y: hy, r: 58, color: rgb, alpha: 0.3 });
      }
    }
  }

  // Dynamic explosion light bursts!
  if (fxState?.explosions?.length) {
    for (const exp of fxState.explosions) {
      const pos = gridToIso(exp.x, exp.y);
      const alpha = Math.max(0, 1 - exp.progress);
      dynamicLights.push({
        x: pos.x,
        y: pos.y + TILE_H / 2 - 8,
        r: 190 * (0.4 + exp.progress * 0.8),
        color: '255, 145, 45',
        alpha: alpha * 0.55,
      });
    }
  }

  // Render all collected additive radial lights
  for (const L of dynamicLights) {
    const grad = ctx.createRadialGradient(L.x, L.y, 2, L.x, L.y, L.r);
    grad.addColorStop(0, `rgba(${L.color}, ${L.alpha})`);
    grad.addColorStop(0.5, `rgba(${L.color}, ${L.alpha * 0.38})`);
    grad.addColorStop(1, `rgba(${L.color}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(L.x, L.y, L.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // PASS 3: Drifting Night Fireflies & Glowing UFO Crash Embers
  const ufoCenterIso = gridToIso(state.ufo?.cx ?? 16, state.ufo?.cy ?? 6);
  for (let i = 0; i < 16; i++) {
    const seed = i * 97.3;
    const ex = ufoCenterIso.x + Math.sin(time * 0.0005 + seed) * 165;
    const ey = ufoCenterIso.y - ((time * 0.018 + i * 31) % 110) + 35;
    const twinkle = 0.3 + 0.7 * Math.abs(Math.sin(time * 0.003 + seed));
    ctx.fillStyle = i % 2 === 0
      ? `rgba(110, 255, 175, ${twinkle * 0.55})`
      : `rgba(255, 185, 95, ${twinkle * 0.45})`;
    ctx.fillRect(Math.round(ex), Math.round(ey), 2, 2);
  }

  // PASS 4: Targeting Line & Hit % Reticle
  if (selectedUnit && hoveredTile && actionMode !== 'move') {
    const startPos = gridToIso(selectedUnit.x, selectedUnit.y);
    const endPos = gridToIso(hoveredTile.x, hoveredTile.y);
    const sx = startPos.x;
    const sy = startPos.y + TILE_H / 2 - 18;
    const ex = endPos.x;
    const ey = endPos.y + TILE_H / 2 - 12;

    if (actionMode === 'grenade' || actionMode === 'flare' || actionMode === 'smoke') {
      const maxR =
        actionMode === 'grenade'
          ? GRENADE_SPEC.maxRange
          : actionMode === 'smoke'
          ? 11
          : FLARE_SPEC.maxRange;
      const dist = Math.hypot(hoveredTile.x - selectedUnit.x, hoveredTile.y - selectedUnit.y);
      const blocked = Boolean(hitPreview?.throwBlocked);
      const ok = !blocked && dist <= maxR;
      ctx.strokeStyle = ok
        ? actionMode === 'smoke'
          ? 'rgba(180, 200, 220, 0.9)'
          : 'rgba(255, 178, 64, 0.92)'
        : 'rgba(255, 65, 65, 0.78)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo((sx + ex) / 2, Math.min(sy, ey) - 58, ex, ey + 10);
      ctx.stroke();
      ctx.setLineDash([]);

      const label = blocked
        ? hitPreview.label || 'TETO BLOQUEIA'
        : ok
        ? actionMode === 'grenade'
          ? 'GRANADA 25TU'
          : actionMode === 'smoke'
          ? '🌫️ FUMAÇA 20TU'
          : 'FLARE 15TU'
        : 'FORA ALCANCE';
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      const w = Math.max(92, label.length * 7 + 14);
      ctx.fillStyle = 'rgba(6, 10, 16, 0.92)';
      ctx.fillRect(ex - w / 2, ey - 30, w, 19);
      ctx.strokeStyle = ok ? '#ffa940' : '#ff4d4f';
      ctx.lineWidth = 1;
      ctx.strokeRect(ex - w / 2, ey - 30, w, 19);
      ctx.fillStyle = ok ? '#ffd43b' : '#ff6b6b';
      ctx.fillText(label, ex, ey - 17);
    } else if (actionMode === 'medikit') {
      const dist = Math.hypot(hoveredTile.x - selectedUnit.x, hoveredTile.y - selectedUnit.y);
      const inRange = dist <= 1.5;
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(6, 10, 16, 0.92)';
      ctx.fillRect(ex - 40, ey - 30, 80, 19);
      ctx.fillStyle = inRange ? '#69db7c' : '#ff6b6b';
      ctx.fillText(inRange ? 'CURAR +28HP' : 'APROXIME-SE', ex, ey - 17);
    } else if (actionMode === 'stun') {
      const dist = Math.hypot(hoveredTile.x - selectedUnit.x, hoveredTile.y - selectedUnit.y);
      const inRange = dist <= 1.5;
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(6, 10, 16, 0.92)';
      ctx.fillRect(ex - 52, ey - 30, 104, 19);
      ctx.strokeStyle = inRange ? '#38bdf8' : '#ff4d4f';
      ctx.lineWidth = 1;
      ctx.strokeRect(ex - 52, ey - 30, 104, 19);
      ctx.fillStyle = inRange ? '#38bdf8' : '#ff6b6b';
      ctx.fillText(inRange ? '⚡ ATORDOAR 14TU' : 'APROXIME-SE', ex, ey - 17);
    } else if (hitPreview) {
      ctx.strokeStyle = hitPreview.blocked
        ? 'rgba(255, 70, 70, 0.5)'
        : 'rgba(255, 224, 66, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      const elevTag =
        hitPreview.elevationMod > 0
          ? ' ▲+15%'
          : hitPreview.elevationMod < 0
          ? ' ▼-10%'
          : '';
      const label = hitPreview.blocked
        ? 'BLOQUEADO'
        : `${hitPreview.chance}%${hitPreview.cover > 0 ? ` (COB -${hitPreview.cover}%)` : ''}${elevTag}`;
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      const w = Math.max(78, label.length * 7 + 14);
      ctx.fillStyle = 'rgba(6, 10, 16, 0.92)';
      ctx.fillRect(ex - w / 2, ey - 34, w, 20);
      ctx.strokeStyle = hitPreview.blocked ? '#ff4d4f' : '#ffe042';
      ctx.lineWidth = 1;
      ctx.strokeRect(ex - w / 2, ey - 34, w, 20);
      ctx.fillStyle = hitPreview.blocked ? '#ff6b6b' : '#ffe042';
      ctx.fillText(label, ex, ey - 20);
    }
  }

  // PASS 4B: UFO Saucer Roof / Dome with automatic Cutaway (2D Classic parity with 2.5D!)
  if (state.ufo && state.biome !== 'bunker_1962' && state.biome !== 'base_s94') {
    const { cx, cy, r, ufoClass } = state.ufo;
    let ufoExplored = false;
    let revealInterior = Boolean(uiState?.hideRoof);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const t = grid[cy + dy]?.[cx + dx];
        if (!t) continue;
        if (t.explored) ufoExplored = true;
        if (
          !revealInterior &&
          Math.abs(dx) < r &&
          Math.abs(dy) < r &&
          t.roof &&
          t.visible &&
          t.object !== OBJECT.UFO_WALL &&
          t.object !== OBJECT.UFO_DOOR_CLOSED
        ) {
          revealInterior = true;
        }
      }
    }
    if (!revealInterior) {
      for (const u of units) {
        if (u.team === 'xcom' && u.alive && grid[u.y]?.[u.x]?.roof) {
          revealInterior = true;
          break;
        }
      }
    }
    if (ufoExplored && !revealInterior) {
      const center = gridToIso(cx, cy);
      const rx = (r + 0.55) * (TILE_W * 0.5);
      const ry = (r + 0.55) * (TILE_H * 0.5);
      const domeY = center.y - 26;
      const accent =
        ufoClass === 'large' ? '#c084fc' : ufoClass === 'medium' ? '#39ff9e' : '#38e8ff';
      ctx.save();
      ctx.globalAlpha = 0.9;
      // Outer metallic saucer rim
      const grad = ctx.createRadialGradient(center.x, domeY - 8, 6, center.x, domeY, rx);
      grad.addColorStop(0, '#6a82a6');
      grad.addColorStop(0.45, '#3b4a66');
      grad.addColorStop(0.82, '#253147');
      grad.addColorStop(1, '#182130');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(center.x, domeY, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Inner raised command cupola
      ctx.fillStyle = '#4f6587';
      ctx.beginPath();
      ctx.ellipse(center.x, domeY - 12, rx * 0.48, ry * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // 8 navigation lights
      const pulse = 0.55 + Math.sin(time * 0.0045) * 0.45;
      ctx.fillStyle = accent;
      ctx.globalAlpha = 0.55 + 0.45 * pulse;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(center.x + Math.cos(a) * rx * 0.84, domeY + Math.sin(a) * ry * 0.84, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  // PASS 5: Active Projectiles, Pixel Explosions, Combat Popups
  if (fxState?.projectiles?.length) {
    for (const p of fxState.projectiles) {
      const fromIso = gridToIso(p.from.x, p.from.y);
      const toIso = gridToIso(p.to.x, p.to.y);
      const fx = fromIso.x;
      const fy = fromIso.y + TILE_H / 2 - 18;
      const tx = toIso.x;
      const ty = toIso.y + TILE_H / 2 - 14;

      if (p.type === 'grenade') {
        const curX = fx + (tx - fx) * p.progress;
        const curY = fy + (ty - fy) * p.progress - Math.sin(p.progress * Math.PI) * 68;
        ctx.fillStyle = '#2b8a3e';
        ctx.fillRect(Math.round(curX - 3), Math.round(curY - 3), 6, 6);
        ctx.fillStyle = '#b2f2bb';
        ctx.fillRect(Math.round(curX - 1), Math.round(curY - 2), 2, 2);
      } else if (p.type === 'laser') {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 59, 48, 0.4)';
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.strokeStyle = '#ff5252';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(fx, fy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.restore();
      } else {
        const headT = Math.min(1, p.progress);
        const tailT = Math.max(0, p.progress - 0.28);
        const hx = fx + (tx - fx) * headT;
        const hy = fy + (ty - fy) * headT;
        const tlx = fx + (tx - fx) * tailT;
        const tly = fy + (ty - fy) * tailT;

        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.type === 'plasma' ? 4.5 : p.type === 'heavy' ? 3.5 : 2;
        ctx.beginPath();
        ctx.moveTo(tlx, tly);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(hx - 2), Math.round(hy - 2), 4, 4);
      }
    }
  }

  if (fxState?.explosions?.length) {
    for (const exp of fxState.explosions) {
      const pos = gridToIso(exp.x, exp.y);
      const cx = pos.x;
      const cy = pos.y + TILE_H / 2 - 8;
      const maxR = (exp.radius || 2.2) * 28;
      const r = maxR * (0.25 + exp.progress * 0.85);
      const alpha = Math.max(0, 1 - exp.progress);

      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, r);
      grad.addColorStop(0, `rgba(255, 255, 230, ${alpha})`);
      grad.addColorStop(0.38, `rgba(255, 150, 35, ${alpha * 0.92})`);
      grad.addColorStop(0.72, `rgba(215, 42, 20, ${alpha * 0.65})`);
      grad.addColorStop(1, 'rgba(40, 10, 10, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Pixel shockwave sparks
      ctx.fillStyle = `rgba(255, 230, 140, ${alpha})`;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + exp.progress;
        const sx = cx + Math.cos(a) * r * 0.85;
        const sy = cy + Math.sin(a) * r * 0.5;
        ctx.fillRect(Math.round(sx), Math.round(sy), 3, 3);
      }
    }
  }

  if (fxState?.popups?.length) {
    for (const pop of fxState.popups) {
      const pos = gridToIso(pop.x, pop.y);
      const px = pos.x;
      const py = pos.y - 30 - pop.progress * 26;
      const alpha = Math.max(0, 1 - Math.max(0, pop.progress - 0.55) / 0.45);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000000';
      ctx.fillText(pop.text, px + 1, py + 1);
      ctx.fillStyle = pop.color || '#ffffff';
      ctx.fillText(pop.text, px, py);
      ctx.restore();
    }
  }

  ctx.restore();

  // PASS 6: Screen-space atmospheric midnight vignette (HD-2D cinema depth)
  const vig = ctx.createRadialGradient(
    width / 2,
    height / 2,
    Math.min(width, height) * 0.38,
    width / 2,
    height / 2,
    Math.max(width, height) * 0.72
  );
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(2, 5, 12, 0.55)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
}
