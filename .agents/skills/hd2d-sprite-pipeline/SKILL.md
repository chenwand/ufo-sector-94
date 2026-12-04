---
name: hd2d-sprite-pipeline
description: >-
  Studio pipeline for creating crisp 32-bit HD-2D tactical pixel-art character sprites
  and 2x2 animation sheets (idle, walk1, walk2, kneel, shoot) for UFO: Sector 94.
  Covers prompt conventions, solid #FF00FF magenta chroma-keying, 3-pass JPEG halo
  defringing, foot-baseline alignment into 64x64 transparent PNGs, and Three.js NearestFilter setup.
  Use whenever adding new soldiers, aliens (Muton, Floater, Chryssalid, etc.), or animation frames.
---

# HD-2D Tactical Sprite Pipeline (`UFO: Sector 94`)

This skill standardizes how character sprites and animation frames are generated, cleaned,
verified, and integrated into the Three.js 2.5D HD-2D diorama renderer and 2D isometric fallback.

## 1. Visual Style & Prompt Rules

Always enforce these exact constraints when calling `image-generator`:

- **Proportions & Perspective**: 32-bit HD-2D tactical RPG pixel art (*Triangle Strategy* / *Metal Slug* / *X-COM 1994* proportions, chunky readable heroic silhouette), 3/4 isometric combat stance facing **RIGHT**.
- **Outline & Shading**: Crisp dark pixel-art outline around the entire silhouette, rich multi-tone shading.
- **Background**: Completely flat, solid, uniform neon magenta (`#FF00FF`) with generous margin around every figure.
- **Forbidden**: Strictly NO ground shadows, NO floor/pedestal, NO checkerboard, NO grid lines/frames, NO text or labels.
- **Consistency for Animations**: Always pass the character's master idle sprite image as visual reference and request a clean **2×2 layout** (no dividing lines) containing:
  1. **Top-Left (`walk1`)**: Left foot forward walking stride, weapon ready facing RIGHT.
  2. **Top-Right (`walk2`)**: Right foot forward opposite walking stride, facing RIGHT.
  3. **Bottom-Left (`kneel`)**: Tactical kneel on one knee aiming steadily RIGHT (lower profile).
  4. **Bottom-Right (`shoot`)**: Dynamic firing/action stance leaning into weapon recoil with a compact muzzle flash facing RIGHT.

## 2. Automated Chroma-Key & 64×64 Baking Script

Use the bundled PowerShell/.NET script (zero external dependencies on Windows):

```powershell
# Single sprite -> 64x64 transparent PNG
powershell -ExecutionPolicy Bypass -File ".agents/skills/hd2d-sprite-pipeline/scripts/process_sprites.ps1" `
  -Mode single -InputPath "<source.jpg>" -OutputPath "public/ufo-art/sprites/<id>.png" -Size 64

# 2x2 animation sheet -> <prefix>_walk1.png, _walk2.png, _kneel.png, _shoot.png
powershell -ExecutionPolicy Bypass -File ".agents/skills/hd2d-sprite-pipeline/scripts/process_sprites.ps1" `
  -Mode sheet2x2 -InputPath "<sheet.jpg>" -OutputDir "public/ufo-art/sprites" -Prefix "<id>" -Size 64

# Offline/zero-quota anatomical frame baker directly from 64x64 master idle PNGs
powershell -ExecutionPolicy Bypass -File ".agents/skills/hd2d-sprite-pipeline/scripts/bake_animations.ps1" `
  -SpritesDir "public/ufo-art/sprites"
```

What the script guarantees:
1. **Corner-sampled BFS flood-fill** from all 4 quadrant borders + interior enclosed magenta hole cleanup.
2. **3-pass anti-alias halo defringing** to strip JPEG pink fringe pixels and neutralize residual border tint.
3. **Tight bounding-box auto-crop** with isolated noise filtering and **consistent foot-baseline alignment** (`y = Size - 2`).
4. **Kneel height scaling** (`~80%` max height for `kneel` quadrant so crouching units visibly drop down while standing on the same floor plane!).
5. **Crisp area-threshold pixel-art resampling** (binary alpha cutoff -> zero blurry semi-transparent edges).

## 3. Mandatory Visual Verification

Before wiring new PNGs into Three.js, ALWAYS inspect every generated PNG via `read_file` to verify:
- Zero magenta halo or background islands.
- No clipped weapons, heads, or boots across quadrant edges.
- Consistent character proportions and facing direction (RIGHT).

## 4. Three.js HD-2D Integration Conventions

- Load PNGs via `THREE.TextureLoader` with:
  - `tex.magFilter = THREE.NearestFilter`
  - `tex.minFilter = THREE.NearestFilter`
  - `tex.generateMipmaps = false`
  - `tex.colorSpace = THREE.SRGBColorSpace`
- Use `THREE.MeshStandardMaterial` with `alphaTest: 0.45`, `side: THREE.DoubleSide`, `castShadow: true`, `receiveShadow: true` so 3D moonlight and UFO point lights cast exact pixel-silhouette shadows.
- Mirror facing relative to the camera's right vector (`mesh.scale.x = flipX ? -1 : 1`) so units stay properly oriented while orbiting with `Q` / `E`.
- File naming convention in `public/ufo-art/sprites/`:
  - `<key>.png` (idle)
  - `<key>_walk1.png`
  - `<key>_walk2.png`
  - `<key>_kneel.png`
  - `<key>_shoot.png`

## 5. Direct Gemini API Batch Art (3×2 Catalogs & 16:9 Painted Scenes)

For non-chroma-keyed painted art (Dossiers, Craftable Items, Weapons, UFOs, Dilemmas, Base S-94 cutaways, Satellite Maps, and Cutscene frames), generate directly via Node.js REST call using `GEMINI_API_KEY` from `.env.local` (never committed!) and `models/gemini-nano-banana-2.1`:

- **Endpoint**: `https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-2.1:generateContent`
- **Payload**: `{ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '16:9' } } }`
- **Batching**: Group 6 related cards/icons into a single **3×2 edge-to-edge grid** (explicitly forbidding text/numbers/labels) and slice with a `12–14px` inset using PowerShell `System.Drawing` into optimized JPEGs:
  - **Catalog items / weapons**: `360×240` JPEG (quality 88, ~12–20 KB each).
  - **Dossiers / UFOs / Dilemmas / Briefings**: `560×360` JPEG (quality 88, ~30–45 KB each).
  - **Full-bleed Base / Radar / Cutscene scenes**: `1120×630` JPEG (quality 86, ~150–205 KB each).
- **Manifest & Subpath Safety**: Register every new asset in `src/ufo/renderer/artManifest.js` and always reference it via `assetUrl('ufo-art/...')`.
