// UFO: SECTOR 94 — HD-2D Pixel-Art Textures & 3D Materials (NearestFilter Crisp Pixels)
import * as THREE from 'three';
import { TERRAIN, OBJECT } from '../engine/constants.js';
import { ART_MANIFEST, assetUrl } from './artManifest.js';

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function hash2(x, y, seed = 0) {
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

function makePixelTexture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function paintCanvas(size, painter) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  painter(ctx, size);
  return c;
}

// ============================================================
// SQUARE PIXEL-ART TEXTURES FOR 3D FLOOR & BLOCK FACES (16x16)
// ============================================================
function createTerrainCanvas(terrain, variant) {
  return paintCanvas(16, (ctx, S) => {
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const b = BAYER4[y & 3][x & 3] / 16;
        const n = hash2(x + variant * 19, y + variant * 29, variant + 1);
        let col = '#254a31';

        if (terrain === TERRAIN.GRASS) {
          const pal = ['#1a3524', '#21422c', '#295236', '#336340'];
          col = pal[Math.min(3, Math.floor((n * 0.65 + b * 0.35) * 4))];
          if (n > 0.91) col = '#4a8557';
          else if (n < 0.06) col = '#13261a';
        } else if (terrain === TERRAIN.DIRT) {
          const pal = ['#453324', '#543f2c', '#634c36', '#73583f'];
          const rut = y === 4 || y === 11 ? -0.2 : 0;
          col = pal[Math.max(0, Math.min(3, Math.floor((n * 0.6 + b * 0.4 + rut) * 4)))];
        } else if (terrain === TERRAIN.WOOD_FLOOR) {
          const seam = y % 4 === 0 || ((x + (y >> 2) * 5) % 9 === 0 && y % 4 !== 0);
          col = seam ? '#2b1a0f' : b > 0.5 ? '#6e492c' : '#5c3c23';
        } else if (terrain === TERRAIN.UFO_FLOOR) {
          const border = x === 0 || y === 0 || x === S - 1 || y === S - 1;
          const circuit = (x === 7 || x === 8) && y > 3 && y < 12;
          if (border) col = '#1c2430';
          else if (circuit) col = '#2f9e9e';
          else col = b > 0.5 ? '#3b4a5e' : '#2f3c4d';
        } else if (terrain === TERRAIN.SKYRANGER) {
          const isEdge = x <= 1 || x >= S - 2 || y <= 1 || y >= S - 2;
          if (isEdge) col = ((x + y) >> 1) % 2 === 0 ? '#f0b429' : '#1b1f26';
          else if (x % 6 === 0 || y % 6 === 0) col = '#2d3745';
          else col = b > 0.5 ? '#4f5e70' : '#404e5e';
        } else if (terrain === TERRAIN.SCORCH) {
          const d = Math.hypot(x - 7.5, y - 7.5) / 8;
          if (d < 0.55) col = n > 0.92 ? '#ff6b2b' : b > 0.5 ? '#18161a' : '#232024';
          else col = b > 0.5 ? '#2d2829' : '#3b3330';
        } else if (terrain === TERRAIN.ASPHALT) {
          const isDash = variant === 0 && y === 7 && x >= 3 && x <= 11;
          if (isDash) col = '#c9a638';
          else if (n > 0.92) col = '#3c434f';
          else col = b > 0.5 ? '#252a33' : '#1d222a';
        } else if (terrain === TERRAIN.CONCRETE) {
          const seam = x === 0 || y === 0 || (x === 8 && y % 2 === 0);
          if (seam) col = '#252c36';
          else if (n > 0.93) col = '#5c6673';
          else if (n < 0.06) col = '#323a45';
          else col = b > 0.5 ? '#48525e' : '#3d4652';
        } else if (terrain === TERRAIN.WATER) {
          const ripple = (y === 4 || y === 11) && (x + variant * 3) % 6 < 3;
          if (ripple) col = '#2c829e';
          else if (n > 0.92) col = '#40a8c4';
          else col = b > 0.5 ? '#123e57' : '#0d2e42';
        } else if (terrain === TERRAIN.BRIDGE) {
          const rail = x === 0 || x === 15;
          const slat = y % 3 === 0;
          if (rail) col = y % 4 < 2 ? '#e6b12e' : '#1e242b';
          else if (slat) col = '#232b36';
          else col = b > 0.5 ? '#596778' : '#4a5766';
        }

        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

function createWallCanvas(kind) {
  return paintCanvas(16, (ctx, S) => {
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const b = BAYER4[y & 3][x & 3] / 16;
        const n = hash2(x, y, kind.length);
        let col = '#666';

        if (kind === OBJECT.WALL_BARN) {
          if (x % 4 === 0) col = '#2e160e';
          else if (y === 1 || y === 14) col = '#9c523b';
          else col = b > 0.5 ? '#82412d' : '#6e3423';
        } else if (kind === OBJECT.WALL_STONE) {
          const row = Math.floor(y / 4);
          const mortar = y % 4 === 0 || (x + row * 3) % 6 === 0;
          if (mortar) col = '#2c313a';
          else if (n > 0.88) col = '#4a7a52'; // Moss pixel
          else col = b > 0.5 ? '#919ba8' : '#747e8c';
        } else if (kind === OBJECT.HAY_BALE) {
          if (x === 4 || x === 11) col = '#593d1c'; // Twine
          else col = n > 0.5 ? '#e6bf55' : '#c99f38';
        } else if (kind === OBJECT.FENCE) {
          col = b > 0.5 ? '#8f653e' : '#734f2f';
        } else if (kind === OBJECT.UFO_WALL) {
          if (y === 7 || y === 8) col = '#52fff0'; // Glowing alien seam
          else if (y === 6 || y === 9) col = '#223142';
          else if (x % 6 === 0 || y === 0 || y === 15) col = '#2a3242';
          else col = b > 0.5 ? '#6e7c9c' : '#586580';
        } else if (kind === OBJECT.UFO_DOOR_CLOSED) {
          if (x >= 6 && x <= 9 && y >= 2 && y <= 13) col = '#4dff9a';
          else if (y % 4 === 0) col = '#1b3636';
          else col = b > 0.5 ? '#3d7070' : '#2c5454';
        } else if (kind === OBJECT.UFO_CONSOLE) {
          if (x >= 3 && x <= 12 && y >= 3 && y <= 8) {
            col = (x + y) % 3 === 0 ? '#5cff9d' : '#22b8cf';
          } else if (y === 11 && x % 2 === 0) col = '#ffd43b';
          else col = b > 0.5 ? '#435166' : '#303b4d';
        } else if (kind === OBJECT.CRATE) {
          const border = x <= 1 || x >= 14 || y <= 1 || y >= 14;
          const stripe = y === 7 || y === 8;
          if (border) col = '#2b3324';
          else if (stripe && x > 3 && x < 12) col = '#d9a426';
          else col = b > 0.5 ? '#556646' : '#46543a';
        } else if (kind === OBJECT.TRACTOR) {
          const grill = y >= 10 && x >= 4 && x <= 11 && x % 2 === 0;
          if (grill) col = '#1c1f24';
          else if (y === 3) col = '#e6c24c';
          else col = b > 0.5 ? '#b82e25' : '#96221b';
        } else if (kind === OBJECT.CAR) {
          if (y === 7 || y === 8) col = '#d9e2ec';
          else if (y < 4) col = '#1a2533';
          else col = b > 0.5 ? '#31445c' : '#26354a';
        } else if (kind === OBJECT.LAMP_POST) {
          col = b > 0.5 ? '#48525e' : '#323a45';
        } else if (kind === OBJECT.MONOLITH) {
          const glyph =
            (x === 7 || x === 8) && y >= 2 && y <= 13
              ? (y % 3 !== 0)
              : (y === 5 || y === 10) && x >= 4 && x <= 11;
          if (glyph) col = '#4dff9a';
          else if (x === 0 || x === 15) col = '#1d2730';
          else col = b > 0.5 ? '#121821' : '#0b0f17';
        } else if (kind === OBJECT.RUBBLE) {
          col = n > 0.6 ? '#6b6770' : n > 0.25 ? '#4a474f' : '#2e2b30';
        }

        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
}

function createUfoEmissiveCanvas(kind) {
  return paintCanvas(16, (ctx, S) => {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, S, S);
    if (kind === OBJECT.UFO_WALL) {
      ctx.fillStyle = '#4afce8';
      ctx.fillRect(0, 7, S, 2);
    } else if (kind === OBJECT.UFO_DOOR_CLOSED) {
      ctx.fillStyle = '#39ff9a';
      ctx.fillRect(6, 2, 4, 12);
    } else if (kind === TERRAIN.UFO_FLOOR) {
      ctx.fillStyle = '#1b7a7a';
      ctx.fillRect(7, 4, 2, 8);
    } else if (kind === OBJECT.UFO_CONSOLE) {
      ctx.fillStyle = '#38f0d8';
      ctx.fillRect(3, 3, 10, 6);
    } else if (kind === OBJECT.MONOLITH) {
      ctx.fillStyle = '#39ff9a';
      ctx.fillRect(7, 2, 2, 12);
      ctx.fillRect(4, 5, 8, 1);
      ctx.fillRect(4, 10, 8, 1);
    }
  });
}

export function createDropshipHullTexture() {
  const c = paintCanvas(16, (ctx, S) => {
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const b = BAYER4[y & 3][x & 3] / 16;
        let col = b > 0.5 ? '#4c5c70' : '#3f4d5e';
        if (x === 0 || y === 0 || y === 8) col = '#232c38';
        else if (y === 12 || y === 13) col = '#e6b12e'; // S-94 tactical stripe
        else if (x % 6 === 0 && y % 4 === 0) col = '#6f8299'; // Rivets
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  });
  return makePixelTexture(c);
}

// Detailed 24x34 transparent pixel-art Pine Tree billboard for HD-2D cut-out look!
function createTreeBillboardTexture() {
  const c = document.createElement('canvas');
  c.width = 24;
  c.height = 34;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  // Trunk
  for (let y = 24; y < 34; y++) {
    for (let x = 10; x <= 13; x++) {
      ctx.fillStyle = x === 10 ? '#6e4930' : x === 13 ? '#2d1c12' : '#4f3320';
      ctx.fillRect(x, y, 1, 1);
    }
  }

  // 4 layered pine tiers with moonlight highlights
  const tiers = [
    { cy: 22, rx: 10, ry: 4.5 },
    { cy: 16, rx: 8.5, ry: 4.2 },
    { cy: 10, rx: 6.5, ry: 3.8 },
    { cy: 5, rx: 4, ry: 3 },
  ];
  for (const T of tiers) {
    for (let y = Math.max(0, Math.floor(T.cy - T.ry)); y <= Math.min(30, Math.ceil(T.cy + T.ry)); y++) {
      for (let x = Math.max(0, Math.floor(12 - T.rx)); x <= Math.min(23, Math.ceil(12 + T.rx)); x++) {
        const d = Math.hypot((x - 12) / T.rx, (y - T.cy) / T.ry);
        const jag = hash2(x, y, 7) * 0.28;
        if (d + jag > 1.05) continue;
        const b = BAYER4[y & 3][x & 3] / 16;
        const lit = (12 - x) * 0.06 + (T.cy - y) * 0.08 + b * 0.42;
        let col = '#143020';
        if (lit > 0.68) col = '#4a9462';
        else if (lit > 0.36) col = '#2d6941';
        else if (lit > 0.08) col = '#1e4a2e';
        ctx.fillStyle = col;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }
  return makePixelTexture(c);
}

// Corpse decal texture for 3D ground
function createCorpseTexture(team, suitColor = '#3a6ea5') {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  if (team === 'alien') {
    ctx.fillStyle = 'rgba(42, 230, 100, 0.65)';
    ctx.fillRect(3, 5, 10, 6);
    ctx.fillStyle = '#7b8f82';
    ctx.fillRect(2, 6, 8, 4);
    ctx.fillStyle = '#a8bfb0';
    ctx.fillRect(10, 5, 4, 5);
    ctx.fillStyle = '#070a0d';
    ctx.fillRect(12, 6, 1, 2);
  } else {
    ctx.fillStyle = 'rgba(180, 28, 36, 0.65)';
    ctx.fillRect(3, 5, 10, 6);
    ctx.fillStyle = suitColor;
    ctx.fillRect(2, 6, 8, 4);
    ctx.fillStyle = '#d5dfe8';
    ctx.fillRect(10, 6, 4, 4);
  }
  return makePixelTexture(c);
}

export class HD2DMaterialLibrary {
  constructor() {
    this.terrainMats = new Map();
    this.objectMats = new Map();
    this.propSpriteMats = new Map();
    this.unitTextures = new Map();
    this.corpseMats = new Map();
    this.textureLoader = new THREE.TextureLoader();
    this.treeTexture = createTreeBillboardTexture();

    // Preload all 5 animation frames (idle, walk1, walk2, kneel, shoot) for all 8 units
    const spriteKeys = [
      'sol_1',
      'sol_2',
      'sol_3',
      'sol_4',
      'sectoid',
      'sectoid_leader',
      'muton',
      'floater',
    ];
    const poses = ['idle', 'walk1', 'walk2', 'kneel', 'shoot'];
    for (const sk of spriteKeys) {
      for (const pose of poses) {
        this._loadUnitTexture(sk, pose);
      }
    }
    this.treeMatVisible = new THREE.MeshStandardMaterial({
      map: this.treeTexture,
      transparent: false,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.88,
      metalness: 0.02,
    });
    this.treeMatDim = new THREE.MeshStandardMaterial({
      map: this.treeTexture,
      color: new THREE.Color('#3b465c'),
      transparent: false,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.95,
    });
  }

  _loadArtTexture(relPath) {
    if (!this.artTextures) this.artTextures = new Map();
    if (!this.artTextures.has(relPath)) {
      const tex = this.textureLoader.load(assetUrl(relPath));
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.artTextures.set(relPath, tex);
    }
    return this.artTextures.get(relPath);
  }

  getTerrainMaterial(terrain, variant, stateMode) {
    // stateMode: 'visible' | 'explored' | 'unexplored'
    if (stateMode === 'unexplored') {
      if (!this.unexploredMat) {
        this.unexploredMat = new THREE.MeshBasicMaterial({ color: 0x05080e });
      }
      return this.unexploredMat;
    }

    const v = variant % 3;
    const key = `${terrain}_${v}_${stateMode}`;
    if (!this.terrainMats.has(key)) {
      const tex =
        terrain === TERRAIN.UFO_FLOOR
          ? this._loadArtTexture('ufo-art/ufo_floor_tex.jpg')
          : makePixelTexture(createTerrainCanvas(terrain, v));
      const opts = {
        map: tex,
        roughness: terrain === TERRAIN.UFO_FLOOR || terrain === TERRAIN.SKYRANGER ? 0.45 : 0.92,
        metalness: terrain === TERRAIN.UFO_FLOOR ? 0.55 : terrain === TERRAIN.SKYRANGER ? 0.35 : 0.04,
      };
      if (stateMode === 'explored') {
        opts.color = new THREE.Color('#3c485e');
      } else if (terrain === TERRAIN.UFO_FLOOR) {
        opts.emissive = new THREE.Color('#2ef2c8');
        opts.emissiveMap = makePixelTexture(createUfoEmissiveCanvas(TERRAIN.UFO_FLOOR));
        opts.emissiveIntensity = 0.55;
      }
      this.terrainMats.set(key, new THREE.MeshStandardMaterial(opts));
    }
    return this.terrainMats.get(key);
  }

  getObjectMaterial(objType, visible) {
    const key = `${objType}_${visible ? 1 : 0}`;
    if (!this.objectMats.has(key)) {
      const tex =
        objType === OBJECT.UFO_WALL
          ? this._loadArtTexture('ufo-art/ufo_hull_tex.jpg')
          : makePixelTexture(createWallCanvas(objType));
      const isMetal =
        objType === OBJECT.UFO_WALL ||
        objType === OBJECT.UFO_DOOR_CLOSED ||
        objType === OBJECT.UFO_CONSOLE ||
        objType === OBJECT.CAR ||
        objType === OBJECT.TRACTOR;
      const opts = {
        map: tex,
        roughness: isMetal ? 0.42 : objType === OBJECT.MONOLITH ? 0.28 : 0.88,
        metalness: isMetal ? 0.55 : objType === OBJECT.MONOLITH ? 0.4 : 0.05,
      };
      if (!visible) {
        opts.color = new THREE.Color('#3c485e');
      } else if (
        objType === OBJECT.UFO_WALL ||
        objType === OBJECT.UFO_DOOR_CLOSED ||
        objType === OBJECT.UFO_CONSOLE ||
        objType === OBJECT.MONOLITH
      ) {
        opts.emissive = new THREE.Color(
          objType === OBJECT.UFO_DOOR_CLOSED || objType === OBJECT.MONOLITH ? '#39ff9a' : '#4afce8'
        );
        opts.emissiveMap = makePixelTexture(createUfoEmissiveCanvas(objType));
        opts.emissiveIntensity = objType === OBJECT.MONOLITH ? 1.85 : 1.15;
      }
      this.objectMats.set(key, new THREE.MeshStandardMaterial(opts));
    }
    return this.objectMats.get(key);
  }

  _loadUnitTexture(spriteKey, pose = 'idle') {
    const cacheKey = `${spriteKey}_${pose}`;
    if (!this.unitTextures.has(cacheKey)) {
      const file = pose === 'idle' ? `${spriteKey}.png` : `${spriteKey}_${pose}.png`;
      const tex = this.textureLoader.load(assetUrl(`ufo-art/sprites/${file}`));
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.unitTextures.set(cacheKey, tex);
    }
    return this.unitTextures.get(cacheKey);
  }

  getUnitTexture(unit, pose = 'idle') {
    let spriteKey;
    if (unit.team === 'xcom') {
      if (unit.chitinUpgraded) {
        const isFemale = unit.gender === 'f' || (unit.portraitId || unit.id) === 'sol_3';
        spriteKey = isFemale ? 'chitin_f' : 'chitin_m';
      } else {
        spriteKey = unit.portraitId || unit.id;
      }
    } else if (unit.team === 'civilian') {
      return this._loadUnitTexture(unit.species || 'civilian', 'idle');
    } else {
      spriteKey = unit.species || (unit.isLeader ? 'sectoid_leader' : 'sectoid');
    }
    return this._loadUnitTexture(spriteKey, pose);
  }

  getUnitMaterial(unit) {
    const tex = this.getUnitTexture(unit, 'idle');
    return new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.06,
      emissive: unit.team === 'alien' ? new THREE.Color('#0c2414') : new THREE.Color('#101928'),
      emissiveIntensity: 0.55,
    });
  }

  getCorpseMaterial(team, suitColor) {
    const key = `${team}_${suitColor || ''}`;
    if (!this.corpseMats.has(key)) {
      const tex = createCorpseTexture(team, suitColor);
      this.corpseMats.set(
        key,
        new THREE.MeshStandardMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.25,
          roughness: 0.9,
          depthWrite: false,
        })
      );
    }
    return this.corpseMats.get(key);
  }

  getPropSpriteMaterial(objType, visible) {
    if (!ART_MANIFEST.props[objType]) return null;
    const key = `prop_${objType}_${visible ? 1 : 0}`;
    if (!this.propSpriteMats.has(key)) {
      const tex = this.textureLoader.load(assetUrl(`ufo-art/sprites/prop_${objType}.png`));
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.propSpriteMats.set(
        key,
        new THREE.MeshStandardMaterial({
          map: tex,
          color: visible ? new THREE.Color('#ffffff') : new THREE.Color('#425066'),
          alphaTest: 0.45,
          side: THREE.DoubleSide,
          roughness: 0.72,
          metalness: 0.08,
          emissive:
            objType === OBJECT.MONOLITH || objType === OBJECT.UFO_CONSOLE
              ? new THREE.Color('#133b2a')
              : new THREE.Color('#0c121c'),
          emissiveIntensity: visible ? 0.55 : 0.15,
        })
      );
    }
    return this.propSpriteMats.get(key);
  }

  getDropshipSpriteMaterial() {
    if (!ART_MANIFEST.falcao1) return null;
    if (!this.dropshipSpriteMat) {
      const tex = this.textureLoader.load(assetUrl('ufo-art/sprites/falcao1.png'));
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.dropshipSpriteMat = new THREE.MeshStandardMaterial({
        map: tex,
        alphaTest: 0.45,
        side: THREE.DoubleSide,
        roughness: 0.65,
        metalness: 0.15,
        emissive: new THREE.Color('#0e1a26'),
        emissiveIntensity: 0.45,
      });
    }
    return this.dropshipSpriteMat;
  }
}
