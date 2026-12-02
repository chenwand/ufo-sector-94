// UFO: SECTOR 94 — HD-2D Pixel-Art 3D VFX System (Animated Fire, Rising Smoke, Multi-Stage Explosions, Sparks, Flares)
import * as THREE from 'three';
import { MAP_SIZE } from '../engine/constants.js';

function makePixelTex(size, painter) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  painter(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// 4-frame crisp 16x16 pixel-art dancing flames
function createFireTextures() {
  const frames = [];
  const offsets = [
    [0, -1, 1, 0],
    [1, 0, -1, 1],
    [-1, 1, 0, -1],
    [0, 1, -1, 0],
  ];
  for (let f = 0; f < 4; f++) {
    const off = offsets[f];
    frames.push(
      makePixelTex(16, (ctx) => {
        // Outer crimson flame tongues
        ctx.fillStyle = '#c92418';
        ctx.fillRect(3, 9, 10, 6);
        ctx.fillRect(4 + off[0], 6, 8, 5);
        ctx.fillRect(5 + off[1], 3, 6, 4);
        ctx.fillRect(7 + off[2], 1, 2, 3);
        ctx.fillRect(2 + off[3], 10, 2, 4);
        ctx.fillRect(12 + off[0], 10, 2, 4);

        // Mid blazing orange body
        ctx.fillStyle = '#ff7b1c';
        ctx.fillRect(4, 10, 8, 5);
        ctx.fillRect(5 + off[0], 7, 6, 5);
        ctx.fillRect(6 + off[1], 4, 4, 4);
        ctx.fillRect(6 + off[2], 2, 2, 2);

        // Hot yellow core
        ctx.fillStyle = '#ffd93d';
        ctx.fillRect(5, 11, 6, 4);
        ctx.fillRect(6 + off[0], 8, 4, 4);
        ctx.fillRect(7 + off[1], 6, 2, 3);

        // White-hot base center
        ctx.fillStyle = '#fff9d6';
        ctx.fillRect(6, 12, 4, 3);
        ctx.fillRect(7, 10, 2, 2);

        // Detached dancing pixel spark above flame
        ctx.fillStyle = f % 2 === 0 ? '#ffd93d' : '#ff7b1c';
        ctx.fillRect(4 + ((f * 3) % 8), 1 + (f % 2), 1, 1);
      })
    );
  }
  return frames;
}

// 3-frame volumetric pixel smoke puffs (dark charcoal -> slate -> pale ash)
function createSmokeTextures() {
  const palettes = [
    ['#1e232b', '#2f3742', '#444f5e'], // Dark oil/fire smoke
    ['#363f4a', '#535f6e', '#768496'], // Mid tactical smoke
    ['#5d6978', '#8391a3', '#a9b7c7'], // Pale rising wisp
  ];
  return palettes.map((pal) =>
    makePixelTex(16, (ctx) => {
      const blobs = [
        [8, 8, 6.2],
        [5, 9, 4.2],
        [11, 9, 4.2],
        [7, 5, 4.0],
        [10, 6, 3.6],
      ];
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          let best = 99;
          for (const [bx, by, br] of blobs) {
            const d = Math.hypot(x + 0.5 - bx, y + 0.5 - by) / br;
            if (d < best) best = d;
          }
          if (best > 1.0) continue;
          const bayer = ((x & 1) * 2 + (y & 1)) * 0.08;
          const lit = (8 - x) * 0.03 + (8 - y) * 0.04 + bayer;
          ctx.fillStyle = lit > 0.2 ? pal[2] : lit > -0.05 ? pal[1] : pal[0];
          ctx.fillRect(x, y, 1, 1);
        }
      }
    })
  );
}

// 3-stage pixel fireball blast textures
function createBlastTextures() {
  const stages = [
    { outer: '#ff922b', mid: '#ffe066', core: '#ffffff' },
    { outer: '#d92b1a', mid: '#ff7b1c', core: '#ffe875' },
    { outer: '#3b1c1c', mid: '#a62619', core: '#ff6b2b' },
  ];
  return stages.map((st, idx) =>
    makePixelTex(16, (ctx) => {
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 16; x++) {
          const dx = x + 0.5 - 8;
          const dy = y + 0.5 - 8;
          const ang = Math.atan2(dy, dx);
          const spike = 1 + Math.sin(ang * 7 + idx * 2) * 0.16;
          const d = Math.hypot(dx, dy) / (7.2 * spike);
          if (d > 1.0) continue;
          ctx.fillStyle = d < 0.42 ? st.core : d < 0.74 ? st.mid : st.outer;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    })
  );
}

function createSparkTexture() {
  return makePixelTex(8, (ctx) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(3, 1, 2, 6);
    ctx.fillRect(1, 3, 6, 2);
    ctx.fillStyle = '#fff5cc';
    ctx.fillRect(2, 2, 4, 4);
  });
}

export class HD2DVfxSystem {
  constructor(scene) {
    this.scene = scene;
    this.fireTextures = createFireTextures();
    this.smokeTextures = createSmokeTextures();
    this.blastTextures = createBlastTextures();
    this.sparkTexture = createSparkTexture();

    this.particles = [];
    this.shockwaves = [];
    this.fireTiles = new Map(); // "x,y" -> { group, flames }
    this.flareTiles = new Map(); // "x,y" -> { group }

    // Reusable 3D dynamic flickering PointLights for fires & flares (huge HD-2D atmosphere!)
    this.fireLights = [];
    for (let i = 0; i < 5; i++) {
      const pl = new THREE.PointLight('#ff6b1a', 0, 8.5, 1.6);
      pl.position.set(0, 0.9, 0);
      this.scene.add(pl);
      this.fireLights.push(pl);
    }

    this.unitPlane = new THREE.PlaneGeometry(1, 1);
    this.shakeAmount = 0;
    this.shakeOffset = new THREE.Vector3();
    this._emitTimer = 0;
  }

  addScreenShake(amount) {
    this.shakeAmount = Math.min(0.65, Math.max(this.shakeAmount, amount));
  }

  // Spawn a single 3D pixel-art billboard particle
  _spawnParticle(opts) {
    if (this.particles.length > 260) {
      const oldest = this.particles.shift();
      this.scene.remove(oldest.mesh);
      oldest.mesh.material.dispose();
    }

    const mat = new THREE.MeshBasicMaterial({
      map: opts.texture,
      color: opts.color || 0xffffff,
      transparent: true,
      opacity: opts.opacity ?? 1,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(this.unitPlane, mat);
    mesh.position.set(opts.x, opts.y, opts.z);
    mesh.scale.setScalar(opts.scaleStart || 0.4);
    this.scene.add(mesh);

    this.particles.push({
      mesh,
      vx: opts.vx || 0,
      vy: opts.vy || 0,
      vz: opts.vz || 0,
      gravity: opts.gravity || 0,
      drag: opts.drag ?? 0.98,
      bounce: opts.bounce || 0,
      scaleStart: opts.scaleStart || 0.4,
      scaleEnd: opts.scaleEnd ?? opts.scaleStart ?? 0.4,
      age: 0,
      life: opts.life || 0.8,
      startOpacity: opts.opacity ?? 1,
      textures: opts.textures || null,
    });
  }

  // Multi-stage cinematic HD-2D explosion (flash, ground shockwave, fireballs, gravity sparks, smoke plume!)
  spawnExplosion(x, z, radius = 2.3) {
    this.addScreenShake(radius > 2.6 ? 0.55 : 0.35);

    // 1. Expanding fiery 3D ground shockwave ring
    const ringGeo = new THREE.RingGeometry(0.18, 0.36, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffae42,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(x, 0.06, z);
    this.scene.add(ring);
    this.shockwaves.push({
      mesh: ring,
      age: 0,
      life: 0.42,
      maxScale: radius * 2.5,
    });

    // 2. Layered pixel-art fireball billows
    const fireballCount = Math.round(7 + radius * 2.5);
    for (let i = 0; i < fireballCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() * radius * 0.55;
      const isCore = i < 3;
      this._spawnParticle({
        x: x + Math.cos(ang) * dist,
        y: 0.3 + Math.random() * 0.5,
        z: z + Math.sin(ang) * dist,
        vx: Math.cos(ang) * (0.8 + Math.random() * 1.8),
        vy: 1.4 + Math.random() * 2.4,
        vz: Math.sin(ang) * (0.8 + Math.random() * 1.8),
        drag: 0.91,
        scaleStart: isCore ? 0.85 : 0.5,
        scaleEnd: isCore ? 2.35 : 1.55,
        life: 0.38 + Math.random() * 0.35,
        texture: this.blastTextures[0],
        textures: this.blastTextures,
        additive: isCore,
        opacity: 0.96,
      });
    }

    // 3. Flying pixel sparks & fiery shrapnel with real 3D gravity + ground bounce!
    const sparkCount = Math.round(28 + radius * 8);
    for (let i = 0; i < sparkCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 5.8;
      this._spawnParticle({
        x: x + (Math.random() - 0.5) * 0.4,
        y: 0.25 + Math.random() * 0.4,
        z: z + (Math.random() - 0.5) * 0.4,
        vx: Math.cos(ang) * spd,
        vy: 3.5 + Math.random() * 5.5,
        vz: Math.sin(ang) * spd,
        gravity: 13.5,
        drag: 0.985,
        bounce: 0.45,
        scaleStart: 0.16 + Math.random() * 0.14,
        scaleEnd: 0.04,
        life: 0.6 + Math.random() * 0.65,
        texture: this.sparkTexture,
        color: i % 3 === 0 ? 0xfff3b0 : i % 3 === 1 ? 0xff922b : 0xff4d29,
        additive: true,
        opacity: 1,
      });
    }

    // 4. Rising dark mushroom smoke plume
    const smokeCount = Math.round(10 + radius * 3);
    for (let i = 0; i < smokeCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.random() * radius * 0.65;
      this._spawnParticle({
        x: x + Math.cos(ang) * dist,
        y: 0.4 + Math.random() * 0.7,
        z: z + Math.sin(ang) * dist,
        vx: Math.cos(ang) * 0.4 + 0.25,
        vy: 0.8 + Math.random() * 1.1,
        vz: Math.sin(ang) * 0.4,
        drag: 0.96,
        scaleStart: 0.65,
        scaleEnd: 2.1,
        life: 1.4 + Math.random() * 1.1,
        texture: this.smokeTextures[i % 2],
        opacity: 0.72,
      });
    }
  }

  // Gunshot / laser / plasma / wall debris impact sparks!
  spawnImpact(x, z, kind = 'rifle') {
    if (kind === 'heavy') this.addScreenShake(0.16);
    else if (kind === 'plasma') this.addScreenShake(0.09);

    const colorMap = {
      rifle: [0xffe066, 0xff922b],
      heavy: [0xffae42, 0xff4d29],
      laser: [0xff5252, 0xffb3b3],
      plasma: [0x5cff9d, 0x00ff66],
      wall: [0x9c8876, 0xffe066],
      alien: [0x45ff7a, 0x1fbf4f],
      xcom: [0xff4d4f, 0xc92a2a],
    };
    const cols = colorMap[kind] || colorMap.rifle;
    const count = kind === 'heavy' ? 16 : 10;

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.2 + Math.random() * 3.4;
      this._spawnParticle({
        x,
        y: 0.55 + Math.random() * 0.35,
        z,
        vx: Math.cos(ang) * spd,
        vy: 1.4 + Math.random() * 3.0,
        vz: Math.sin(ang) * spd,
        gravity: 11,
        drag: 0.97,
        bounce: 0.35,
        scaleStart: 0.14 + Math.random() * 0.08,
        scaleEnd: 0.04,
        life: 0.3 + Math.random() * 0.32,
        texture: this.sparkTexture,
        color: cols[i % cols.length],
        additive: kind !== 'wall' && kind !== 'xcom',
        opacity: 0.95,
      });
    }

    // Small impact smoke puff
    this._spawnParticle({
      x,
      y: 0.58,
      z,
      vx: 0.15,
      vy: 0.6,
      vz: 0,
      drag: 0.95,
      scaleStart: 0.3,
      scaleEnd: 0.9,
      life: 0.55,
      texture: this.smokeTextures[kind === 'wall' ? 1 : 2],
      opacity: 0.52,
    });
  }

  // Subtle boot dust puff while walking
  spawnFootDust(x, z) {
    for (let i = 0; i < 2; i++) {
      this._spawnParticle({
        x: x + (Math.random() - 0.5) * 0.25,
        y: 0.12,
        z: z + (Math.random() - 0.5) * 0.25,
        vx: (Math.random() - 0.5) * 0.35,
        vy: 0.35 + Math.random() * 0.3,
        vz: (Math.random() - 0.5) * 0.35,
        drag: 0.93,
        scaleStart: 0.18,
        scaleEnd: 0.48,
        life: 0.42,
        texture: this.smokeTextures[2],
        opacity: 0.38,
      });
    }
  }

  // Create multi-layered dancing pixel flame cluster on a burning tile
  _createFireTileCluster(x, y, intensity) {
    const group = new THREE.Group();
    const flames = [];
    const count = Math.min(3, Math.max(2, intensity));
    const offsets = [
      [0, 0, 0.95],
      [-0.24, 0.18, 0.68],
      [0.24, -0.16, 0.72],
    ];
    for (let i = 0; i < count; i++) {
      const [ox, oz, sc] = offsets[i];
      const mat = new THREE.MeshBasicMaterial({
        map: this.fireTextures[i % 4],
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(this.unitPlane, mat);
      const h = (0.72 + intensity * 0.14) * sc;
      mesh.scale.set(h * 0.85, h, 1);
      mesh.position.set(ox, h * 0.45, oz);
      group.add(mesh);
      flames.push({ mesh, phaseOffset: i, baseH: h });
    }
    group.position.set(x, 0.02, y);
    this.scene.add(group);
    return { group, flames, intensity };
  }

  _createFlareMesh(x, y) {
    const group = new THREE.Group();
    // Little crimson glowing canister on ground
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.28, 6),
      new THREE.MeshBasicMaterial({ color: 0xff4d4f })
    );
    cyl.rotation.z = Math.PI / 2;
    cyl.position.y = 0.06;
    group.add(cyl);

    const glow = new THREE.Mesh(
      this.unitPlane,
      new THREE.MeshBasicMaterial({
        map: this.sparkTexture,
        color: 0xff595e,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    glow.scale.setScalar(0.55);
    glow.position.set(0.12, 0.16, 0);
    group.add(glow);

    group.position.set(x, 0, y);
    this.scene.add(group);
    return { group, glow };
  }

  update(grid, time, dt, camYaw, camTarget) {
    this._emitTimer += dt;
    const emitNow = this._emitTimer >= 0.11;
    if (emitNow) this._emitTimer = 0;

    // 1. Decay & compute camera screen shake offset
    if (this.shakeAmount > 0.005) {
      this.shakeOffset.set(
        (Math.random() - 0.5) * this.shakeAmount,
        (Math.random() - 0.5) * this.shakeAmount * 0.6,
        (Math.random() - 0.5) * this.shakeAmount
      );
      this.shakeAmount *= Math.pow(0.04, dt);
    } else {
      this.shakeAmount = 0;
      this.shakeOffset.set(0, 0, 0);
    }

    // 2. Sync burning fire tiles, smoke emitters, and flares
    const lightCandidates = [];
    const activeFireKeys = new Set();
    const activeFlareKeys = new Set();
    const frameIdx = Math.floor(time / 85);

    for (let y = 0; y < MAP_SIZE; y++) {
      for (let x = 0; x < MAP_SIZE; x++) {
        const tile = grid[y][x];
        if (!tile.visible) continue;
        const key = `${x},${y}`;

        // Burning tiles -> pixel flames + continuous rising smoke & glowing embers + 3D light candidate!
        if (tile.fire > 0) {
          activeFireKeys.add(key);
          let entry = this.fireTiles.get(key);
          if (!entry || entry.intensity !== tile.fire) {
            if (entry) this.scene.remove(entry.group);
            entry = this._createFireTileCluster(x, y, tile.fire);
            this.fireTiles.set(key, entry);
          }

          for (const fl of entry.flames) {
            fl.mesh.rotation.y = camYaw;
            fl.mesh.material.map = this.fireTextures[(frameIdx + fl.phaseOffset) & 3];
            const flicker = 0.92 + Math.sin(time * 0.02 + x * 3 + fl.phaseOffset) * 0.1;
            fl.mesh.scale.set(fl.baseH * 0.85, fl.baseH * flicker, 1);
          }

          const distToCam = Math.hypot(x - camTarget.x, y - camTarget.z);
          lightCandidates.push({
            x,
            y,
            color: 0xff731d,
            intensity: 4.5 + tile.fire * 1.4,
            dist: distToCam,
            seed: x * 7 + y * 13,
          });

          // Emit rising ember + dark fire smoke plume
          if (emitNow && Math.random() < 0.42) {
            this._spawnParticle({
              x: x + (Math.random() - 0.5) * 0.45,
              y: 0.45 + Math.random() * 0.25,
              z: y + (Math.random() - 0.5) * 0.45,
              vx: 0.22 + (Math.random() - 0.5) * 0.18,
              vy: 0.65 + Math.random() * 0.5,
              vz: -0.1 + (Math.random() - 0.5) * 0.18,
              drag: 0.98,
              scaleStart: 0.35,
              scaleEnd: 1.25,
              life: 1.3 + Math.random() * 0.7,
              texture: this.smokeTextures[0],
              opacity: 0.52,
            });
          }
          if (emitNow && Math.random() < 0.55) {
            this._spawnParticle({
              x: x + (Math.random() - 0.5) * 0.4,
              y: 0.4,
              z: y + (Math.random() - 0.5) * 0.4,
              vx: 0.25 + (Math.random() - 0.5) * 0.45,
              vy: 1.35 + Math.random() * 1.0,
              vz: (Math.random() - 0.5) * 0.45,
              drag: 0.98,
              scaleStart: 0.12,
              scaleEnd: 0.03,
              life: 0.8 + Math.random() * 0.6,
              texture: this.sparkTexture,
              color: Math.random() < 0.5 ? 0xffd93d : 0xff6b2b,
              additive: true,
              opacity: 0.95,
            });
          }
        } else if (tile.smoke > 0) {
          // Lingering smoldering smoke column (even without active fire!)
          if (emitNow && Math.random() < 0.2 + tile.smoke * 0.08) {
            this._spawnParticle({
              x: x + (Math.random() - 0.5) * 0.55,
              y: 0.25 + Math.random() * 0.2,
              z: y + (Math.random() - 0.5) * 0.55,
              vx: 0.2 + (Math.random() - 0.5) * 0.16,
              vy: 0.5 + Math.random() * 0.42,
              vz: -0.08 + (Math.random() - 0.5) * 0.16,
              drag: 0.985,
              scaleStart: 0.42,
              scaleEnd: 1.45,
              life: 1.5 + Math.random() * 0.9,
              texture: this.smokeTextures[tile.smoke >= 3 ? 1 : 2],
              opacity: 0.42,
            });
          }
        }

        // Burning Electro-Flares -> red-orange spark fountain + bright 3D night light!
        if (tile.flare > 0) {
          activeFlareKeys.add(key);
          let fEntry = this.flareTiles.get(key);
          if (!fEntry) {
            fEntry = this._createFlareMesh(x, y);
            this.flareTiles.set(key, fEntry);
          }
          fEntry.glow.rotation.y = camYaw;
          fEntry.glow.scale.setScalar(0.45 + Math.sin(time * 0.025 + x) * 0.12);

          lightCandidates.push({
            x,
            y,
            color: 0xff4d38,
            intensity: 9.5,
            dist: Math.hypot(x - camTarget.x, y - camTarget.z) * 0.5, // Prioritize flares!
            seed: x * 11 + y * 5,
          });

          if (emitNow && Math.random() < 0.75) {
            this._spawnParticle({
              x: x + 0.1,
              y: 0.16,
              z: y,
              vx: (Math.random() - 0.5) * 0.9,
              vy: 1.5 + Math.random() * 1.4,
              vz: (Math.random() - 0.5) * 0.9,
              gravity: 6.5,
              drag: 0.97,
              scaleStart: 0.12,
              scaleEnd: 0.03,
              life: 0.45 + Math.random() * 0.3,
              texture: this.sparkTexture,
              color: Math.random() < 0.6 ? 0xff595e : 0xffd43b,
              additive: true,
              opacity: 1,
            });
          }
        }
      }
    }

    // Remove extinguished fire / flare meshes
    for (const [k, entry] of this.fireTiles.entries()) {
      if (!activeFireKeys.has(k)) {
        this.scene.remove(entry.group);
        this.fireTiles.delete(k);
      }
    }
    for (const [k, entry] of this.flareTiles.entries()) {
      if (!activeFlareKeys.has(k)) {
        this.scene.remove(entry.group);
        this.flareTiles.delete(k);
      }
    }

    // Assign pooled 3D flickering PointLights to the 5 closest active fires/flares
    lightCandidates.sort((a, b) => a.dist - b.dist);
    for (let i = 0; i < this.fireLights.length; i++) {
      const pl = this.fireLights[i];
      const cand = lightCandidates[i];
      if (cand) {
        const flicker = 0.85 + Math.sin(time * 0.017 + cand.seed) * 0.14 + Math.sin(time * 0.031 + cand.seed) * 0.08;
        pl.color.setHex(cand.color);
        pl.intensity = cand.intensity * flicker;
        pl.position.set(cand.x, 0.95, cand.y);
      } else {
        pl.intensity = 0;
      }
    }

    // 3. Advance expanding 3D shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      const p = sw.age / sw.life;
      if (p >= 1) {
        this.scene.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        sw.mesh.material.dispose();
        this.shockwaves.splice(i, 1);
      } else {
        sw.mesh.scale.setScalar(1 + p * sw.maxScale);
        sw.mesh.material.opacity = (1 - p) * 0.9;
      }
    }

    // 4. Advance all billboard particles (physics, gravity bounce, scale, fade, frame flip)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += dt;
      const p = pt.age / pt.life;
      if (p >= 1) {
        this.scene.remove(pt.mesh);
        pt.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }

      pt.vy -= pt.gravity * dt;
      const dragPow = Math.pow(pt.drag, dt * 60);
      pt.vx *= dragPow;
      pt.vz *= dragPow;

      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;

      // Ground bounce for sparks & shrapnel!
      if (pt.bounce > 0 && pt.mesh.position.y < 0.06) {
        pt.mesh.position.y = 0.06;
        pt.vy = Math.abs(pt.vy) * pt.bounce;
        pt.vx *= 0.72;
        pt.vz *= 0.72;
      }

      const sc = pt.scaleStart + (pt.scaleEnd - pt.scaleStart) * p;
      pt.mesh.scale.setScalar(Math.max(0.01, sc));
      pt.mesh.rotation.y = camYaw;

      if (pt.textures) {
        const ti = Math.min(pt.textures.length - 1, Math.floor(p * pt.textures.length));
        pt.mesh.material.map = pt.textures[ti];
      }

      // Smooth fade-out in final 55% of life
      const fade = p < 0.45 ? 1 : 1 - (p - 0.45) / 0.55;
      pt.mesh.material.opacity = pt.startOpacity * Math.max(0, fade);
    }
  }

  dispose() {
    for (const pt of this.particles) {
      this.scene.remove(pt.mesh);
      pt.mesh.material.dispose();
    }
    this.particles = [];
    for (const sw of this.shockwaves) {
      this.scene.remove(sw.mesh);
      sw.mesh.geometry.dispose();
      sw.mesh.material.dispose();
    }
    this.shockwaves = [];
    for (const entry of this.fireTiles.values()) this.scene.remove(entry.group);
    this.fireTiles.clear();
    for (const entry of this.flareTiles.values()) this.scene.remove(entry.group);
    this.flareTiles.clear();
    this.unitPlane.dispose();
    [...this.fireTextures, ...this.smokeTextures, ...this.blastTextures, this.sparkTexture].forEach((t) =>
      t.dispose()
    );
  }
}
