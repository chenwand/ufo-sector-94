// UFO: SECTOR 94 — Pre-baked 1994 DOS VGA Pixel-Art Atlas (Bayer Dithering + Pixel Maps)
import { TERRAIN, OBJECT, TILE_W, TILE_H } from '../engine/constants.js';

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Fast deterministic hash for pixel noise
function hash2(x, y, seed = 0) {
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbStr(r, g, b, a = 1) {
  return a < 1 ? `rgba(${r | 0},${g | 0},${b | 0},${a})` : `rgb(${r | 0},${g | 0},${b | 0})`;
}

function shadeHex(hex, factor) {
  const [r, g, b] = hexToRgb(hex);
  return rgbStr(
    Math.max(0, Math.min(255, Math.round(r * factor))),
    Math.max(0, Math.min(255, Math.round(g * factor))),
    Math.max(0, Math.min(255, Math.round(b * factor)))
  );
}

// Test if pixel (px, py) in a 32x16 half-res grid lies inside isometric diamond
function inIsoDiamond(px, py, w = 32, h = 16) {
  const nx = Math.abs(px + 0.5 - w / 2) / (w / 2);
  const ny = Math.abs(py + 0.5 - h / 2) / (h / 2);
  return nx + ny <= 1.0;
}

// Draw a 2x-scaled pixel map onto a canvas
function renderPixelMap(map, palette, scale = 2, flipX = false) {
  const rows = map.length;
  const cols = map[0].length;
  const c = makeCanvas(cols * scale, rows * scale);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < rows; y++) {
    const row = map[y];
    for (let x = 0; x < cols; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const col = palette[ch];
      if (!col) continue;
      const drawX = flipX ? cols - 1 - x : x;
      ctx.fillStyle = col;
      ctx.fillRect(drawX * scale, y * scale, scale, scale);
    }
  }
  return c;
}

// ============================================================
// 1. PRE-BAKED ISOMETRIC TERRAIN TILES (64x32 crisp 2px texels)
// ============================================================
function bakeTerrainTile(terrain, variant, visible) {
  const c = makeCanvas(TILE_W, TILE_H);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const dim = visible ? 1.0 : 0.44;
  const pxScale = 2; // 32x16 pixel art grid scaled to 64x32

  for (let py = 0; py < 16; py++) {
    for (let px = 0; px < 32; px++) {
      if (!inIsoDiamond(px, py, 32, 16)) continue;

      const bayer = BAYER4[py & 3][px & 3] / 16;
      const noise = hash2(px + variant * 31, py + variant * 17, variant);
      let hex = '#213d2b';

      if (terrain === TERRAIN.GRASS) {
        const pal = ['#162b1f', '#1d3827', '#244730', '#2d573a'];
        const val = (noise * 0.65 + bayer * 0.35) * pal.length;
        hex = pal[Math.min(pal.length - 1, Math.floor(val))];
        // Little moonlit grass blade highlights
        if (noise > 0.91) hex = '#3c6e49';
      } else if (terrain === TERRAIN.DIRT) {
        const pal = ['#36291e', '#453526', '#544230', '#634f3a'];
        // Wheel rut pattern
        const rut = Math.abs(py - 6) <= 1 || Math.abs(py - 10) <= 1 ? -0.18 : 0;
        const val = Math.max(0, noise * 0.6 + bayer * 0.4 + rut) * pal.length;
        hex = pal[Math.min(pal.length - 1, Math.floor(val))];
      } else if (terrain === TERRAIN.WOOD_FLOOR) {
        // Horizontal wooden barn floorboards with seams
        const seam = py % 4 === 0 || ((px + (py >> 2) * 7) % 11 === 0 && py % 4 !== 0);
        if (seam) hex = '#26180f';
        else {
          const pal = ['#4a311e', '#593b25', '#68472e'];
          hex = pal[Math.floor((bayer * 0.5 + noise * 0.5) * pal.length)];
        }
      } else if (terrain === TERRAIN.UFO_FLOOR) {
        // Alien alloy floor with glowing cyan micro-circuit seams
        const edge = Math.abs(px - 16) + Math.abs(py - 8) * 2;
        if (edge === 12 || (px === 16 && py > 3 && py < 12) || (py === 8 && px > 6 && px < 25)) {
          hex = visible ? '#2a6f75' : '#1b3d42';
        } else {
          const pal = ['#252f3d', '#2f3c4d', '#3a495e'];
          hex = pal[Math.floor((bayer * 0.6 + noise * 0.4) * pal.length)];
        }
      } else if (terrain === TERRAIN.SKYRANGER) {
        // Steel landing pad with yellow/black hazard chevrons along edges
        const edgeDist = Math.abs(px + 0.5 - 16) / 16 + Math.abs(py + 0.5 - 8) / 8;
        if (edgeDist > 0.82) {
          hex = ((px + py) >> 1) % 2 === 0 ? '#d9a426' : '#1c2026';
        } else if (px % 8 === 0 || py % 4 === 0) {
          hex = '#2a333d';
        } else {
          const pal = ['#394554', '#465466', '#526275'];
          hex = pal[Math.floor((bayer * 0.5 + noise * 0.5) * pal.length)];
        }
      } else if (terrain === TERRAIN.SCORCH) {
        const dist = Math.hypot((px - 16) / 10, (py - 8) / 5);
        if (dist < 0.7) {
          hex = noise > 0.93 && visible ? '#ff6b2b' : bayer > 0.5 ? '#151417' : '#1f1d21';
        } else {
          hex = bayer > 0.5 ? '#262326' : '#332d2b';
        }
      } else if (terrain === TERRAIN.ASPHALT) {
        const isDash = variant === 0 && py === 8 && px >= 10 && px <= 22;
        if (isDash) hex = '#c9a638';
        else if (noise > 0.92) hex = '#383f4a';
        else hex = bayer > 0.5 ? '#232830' : '#1b1f26';
      } else if (terrain === TERRAIN.CONCRETE) {
        const seam = px % 10 === 0 || py % 5 === 0;
        if (seam) hex = '#242b36';
        else if (noise > 0.92) hex = '#5a6473';
        else hex = bayer > 0.5 ? '#46505e' : '#3b4452';
      } else if (terrain === TERRAIN.WATER) {
        const ripple = (py === 5 || py === 11) && (px + variant * 4) % 7 < 3;
        if (ripple) hex = '#2c829e';
        else if (noise > 0.92) hex = '#3ea6c2';
        else hex = bayer > 0.5 ? '#123e57' : '#0c2c40';
      } else if (terrain === TERRAIN.BRIDGE) {
        const edge = Math.abs(px + 0.5 - 16) / 16 + Math.abs(py + 0.5 - 8) / 8;
        if (edge > 0.85) hex = ((px + py) >> 1) % 2 === 0 ? '#e6b12e' : '#1e242b';
        else if (py % 3 === 0) hex = '#232b36';
        else hex = bayer > 0.5 ? '#596778' : '#4a5766';
      }

      // Subtle dark night-tint + cool blue shadow shift when dim
      if (!visible) {
        const [r, g, b] = hexToRgb(hex);
        ctx.fillStyle = rgbStr(r * 0.38, g * 0.42, b * 0.54);
      } else {
        ctx.fillStyle = shadeHex(hex, dim);
      }
      ctx.fillRect(px * pxScale, py * pxScale, pxScale, pxScale);
    }
  }

  return c;
}

// ============================================================
// 2. PRE-BAKED 3D ISOMETRIC PIXEL-ART MAP OBJECTS (64x76)
// Anchor: bottom of diamond sits at y = 76, top of diamond at y = 44
// ============================================================
function drawPixelIsoBlock(ctx, ox, oy, heightPx, drawFacePixel, shrink = 1) {
  const hw = 16 - shrink;
  const hh = 8 - Math.floor(shrink / 2);
  const topY = oy - heightPx;

  // Draw top diamond face
  for (let dy = -hh; dy <= hh; dy++) {
    const span = Math.round(hw * (1 - Math.abs(dy) / (hh + 0.1)));
    for (let dx = -span; dx <= span; dx++) {
      const col = drawFacePixel('top', dx, dy, 0, span, hh);
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect((ox + dx) * 2, (topY + dy) * 2, 2, 2);
      }
    }
  }

  // Draw Left & Right extruded walls
  for (let h = 0; h <= heightPx; h++) {
    // Left face: dx from -hw to 0
    for (let dx = -hw; dx <= 0; dx++) {
      const yOff = Math.round(hh * (1 + dx / hw));
      const py = topY + yOff + h;
      const col = drawFacePixel('left', dx + hw, h, heightPx, hw, hh);
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect((ox + dx) * 2, py * 2, 2, 2);
      }
    }
    // Right face: dx from 1 to hw
    for (let dx = 1; dx <= hw; dx++) {
      const yOff = Math.round(hh * (1 - dx / hw));
      const py = topY + yOff + h;
      const col = drawFacePixel('right', dx, h, heightPx, hw, hh);
      if (col) {
        ctx.fillStyle = col;
        ctx.fillRect((ox + dx) * 2, py * 2, 2, 2);
      }
    }
  }
}

function bakeObjectSprite(objType, visible) {
  const c = makeCanvas(64, 76);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const f = visible ? 1.0 : 0.42;
  const ox = 16; // Center X in 32px grid
  const oy = 30; // Diamond center Y in 38px grid (bottom at 38 -> 76px)

  if (objType === OBJECT.WALL_BARN) {
    drawPixelIsoBlock(ctx, ox, oy, 17, (face, u, v, H) => {
      const bayer = BAYER4[Math.abs(v) & 3][Math.abs(u) & 3] / 16;
      if (face === 'top') {
        return shadeHex(bayer > 0.5 ? '#543022' : '#422419', f);
      }
      // Vertical wooden planks with horizontal cross-beam
      const plankSeam = u % 3 === 0;
      const crossBeam = v === 2 || v === H - 2;
      const base = face === 'left' ? '#7a3f2d' : '#572b1e';
      if (plankSeam) return shadeHex('#2b150e', f);
      if (crossBeam) return shadeHex(face === 'left' ? '#8c4c37' : '#633324', f);
      return shadeHex(bayer > 0.55 ? base : shadeHex(base, 0.86), f);
    }, 1);
  } else if (objType === OBJECT.WALL_STONE) {
    drawPixelIsoBlock(ctx, ox, oy, 7, (face, u, v) => {
      const bayer = BAYER4[Math.abs(v) & 3][Math.abs(u) & 3] / 16;
      if (face === 'top') {
        const mortar = (u + v) % 5 === 0;
        return shadeHex(mortar ? '#3a3f47' : bayer > 0.5 ? '#8d96a3' : '#767f8c', f);
      }
      const row = Math.floor(v / 3);
      const mortar = v % 3 === 0 || (u + row * 2) % 5 === 0;
      if (mortar) return shadeHex('#282c33', f);
      const base = face === 'left' ? '#7d8694' : '#5a616e';
      // Occasional moss pixel
      if (hash2(u, v, 9) > 0.9) return shadeHex('#3e6645', f);
      return shadeHex(bayer > 0.5 ? base : shadeHex(base, 0.85), f);
    }, 3);
  } else if (objType === OBJECT.HAY_BALE) {
    drawPixelIsoBlock(ctx, ox, oy, 7, (face, u, v) => {
      const n = hash2(u, v, 5);
      // Twine straps binding the bale
      if (face !== 'top' && (u === 4 || u === 9)) return shadeHex('#4f381c', f);
      if (face === 'top') return shadeHex(n > 0.5 ? '#deb852' : '#c79f3e', f);
      const base = face === 'left' ? '#c29938' : '#967426';
      return shadeHex(n > 0.55 ? base : shadeHex(base, 0.84), f);
    }, 4);
  } else if (objType === OBJECT.FENCE) {
    // Detailed pixel split-rail wooden fence
    const post = shadeHex('#5c3e26', f);
    const postHi = shadeHex('#785233', f);
    const rail = shadeHex('#8f6540', f);
    const railDark = shadeHex('#472f1c', f);
    // Left & right posts
    ctx.fillStyle = post;
    ctx.fillRect(14, 40, 6, 22);
    ctx.fillRect(44, 40, 6, 22);
    ctx.fillStyle = postHi;
    ctx.fillRect(14, 40, 2, 20);
    ctx.fillRect(44, 40, 2, 20);
    // Horizontal rails
    ctx.fillStyle = rail;
    ctx.fillRect(12, 44, 40, 4);
    ctx.fillRect(12, 52, 40, 4);
    ctx.fillStyle = railDark;
    ctx.fillRect(12, 48, 40, 2);
    ctx.fillRect(12, 56, 40, 2);
  } else if (objType === OBJECT.TREE) {
    // Pixel-art moonlit pine tree with Bayer-dithered foliage tiers
    // Trunk
    for (let y = 21; y <= 31; y++) {
      for (let x = 14; x <= 17; x++) {
        const isLit = x === 14;
        ctx.fillStyle = shadeHex(isLit ? '#63422b' : x === 17 ? '#2e1d12' : '#4a301e', f);
        ctx.fillRect(x * 2, y * 2, 2, 2);
      }
    }
    // 4 jagged foliage layers (cool moonlight from top-left!)
    const layers = [
      { cy: 20, rx: 11, ry: 5 },
      { cy: 15, rx: 9, ry: 4.5 },
      { cy: 10, rx: 7, ry: 4 },
      { cy: 6, rx: 4, ry: 3 },
    ];
    for (const L of layers) {
      for (let py = Math.floor(L.cy - L.ry); py <= Math.ceil(L.cy + L.ry); py++) {
        for (let px = Math.floor(16 - L.rx); px <= Math.ceil(16 + L.rx); px++) {
          const d = Math.hypot((px - 16) / L.rx, (py - L.cy) / L.ry);
          const jag = hash2(px, py, 12) * 0.25;
          if (d + jag > 1.05) continue;
          const bayer = BAYER4[py & 3][px & 3] / 16;
          // Top-left moonlight gradient
          const light = (16 - px) * 0.05 + (L.cy - py) * 0.08 + bayer * 0.4;
          let col = '#132e1f';
          if (light > 0.65) col = '#3d7d52';
          else if (light > 0.35) col = '#275938';
          else if (light > 0.1) col = '#1b422a';
          ctx.fillStyle = shadeHex(col, f);
          ctx.fillRect(px * 2, py * 2, 2, 2);
        }
      }
    }
  } else if (objType === OBJECT.UFO_WALL) {
    // Classic 1994 X-COM heavy gunmetal-violet alien alloy hull + glowing cyan strip
    drawPixelIsoBlock(ctx, ox, oy, 19, (face, u, v, H) => {
      const bayer = BAYER4[Math.abs(v) & 3][Math.abs(u) & 3] / 16;
      if (face === 'top') {
        if (Math.abs(u) + Math.abs(v) * 2 === 10) return shadeHex('#48f5e4', visible ? 0.85 : 0.3);
        return shadeHex(bayer > 0.5 ? '#6d7b99' : '#5b6882', f);
      }
      // Glowing cyan alien tech band in the middle of the hull
      if (v === 9) return visible ? '#5efce8' : '#215954';
      if (v === 8 || v === 10) return shadeHex('#283a4f', f);
      // Armored alloy panel seams & rivets
      if (u % 5 === 0 || v === 0 || v === H) return shadeHex('#232938', f);
      const base = face === 'left' ? '#687591' : '#4a546b';
      return shadeHex(bayer > 0.5 ? base : shadeHex(base, 0.88), f);
    }, 1);
  } else if (objType === OBJECT.UFO_DOOR_CLOSED) {
    drawPixelIsoBlock(ctx, ox, oy, 18, (face, u, v) => {
      const bayer = BAYER4[Math.abs(v) & 3][Math.abs(u) & 3] / 16;
      if (face === 'top') return shadeHex('#3d6e6e', f);
      // Glowing emerald alien iris-lock center strip
      if ((face === 'left' && u >= 6 && u <= 8 && v >= 4 && v <= 14) ||
          (face === 'right' && u >= 6 && u <= 8 && v >= 4 && v <= 14)) {
        return visible ? '#4dff9a' : '#1b5e38';
      }
      if (v % 4 === 0) return shadeHex('#182e2e', f);
      const base = face === 'left' ? '#3b6b6b' : '#284c4c';
      return shadeHex(bayer > 0.5 ? base : shadeHex(base, 0.85), f);
    }, 1);
  } else if (objType === OBJECT.UFO_CORE) {
    // Octagonal alien reactor pedestal (orb is drawn dynamically for pulsing glow!)
    drawPixelIsoBlock(ctx, ox, oy, 6, (face, u, v) => {
      const bayer = BAYER4[Math.abs(v) & 3][Math.abs(u) & 3] / 16;
      if (face === 'top') return shadeHex('#5c6f8a', f);
      if (u % 3 === 0) return visible ? '#38d9a9' : '#1b5e4c';
      return shadeHex(bayer > 0.5 ? '#435166' : '#323d4f', f);
    }, 4);
  } else if (objType === OBJECT.UFO_CONSOLE) {
    drawPixelIsoBlock(ctx, ox, oy, 10, (face, u, v) => {
      if (face === 'top') return visible ? '#38f0d8' : '#1a4242';
      if (v >= 2 && v <= 5 && u >= 3 && u <= 9) return visible ? '#5cff9d' : '#1b5e38';
      return shadeHex(face === 'left' ? '#435166' : '#303b4d', f);
    }, 5);
  } else if (objType === OBJECT.CRATE) {
    drawPixelIsoBlock(ctx, ox, oy, 8, (face, u, v) => {
      if (face === 'top') return shadeHex('#4f5e41', f);
      if (v === 4) return shadeHex('#d9a426', f);
      if (u === 0 || v === 0) return shadeHex('#283021', f);
      return shadeHex(face === 'left' ? '#586948' : '#414f36', f);
    }, 4);
  } else if (objType === OBJECT.TRACTOR) {
    drawPixelIsoBlock(ctx, ox, oy, 11, (face, u, v) => {
      if (v >= 7 && (u <= 4 || u >= 8)) return shadeHex('#191c21', f);
      if (face === 'top') return shadeHex('#c9382e', f);
      if (v === 2) return shadeHex('#e6c24c', f);
      return shadeHex(face === 'left' ? '#b82e25' : '#8a1e18', f);
    }, 3);
  } else if (objType === OBJECT.CAR) {
    drawPixelIsoBlock(ctx, ox, oy, 9, (face, u, v) => {
      if (face === 'top') return shadeHex('#26384d', f);
      if (v === 4) return shadeHex('#dce5f0', f);
      if (v >= 7) return shadeHex('#16191f', f);
      return shadeHex(face === 'left' ? '#364d69' : '#24354a', f);
    }, 2);
    // Roof red beacon pixel
    ctx.fillStyle = visible ? '#ff4d4f' : '#592020';
    ctx.fillRect(28, 28, 8, 4);
  } else if (objType === OBJECT.LAMP_POST) {
    ctx.fillStyle = shadeHex('#3e4754', f);
    ctx.fillRect(30, 14, 4, 48);
    ctx.fillRect(30, 14, 14, 4);
    ctx.fillStyle = visible ? '#ffd27d' : '#63512f';
    ctx.fillRect(40, 18, 6, 4);
  } else if (objType === OBJECT.MONOLITH) {
    drawPixelIsoBlock(ctx, ox, oy, 24, (face, u, v) => {
      if (face === 'top') return shadeHex('#1b2430', f);
      if (u === 5 || v === 8 || v === 16) return visible ? '#4dff9a' : '#1b5e38';
      return shadeHex(face === 'left' ? '#141c26' : '#0c1118', f);
    }, 6);
  } else if (objType === OBJECT.RUBBLE) {
    const chunks = [
      [18, 54, 10, 6, '#5c585e'],
      [34, 52, 10, 6, '#4a464d'],
      [24, 58, 12, 6, '#38353b'],
      [38, 57, 8, 5, '#6b5344'],
      [20, 52, 6, 4, '#7d7780'],
    ];
    for (const [rx, ry, rw, rh, col] of chunks) {
      ctx.fillStyle = shadeHex(col, f);
      ctx.fillRect(rx, ry, rw, rh);
    }
  }

  return c;
}

// ============================================================
// 3. DETAILED PIXEL-ART CHARACTER SPRITE MAPS (18x24 @ 2x = 36x48)
// ============================================================
const SOLDIER_STAND = [
  '..................',
  '......HHHHHH......',
  '.....HHHHHHHH.....',
  '.....HVVVVVHH.....',
  '.....HVVVVVHH.....',
  '......HHDDHH......',
  '....PPSSSSSSPP....',
  '...PPSSLLSSSSPP...',
  '...PPSSLLSSSSPP...',
  '...P.SSSSSSSS.P...',
  '.....SSDDDDSS..WW.',
  '....BBBBBBBBWWWWWW',
  '.....SSDDDDSS.WWW.',
  '.....SSSSSSSS.....',
  '.....SS....SS.....',
  '.....SS....SS.....',
  '.....DD....DD.....',
  '.....SS....SS.....',
  '.....KK....KK.....',
  '....KKK....KKK....',
  '....KKK....KKK....',
  '..................',
];

const SOLDIER_WALK = [
  '..................',
  '......HHHHHH......',
  '.....HHHHHHHH.....',
  '.....HVVVVVHH.....',
  '.....HVVVVVHH.....',
  '......HHDDHH......',
  '....PPSSSSSSPP....',
  '...PPSSLLSSSSPP...',
  '...PPSSLLSSSSPP...',
  '...P.SSSSSSSS.P...',
  '.....SSDDDDSS..WW.',
  '....BBBBBBBBWWWWWW',
  '.....SSDDDDSS.WWW.',
  '.....SSSSSSSS.....',
  '....SS......SS....',
  '...SS........SS...',
  '...DD........DD...',
  '..KKK........KKK..',
  '..KKK........KKK..',
  '..................',
  '..................',
  '..................',
];

const SOLDIER_KNEEL = [
  '..................',
  '..................',
  '..................',
  '..................',
  '......HHHHHH......',
  '.....HHHHHHHH.....',
  '.....HVVVVVHH.....',
  '.....HVVVVVHH.....',
  '......HHDDHH......',
  '....PPSSSSSSPP....',
  '...PPSSLLSSSSPPWW.',
  '...P.SSDDDDSSWWWWW',
  '.....BBBBBBBB.WWW.',
  '.....SSSSSSSS.....',
  '....SSSS..SSSS....',
  '....SS......SS....',
  '....DD......DD....',
  '...KKK.....KKKK...',
  '...KKK.....KKKK...',
  '..................',
  '..................',
  '..................',
];

const SECTOID_STAND = [
  '..................',
  '.....GGGGGGGG.....',
  '....GLLLLLLGGG....',
  '...GGLLLLGGGGGG...',
  '...GGGGGGGGGGGG...',
  '...GGEEGGEEGGGG...',
  '...GGEEGGEEGGGG...',
  '....GGGGGGGGGG....',
  '.....GGDDDDGG.....',
  '......GDDDDG......',
  '....CCDDDDDDCC....',
  '....CCDDDDDDCC....',
  '.....GDDDDDDG..PP.',
  '.....GDDDDDDGGPPPP',
  '......GDDDDG..PPP.',
  '......GG..GG......',
  '......GG..GG......',
  '......DD..DD......',
  '......GG..GG......',
  '.....GGG..GGG.....',
  '..................',
  '..................',
];

const SECTOID_WALK = [
  '..................',
  '.....GGGGGGGG.....',
  '....GLLLLLLGGG....',
  '...GGLLLLGGGGGG...',
  '...GGGGGGGGGGGG...',
  '...GGEEGGEEGGGG...',
  '...GGEEGGEEGGGG...',
  '....GGGGGGGGGG....',
  '.....GGDDDDGG.....',
  '......GDDDDG......',
  '....CCDDDDDDCC....',
  '....CCDDDDDDCC....',
  '.....GDDDDDDG..PP.',
  '.....GDDDDDDGGPPPP',
  '......GDDDDG..PPP.',
  '.....GG....GG.....',
  '....GG......GG....',
  '...DDD......DDD...',
  '...GGG......GGG...',
  '..................',
  '..................',
  '..................',
];

// ============================================================
// ATLAS CACHE MANAGER
// ============================================================
class PixelAtlas {
  constructor() {
    this.terrainCache = new Map();
    this.objectCache = new Map();
    this.unitCache = new Map();
  }

  getTerrain(terrain, variant, visible) {
    const key = `${terrain}_${variant % 4}_${visible ? 1 : 0}`;
    if (!this.terrainCache.has(key)) {
      this.terrainCache.set(key, bakeTerrainTile(terrain, variant % 4, visible));
    }
    return this.terrainCache.get(key);
  }

  getObject(objType, visible) {
    const key = `${objType}_${visible ? 1 : 0}`;
    if (!this.objectCache.has(key)) {
      this.objectCache.set(key, bakeObjectSprite(objType, visible));
    }
    return this.objectCache.get(key);
  }

  getSoldier(unit, pose, flipX) {
    const key = `sol_${unit.id}_${pose}_${flipX ? 1 : 0}`;
    if (!this.unitCache.has(key)) {
      const suit = unit.suitColor || '#3a6ea5';
      const weaponCol =
        unit.weaponId === 'laser'
          ? '#ff4d4f'
          : unit.weaponId === 'cannon'
          ? '#ff922b'
          : '#38414d';
      const pal = {
        H: '#cfd8e3', // Helmet light
        V: unit.visorColor || '#7ce8ff', // Visor
        S: suit, // Main armor
        L: shadeHex(suit, 1.3), // Chest highlight
        P: shadeHex(suit, 1.15), // Shoulder pauldrons
        D: shadeHex(suit, 0.65), // Dark armor shadow
        B: '#232830', // Belt
        K: '#1a1e24', // Boots
        W: weaponCol, // Weapon
      };
      const map = pose === 'kneel' ? SOLDIER_KNEEL : pose === 'walk' ? SOLDIER_WALK : SOLDIER_STAND;
      this.unitCache.set(key, renderPixelMap(map, pal, 2, flipX));
    }
    return this.unitCache.get(key);
  }

  getSectoid(isLeader, pose, flipX) {
    const key = `sct_${isLeader ? 1 : 0}_${pose}_${flipX ? 1 : 0}`;
    if (!this.unitCache.has(key)) {
      const pal = {
        G: '#9ab0a2', // Alien skin mid
        L: '#c2d9cb', // Skull moonlight highlight
        D: '#6a7d71', // Shaded alien skin
        E: '#070a0d', // Huge black alien eyes
        C: isLeader ? '#c93855' : '#7b8f83', // Leader crimson shoulder crest
        P: isLeader ? '#00ff9d' : '#39ff14', // Glowing plasma weapon
      };
      const map = pose === 'walk' ? SECTOID_WALK : SECTOID_STAND;
      this.unitCache.set(key, renderPixelMap(map, pal, 2, flipX));
    }
    return this.unitCache.get(key);
  }
}

export const pixelAtlas = new PixelAtlas();
