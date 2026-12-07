// UFO: SECTOR 94 — Three.js 2.5D HD-2D Pixel Art Diorama Renderer (Lemomo / Octopath Style)
import * as THREE from 'three';
import {
  MAP_SIZE,
  OBJECT,
  GRENADE_SPEC,
  FLARE_SPEC,
} from '../engine/constants.js';
import { HD2DMaterialLibrary, createDropshipHullTexture } from './hd2dTextures.js';
import { HD2DVfxSystem } from './hd2dVfx.js';
import { ART_MANIFEST } from './artManifest.js';
import { getTileCoverInfo } from '../engine/visibility.js';

const ELEV_H = 0.85;

function getTileBaseY(grid, gx, gy) {
  const tx = Math.round(gx);
  const ty = Math.round(gy);
  const t = grid?.[ty]?.[tx];
  if (!t) return 0;
  if (t.elevation >= 1) return ELEV_H;
  if (t.isRamp) return ELEV_H * 0.36;
  return 0;
}

function drawMiniShield(ctx, cx, cy, isFull) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - 8);
  ctx.lineTo(cx + 6.5, cy - 5);
  ctx.lineTo(cx + 5.5, cy + 2);
  ctx.lineTo(cx, cy + 7);
  ctx.lineTo(cx - 5.5, cy + 2);
  ctx.lineTo(cx - 6.5, cy - 5);
  ctx.closePath();
  ctx.fillStyle = isFull ? 'rgba(56, 224, 245, 0.92)' : 'rgba(255, 196, 61, 0.25)';
  ctx.fill();
  if (!isFull) {
    // Half-filled left side for partial cover!
    ctx.beginPath();
    ctx.moveTo(cx, cy - 8);
    ctx.lineTo(cx, cy + 7);
    ctx.lineTo(cx - 5.5, cy + 2);
    ctx.lineTo(cx - 6.5, cy - 5);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 196, 61, 0.92)';
    ctx.fill();
  }
  ctx.strokeStyle = isFull ? '#e6ffff' : '#ffd43b';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

const FACING_VECTORS = [
  [0, -1],  // 0 N
  [1, -1],  // 1 NE
  [1, 0],   // 2 E
  [1, 1],   // 3 SE
  [0, 1],   // 4 S
  [-1, 1],  // 5 SW
  [-1, 0],  // 6 W
  [-1, -1], // 7 NW
];

export class HD2DRenderer {
  constructor(webglCanvas, overlayCanvas = null) {
    this.canvas = webglCanvas;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas ? overlayCanvas.getContext('2d') : null;
    this.mats = new HD2DMaterialLibrary();

    const isTouch =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 820 ||
        'ontouchstart' in window ||
        (navigator && navigator.maxTouchPoints > 0));
    const isAndroid = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent || '');
    const lowMem = typeof navigator !== 'undefined' && navigator.deviceMemory && navigator.deviceMemory <= 4;
    const lowCores =
      typeof navigator !== 'undefined' && navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 6;
    const isLowEnd = Boolean(isTouch && (lowMem || lowCores || isAndroid));
    this.isMobile = isTouch;
    this.isLowEnd = isLowEnd;
    this.perfDegraded = false;
    this._slowFrames = 0;
    this._projVec = new THREE.Vector3();

    // Renderer with crisp tone mapping & adaptive shadows for entry-level tablets (e.g. TCL Tab A1 Plus)
    this.renderer = new THREE.WebGLRenderer({
      canvas: webglCanvas,
      antialias: !isTouch,
      powerPreference: isLowEnd ? 'default' : 'high-performance',
    });
    const maxDpr = isLowEnd ? 0.9 : isTouch ? 1.15 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = isLowEnd ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    // Scene with moody midnight HD-2D atmospheric fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070b14);
    this.scene.fog = new THREE.FogExp2(0x080d18, 0.019);

    // Telephoto Diorama Perspective Camera (classic Octopath / Triangle Strategy FOV!)
    this.camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.5, 140);
    this.camTarget = new THREE.Vector3(5, 0, 16);
    this.camDesiredTarget = null; // Smooth cinematic glide target (cleared on manual pan)
    this.camYaw = Math.PI * 0.25; // Classic 45-deg isometric start angle
    this.camTargetYaw = Math.PI * 0.25;
    this.camPitch = 0.72; // ~41 deg elevated diorama tilt
    this.camDistance = 17.5;
    this.muzzleFlashStart = 0;
    this.muzzleFlashDur = 115;
    this.muzzleFlashIntensity = 0;
    this.extraShake = 0;

    // Raycaster for exact 3D ground & mezzanine picking
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.elevPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ELEV_H);
    this.lastGrid = null;
    this.elevGroup = null;

    // Groups & pools
    this.terrainMeshes = [];
    this.terrainSigs = [];
    this.objectMap = new Map();
    this.corpseMap = new Map();
    this.unitMap = new Map();
    this.smokeMap = new Map();
    this.ufoCoreOrb = null;
    this.ufoCoreRing = null;
    this.monolithRing = null;
    this.dropshipBeacons = [];
    this.dropshipThrusters = [];
    this.ufoRoofGroup = null;
    this.ufoRoofMats = [];
    this.ufoRoofNavLights = [];
    this.ufoRoofOpacity = 0.94;
    this.hideRoof = false;
    this.activeBiome = null;

    this.setupLights();
    this.setupGroundGrid();
    this.setupDropship();
    this.setupAtmosphereParticles();
    this.setupTacticalIndicators();
    this.setupCombatFXPool();
    this.vfx = new HD2DVfxSystem(this.scene);
  }

  spawnExplosion(x, y, radius = 2.3) {
    this.vfx.spawnExplosion(x, y, radius);
  }

  spawnImpact(x, y, kind = 'rifle') {
    this.vfx.spawnImpact(x, y, kind);
  }

  spawnFootDust(x, y) {
    this.vfx.spawnFootDust(x, y);
  }

  triggerMuzzleFlash(gx, gy, colorHex = 0xffd466, intensity = 9.5) {
    if (!this.muzzleLight) return;
    this.muzzleLight.position.set(gx, 1.05, gy);
    this.muzzleLight.color.set(colorHex);
    this.muzzleFlashStart = performance.now();
    this.muzzleFlashIntensity = intensity;
  }

  triggerShake(amount = 0.14) {
    this.extraShake = Math.max(this.extraShake, amount);
  }

  setupLights() {
    // Cool indigo moonlight sky + deep shadow bounce
    this.hemiLight = new THREE.HemisphereLight(0x88b0eb, 0x162233, 0.85);
    this.scene.add(this.hemiLight);

    // Directional Moonlight casting crisp real 3D shadows across the 28x28 tactical map
    const halfMap = MAP_SIZE / 2;
    this.moonLight = new THREE.DirectionalLight(0xb2d4ff, 1.55);
    this.moonLight.position.set(halfMap - 6, 26, halfMap + 14);
    this.moonLight.target.position.set(halfMap, 0, halfMap);
    this.moonLight.castShadow = true;
    const shadowRes = this.isLowEnd ? 512 : this.isMobile ? 1024 : 2048;
    this.moonLight.shadow.mapSize.width = shadowRes;
    this.moonLight.shadow.mapSize.height = shadowRes;
    this.moonLight.shadow.camera.near = 2;
    this.moonLight.shadow.camera.far = 75;
    const d = halfMap + 8;
    this.moonLight.shadow.camera.left = -d;
    this.moonLight.shadow.camera.right = d;
    this.moonLight.shadow.camera.top = d;
    this.moonLight.shadow.camera.bottom = -d;
    this.moonLight.shadow.bias = -0.0005;
    this.scene.add(this.moonLight);
    this.scene.add(this.moonLight.target);

    // Skyranger LZ Warm Amber Landing Beacon (warm vs cool HD-2D contrast!)
    this.lzLight = new THREE.PointLight(0xffaa38, 4.8, 11.5, 1.45);
    this.lzLight.position.set(3.5, 2.2, MAP_SIZE - 4.2);
    this.scene.add(this.lzLight);

    // Crashed UFO Power Core Intense Emerald Glow
    this.ufoLight = new THREE.PointLight(0x39ff9e, 7.5, 12, 1.4);
    this.ufoLight.position.set(16, 1.6, 6);
    this.scene.add(this.ufoLight);

    // Barn Warm Lantern Accent inside/by barn door
    this.barnLight = new THREE.PointLight(0xffb866, 2.4, 7.5, 1.6);
    this.barnLight.position.set(5, 1.5, 7.2);
    this.scene.add(this.barnLight);

    // Active Soldier Tactical Flashlight
    this.soldierLight = new THREE.PointLight(0xd9eeff, 3.4, 7.2, 1.5);
    this.soldierLight.position.set(3, 1.3, 18);
    this.scene.add(this.soldierLight);

    // Dynamic Combat Flash Light (flares on shots & explosions!)
    this.fxLight = new THREE.PointLight(0xffcc66, 0, 12, 1.4);
    this.fxLight.position.set(10, 2, 10);
    this.scene.add(this.fxLight);

    // Dedicated Muzzle Flash Light (illuminates nearby walls/floor for 115ms per shot!)
    this.muzzleLight = new THREE.PointLight(0xffd466, 0, 8.5, 1.6);
    this.muzzleLight.position.set(10, 1.1, 10);
    this.scene.add(this.muzzleLight);

    // Pooled warm sodium-vapor Street / Farm Lamp Lights (scaled down on low-end tablets to save fragment shader cost!)
    this.lampLights = [];
    const lampCount = this.isLowEnd ? 0 : this.isMobile ? 2 : 4;
    for (let i = 0; i < lampCount; i++) {
      const l = new THREE.PointLight(0xffbf66, 0, 7.2, 1.5);
      l.position.set(0, 2.2, 0);
      this.scene.add(l);
      this.lampLights.push(l);
    }
  }

  // Iconic 1994 X-COM Skyranger / Falcão-1 VTOL Dropship parked on SW LZ edge (full troop-transport scale!)
  setupDropship() {
    const spriteMat = this.mats.getDropshipSpriteMaterial();
    if (spriteMat) {
      const grp = new THREE.Group();
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 5.1), spriteMat);
      plane.position.y = 2.35;
      plane.castShadow = true;
      plane.receiveShadow = true;
      grp.add(plane);
      grp.position.set(0.8, 0, MAP_SIZE - 2.6);
      this.dropshipBillboard = plane;
      this.dropshipGroup = grp;
      this.scene.add(grp);
      return;
    }

    const grp = new THREE.Group();
    const hullTex = createDropshipHullTexture();
    const hullMat = new THREE.MeshStandardMaterial({
      map: hullTex,
      roughness: 0.48,
      metalness: 0.45,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x1e2530,
      roughness: 0.65,
      metalness: 0.55,
    });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x22b8cf,
      emissive: 0x15aabf,
      emissiveIntensity: 0.85,
      roughness: 0.18,
      metalness: 0.3,
    });
    const hazardMat = new THREE.MeshStandardMaterial({
      color: 0xe6b12e,
      roughness: 0.6,
    });

    // Main fuselage hull (sits on landing skids above LZ)
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.92, 3.3), hullMat);
    body.position.set(0, 0.72, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    grp.add(body);

    // Angled armored nose & glowing cockpit canopy
    const nose = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.68, 0.95), hullMat);
    nose.position.set(0, 0.62, -1.95);
    nose.castShadow = true;
    grp.add(nose);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.36, 0.78), glassMat);
    canopy.position.set(0, 0.94, -1.58);
    canopy.rotation.x = 0.25;
    grp.add(canopy);

    // Swept stubby wings
    const wings = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 1.15), darkMat);
    wings.position.set(0, 0.86, 0.15);
    wings.castShadow = true;
    grp.add(wings);

    // Twin VTOL thruster nacelles + subtle idle glow rings
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.95, 8), darkMat);
      pod.position.set(side * 1.45, 0.82, 0.2);
      pod.rotation.x = Math.PI * 0.12;
      pod.castShadow = true;
      grp.add(pod);

      const exhaustMat = new THREE.MeshBasicMaterial({ color: 0xffaa38, transparent: true, opacity: 0.7 });
      const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.12, 0.22, 8), exhaustMat);
      exhaust.position.set(side * 1.45, 0.3, 0.32);
      grp.add(exhaust);
      this.dropshipThrusters.push(exhaustMat);

      // Wingtip navigation beacon (red port, green starboard)
      const bMat = new THREE.MeshBasicMaterial({ color: side < 0 ? 0xff3b30 : 0x5cff9d });
      const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), bMat);
      beacon.position.set(side * 1.82, 0.96, 0.15);
      grp.add(beacon);
      this.dropshipBeacons.push({ mat: bMat, phase: side < 0 ? 0 : Math.PI });

      // Twin tail fins
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.78, 0.65), hullMat);
      fin.position.set(side * 0.68, 1.38, 1.25);
      fin.castShadow = true;
      grp.add(fin);

      // Landing gear skids
      const skid = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 2.2), darkMat);
      skid.position.set(side * 0.72, 0.08, -0.1);
      grp.add(skid);
    }

    // Lowered rear boarding ramp pointing right toward the X-COM squad!
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.1, 1.05), darkMat);
    ramp.position.set(0, 0.22, 1.98);
    ramp.rotation.x = 0.24;
    ramp.receiveShadow = true;
    grp.add(ramp);

    const rampTrim = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.14), hazardMat);
    rampTrim.position.set(0, 0.11, 2.44);
    grp.add(rampTrim);

    // Park Falcão-1 cleanly on the SW edge of the LZ pad facing SW so rear ramp opens NE onto (2,18)!
    grp.position.set(0.35, 0, 19.65);
    grp.rotation.y = Math.PI * 0.25;
    this.dropshipGroup = grp;
    this.scene.add(grp);
  }

  setupGroundGrid() {
    this.groundGroup = new THREE.Group();
    const tileGeo = new THREE.PlaneGeometry(0.992, 0.992);
    tileGeo.rotateX(-Math.PI / 2);

    // Subtle dark base slab underneath the diorama
    const baseGeo = new THREE.BoxGeometry(MAP_SIZE + 1.2, 0.8, MAP_SIZE + 1.2);
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x090e17, roughness: 0.95 });
    const baseMesh = new THREE.Mesh(baseGeo, baseMat);
    baseMesh.position.set((MAP_SIZE - 1) / 2, -0.42, (MAP_SIZE - 1) / 2);
    baseMesh.receiveShadow = true;
    this.scene.add(baseMesh);

    for (let y = 0; y < MAP_SIZE; y++) {
      this.terrainMeshes[y] = [];
      this.terrainSigs[y] = [];
      for (let x = 0; x < MAP_SIZE; x++) {
        const mesh = new THREE.Mesh(tileGeo, this.mats.getTerrainMaterial('grass', 0, 'unexplored'));
        mesh.position.set(x, 0, y);
        mesh.receiveShadow = true;
        this.groundGroup.add(mesh);
        this.terrainMeshes[y][x] = mesh;
        this.terrainSigs[y][x] = '';
      }
    }
    this.scene.add(this.groundGroup);
  }

  setupAtmosphereParticles() {
    const count = this.isLowEnd ? 36 : this.isMobile ? 58 : 95;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    this.particleSeeds = [];

    for (let i = 0; i < count; i++) {
      const isUfoEmber = i < 40;
      const px = isUfoEmber ? 16 + (Math.random() - 0.5) * 8 : Math.random() * MAP_SIZE;
      const pz = isUfoEmber ? 6 + (Math.random() - 0.5) * 8 : Math.random() * MAP_SIZE;
      const py = 0.25 + Math.random() * 2.8;
      positions[i * 3] = px;
      positions[i * 3 + 1] = py;
      positions[i * 3 + 2] = pz;

      const col = isUfoEmber
        ? i % 2 === 0
          ? new THREE.Color(0x5cff9d)
          : new THREE.Color(0xff922b)
        : new THREE.Color(0xffdf7a);
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;

      this.particleSeeds.push({
        baseX: px,
        baseZ: pz,
        speed: 0.25 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        isUfoEmber,
      });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.particles = new THREE.Points(geo, mat);
    this.scene.add(this.particles);
  }

  setupTacticalIndicators() {
    // Hovered tile glowing frame
    const hoverGeo = new THREE.RingGeometry(0.38, 0.48, 4);
    hoverGeo.rotateX(-Math.PI / 2);
    hoverGeo.rotateY(Math.PI / 4);
    this.hoverMat = new THREE.MeshBasicMaterial({
      color: 0x69f0ae,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.hoverMesh = new THREE.Mesh(hoverGeo, this.hoverMat);
    this.hoverMesh.position.y = 0.03;
    this.hoverMesh.visible = false;
    this.scene.add(this.hoverMesh);

    // Selected soldier glowing yellow ring + floating 3D chevron crystal
    const selRingGeo = new THREE.RingGeometry(0.36, 0.46, 24);
    selRingGeo.rotateX(-Math.PI / 2);
    this.selRing = new THREE.Mesh(
      selRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffe042,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.selRing.position.y = 0.035;
    this.selRing.visible = false;
    this.scene.add(this.selRing);

    const chevGeo = new THREE.OctahedronGeometry(0.14, 0);
    this.selChevron = new THREE.Mesh(
      chevGeo,
      new THREE.MeshBasicMaterial({ color: 0xffe042 })
    );
    this.selChevron.visible = false;
    this.scene.add(this.selChevron);

    // Pooled A* Path Dots (zero per-frame geometry/material allocations!)
    this.pathGroup = new THREE.Group();
    this.scene.add(this.pathGroup);
    this.pathDotGeo = new THREE.SphereGeometry(0.11, 8, 8);
    this.pathDotMats = {
      ok: new THREE.MeshBasicMaterial({ color: 0x4ef068 }),
      reserved: new THREE.MeshBasicMaterial({ color: 0xffa940 }),
      over: new THREE.MeshBasicMaterial({ color: 0xff4d4f }),
    };
    this.pathDotPool = [];
    for (let i = 0; i < 48; i++) {
      const m = new THREE.Mesh(this.pathDotGeo, this.pathDotMats.ok);
      m.visible = false;
      this.pathGroup.add(m);
      this.pathDotPool.push(m);
    }

    // Pooled AoE / Flare Radius Tiles (up to 121 tiles, zero per-frame allocations!)
    this.aoeGroup = new THREE.Group();
    this.scene.add(this.aoeGroup);
    this.aoeTileGeo = new THREE.PlaneGeometry(0.92, 0.92);
    this.aoeTileGeo.rotateX(-Math.PI / 2);
    this.aoeMats = {
      grenade: new THREE.MeshBasicMaterial({
        color: 0xff522a,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
      }),
      flare: new THREE.MeshBasicMaterial({
        color: 0xff922b,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      }),
    };
    this.aoeTilePool = [];
    for (let i = 0; i < 121; i++) {
      const m = new THREE.Mesh(this.aoeTileGeo, this.aoeMats.grenade);
      m.visible = false;
      this.aoeGroup.add(m);
      this.aoeTilePool.push(m);
    }

    // Pre-allocated Aim / Grenade / Flare 3D trajectory line (17 points max, updated in-place!)
    const aimPositions = new Float32Array(17 * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(aimPositions, 3));
    lineGeo.setDrawRange(0, 0);
    this.aimLineMat = new THREE.LineBasicMaterial({ color: 0xffe042, transparent: true, opacity: 0.85 });
    this.aimLine = new THREE.Line(lineGeo, this.aimLineMat);
    this.aimLine.frustumCulled = false;
    this.aimLine.visible = false;
    this.scene.add(this.aimLine);
  }

  setupCombatFXPool() {
    this.fxGroup = new THREE.Group();
    this.scene.add(this.fxGroup);

    // Reusable projectile geometries & materials (zero per-frame GPU leaks!)
    this.fxGeos = {
      grenade: new THREE.DodecahedronGeometry(0.14, 0),
      laser: new THREE.CylinderGeometry(0.04, 0.04, 1, 6),
      plasma: new THREE.SphereGeometry(0.14, 8, 8),
      bullet: new THREE.SphereGeometry(0.09, 8, 8),
    };
    this.fxMats = {
      grenade: new THREE.MeshStandardMaterial({ color: 0x37b24d, emissive: 0x1b4d24, roughness: 0.4 }),
      flare: new THREE.MeshBasicMaterial({ color: 0xff595e }),
      laser: new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
      plasma: new THREE.MeshBasicMaterial({ color: 0x39ff14 }),
      heavy: new THREE.MeshBasicMaterial({ color: 0xff922b }),
      bullet: new THREE.MeshBasicMaterial({ color: 0xffe066 }),
      trailPlasma: new THREE.LineBasicMaterial({ color: 0x39ff14 }),
      trailHeavy: new THREE.LineBasicMaterial({ color: 0xff922b }),
      trailBullet: new THREE.LineBasicMaterial({ color: 0xffe066 }),
    };

    // Pool of 8 concurrent projectile slots
    this.projSlots = [];
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(this.fxGeos.bullet, this.fxMats.bullet);
      mesh.visible = false;
      const trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const trail = new THREE.Line(trailGeo, this.fxMats.trailBullet);
      trail.frustumCulled = false;
      trail.visible = false;
      this.fxGroup.add(mesh, trail);
      this.projSlots.push({ mesh, trail });
    }
  }

  // Build 3D diorama geometry for a given map object type
  createObjectMesh(objType, visible) {
    // Use bespoke pixel-art billboard when available in ART_MANIFEST!
    const propMat = this.mats.getPropSpriteMaterial(objType, visible);
    if (propMat) {
      const dim =
        objType === OBJECT.MONOLITH
          ? [1.55, 2.35]
          : objType === OBJECT.LAMP_POST
          ? [1.3, 2.25]
          : objType === OBJECT.CAR || objType === OBJECT.TRACTOR
          ? [1.45, 1.35]
          : [1.15, 1.15];
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(dim[0], dim[1]), propMat);
      mesh.position.y = dim[1] * 0.47;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.isBillboard = true;
      return mesh;
    }

    const mat = this.mats.getObjectMaterial(objType, visible);
    let obj;

    if (objType === OBJECT.WALL_BARN) {
      const grp = new THREE.Group();
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.38, 0.96), mat);
      wall.position.y = 0.69;
      wall.castShadow = true;
      wall.receiveShadow = true;
      grp.add(wall);
      // Dark timber top trim
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(1.02, 0.12, 1.02),
        new THREE.MeshStandardMaterial({ color: visible ? 0x3b2016 : 0x1d1312, roughness: 0.92 })
      );
      cap.position.y = 1.42;
      cap.castShadow = true;
      grp.add(cap);
      obj = grp;
    } else if (objType === OBJECT.WALL_STONE) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.56, 0.9), mat);
      mesh.position.y = 0.28;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      obj = mesh;
    } else if (objType === OBJECT.HAY_BALE) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.52, 0.72), mat);
      mesh.position.y = 0.26;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      obj = mesh;
    } else if (objType === OBJECT.FENCE) {
      const grp = new THREE.Group();
      const postGeo = new THREE.BoxGeometry(0.14, 0.55, 0.14);
      const railGeo = new THREE.BoxGeometry(0.94, 0.1, 0.08);
      const p1 = new THREE.Mesh(postGeo, mat);
      p1.position.set(-0.36, 0.275, 0);
      p1.castShadow = true;
      const p2 = new THREE.Mesh(postGeo, mat);
      p2.position.set(0.36, 0.275, 0);
      p2.castShadow = true;
      const r1 = new THREE.Mesh(railGeo, mat);
      r1.position.set(0, 0.42, 0);
      r1.castShadow = true;
      const r2 = new THREE.Mesh(railGeo, mat);
      r2.position.set(0, 0.22, 0);
      r2.castShadow = true;
      grp.add(p1, p2, r1, r2);
      obj = grp;
    } else if (objType === OBJECT.TREE) {
      // Crossed double paper-cutout pixel pine planes -> looks rich from EVERY orbit angle + casts 3D pine shadow!
      const grp = new THREE.Group();
      const tMat = visible ? this.mats.treeMatVisible : this.mats.treeMatDim;
      const planeGeo = new THREE.PlaneGeometry(1.55, 2.2);
      const p1 = new THREE.Mesh(planeGeo, tMat);
      p1.position.y = 1.05;
      p1.castShadow = true;
      p1.receiveShadow = true;
      const p2 = new THREE.Mesh(planeGeo, tMat);
      p2.position.y = 1.05;
      p2.rotation.y = Math.PI / 2;
      p2.castShadow = true;
      p2.receiveShadow = true;
      grp.add(p1, p2);
      obj = grp;
    } else if (objType === OBJECT.UFO_WALL) {
      const grp = new THREE.Group();
      // Tapered octagonal alien alloy hull segment (replaces blocky cube walls!)
      const skirt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.66, 0.72, 0.28, 8),
        new THREE.MeshStandardMaterial({
          color: visible ? 0x2a364d : 0x131924,
          roughness: 0.42,
          metalness: 0.72,
        })
      );
      skirt.rotation.y = Math.PI / 8;
      skirt.position.y = 0.14;
      skirt.castShadow = true;
      skirt.receiveShadow = true;
      grp.add(skirt);

      const hull = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.67, 1.28, 8), mat);
      hull.rotation.y = Math.PI / 8;
      hull.position.y = 0.9;
      hull.castShadow = true;
      hull.receiveShadow = true;
      grp.add(hull);

      // Glowing alien energy seam strip
      const seam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.625, 0.635, 0.07, 8),
        new THREE.MeshStandardMaterial({
          color: visible ? 0x3ef2d0 : 0x16423d,
          emissive: 0x26d9b8,
          emissiveIntensity: visible ? 0.95 : 0.18,
          roughness: 0.25,
          metalness: 0.4,
        })
      );
      seam.rotation.y = Math.PI / 8;
      seam.position.y = 1.02;
      grp.add(seam);

      // Beveled upper saucer collar plate
      const rim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.48, 0.62, 0.2, 8),
        new THREE.MeshStandardMaterial({
          color: visible ? 0x6f85a8 : 0x263042,
          roughness: 0.3,
          metalness: 0.78,
        })
      );
      rim.rotation.y = Math.PI / 8;
      rim.position.y = 1.62;
      rim.castShadow = true;
      grp.add(rim);
      obj = grp;
    } else if (objType === OBJECT.UFO_DOOR_CLOSED) {
      // Unmistakable Alien Airlock Hatch: dark metallic frame + glowing cyan-green energy seal!
      const grp = new THREE.Group();
      const frameMat = new THREE.MeshStandardMaterial({
        color: visible ? 0x1e2c38 : 0x0f171f,
        metalness: 0.72,
        roughness: 0.32,
      });
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.54, 0.96), frameMat);
      frame.position.y = 0.77;
      frame.castShadow = true;
      frame.receiveShadow = true;
      grp.add(frame);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.76, 1.32, 0.99), mat);
      panel.position.y = 0.72;
      grp.add(panel);
      const panelCross = new THREE.Mesh(new THREE.BoxGeometry(0.99, 1.32, 0.76), mat);
      panelCross.position.y = 0.72;
      grp.add(panelCross);

      const glowMat = new THREE.MeshStandardMaterial({
        color: 0x5cffb0,
        emissive: 0x26ff96,
        emissiveIntensity: visible ? 1.85 : 0.35,
        roughness: 0.2,
      });
      // Vertical airlock seam strips visible from all 4 sides
      const seamZ = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.26, 1.02), glowMat);
      seamZ.position.y = 0.72;
      grp.add(seamZ);
      const seamX = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.26, 0.11), glowMat);
      seamX.position.y = 0.72;
      grp.add(seamX);
      // Mid-height lock bar + top hatch beacon so players spot the door immediately!
      const lockBar = new THREE.Mesh(new THREE.BoxGeometry(1.03, 0.12, 1.03), glowMat);
      lockBar.position.y = 0.78;
      grp.add(lockBar);
      const topBeacon = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 0.54), glowMat);
      topBeacon.position.y = 1.58;
      grp.add(topBeacon);
      obj = grp;
    } else if (objType === OBJECT.UFO_DOOR_OPEN) {
      const thresh = new THREE.Mesh(
        new THREE.BoxGeometry(0.96, 0.06, 0.96),
        new THREE.MeshStandardMaterial({
          color: 0x214a4a,
          emissive: 0x39ffa0,
          emissiveIntensity: visible ? 0.8 : 0.15,
          roughness: 0.4,
        })
      );
      thresh.position.y = 0.03;
      obj = thresh;
    } else if (objType === OBJECT.UFO_CORE) {
      const grp = new THREE.Group();
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.44, 0.42, 8),
        new THREE.MeshStandardMaterial({ color: visible ? 0x52627a : 0x242c38, metalness: 0.6, roughness: 0.4 })
      );
      ped.position.y = 0.21;
      ped.castShadow = true;
      grp.add(ped);

      const orb = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.28, 1),
        new THREE.MeshStandardMaterial({
          color: 0x69ffab,
          emissive: 0x2eff8a,
          emissiveIntensity: visible ? 2.2 : 0.3,
          roughness: 0.2,
        })
      );
      orb.position.y = 0.88;
      grp.add(orb);

      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.035, 8, 24),
        new THREE.MeshBasicMaterial({ color: visible ? 0x80ffbf : 0x1e5c3a })
      );
      ring.position.y = 0.88;
      ring.rotation.x = Math.PI / 2.6;
      grp.add(ring);

      this.ufoCoreOrb = orb;
      this.ufoCoreRing = ring;
      obj = grp;
    } else if (objType === OBJECT.UFO_CONSOLE) {
      const grp = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.54, 0.56), mat);
      base.position.y = 0.27;
      base.castShadow = true;
      base.receiveShadow = true;
      grp.add(base);
      const screen = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 0.42, 0.08),
        new THREE.MeshStandardMaterial({
          color: visible ? 0x38f0d8 : 0x1a4242,
          emissive: 0x2ef2c8,
          emissiveIntensity: visible ? 1.45 : 0.2,
          roughness: 0.25,
        })
      );
      screen.position.set(0, 0.72, -0.08);
      screen.rotation.x = -0.35;
      grp.add(screen);
      obj = grp;
    } else if (objType === OBJECT.CRATE) {
      const grp = new THREE.Group();
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.62, 0.74), mat);
      box.position.y = 0.31;
      box.castShadow = true;
      box.receiveShadow = true;
      grp.add(box);
      const lid = new THREE.Mesh(
        new THREE.BoxGeometry(0.78, 0.08, 0.78),
        new THREE.MeshStandardMaterial({ color: visible ? 0x36422d : 0x1b2117, roughness: 0.85 })
      );
      lid.position.y = 0.64;
      grp.add(lid);
      obj = grp;
    } else if (objType === OBJECT.TRACTOR) {
      const grp = new THREE.Group();
      const darkRubber = new THREE.MeshStandardMaterial({ color: visible ? 0x1a1d22 : 0x0e1014, roughness: 0.92 });
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.46, 0.54), mat);
      hood.position.set(0.08, 0.48, 0);
      hood.castShadow = true;
      grp.add(hood);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.58), mat);
      cab.position.set(-0.22, 0.78, 0);
      cab.castShadow = true;
      grp.add(cab);
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.48, 6), darkRubber);
      pipe.position.set(0.32, 0.88, 0.12);
      grp.add(pipe);
      // Big rear farm wheels + smaller front wheels
      for (const s of [-1, 1]) {
        const rearW = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 10), darkRubber);
        rearW.rotation.x = Math.PI / 2;
        rearW.position.set(-0.22, 0.28, s * 0.34);
        rearW.castShadow = true;
        grp.add(rearW);
        const frontW = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 8), darkRubber);
        frontW.rotation.x = Math.PI / 2;
        frontW.position.set(0.34, 0.17, s * 0.28);
        grp.add(frontW);
      }
      obj = grp;
    } else if (objType === OBJECT.CAR) {
      const grp = new THREE.Group();
      const darkRubber = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.9 });
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.34, 0.64), mat);
      chassis.position.y = 0.28;
      chassis.castShadow = true;
      chassis.receiveShadow = true;
      grp.add(chassis);
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(0.52, 0.28, 0.56),
        new THREE.MeshStandardMaterial({ color: visible ? 0x26384d : 0x141e29, roughness: 0.35 })
      );
      cabin.position.set(-0.04, 0.56, 0);
      cabin.castShadow = true;
      grp.add(cabin);
      // Subtle 1994 patrol car roof beacon + headlights
      const lightbar = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.08, 0.36),
        new THREE.MeshBasicMaterial({ color: visible ? 0xff4d4f : 0x451a1b })
      );
      lightbar.position.set(-0.04, 0.74, 0);
      grp.add(lightbar);
      for (const sx of [-0.3, 0.3]) {
        for (const sz of [-0.32, 0.32]) {
          const w = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 8), darkRubber);
          w.rotation.x = Math.PI / 2;
          w.position.set(sx, 0.13, sz);
          grp.add(w);
        }
      }
      obj = grp;
    } else if (objType === OBJECT.LAMP_POST) {
      const grp = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 2.05, 6), mat);
      pole.position.y = 1.025;
      pole.castShadow = true;
      grp.add(pole);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.06), mat);
      arm.position.set(0.18, 2.02, 0);
      grp.add(arm);
      const bulb = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.12, 0.16),
        new THREE.MeshBasicMaterial({ color: visible ? 0xffd27d : 0x5c4b2d })
      );
      bulb.position.set(0.36, 1.96, 0);
      grp.add(bulb);
      obj = grp;
    } else if (objType === OBJECT.MONOLITH) {
      const grp = new THREE.Group();
      const plinth = new THREE.Mesh(
        new THREE.BoxGeometry(0.92, 0.24, 0.92),
        new THREE.MeshStandardMaterial({ color: visible ? 0x2b3642 : 0x161c24, roughness: 0.7 })
      );
      plinth.position.y = 0.12;
      grp.add(plinth);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(0.56, 2.15, 0.34), mat);
      slab.position.y = 1.28;
      slab.castShadow = true;
      slab.receiveShadow = true;
      grp.add(slab);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.54, 0.035, 8, 24),
        new THREE.MeshBasicMaterial({ color: visible ? 0x5cff9d : 0x1b4d31 })
      );
      ring.position.y = 1.38;
      ring.rotation.x = Math.PI / 2.4;
      grp.add(ring);
      this.monolithRing = ring;
      obj = grp;
    } else if (objType === OBJECT.RUBBLE) {
      const grp = new THREE.Group();
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.26), mat);
      b1.position.set(-0.2, 0.08, 0.12);
      b1.rotation.y = 0.4;
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.28), mat);
      b2.position.set(0.2, 0.06, -0.14);
      b2.rotation.y = -0.6;
      const b3 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.22), mat);
      b3.position.set(0.05, 0.05, 0.2);
      grp.add(b1, b2, b3);
      obj = grp;
    }

    return obj;
  }

  // Camera Controls
  centerOn(gx, gy) {
    this.camDesiredTarget = null;
    this.camTarget.set(gx, 0, gy);
  }

  smoothCenterOn(gx, gy) {
    if (!this.camDesiredTarget) {
      this.camDesiredTarget = new THREE.Vector3(gx, 0, gy);
    } else {
      this.camDesiredTarget.set(gx, 0, gy);
    }
  }

  rotateBy(deltaRad) {
    this.camTargetYaw += deltaRad;
  }

  zoomBy(factor) {
    this.camDistance = Math.max(9.5, Math.min(30, this.camDistance * factor));
  }

  panScreen(dxPx, dyPx) {
    this.camDesiredTarget = null;
    const scale = this.camDistance * 0.0021;
    const right = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    const forward = new THREE.Vector3(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    this.camTarget.addScaledVector(right, -dxPx * scale);
    this.camTarget.addScaledVector(forward, dyPx * scale);
    this.clampCameraTarget();
  }

  panDirectional(forwardAmt, rightAmt, dt) {
    this.camDesiredTarget = null;
    const speed = this.camDistance * 0.72 * dt;
    const right = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
    const forward = new THREE.Vector3(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
    this.camTarget.addScaledVector(right, rightAmt * speed);
    this.camTarget.addScaledVector(forward, forwardAmt * speed);
    this.clampCameraTarget();
  }

  clampCameraTarget() {
    this.camTarget.x = Math.max(-1, Math.min(MAP_SIZE, this.camTarget.x));
    this.camTarget.z = Math.max(-1, Math.min(MAP_SIZE, this.camTarget.z));
  }

  // Raycast screen pixel -> exact grid (x, y), prioritizing elevated mezzanines (y = ELEV_H)
  pickTile(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera({ x: ndcX, y: ndcY }, this.camera);
    const hit = new THREE.Vector3();
    if (this.lastGrid && this.raycaster.ray.intersectPlane(this.elevPlane, hit)) {
      const ex = Math.round(hit.x);
      const ez = Math.round(hit.z);
      if (this.lastGrid[ez]?.[ex]?.elevation >= 1) {
        return { x: ex, y: ez };
      }
    }
    if (this.raycaster.ray.intersectPlane(this.groundPlane, hit)) {
      return { x: Math.round(hit.x), y: Math.round(hit.z) };
    }
    return null;
  }

  // Project 3D world point to 2D overlay canvas pixel coordinates (zero per-call Vector3 allocations!)
  projectToScreen(wx, wy, wz, width, height) {
    const v = this._projVec;
    v.set(wx, wy, wz);
    v.project(this.camera);
    return {
      x: (v.x * 0.5 + 0.5) * width,
      y: (-v.y * 0.5 + 0.5) * height,
      visible: v.z < 1,
    };
  }

  resize(width, height) {
    const w = Math.max(320, Math.floor(width));
    const h = Math.max(240, Math.floor(height));
    if (this._lastW !== w || this._lastH !== h) {
      this._lastW = w;
      this._lastH = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      if (this.overlayCanvas) {
        this.overlayCanvas.width = w;
        this.overlayCanvas.height = h;
      }
    }
  }

  // Sync dynamic world state, animate 3D HD-2D scene, and draw crisp 2D tactical HUD overlay
  render(width, height, state, uiState, fxState, time, dt = 0.016) {
    const overlayCtx = this.overlayCtx;
    // Adaptive Auto-FPS Governor for entry-level tablets (e.g. TCL Tab A1 Plus):
    // If frame time stays > 38ms (~26fps) for ~45 frames, smoothly drop shadows/particles & DPR to restore 60fps!
    if (!this.perfDegraded && dt > 0.038) {
      this._slowFrames++;
      if (this._slowFrames >= 45) {
        this.perfDegraded = true;
        this.renderer.shadowMap.enabled = false;
        this.moonLight.castShadow = false;
        this.renderer.setPixelRatio(0.8);
        if (this.particles) this.particles.visible = false;
        this._lastW = 0; // force resize pass at new DPR
      }
    } else if (this._slowFrames > 0) {
      this._slowFrames = Math.max(0, this._slowFrames - 1);
    }
    this.resize(width, height);
    const { grid, units } = state;
    const {
      selectedUnitId,
      hoveredTile,
      actionMode,
      previewPath,
      reservedTu,
      hitPreview,
    } = uiState;

    // Smoothly interpolate orbit yaw, cinematic camera glide & update HD-2D VFX + recoil/death shake
    this.camYaw += (this.camTargetYaw - this.camYaw) * 0.14;
    if (this.camDesiredTarget) {
      this.camTarget.lerp(this.camDesiredTarget, Math.min(1, dt * 6.5));
      if (this.camTarget.distanceToSquared(this.camDesiredTarget) < 0.004) {
        this.camTarget.copy(this.camDesiredTarget);
        this.camDesiredTarget = null;
      }
    }
    this.vfx.update(grid, time, dt, this.camYaw, this.camTarget);
    const sh = this.vfx.shakeOffset;
    let exX = 0;
    let exY = 0;
    let exZ = 0;
    if (this.extraShake > 0.002) {
      exX = (Math.random() - 0.5) * this.extraShake;
      exY = (Math.random() - 0.5) * this.extraShake * 0.6;
      exZ = (Math.random() - 0.5) * this.extraShake;
      this.extraShake *= Math.pow(0.04, dt);
    } else {
      this.extraShake = 0;
    }

    // Update dedicated Muzzle Flash light decay (zero allocations)
    if (this.muzzleLight) {
      const mAge = time - this.muzzleFlashStart;
      if (mAge >= 0 && mAge < this.muzzleFlashDur) {
        const mp = 1 - mAge / this.muzzleFlashDur;
        this.muzzleLight.intensity = this.muzzleFlashIntensity * mp * mp;
      } else {
        this.muzzleLight.intensity = 0;
      }
    }

    // Position camera around diorama target (+ explosion & gunfire screen shake!)
    const horizDist = Math.cos(this.camPitch) * this.camDistance;
    const vertDist = Math.sin(this.camPitch) * this.camDistance;
    this.camera.position.set(
      this.camTarget.x + Math.sin(this.camYaw) * horizDist + sh.x + exX,
      vertDist + sh.y + exY,
      this.camTarget.z + Math.cos(this.camYaw) * horizDist + sh.z + exZ
    );
    this.camera.lookAt(
      this.camTarget.x + (sh.x + exX) * 0.5,
      0.25 + (sh.y + exY) * 0.5,
      this.camTarget.z + (sh.z + exZ) * 0.5
    );

    // Biome atmospheric tinting + relocate UFO / building lights & embers (only when the map changes)
    const biome = state.biome || 'farm_night';
    const ufoKey = `${state.seed}_${state.ufo?.cx}_${state.ufo?.cy}`;
    if (this.activeBiome !== biome || this.lastMapKey !== ufoKey) {
      this.activeBiome = biome;
      this.lastMapKey = ufoKey;
      if (biome === 'bunker_1962') {
        this.scene.background.setHex(0x050e0e);
        this.scene.fog.color.setHex(0x061212);
      } else if (biome === 'base_s94') {
        this.scene.background.setHex(0x0b0f18);
        this.scene.fog.color.setHex(0x0d121d);
      } else if (biome === 'dam_industrial') {
        this.scene.background.setHex(0x060f19);
        this.scene.fog.color.setHex(0x071320);
      } else if (biome === 'blackout_town') {
        this.scene.background.setHex(0x090c16);
        this.scene.fog.color.setHex(0x0a0f1c);
      } else {
        this.scene.background.setHex(0x070b14);
        this.scene.fog.color.setHex(0x080d18);
      }
      if (this.dropshipGroup) {
        this.dropshipGroup.visible = state.hasDropship !== false && biome !== 'base_s94';
        if (state.lz) {
          this.dropshipGroup.position.set(state.lz.shipX, 0, state.lz.shipY);
        }
      }
      const ux = state.ufo?.cx ?? 16;
      const uy = state.ufo?.cy ?? 6;
      this.ufoLight.position.set(ux, 1.8, uy);
      const uClass = state.ufo?.ufoClass || 'small';
      this.ufoLight.color.setHex(
        biome === 'base_s94'
          ? 0xff4d4f
          : biome === 'bunker_1962'
          ? 0x39ff9e
          : uClass === 'large'
          ? 0xb366ff
          : uClass === 'medium'
          ? 0x39ff9e
          : 0x38e8ff
      );
      this.ufoLight.distance = uClass === 'large' ? 16 : uClass === 'medium' ? 13.5 : 11;
      const bl = state.landmarks?.building;
      if (bl) {
        this.barnLight.position.set(bl.x, 1.5, bl.y);
        this.barnLight.visible = true;
      } else {
        this.barnLight.visible = false;
      }
      for (const s of this.particleSeeds) {
        if (s.isUfoEmber) {
          s.baseX = ux + (Math.random() - 0.5) * 8;
          s.baseZ = uy + (Math.random() - 0.5) * 8;
        }
      }
      this.rebuildUfoDome(state.ufo, biome);
      this.rebuildElevationPlatforms(grid);
    }
    this.lastGrid = grid;

    // 1. Sync Ground Tiles, 3D Objects, Corpses, Smoke
    let ufoCoreVisible = false;
    let ufoCoreAlive = false;
    let lampSlot = 0;

    for (let y = 0; y < MAP_SIZE; y++) {
      for (let x = 0; x < MAP_SIZE; x++) {
        const tile = grid[y][x];
        const visMode = !tile.explored ? 'unexplored' : tile.visible ? 'visible' : 'explored';
        const sig = `${tile.terrain}_${tile.variant}_${visMode}_${tile.elevation || 0}`;
        if (this.terrainSigs[y][x] !== sig) {
          this.terrainSigs[y][x] = sig;
          this.terrainMeshes[y][x].material = this.mats.getTerrainMaterial(
            tile.terrain,
            tile.variant,
            visMode
          );
          this.terrainMeshes[y][x].position.y =
            tile.elevation >= 1 ? ELEV_H : tile.terrain === 'water' ? -0.14 : 0;
        }

        const key = `${x},${y}`;
        const baseY = tile.elevation >= 1 ? ELEV_H : 0;

        // 3D Objects
        const wantObj = tile.explored && tile.object !== OBJECT.NONE;
        const objSig = wantObj ? `${tile.object}_${tile.visible ? 1 : 0}_${tile.elevation || 0}` : 'none';
        const existing = this.objectMap.get(key);
        if (tile.object === OBJECT.UFO_CORE || tile.object === OBJECT.MONOLITH) {
          ufoCoreAlive = true;
          if (tile.visible) ufoCoreVisible = true;
        }
        if (tile.object === OBJECT.LAMP_POST && tile.explored && lampSlot < this.lampLights.length) {
          const l = this.lampLights[lampSlot++];
          l.position.set(x + 0.3, 2.1 + baseY, y);
          l.intensity = tile.visible ? 3.2 + Math.sin(time * 0.008 + x) * 0.25 : 0.7;
        }

        if (!existing || existing.sig !== objSig) {
          if (existing?.mesh) this.scene.remove(existing.mesh);
          if (wantObj) {
            const mesh = this.createObjectMesh(tile.object, tile.visible);
            if (mesh) {
              mesh.position.x = x;
              mesh.position.y = baseY;
              mesh.position.z = y;
              this.scene.add(mesh);
              this.objectMap.set(key, { sig: objSig, mesh });
            }
          } else {
            this.objectMap.delete(key);
          }
        }

        // Corpses on ground
        const hasCorpse = tile.explored && tile.corpses.length > 0;
        const cEntry = this.corpseMap.get(key);
        const cSig = hasCorpse ? `${tile.corpses.length}_${tile.corpses[0].team}_${tile.visible ? 1 : 0}_${tile.elevation || 0}` : 'none';
        if (!cEntry || cEntry.sig !== cSig) {
          if (cEntry?.mesh) this.scene.remove(cEntry.mesh);
          if (hasCorpse) {
            const c0 = tile.corpses[tile.corpses.length - 1];
            const decal = new THREE.Mesh(
              new THREE.PlaneGeometry(0.85, 0.85),
              this.mats.getCorpseMaterial(c0.team, c0.suitColor)
            );
            decal.rotation.x = -Math.PI / 2;
            decal.position.set(x, 0.025 + baseY, y);
            this.scene.add(decal);
            this.corpseMap.set(key, { sig: cSig, mesh: decal });
          } else {
            this.corpseMap.delete(key);
          }
        }

        // Smoke & fire plumes are now continuously animated by HD2DVfxSystem!
      }
    }

    // 1B. Smooth UFO Dome / Roof Cutaway (reveals interior when a soldier enters, opens door, or sees inside)
    if (this.ufoRoofGroup) {
      let revealInterior = Boolean(this.hideRoof || uiState?.hideRoof);
      if (!revealInterior) {
        // Check if any alive X-COM soldier is standing under a roof tile
        for (const u of units) {
          if (u.team === 'xcom' && u.alive && grid[u.y]?.[u.x]?.roof) {
            revealInterior = true;
            break;
          }
        }
      }
      if (!revealInterior && state.ufo) {
        // Check if any interior UFO tile (non-wall, roofed) is currently visible via door/breach
        const { cx, cy, r } = state.ufo;
        outer: for (let dy = -(r - 1); dy <= r - 1; dy++) {
          for (let dx = -(r - 1); dx <= r - 1; dx++) {
            const tx = cx + dx;
            const ty = cy + dy;
            const t = grid[ty]?.[tx];
            if (t && t.roof && t.visible && t.object !== OBJECT.UFO_WALL && t.object !== OBJECT.UFO_DOOR_CLOSED) {
              revealInterior = true;
              break outer;
            }
          }
        }
      }
      // Also hide dome if no part of the UFO has been explored yet? No — keep dome visible only once explored!
      let ufoExplored = false;
      if (state.ufo) {
        const { cx, cy, r } = state.ufo;
        expLoop: for (let dy = -r; dy <= r; dy++) {
          for (let dx = -r; dx <= r; dx++) {
            if (grid[cy + dy]?.[cx + dx]?.explored) {
              ufoExplored = true;
              break expLoop;
            }
          }
        }
      }
      const targetOpacity = !ufoExplored ? 0.0 : revealInterior ? 0.0 : 0.94;
      this.ufoRoofOpacity += (targetOpacity - this.ufoRoofOpacity) * 0.14;
      const showDome = this.ufoRoofOpacity > 0.03;
      this.ufoRoofGroup.visible = showDome;
      if (showDome) {
        for (const m of this.ufoRoofMats) {
          m.opacity = this.ufoRoofOpacity;
        }
        const pulse = 0.55 + Math.sin(time * 0.0045) * 0.45;
        for (const nl of this.ufoRoofNavLights) {
          nl.material.opacity = this.ufoRoofOpacity * (0.45 + 0.55 * pulse);
        }
      }
    }

    // 2. Sync Paper-Cutout 2D Pixel-Art Units in 3D Space
    const animPos = fxState?.movingUnit;
    const animMap = fxState?.movingUnits;
    const seenUnitIds = new Set();

    for (const u of units) {
      const rtPos = animMap?.get(u.id);
      const gx = rtPos ? (rtPos.gx ?? rtPos.x ?? u.x) : animPos && animPos.id === u.id ? animPos.gx : u.x;
      const gy = rtPos ? (rtPos.gy ?? rtPos.y ?? u.y) : animPos && animPos.id === u.id ? animPos.gy : u.y;
      const tileVis = grid[Math.round(gy)]?.[Math.round(gx)]?.visible;
      const deathAnim = fxState?.deathAnims?.get(u.id);
      const isDying = Boolean(!u.alive && deathAnim && time - deathAnim.start < 440);
      const shouldShow = (u.alive || isDying) && (u.team === 'xcom' || tileVis);

      if (!shouldShow) {
        const old = this.unitMap.get(u.id);
        if (old) old.mesh.visible = false;
        continue;
      }

      seenUnitIds.add(u.id);
      const isMoving = Boolean((rtPos && rtPos.moving) || (animPos && animPos.id === u.id));

      // Compute 4-directional facing relative to camera (front/back + left/right flip while orbiting!)
      const [fdx, fdz] = FACING_VECTORS[((u.facing % 8) + 8) % 8];
      const camRightX = Math.cos(this.camYaw);
      const camRightZ = -Math.sin(this.camYaw);
      const camFwdX = -Math.sin(this.camYaw);
      const camFwdZ = -Math.cos(this.camYaw);
      const flipX = fdx * camRightX + fdz * camRightZ < -0.05;
      const facingAway = fdx * camFwdX + fdz * camFwdZ > 0.12;

      let entry = this.unitMap.get(u.id);
      if (!entry) {
        const mat = this.mats.getUnitMaterial(u);
        const geo = new THREE.PlaneGeometry(1.38, 1.38);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.scene.add(mesh);
        entry = {
          mesh,
          lastPose: 'idle',
          baseEmissive: mat.emissive.clone(),
          baseEmissiveIntensity: mat.emissiveIntensity,
          visX: gx,
          visY: gy,
          walkDist: 0,
          lastDustDist: 0,
          moveHoldUntil: 0,
          visFlip: flipX ? -1 : 1,
        };
        this.unitMap.set(u.id, entry);
      }

      // Smooth visual position interpolation + distance-driven stride (zero foot-skating!)
      const posAlpha = Math.min(1, dt * 18);
      const jumpDist = Math.hypot(gx - entry.visX, gy - entry.visY);
      if (jumpDist > 3.5) {
        entry.visX = gx;
        entry.visY = gy;
      } else {
        entry.visX += (gx - entry.visX) * posAlpha;
        entry.visY += (gy - entry.visY) * posAlpha;
      }
      if (jumpDist > 0.004) {
        entry.walkDist += jumpDist * posAlpha;
        if (!this.isLowEnd && !this.perfDegraded && entry.walkDist - entry.lastDustDist >= 0.85) {
          entry.lastDustDist = entry.walkDist;
          this.vfx.spawnFootDust(entry.visX, entry.visY);
        }
      }
      if (isMoving || jumpDist > 0.025) {
        entry.moveHoldUntil = time + 120;
      }
      const visualMoving = isMoving || time < entry.moveHoldUntil;

      // Crisp instant horizontal flip (no flat paper-spin squishing!)
      const flipSign = flipX ? -1 : 1;

      // 4-directional HD-2D sprite animation machine (6-frame real run cycle for main soldiers + 4-step for others)
      const recoilStart = fxState?.recoils?.get(u.id);
      const isShooting = Boolean(recoilStart && time - recoilStart < 250);
      const spriteKey =
        u.team === 'xcom' && !u.chitinUpgraded ? u.portraitId || u.id : u.species || '';
      const hasWalk6 = Boolean(ART_MANIFEST.walk6Units?.[spriteKey]);

      let basePose = 'idle';
      if (isShooting) {
        basePose = 'shoot';
      } else if (visualMoving) {
        if (hasWalk6) {
          const walk6 = ['walk1', 'walk2', 'walk3', 'walk4', 'walk5', 'walk6'];
          const stepIdx = Math.floor(entry.walkDist / 0.24) % walk6.length;
          basePose = walk6[stepIdx];
        } else {
          const walkCycle = ['walk1', 'idle', 'walk2', 'idle'];
          const stepIdx = Math.floor(entry.walkDist / 0.34) % walkCycle.length;
          basePose = walkCycle[stepIdx];
        }
      } else if (u.kneeling) {
        basePose = 'kneel';
      }

      const pose = facingAway ? `back_${basePose === 'kneel' ? 'idle' : basePose}` : basePose;

      if (entry.lastPose !== pose) {
        entry.lastPose = pose;
        entry.mesh.material.map = this.mats.getUnitTexture(u, pose);
        entry.mesh.material.needsUpdate = true;
      }

      // Subtle physical polish on top of real pixel frames (distance-synced subtle bounce, crisp recoil kick)
      const phaseSeed = u.x * 1.7 + u.y * 2.3;
      let scaleY =
        basePose === 'kneel' && facingAway
          ? 0.82
          : basePose === 'idle' && !visualMoving
          ? 1.0 + Math.sin(time * 0.004 + phaseSeed) * 0.014
          : 1.0;
      let scaleX = 1.0;
      let hopY = 0;
      let leanZ = 0;
      let kickX = 0;
      let kickZ = 0;

      if (visualMoving) {
        if (hasWalk6) {
          // Real 6-frame grounded march already animates both legs & weight — zero artificial hopping!
          hopY = 0;
          scaleY = 1.0;
          scaleX = 1.0;
          leanZ = 0;
        } else {
          const stride = entry.walkDist * Math.PI * 2.75;
          const bounce = Math.abs(Math.sin(stride));
          hopY = bounce * 0.055;
          scaleY = 0.98 + bounce * 0.04;
          scaleX = 1.02 - bounce * 0.03;
          leanZ = Math.sin(stride) * 0.035 * (flipX ? -1 : 1);
        }
      }

      if (isShooting) {
        const rp = 1 - (time - recoilStart) / 250;
        const kick = rp * rp;
        leanZ += (flipX ? -0.11 : 0.11) * kick;
        kickX = -fdx * 0.11 * kick;
        kickZ = -fdz * 0.11 * kick;
        scaleX = 1.0 + 0.04 * kick;
      }

      const flashStart = fxState?.hitFlashes?.get(u.id);
      if (isDying) {
        const dp = Math.min(1, (time - deathAnim.start) / 460);
        const eased = 1 - Math.pow(1 - dp, 2);
        leanZ = (flipX ? 1 : -1) * (Math.PI * 0.48) * eased;
        hopY = -0.34 * eased;
        kickX -= fdx * 0.24 * eased;
        kickZ -= fdz * 0.24 * eased;
        entry.mesh.material.emissive.set(dp < 0.28 ? '#ffffff' : '#ff2a2a');
        entry.mesh.material.emissiveIntensity = 1.6 * (1 - dp);
        entry.mesh.material.opacity = 1 - dp * 0.85;
        entry.mesh.material.transparent = true;
      } else if (flashStart && time - flashStart < 230) {
        const fp = 1 - (time - flashStart) / 230;
        entry.mesh.material.emissive.set(fp > 0.5 ? '#ffffff' : '#ff2a2a');
        entry.mesh.material.emissiveIntensity = 1.9 * fp + 0.4;
        entry.mesh.material.opacity = 1;
      } else if (isShooting && time - recoilStart < 95) {
        entry.mesh.material.emissive.set('#ffdf88');
        entry.mesh.material.emissiveIntensity = 0.85;
        entry.mesh.material.opacity = 1;
      } else {
        entry.mesh.material.emissive.copy(entry.baseEmissive);
        entry.mesh.material.emissiveIntensity = entry.baseEmissiveIntensity;
        entry.mesh.material.opacity = 1;
      }

      entry.mesh.visible = true;
      const unitScale = u.scale || 1;
      const spriteH = 1.38 * unitScale * scaleY;
      const unitBaseY = getTileBaseY(grid, entry.visX, entry.visY);
      entry.mesh.scale.set(flipSign * scaleX * unitScale, scaleY * unitScale, 1);
      entry.mesh.position.set(entry.visX + kickX, unitBaseY + spriteH * 0.47 + hopY, entry.visY + kickZ);
      // Billboard faces the camera horizontally (authentic HD-2D paper cut-out!)
      entry.mesh.rotation.set(0, this.camYaw, leanZ);
    }

    // Remove stale units (e.g. after map reset)
    for (const [id, entry] of this.unitMap.entries()) {
      if (!seenUnitIds.has(id) && !units.some((u) => u.id === id)) {
        this.scene.remove(entry.mesh);
        this.unitMap.delete(id);
      }
    }

    // Turn off any unused pooled lamp lights
    for (let i = lampSlot; i < this.lampLights.length; i++) {
      this.lampLights[i].intensity = 0;
    }

    // 3. Animate Dynamic Lights, UFO Reactor / Monolith, Falcão-1 Beacons & Particles
    this.lzLight.intensity = 4.0 + Math.sin(time * 0.004) * 0.9;
    this.ufoLight.intensity = ufoCoreAlive
      ? (ufoCoreVisible ? (biome === 'bunker_1962' ? 9.5 : 7.5) : 2.2) + Math.sin(time * 0.006) * 1.6
      : 0;
    if (this.ufoCoreOrb) {
      this.ufoCoreOrb.rotation.y = time * 0.0018;
      this.ufoCoreOrb.position.y = 0.88 + Math.sin(time * 0.004) * 0.08;
    }
    if (this.ufoCoreRing) {
      this.ufoCoreRing.rotation.z = time * 0.0025;
    }
    if (this.monolithRing) {
      this.monolithRing.rotation.z = -time * 0.0022;
      this.monolithRing.position.y = 1.38 + Math.sin(time * 0.003) * 0.1;
    }
    for (const b of this.dropshipBeacons) {
      const blink = Math.sin(time * 0.006 + b.phase) > 0.25;
      b.mat.opacity = blink ? 1 : 0.2;
      b.mat.transparent = true;
    }
    for (const tMat of this.dropshipThrusters) {
      tMat.opacity = 0.45 + Math.sin(time * 0.015) * 0.22;
    }
    if (this.dropshipBillboard) {
      this.dropshipBillboard.rotation.y = this.camYaw;
    }
    for (const entry of this.objectMap.values()) {
      if (entry.mesh?.userData?.isBillboard) {
        entry.mesh.rotation.y = this.camYaw;
      }
    }

    const sel = units.find((u) => u.id === selectedUnitId && u.alive);
    if (sel) {
      const selRt = animMap?.get(sel.id);
      const sgx = selRt ? (selRt.gx ?? selRt.x ?? sel.x) : animPos && animPos.id === sel.id ? animPos.gx : sel.x;
      const sgy = selRt ? (selRt.gy ?? selRt.y ?? sel.y) : animPos && animPos.id === sel.id ? animPos.gy : sel.y;
      const sBaseY = getTileBaseY(grid, sgx, sgy);
      const [fdx, fdz] = FACING_VECTORS[((sel.facing % 8) + 8) % 8];
      this.soldierLight.intensity = 3.4;
      this.soldierLight.position.set(sgx + fdx * 1.1, 1.35 + sBaseY, sgy + fdz * 1.1);

      this.selRing.visible = true;
      this.selRing.position.set(sgx, 0.035 + sBaseY, sgy);
      this.selRing.scale.setScalar(0.95 + Math.sin(time * 0.007) * 0.06);

      this.selChevron.visible = true;
      this.selChevron.position.set(sgx, 1.58 + sBaseY + Math.sin(time * 0.007) * 0.09, sgy);
      this.selChevron.rotation.y = time * 0.003;
    } else {
      this.soldierLight.intensity = 0;
      this.selRing.visible = false;
      this.selChevron.visible = false;
    }

    // Drift 3D fireflies & embers
    const posAttr = this.particles.geometry.attributes.position;
    for (let i = 0; i < this.particleSeeds.length; i++) {
      const s = this.particleSeeds[i];
      const t = time * 0.001 * s.speed + s.phase;
      posAttr.setXYZ(
        i,
        s.baseX + Math.sin(t) * 0.6,
        s.isUfoEmber ? ((t * 0.7) % 3.2) + 0.15 : 0.45 + Math.sin(t * 1.3) * 0.35,
        s.baseZ + Math.cos(t * 0.9) * 0.6
      );
    }
    posAttr.needsUpdate = true;

    // 4. Tactical 3D Indicators (Hover, A* Path Dots, Grenade AoE, Aim Line)
    if (hoveredTile && grid[hoveredTile.y]?.[hoveredTile.x]?.explored) {
      const hBaseY = getTileBaseY(grid, hoveredTile.x, hoveredTile.y);
      this.hoverMesh.visible = true;
      this.hoverMesh.position.set(hoveredTile.x, 0.035 + hBaseY, hoveredTile.y);
      this.hoverMat.color.setHex(actionMode !== 'move' ? 0xff4d4f : 0x69f0ae);
    } else {
      this.hoverMesh.visible = false;
    }

    // Update pooled A* path dots (0 allocations!)
    for (let i = 0; i < this.pathDotPool.length; i++) {
      this.pathDotPool[i].visible = false;
    }
    if (actionMode === 'move' && previewPath?.path?.length && sel) {
      const steps = previewPath.path;
      const count = Math.min(steps.length, this.pathDotPool.length);
      for (let idx = 0; idx < count; idx++) {
        const step = steps[idx];
        const rem = sel.tu - step.cumTu;
        const m = this.pathDotPool[idx];
        m.material = rem < 0 ? this.pathDotMats.over : rem < reservedTu ? this.pathDotMats.reserved : this.pathDotMats.ok;
        m.position.set(step.x, 0.14, step.y);
        m.scale.setScalar(idx === steps.length - 1 ? 1.45 : 1.0);
        m.visible = true;
      }
    }

    // Update pooled AoE / Flare highlight tiles (0 allocations!)
    for (let i = 0; i < this.aoeTilePool.length; i++) {
      this.aoeTilePool[i].visible = false;
    }
    if ((actionMode === 'grenade' || actionMode === 'flare') && hoveredTile) {
      const isFlare = actionMode === 'flare';
      const rad = isFlare ? FLARE_SPEC.lightRadius : GRENADE_SPEC.radius;
      const mat = isFlare ? this.aoeMats.flare : this.aoeMats.grenade;
      const rCeil = Math.ceil(rad);
      let used = 0;
      for (let y = hoveredTile.y - rCeil; y <= hoveredTile.y + rCeil; y++) {
        for (let x = hoveredTile.x - rCeil; x <= hoveredTile.x + rCeil; x++) {
          if (used >= this.aoeTilePool.length) break;
          if (x < 0 || y < 0 || x >= MAP_SIZE || y >= MAP_SIZE) continue;
          if (!isFlare && !grid[y][x].explored) continue;
          if (Math.hypot(x - hoveredTile.x, y - hoveredTile.y) <= rad) {
            const p = this.aoeTilePool[used++];
            p.material = mat;
            p.position.set(x, 0.028, y);
            p.visible = true;
          }
        }
      }
    }

    // Update pre-allocated 3D Aim / Grenade / Flare Arc Line in-place (0 allocations!)
    if (sel && hoveredTile && actionMode !== 'move') {
      const posAttr = this.aimLine.geometry.attributes.position;
      if (actionMode === 'grenade' || actionMode === 'flare') {
        const maxR = actionMode === 'flare' ? FLARE_SPEC.maxRange : GRENADE_SPEC.maxRange;
        const dist = Math.hypot(hoveredTile.x - sel.x, hoveredTile.y - sel.y);
        this.aimLineMat.color.setHex(dist <= maxR ? (actionMode === 'flare' ? 0xff7b54 : 0xffa940) : 0xff4d4f);
        for (let i = 0; i <= 16; i++) {
          const t = i / 16;
          posAttr.setXYZ(
            i,
            sel.x + (hoveredTile.x - sel.x) * t,
            0.7 + Math.sin(t * Math.PI) * 2.2 * (1 - t * 0.2),
            sel.y + (hoveredTile.y - sel.y) * t
          );
        }
        this.aimLine.geometry.setDrawRange(0, 17);
      } else {
        this.aimLineMat.color.setHex(hitPreview?.blocked ? 0xff4d4f : 0xffe042);
        posAttr.setXYZ(0, sel.x, 0.72, sel.y);
        posAttr.setXYZ(1, hoveredTile.x, 0.55, hoveredTile.y);
        this.aimLine.geometry.setDrawRange(0, 2);
      }
      posAttr.needsUpdate = true;
      this.aimLine.visible = true;
    } else {
      this.aimLine.visible = false;
    }

    // 5. Render Active 3D Projectiles using pre-allocated slot pool (0 allocations!)
    for (const slot of this.projSlots) {
      slot.mesh.visible = false;
      slot.trail.visible = false;
    }
    this.fxLight.intensity = 0;

    if (fxState?.projectiles?.length) {
      const count = Math.min(fxState.projectiles.length, this.projSlots.length);
      for (let i = 0; i < count; i++) {
        const p = fxState.projectiles[i];
        const slot = this.projSlots[i];
        const x1 = p.from.x;
        const z1 = p.from.y;
        const x2 = p.to.x;
        const z2 = p.to.y;

        if (p.type === 'grenade' || p.type === 'flare') {
          const gx = x1 + (x2 - x1) * p.progress;
          const gz = z1 + (z2 - z1) * p.progress;
          const gy = 0.7 + Math.sin(p.progress * Math.PI) * 2.4;
          slot.mesh.geometry = this.fxGeos.grenade;
          slot.mesh.material = p.type === 'flare' ? this.fxMats.flare : this.fxMats.grenade;
          slot.mesh.scale.setScalar(1);
          slot.mesh.position.set(gx, gy, gz);
          slot.mesh.rotation.set(p.progress * 10, p.progress * 8, 0);
          slot.mesh.visible = true;
          if (p.type === 'flare') {
            this.fxLight.color.setHex(0xff595e);
            this.fxLight.intensity = 6.5;
            this.fxLight.position.set(gx, gy + 0.2, gz);
          }
        } else if (p.type === 'laser') {
          const start = new THREE.Vector3(x1, 0.74, z1);
          const end = new THREE.Vector3(x2, 0.62, z2);
          const dir = new THREE.Vector3().subVectors(end, start);
          const len = Math.max(0.05, dir.length());
          slot.mesh.geometry = this.fxGeos.laser;
          slot.mesh.material = this.fxMats.laser;
          slot.mesh.scale.set(1, len, 1);
          slot.mesh.position.copy(start).addScaledVector(dir, 0.5);
          slot.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
          slot.mesh.visible = true;

          this.fxLight.color.setHex(0xff3b30);
          this.fxLight.intensity = 6.0;
          this.fxLight.position.set((x1 + x2) / 2, 1.3, (z1 + z2) / 2);
        } else {
          const hx = x1 + (x2 - x1) * p.progress;
          const hz = z1 + (z2 - z1) * p.progress;
          const hy = 0.72 + (0.6 - 0.72) * p.progress;
          const colHex = p.type === 'plasma' ? 0x39ff14 : p.type === 'heavy' ? 0xff922b : 0xffe066;

          slot.mesh.geometry = p.type === 'plasma' ? this.fxGeos.plasma : this.fxGeos.bullet;
          slot.mesh.material = p.type === 'plasma' ? this.fxMats.plasma : p.type === 'heavy' ? this.fxMats.heavy : this.fxMats.bullet;
          slot.mesh.scale.setScalar(1);
          slot.mesh.rotation.set(0, 0, 0);
          slot.mesh.position.set(hx, hy, hz);
          slot.mesh.visible = true;

          const tailT = Math.max(0, p.progress - 0.26);
          const tx = x1 + (x2 - x1) * tailT;
          const tz = z1 + (z2 - z1) * tailT;
          const tAttr = slot.trail.geometry.attributes.position;
          tAttr.setXYZ(0, tx, hy, tz);
          tAttr.setXYZ(1, hx, hy, hz);
          tAttr.needsUpdate = true;
          slot.trail.material = p.type === 'plasma' ? this.fxMats.trailPlasma : p.type === 'heavy' ? this.fxMats.trailHeavy : this.fxMats.trailBullet;
          slot.trail.visible = true;

          this.fxLight.color.setHex(colHex);
          this.fxLight.intensity = p.type === 'plasma' ? 6.5 : 4.5;
          this.fxLight.position.set(hx, 1.2, hz);
        }
      }
    }

    if (fxState?.explosions?.length) {
      for (const exp of fxState.explosions) {
        const alpha = Math.max(0, 1 - exp.progress);
        // Blinding dynamic 3D explosion flash light illuminating the entire diorama!
        this.fxLight.color.setHex(exp.progress < 0.25 ? 0xfff3bf : 0xff7b1c);
        this.fxLight.intensity = 28 * alpha;
        this.fxLight.position.set(exp.x, 2.0, exp.y);
      }
    }

    // Render WebGL 3D Scene!
    this.renderer.render(this.scene, this.camera);

    // 6. Crisp 2D Projected Tactical HUD Overlay (HP/TU bars, Hit %, TU Cost, Combat Popups)
    if (overlayCtx) {
      overlayCtx.clearRect(0, 0, width, height);

      // Unit overhead micro-bars
      for (const u of units) {
        if (!u.alive) continue;
        const gx = animPos && animPos.id === u.id ? animPos.gx : u.x;
        const gy = animPos && animPos.id === u.id ? animPos.gy : u.y;
        if (u.team === 'alien' && !grid[Math.round(gy)]?.[Math.round(gx)]?.visible) continue;

        const pt = this.projectToScreen(gx, 1.38, gy, width, height);
        if (!pt.visible) continue;
        const barW = 28;
        const bx = Math.round(pt.x - barW / 2);
        const by = Math.round(pt.y);

        if (u.team === 'xcom') {
          overlayCtx.fillStyle = 'rgba(4, 7, 12, 0.86)';
          overlayCtx.fillRect(bx - 1, by - 1, barW + 2, 7);
          overlayCtx.fillStyle = '#ff4d4f';
          overlayCtx.fillRect(bx, by, Math.round(barW * Math.max(0, u.hp / u.maxHp)), 2);
          overlayCtx.fillStyle = '#52e052';
          overlayCtx.fillRect(bx, by + 3, Math.round(barW * Math.max(0, u.tu / u.maxTu)), 2);
        } else {
          overlayCtx.fillStyle = 'rgba(4, 7, 12, 0.88)';
          overlayCtx.fillRect(bx - 1, by - 1, barW + 2, 5);
          overlayCtx.fillStyle = u.isLeader ? '#ff922b' : '#ff3b30';
          overlayCtx.fillRect(bx, by, Math.round(barW * Math.max(0, u.hp / u.maxHp)), 3);
        }
      }

      // Directional Tactical Cover Shields on hovered tile before moving!
      if (actionMode === 'move' && hoveredTile && grid[hoveredTile.y]?.[hoveredTile.x]?.explored) {
        const cov = getTileCoverInfo(grid, hoveredTile.x, hoveredTile.y);
        if (cov.dirs.length > 0) {
          for (const d of cov.dirs) {
            const sp = this.projectToScreen(
              hoveredTile.x + d.dx * 0.44,
              0.38,
              hoveredTile.y + d.dy * 0.44,
              width,
              height
            );
            if (sp.visible) {
              drawMiniShield(overlayCtx, sp.x, sp.y, d.full);
            }
          }
          const badgePt = this.projectToScreen(hoveredTile.x, 0.12, hoveredTile.y, width, height);
          if (badgePt.visible) {
            const txt = cov.bestCover >= 100 ? '🛡 COB TOTAL' : `🛡 COB -${cov.bestCover}%`;
            const col = cov.bestCover >= 100 ? '#5cecff' : '#ffd43b';
            overlayCtx.font = 'bold 10px monospace';
            overlayCtx.textAlign = 'center';
            const bw = txt.length * 6.5 + 10;
            overlayCtx.fillStyle = 'rgba(5, 8, 14, 0.9)';
            overlayCtx.fillRect(badgePt.x - bw / 2, badgePt.y + 8, bw, 15);
            overlayCtx.strokeStyle = col;
            overlayCtx.lineWidth = 1;
            overlayCtx.strokeRect(badgePt.x - bw / 2, badgePt.y + 8, bw, 15);
            overlayCtx.fillStyle = col;
            overlayCtx.fillText(txt, badgePt.x, badgePt.y + 19);
          }
        }
      }

      // Path final TU cost badge
      if (actionMode === 'move' && previewPath?.path?.length && sel) {
        const last = previewPath.path[previewPath.path.length - 1];
        const pt = this.projectToScreen(last.x, 0.45, last.y, width, height);
        if (pt.visible) {
          const rem = sel.tu - last.cumTu;
          const col = rem < 0 ? '#ff4d4f' : rem < reservedTu ? '#ffa940' : '#4ef068';
          overlayCtx.font = 'bold 11px monospace';
          overlayCtx.textAlign = 'center';
          overlayCtx.fillStyle = 'rgba(5, 8, 14, 0.88)';
          overlayCtx.fillRect(pt.x - 24, pt.y - 18, 48, 16);
          overlayCtx.strokeStyle = col;
          overlayCtx.lineWidth = 1;
          overlayCtx.strokeRect(pt.x - 24, pt.y - 18, 48, 16);
          overlayCtx.fillStyle = col;
          overlayCtx.fillText(`${last.cumTu} TU`, pt.x, pt.y - 6);
        }
      }

      // Aim / Grenade / Medikit reticle badge
      if (sel && hoveredTile && actionMode !== 'move') {
        const pt = this.projectToScreen(hoveredTile.x, 1.05, hoveredTile.y, width, height);
        if (pt.visible) {
          let label = '';
          let col = '#ffe042';
          if (actionMode === 'grenade') {
            if (hitPreview?.throwBlocked) {
              label = hitPreview.label || 'TETO BLOQUEIA';
              col = '#ff4d4f';
            } else {
              const dist = Math.hypot(hoveredTile.x - sel.x, hoveredTile.y - sel.y);
              const ok = dist <= GRENADE_SPEC.maxRange;
              label = ok ? 'GRANADA 25TU' : 'FORA ALCANCE';
              col = ok ? '#ffa940' : '#ff4d4f';
            }
          } else if (actionMode === 'flare') {
            if (hitPreview?.throwBlocked) {
              label = hitPreview.label || 'TETO BLOQUEIA';
              col = '#ff4d4f';
            } else {
              const dist = Math.hypot(hoveredTile.x - sel.x, hoveredTile.y - sel.y);
              const ok = dist <= FLARE_SPEC.maxRange;
              label = ok ? 'FLARE 15TU' : 'FORA ALCANCE';
              col = ok ? '#ff7b54' : '#ff4d4f';
            }
          } else if (actionMode === 'smoke') {
            if (hitPreview?.throwBlocked) {
              label = hitPreview.label || 'TETO BLOQUEIA';
              col = '#ff4d4f';
            } else {
              label = '🌫️ FUMAÇA 20TU';
              col = '#94a3b8';
            }
          } else if (actionMode === 'medikit') {
            const ok = Math.hypot(hoveredTile.x - sel.x, hoveredTile.y - sel.y) <= 1.5;
            label = ok ? 'CURAR +28HP' : 'APROXIME-SE';
            col = ok ? '#69db7c' : '#ff4d4f';
          } else if (actionMode === 'stun') {
            const ok = Math.hypot(hoveredTile.x - sel.x, hoveredTile.y - sel.y) <= 1.5;
            label = ok ? '⚡ ATORDOAR 14TU' : 'APROXIME-SE';
            col = ok ? '#38bdf8' : '#ff4d4f';
          } else if (hitPreview) {
            const elevTag =
              hitPreview.elevationMod > 0
                ? ' ▲+15%'
                : hitPreview.elevationMod < 0
                ? ' ▼-10%'
                : '';
            label = hitPreview.blocked
              ? 'BLOQUEADO'
              : `${hitPreview.chance}%${hitPreview.cover > 0 ? ` (COB -${hitPreview.cover}%)` : ''}${elevTag}`;
            col = hitPreview.blocked ? '#ff4d4f' : '#ffe042';
          }
          if (label) {
            overlayCtx.font = 'bold 12px monospace';
            overlayCtx.textAlign = 'center';
            const w = Math.max(82, label.length * 7.5 + 14);
            overlayCtx.fillStyle = 'rgba(5, 8, 14, 0.92)';
            overlayCtx.fillRect(pt.x - w / 2, pt.y - 24, w, 20);
            overlayCtx.strokeStyle = col;
            overlayCtx.lineWidth = 1.2;
            overlayCtx.strokeRect(pt.x - w / 2, pt.y - 24, w, 20);
            overlayCtx.fillStyle = col;
            overlayCtx.fillText(label, pt.x, pt.y - 10);
          }
        }
      }

      // Floating combat popups (-34, MISS, REACTION FIRE!, etc.)
      // Crisp Loot beacons on explored tiles with dropped weapons/medikits!
      for (let ly = 0; ly < MAP_SIZE; ly++) {
        for (let lx = 0; lx < MAP_SIZE; lx++) {
          const lt = grid[ly][lx];
          if (lt.explored && lt.loot?.length > 0) {
            const bY = getTileBaseY(grid, lx, ly);
            const pt = this.projectToScreen(lx, bY + 0.35 + Math.sin(time * 0.005 + lx) * 0.08, ly, width, height);
            if (!pt.visible) continue;
            overlayCtx.save();
            overlayCtx.font = 'bold 11px monospace';
            overlayCtx.textAlign = 'center';
            overlayCtx.fillStyle = 'rgba(12, 18, 28, 0.88)';
            overlayCtx.fillRect(pt.x - 16, pt.y - 10, 32, 16);
            overlayCtx.strokeStyle = '#ffd43b';
            overlayCtx.lineWidth = 1;
            overlayCtx.strokeRect(pt.x - 16, pt.y - 10, 32, 16);
            overlayCtx.fillStyle = '#ffd43b';
            overlayCtx.fillText('🎒', pt.x, pt.y + 2);
            overlayCtx.restore();
          }
        }
      }

      if (fxState?.popups?.length) {
        for (const pop of fxState.popups) {
          const pt = this.projectToScreen(pop.x, 1.5 + pop.progress * 0.9, pop.y, width, height);
          if (!pt.visible) continue;
          const alpha = Math.max(0, 1 - Math.max(0, pop.progress - 0.55) / 0.45);
          overlayCtx.save();
          overlayCtx.globalAlpha = alpha;
          overlayCtx.font = 'bold 13px monospace';
          overlayCtx.textAlign = 'center';
          overlayCtx.fillStyle = '#000';
          overlayCtx.fillText(pop.text, pt.x + 1, pt.y + 1);
          overlayCtx.fillStyle = pop.color || '#fff';
          overlayCtx.fillText(pop.text, pt.x, pt.y);
          overlayCtx.restore();
        }
      }
    }
  }

  rebuildUfoDome(ufo, biome) {
    if (this.ufoRoofGroup) {
      this.scene.remove(this.ufoRoofGroup);
      this.ufoRoofGroup.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      });
      this.ufoRoofGroup = null;
      this.ufoRoofMats = [];
      this.ufoRoofNavLights = [];
    }
    if (!ufo || biome === 'bunker_1962' || biome === 'base_s94') return;

    const { cx, cy, r, ufoClass, missionKind } = ufo;
    const grp = new THREE.Group();
    grp.position.set(cx, 0, cy);

    const accentHex =
      ufoClass === 'large' ? 0xc084fc : ufoClass === 'medium' ? 0x39ff9e : 0x38e8ff;

    const rimMat = new THREE.MeshStandardMaterial({
      color: 0x4b5c78,
      roughness: 0.34,
      metalness: 0.78,
      transparent: true,
      opacity: 0.94,
    });
    const domeMat = new THREE.MeshStandardMaterial({
      color: 0x334159,
      roughness: 0.3,
      metalness: 0.82,
      transparent: true,
      opacity: 0.94,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: 0x5c7296,
      emissive: accentHex,
      emissiveIntensity: 0.25,
      roughness: 0.24,
      metalness: 0.85,
      transparent: true,
      opacity: 0.94,
    });
    const glowRingMat = new THREE.MeshBasicMaterial({
      color: accentHex,
      transparent: true,
      opacity: 0.88,
    });
    this.ufoRoofMats = [rimMat, domeMat, capMat, glowRingMat];

    // 1. Sleek beveled saucer skirt overlapping the octagonal perimeter walls
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(r + 0.28, r + 0.72, 0.42, 8),
      rimMat
    );
    skirt.rotation.y = Math.PI / 8;
    skirt.position.y = 1.66;
    skirt.castShadow = true;
    skirt.receiveShadow = true;
    grp.add(skirt);

    // 2. Main upper flying-saucer deck
    const deck = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.56, r + 0.22, 0.58, 16),
      domeMat
    );
    deck.position.y = 2.12;
    deck.castShadow = true;
    grp.add(deck);

    // 3. Command cupola cap
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 0.22, r * 0.52, 0.3, 16),
      capMat
    );
    cap.position.y = 2.54;
    grp.add(cap);

    // 4. Glowing energy ring around cupola
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(r * 0.54, 0.045, 8, 28),
      glowRingMat
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 2.41;
    grp.add(ring);

    // 5. 8 Perimeter navigation beacons
    const navLights = [];
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const lm = new THREE.MeshBasicMaterial({
        color: accentHex,
        transparent: true,
        opacity: 0.9,
      });
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), lm);
      bulb.position.set(Math.cos(ang) * (r + 0.48), 1.68, Math.sin(ang) * (r + 0.48));
      grp.add(bulb);
      navLights.push(bulb);
    }
    this.ufoRoofNavLights = navLights;

    if (missionKind === 'crash_site') {
      grp.rotation.z = 0.032;
      grp.rotation.x = -0.024;
    }

    this.scene.add(grp);
    this.ufoRoofGroup = grp;
    this.ufoRoofOpacity = 0.94;
  }

  rebuildElevationPlatforms(grid) {
    if (this.elevGroup) {
      this.scene.remove(this.elevGroup);
      this.elevGroup.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      });
      this.elevGroup = null;
    }
    const grp = new THREE.Group();
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x263140,
      roughness: 0.72,
      metalness: 0.42,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xe6b12e,
      roughness: 0.5,
      metalness: 0.35,
    });
    const rampMat = new THREE.MeshStandardMaterial({
      color: 0x49586b,
      roughness: 0.58,
      metalness: 0.48,
    });

    const baseGeo = new THREE.BoxGeometry(0.98, ELEV_H - 0.02, 0.98);
    const trimGeo = new THREE.BoxGeometry(1.0, 0.06, 1.0);
    const rampGeo = new THREE.BoxGeometry(0.86, 0.14, 1.18);

    for (let y = 0; y < MAP_SIZE; y++) {
      for (let x = 0; x < MAP_SIZE; x++) {
        const t = grid[y][x];
        if (t.elevation >= 1) {
          const block = new THREE.Mesh(baseGeo, wallMat);
          block.position.set(x, (ELEV_H - 0.02) / 2, y);
          block.castShadow = true;
          block.receiveShadow = true;
          grp.add(block);

          const trim = new THREE.Mesh(trimGeo, trimMat);
          trim.position.set(x, ELEV_H - 0.03, y);
          grp.add(trim);
        } else if (t.isRamp) {
          // Orient ramp slope toward adjacent elevated platform
          let dirX = 0;
          let dirZ = -1;
          if (grid[y - 1]?.[x]?.elevation >= 1) {
            dirX = 0;
            dirZ = -1;
          } else if (grid[y + 1]?.[x]?.elevation >= 1) {
            dirX = 0;
            dirZ = 1;
          } else if (grid[y]?.[x + 1]?.elevation >= 1) {
            dirX = 1;
            dirZ = 0;
          } else if (grid[y]?.[x - 1]?.elevation >= 1) {
            dirX = -1;
            dirZ = 0;
          }
          const ramp = new THREE.Mesh(rampGeo, rampMat);
          ramp.position.set(x, ELEV_H * 0.44, y);
          const yaw = Math.atan2(dirX, dirZ);
          ramp.rotation.order = 'YXZ';
          ramp.rotation.y = yaw;
          ramp.rotation.x = -Math.atan2(ELEV_H, 1.0);
          ramp.castShadow = true;
          ramp.receiveShadow = true;
          grp.add(ramp);

          // 3 visual steps/ribs on the ramp
          for (let s = 0; s < 3; s++) {
            const frac = (s + 0.5) / 3;
            const step = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.04, 0.08), trimMat);
            step.position.set(
              x + dirX * (frac - 0.5) * 0.82,
              ELEV_H * frac + 0.03,
              y + dirZ * (frac - 0.5) * 0.82
            );
            step.rotation.y = yaw;
            grp.add(step);
          }
        }
      }
    }
    this.scene.add(grp);
    this.elevGroup = grp;
  }

  dispose() {
    if (this.elevGroup) {
      this.scene.remove(this.elevGroup);
      this.elevGroup.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      });
      this.elevGroup = null;
    }
    if (this.ufoRoofGroup) {
      this.scene.remove(this.ufoRoofGroup);
      this.ufoRoofGroup.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      });
      this.ufoRoofGroup = null;
    }
    this.vfx?.dispose();
    this.pathDotGeo?.dispose();
    Object.values(this.pathDotMats || {}).forEach((m) => m.dispose());
    this.aoeTileGeo?.dispose();
    Object.values(this.aoeMats || {}).forEach((m) => m.dispose());
    this.aimLine?.geometry?.dispose();
    this.aimLineMat?.dispose();
    Object.values(this.fxGeos || {}).forEach((g) => g.dispose());
    Object.values(this.fxMats || {}).forEach((m) => m.dispose());
    this.projSlots?.forEach((s) => s.trail.geometry.dispose());
    this.renderer.dispose();
  }
}
