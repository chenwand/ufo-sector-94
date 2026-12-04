// UFO: SECTOR 94 — Cinematic Living Base S-94 Diorama Renderer
// Combines bespoke painted 1994 X-COM backgrounds with cohesive real-time atmospheric VFX (sparks, radar waves, ECG, containment glow, steam, dust motes).
import { assetUrl } from './artManifest.js';

const bgCache = {};
const prisonerSpriteCache = {};
if (typeof Image !== 'undefined') {
  for (const key of [
    'base_overview',
    'base_hangar',
    'base_research',
    'base_barracks',
    'base_containment',
    'base_armory',
  ]) {
    const img = new Image();
    img.src = assetUrl(`ufo-art/${key}.jpg`);
    bgCache[key] = img;
  }
  for (const sp of ['sectoid', 'sectoid_leader', 'muton', 'floater', 'chryssalid']) {
    const img = new Image();
    img.src = assetUrl(`ufo-art/sprites/${sp}.png`);
    prisonerSpriteCache[sp] = img;
  }
}

function getBg(key) {
  const img = bgCache[key];
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

// Draw image with crisp aspect-fill (object-fit: cover) + optional subtle Ken Burns breathing
function drawCoverImage(ctx, img, w, h, zoom = 1.0, panX = 0, panY = 0) {
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = w / h;
  let drawW;
  let drawH;
  if (imgRatio > boxRatio) {
    drawH = h * zoom;
    drawW = drawH * imgRatio;
  } else {
    drawW = w * zoom;
    drawH = drawW / imgRatio;
  }
  const dx = (w - drawW) / 2 + panX;
  const dy = (h - drawH) / 2 + panY;
  ctx.drawImage(img, dx, dy, drawW, drawH);
}

// Clickable room bounds (normalized 0..1) aligned to base_overview.jpg's 6 underground rooms!
export const OVERVIEW_ROOMS = [
  { id: 'radar', label: 'Radar & Comando', x: 0.025, y: 0.30, w: 0.43, h: 0.23 },
  { id: 'hangar', label: 'Hangar — Águia-1 & Falcão-1', x: 0.545, y: 0.30, w: 0.43, h: 0.23 },
  { id: 'research', label: 'Laboratório S-94', x: 0.025, y: 0.545, w: 0.43, h: 0.215 },
  { id: 'hangar', label: 'Oficina do Eng. Ferro', x: 0.545, y: 0.545, w: 0.43, h: 0.215, key: 'workshop' },
  { id: 'barracks', label: 'Quartel & Esquadrão', x: 0.025, y: 0.775, w: 0.43, h: 0.205 },
  { id: 'barracks', label: 'Enfermaria & Memorial', x: 0.545, y: 0.775, w: 0.43, h: 0.205, key: 'infirmary' },
];

export function hitTestOverviewRoom(nx, ny) {
  for (const r of OVERVIEW_ROOMS) {
    if (nx >= r.x && nx <= r.x + r.w && ny >= r.y && ny <= r.y + r.h) {
      return r;
    }
  }
  return null;
}

// Additive glowing welding sparks (cohesive with painted lighting!)
function drawWeldingSparks(ctx, x, y, time, intensity = 1) {
  const burst = Math.sin(time * 0.011 + x * 0.07);
  if (burst < 0.05) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  const r = 24 * intensity;
  const g = ctx.createRadialGradient(x, y, 1, x, y, r);
  g.addColorStop(0, 'rgba(255, 252, 224, 0.92)');
  g.addColorStop(0.35, 'rgba(255, 168, 46, 0.52)');
  g.addColorStop(1, 'rgba(255, 110, 20, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();

  const count = Math.round(9 * intensity);
  for (let i = 0; i < count; i++) {
    const t = ((time * 0.0038 + i * 0.31) % 1);
    const angle = -Math.PI * 0.9 + ((i * 1.19) % 1.8);
    const dist = t * 32 * intensity;
    const sx = x + Math.cos(angle) * dist;
    const sy = y + Math.sin(angle) * dist + t * t * 22;
    ctx.fillStyle = t < 0.45 ? 'rgba(255, 250, 210, 0.95)' : 'rgba(251, 146, 60, 0.85)';
    ctx.fillRect(sx, sy, 2.2, 2.2);
  }
  ctx.restore();
}

// Floating atmospheric dust motes drifting softly in volumetric light beams
function drawDustMotes(ctx, w, h, time, color = '255, 224, 165', count = 18) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const sx = (((i * 67.3 + time * 0.004 * (0.6 + (i % 3) * 0.25)) % w) + w) % w;
    const sy = (((i * 41.9 - time * 0.006 * (0.5 + (i % 4) * 0.2)) % h) + h) % h;
    const alpha = (0.14 + 0.22 * Math.abs(Math.sin(time * 0.002 + i * 1.7)));
    const rad = 1 + (i % 2) * 0.8;
    ctx.fillStyle = `rgba(${color}, ${alpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// Crisp HUD status pill along bottom edge
function drawStatusPill(ctx, text, x, y, color = '#5cff9d') {
  ctx.save();
  ctx.font = 'bold 10px ui-monospace, Consolas, monospace';
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = 'rgba(7, 12, 20, 0.78)';
  ctx.beginPath();
  ctx.roundRect(x - 6, y - 11, tw + 14, 16, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(148, 178, 214, 0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

// ============================================================================
// 1. OVERVIEW: PAINTED ANT-FARM BASE S-94 + LIVE ATMOSPHERIC VFX
// ============================================================================
function renderBaseOverview(ctx, w, h, campaign, time, hoveredRoom) {
  const img = getBg('base_overview');
  if (img) {
    drawCoverImage(ctx, img, w, h, 1.0);
  } else {
    ctx.fillStyle = '#070c14';
    ctx.fillRect(0, 0, w, h);
  }

  // 1. Expanding emerald radio waves from the surface radar dish
  const dishX = w * 0.34;
  const dishY = h * 0.12;
  ctx.save();
  for (let k = 0; k < 2; k++) {
    const pr = ((time * 0.022 + k * 24) % 48);
    ctx.strokeStyle = `rgba(92, 255, 157, ${(1 - pr / 48) * 0.55})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(dishX, dishY, pr + 6, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
  }
  // Surface hangar blast-door blinking beacons
  const blink = Math.sin(time * 0.006) > 0;
  ctx.globalCompositeOperation = 'lighter';
  const bGlow = ctx.createRadialGradient(w * 0.69, h * 0.16, 1, w * 0.69, h * 0.16, 14);
  bGlow.addColorStop(0, blink ? 'rgba(251, 191, 36, 0.75)' : 'rgba(251, 191, 36, 0.15)');
  bGlow.addColorStop(1, 'rgba(251, 191, 36, 0)');
  ctx.fillStyle = bGlow;
  ctx.fillRect(w * 0.6, h * 0.08, w * 0.18, h * 0.16);
  ctx.restore();

  // 2. Animated warm light beam sliding smoothly in the central elevator shaft
  const elevY = h * (0.34 + (Math.sin(time * 0.00075) * 0.5 + 0.5) * 0.52);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const elGrad = ctx.createRadialGradient(w * 0.5, elevY, 2, w * 0.5, elevY, h * 0.1);
  elGrad.addColorStop(0, 'rgba(253, 224, 71, 0.45)');
  elGrad.addColorStop(0.5, 'rgba(92, 255, 157, 0.18)');
  elGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = elGrad;
  ctx.fillRect(w * 0.46, h * 0.28, w * 0.08, h * 0.7);
  ctx.restore();

  // 3. Live welding sparks in Engineering Workshop (Level 2 Right)
  drawWeldingSparks(ctx, w * 0.625, h * 0.69, time, 0.85);

  // 4. Live emerald containment pulse in Research Lab (Level 2 Left)
  const labActive = Boolean(campaign?.research?.activeId);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const labPulse = 0.16 + 0.12 * Math.sin(time * 0.005);
  const labGrad = ctx.createRadialGradient(w * 0.22, h * 0.64, 4, w * 0.22, h * 0.64, w * 0.16);
  labGrad.addColorStop(0, labActive ? `rgba(92, 255, 157, ${labPulse})` : `rgba(251, 191, 36, ${labPulse * 0.6})`);
  labGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = labGrad;
  ctx.fillRect(w * 0.03, h * 0.54, w * 0.42, h * 0.22);
  ctx.restore();

  // 5. Interactive room hover highlights & clean tags
  for (const room of OVERVIEW_ROOMS) {
    const rx = room.x * w;
    const ry = room.y * h;
    const rw = room.w * w;
    const rh = room.h * h;
    const isHov = hoveredRoom && hoveredRoom.label === room.label;

    if (isHov) {
      ctx.save();
      ctx.fillStyle = 'rgba(92, 255, 157, 0.11)';
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = 'rgba(92, 255, 157, 0.92)';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
      drawStatusPill(ctx, `▶ ${room.label.toUpperCase()}`, rx + 12, ry + 18, '#5cff9d');
      ctx.restore();
    } else {
      ctx.save();
      ctx.font = 'bold 9px ui-monospace, Consolas, monospace';
      const label = room.label.split('—')[0].trim().toUpperCase();
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = 'rgba(6, 11, 18, 0.68)';
      ctx.fillRect(rx + 6, ry + 5, tw + 10, 14);
      ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
      ctx.fillText(label, rx + 11, ry + 15);
      ctx.restore();
    }
  }
}

// ============================================================================
// 2. CLOSE-UP: PAINTED HANGAR + LIVE STEAM, WELDING SPARKS & BEACONS
// ============================================================================
function renderHangarCloseUp(ctx, w, h, campaign, time) {
  const img = getBg('base_hangar');
  if (img) {
    const breathe = 1.02 + Math.sin(time * 0.0005) * 0.012;
    drawCoverImage(ctx, img, w, h, breathe, Math.sin(time * 0.00035) * 6, 0);
  } else {
    ctx.fillStyle = '#0a111a';
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle coolant mist drifting off Falcão-1's VTOL thrusters (left)
  ctx.save();
  for (let i = 0; i < 5; i++) {
    const p = ((time * 0.00055 + i * 0.21) % 1);
    const sx = w * (0.14 + (i % 2) * 0.28) + Math.sin(time * 0.002 + i) * 8;
    const sy = h * 0.68 - p * h * 0.34;
    const alpha = Math.sin(p * Math.PI) * 0.16;
    ctx.fillStyle = `rgba(186, 230, 253, ${alpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 8 + p * 18, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Welding sparks near Águia-1 hydraulic lift (intense during repairs!)
  const repairing = (campaign?.interceptor?.repairCycles || 0) > 0;
  if (repairing) {
    drawWeldingSparks(ctx, w * 0.72, h * 0.56, time, 1.3);
    drawWeldingSparks(ctx, w * 0.81, h * 0.52, time + 390, 1.0);
  } else {
    drawWeldingSparks(ctx, w * 0.76, h * 0.56, time * 0.6, 0.72);
  }

  // Blinking navigation beacons on Falcão-1 & Águia-1
  const blink = Math.sin(time * 0.006) > 0.2;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  if (blink) {
    const g1 = ctx.createRadialGradient(w * 0.11, h * 0.52, 1, w * 0.11, h * 0.52, 12);
    g1.addColorStop(0, 'rgba(92, 255, 157, 0.9)');
    g1.addColorStop(1, 'rgba(92, 255, 157, 0)');
    ctx.fillStyle = g1;
    ctx.beginPath();
    ctx.arc(w * 0.11, h * 0.52, 12, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const g2 = ctx.createRadialGradient(w * 0.9, h * 0.45, 1, w * 0.9, h * 0.45, 12);
    g2.addColorStop(0, 'rgba(248, 113, 113, 0.9)');
    g2.addColorStop(1, 'rgba(248, 113, 113, 0)');
    ctx.fillStyle = g2;
    ctx.beginPath();
    ctx.arc(w * 0.9, h * 0.45, 12, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  drawDustMotes(ctx, w, h, time, '255, 214, 140', 16);

  drawStatusPill(
    ctx,
    repairing
      ? `● REPARANDO ÁGUIA-1 (${campaign.interceptor.repairCycles}d)`
      : `● FALCÃO-1 & ÁGUIA-1 PRONTOS • ${campaign?.interceptor?.kills || 0} ABATES`,
    14,
    h - 10,
    repairing ? '#fbbf24' : '#5cff9d'
  );
}

// ============================================================================
// 3. CLOSE-UP: PAINTED RESEARCH LAB + DYNAMIC CONTAINMENT PULSE & SCANNER
// ============================================================================
function renderResearchCloseUp(ctx, w, h, campaign, time) {
  const img = getBg('base_research');
  if (img) {
    const breathe = 1.02 + Math.sin(time * 0.00055) * 0.012;
    drawCoverImage(ctx, img, w, h, breathe, -Math.sin(time * 0.0003) * 5, 0);
  } else {
    ctx.fillStyle = '#071017';
    ctx.fillRect(0, 0, w, h);
  }

  const activeId = campaign?.research?.activeId || null;
  const rgb =
    activeId === 'laser_aviation'
      ? '56, 189, 248'
      : activeId === 'alien_alloys'
      ? '251, 146, 60'
      : activeId === 'files_1962'
      ? '234, 179, 8'
      : activeId
      ? '92, 255, 157'
      : '245, 158, 11';

  // Pulsing energy glow & vertical laser scan beam inside central glass containment tank
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 0.24 + 0.14 * Math.sin(time * 0.005);
  const g = ctx.createRadialGradient(w * 0.5, h * 0.48, 4, w * 0.5, h * 0.48, w * 0.22);
  g.addColorStop(0, `rgba(${rgb}, ${pulse})`);
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(w * 0.26, 0, w * 0.48, h);

  // Horizontal scanner sweeping inside tank (x: 44%..56%, y: 26%..68%)
  const scanY = h * (0.28 + ((Math.sin(time * 0.0028) * 0.5 + 0.5) * 0.38));
  ctx.fillStyle = `rgba(${rgb}, 0.72)`;
  ctx.fillRect(w * 0.445, scanY, w * 0.11, 2);

  // Rising luminous bio-bubbles / energy sparks inside cylinder
  for (let i = 0; i < 8; i++) {
    const bp = ((time * 0.0007 + i * 0.19) % 1);
    const bx = w * (0.46 + ((i * 0.017) % 0.08)) + Math.sin(time * 0.004 + i) * 3;
    const by = h * 0.66 - bp * h * 0.38;
    ctx.fillStyle = `rgba(${rgb}, ${(1 - bp) * 0.75})`;
    ctx.beginPath();
    ctx.arc(bx, by, 1.6 + (i % 2), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  drawDustMotes(ctx, w, h, time, rgb, 14);

  drawStatusPill(
    ctx,
    activeId
      ? `● PESQUISA EM CURSO • ${campaign.research.completed.length}/6 DOSSIÊS`
      : '● LABORATÓRIO EM STANDBY — SELECIONE UM PROJETO',
    14,
    h - 10,
    activeId ? `rgb(${rgb})` : '#fbbf24'
  );
}

// ============================================================================
// 4. CLOSE-UP: PAINTED BARRACKS & INFIRMARY + LIVE MAP PULSE & ECG SWEEP
// ============================================================================
function renderBarracksCloseUp(ctx, w, h, campaign, time) {
  const img = getBg('base_barracks');
  if (img) {
    const breathe = 1.02 + Math.sin(time * 0.00045) * 0.01;
    drawCoverImage(ctx, img, w, h, breathe, Math.sin(time * 0.0003) * 5, 0);
  } else {
    ctx.fillStyle = '#0a111a';
    ctx.fillRect(0, 0, w, h);
  }

  const readyCount = (campaign?.roster || []).filter((s) => s.status === 'ready').length;
  const woundedCount = (campaign?.roster || []).filter((s) => s.status === 'wounded').length;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Soft warm tactical world-map glow pulsing on left wall
  const mapPulse = 0.16 + 0.08 * Math.sin(time * 0.004);
  const mg = ctx.createRadialGradient(w * 0.25, h * 0.38, 4, w * 0.25, h * 0.38, w * 0.18);
  mg.addColorStop(0, `rgba(251, 191, 36, ${mapPulse})`);
  mg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = mg;
  ctx.fillRect(w * 0.05, h * 0.15, w * 0.4, h * 0.5);

  // Live glowing ECG pulse in Infirmary glass bay (right)
  const ecgRgb = woundedCount > 0 ? '251, 191, 36' : '92, 255, 157';
  const ecgPulse = 0.18 + 0.14 * Math.pow(Math.max(0, Math.sin(time * 0.007)), 4);
  const eg = ctx.createRadialGradient(w * 0.86, h * 0.45, 4, w * 0.86, h * 0.45, w * 0.18);
  eg.addColorStop(0, `rgba(${ecgRgb}, ${ecgPulse})`);
  eg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = eg;
  ctx.fillRect(w * 0.66, h * 0.15, w * 0.34, h * 0.72);
  ctx.restore();

  drawDustMotes(ctx, w, h, time, '255, 220, 160', 12);

  drawStatusPill(ctx, `● QUARTEL (${readyCount} PRONTOS)`, 14, h - 10, '#5cff9d');
  drawStatusPill(
    ctx,
    woundedCount > 0 ? `● ENFERMARIA (${woundedCount} EM RECUPERAÇÃO)` : '● ENFERMARIA ESTÁVEL',
    Math.max(178, Math.round(w * 0.64)),
    h - 10,
    woundedCount > 0 ? '#fbbf24' : '#38bdf8'
  );
}

// ============================================================================
// 5. ALIEN CONTAINMENT CELL: LIVE CAPTURED PRISONERS INSIDE GLASS TUBE!
// ============================================================================
function renderContainmentCloseUp(ctx, w, h, campaign, time) {
  const prisoners = campaign?.containment?.prisoners || [];
  const reinforced = Boolean(campaign?.containment?.reinforced);
  const rawRisk = prisoners.reduce((sum, p) => sum + (p.danger || 10), 0);
  const riskPct = Math.min(85, Math.round(reinforced ? rawRisk * 0.5 : rawRisk));
  const highRisk = riskPct >= 25;

  // Subtle glass-banging tremor when a dangerous alien is agitated!
  const shakeX = highRisk && Math.sin(time * 0.017) > 0.82 ? (Math.sin(time * 0.09) * 2.5) : 0;

  const img = getBg('base_containment');
  if (img) {
    const breathe = 1.02 + Math.sin(time * 0.0005) * 0.008;
    drawCoverImage(ctx, img, w, h, breathe, shakeX, 0);
  } else {
    ctx.fillStyle = '#071216';
    ctx.fillRect(0, 0, w, h);
  }

  // Render captured alien sprite inside the central armored glass cylinder!
  if (prisoners.length > 0) {
    const idx = Math.floor(time / 4200) % prisoners.length;
    const p = prisoners[idx];
    const spImg = prisonerSpriteCache[p.species] || prisonerSpriteCache.sectoid;
    if (spImg && spImg.complete && spImg.naturalWidth > 0) {
      const bobY = Math.sin(time * 0.0032) * 5;
      const swayX = Math.sin(time * 0.0018) * 3;
      const size = Math.min(h * (p.species === 'chryssalid' ? 0.44 : 0.38), 118);
      const cx = w * 0.5 + swayX + shakeX;
      const cy = h * 0.51 + bobY;

      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = 0.9;
      ctx.drawImage(spImg, Math.round(cx - size / 2), Math.round(cy - size / 2), Math.round(size), Math.round(size));
      ctx.restore();
    }

    // Rising containment stasis bubbles inside the cylinder
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 12; i++) {
      const t = ((time * 0.00045 + i * 0.19) % 1);
      const bx = w * (0.44 + ((i * 0.073) % 0.12));
      const by = h * (0.72 - t * 0.46);
      const br = 1.2 + (i % 3) * 0.9;
      ctx.fillStyle = highRisk ? `rgba(255, 110, 90, ${(1 - t) * 0.65})` : `rgba(110, 255, 220, ${(1 - t) * 0.6})`;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vertical holographic containment forcefield scanline
    const scanY = h * (0.24 + ((time * 0.00038) % 1) * 0.5);
    const sg = ctx.createLinearGradient(w * 0.42, scanY - 8, w * 0.42, scanY + 8);
    sg.addColorStop(0, 'rgba(56, 232, 255, 0)');
    sg.addColorStop(0.5, highRisk ? 'rgba(255, 90, 90, 0.55)' : 'rgba(92, 255, 196, 0.45)');
    sg.addColorStop(1, 'rgba(56, 232, 255, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(w * 0.42, scanY - 8, w * 0.16, 16);

    // Blinking warning beacons when risk is high
    if (highRisk) {
      const alarm = 0.22 + 0.28 * Math.abs(Math.sin(time * 0.009));
      for (const bx of [w * 0.125, w * 0.865]) {
        const ag = ctx.createRadialGradient(bx, h * 0.36, 2, bx, h * 0.36, w * 0.14);
        ag.addColorStop(0, `rgba(255, 65, 65, ${alarm})`);
        ag.addColorStop(1, 'rgba(255, 0, 0, 0)');
        ctx.fillStyle = ag;
        ctx.fillRect(bx - w * 0.15, h * 0.18, w * 0.3, h * 0.36);
      }
    }
    ctx.restore();
  } else {
    drawDustMotes(ctx, w, h, time, '92, 255, 210', 10);
  }

  drawStatusPill(
    ctx,
    prisoners.length > 0
      ? `● CONTENÇÃO: ${prisoners.length} PRISIONEIRO(S) VIVO(S)`
      : '● CELA VAZIA — USE BASTÃO ATORDOADOR EM COMBATE',
    14,
    h - 10,
    prisoners.length > 0 ? '#38bdf8' : '#94a3b8'
  );
  if (prisoners.length > 0) {
    drawStatusPill(
      ctx,
      `⚠ RISCO FUGA: ${riskPct}%${reinforced ? ' (REFORÇADA)' : ''}`,
      Math.max(210, Math.round(w * 0.62)),
      h - 10,
      highRisk ? '#ff6b6b' : '#5cff9d'
    );
  }
}

// ============================================================================
// 6. ALIEN ARMORY / SALVAGE DEPOT: GLOWING PLASMA & ISOTOPE SCANNER
// ============================================================================
function renderArmoryCloseUp(ctx, w, h, campaign, time) {
  const img = getBg('base_armory');
  if (img) {
    const breathe = 1.02 + Math.sin(time * 0.00045) * 0.008;
    drawCoverImage(ctx, img, w, h, breathe, Math.cos(time * 0.0003) * 4, 0);
  } else {
    ctx.fillStyle = '#090e16';
    ctx.fillRect(0, 0, w, h);
  }

  const lootCount = (campaign?.capturedLoot || []).length;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  // Pulsing emerald glow on the Isotope-115 containment cages (left & right)
  const pulse = 0.18 + 0.12 * Math.sin(time * 0.0045);
  for (const cx of [w * 0.35, w * 0.78]) {
    const g = ctx.createRadialGradient(cx, h * 0.45, 4, cx, h * 0.45, w * 0.14);
    g.addColorStop(0, `rgba(74, 255, 145, ${pulse})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - w * 0.15, h * 0.2, w * 0.3, h * 0.5);
  }

  // Diagnostic green laser scanline sweeping across the salvage workbench
  const scanX = w * (0.36 + ((Math.sin(time * 0.0018) * 0.5 + 0.5) * 0.28));
  const lg = ctx.createLinearGradient(scanX - 10, 0, scanX + 10, 0);
  lg.addColorStop(0, 'rgba(92, 255, 157, 0)');
  lg.addColorStop(0.5, 'rgba(92, 255, 157, 0.35)');
  lg.addColorStop(1, 'rgba(92, 255, 157, 0)');
  ctx.fillStyle = lg;
  ctx.fillRect(scanX - 10, h * 0.48, 20, h * 0.26);
  ctx.restore();

  drawDustMotes(ctx, w, h, time, '150, 255, 195', 14);

  drawStatusPill(
    ctx,
    lootCount > 0 ? `● DEPÓSITO S-94: ${lootCount} ESPÓLIO(S) CAPTURADO(S)` : '● DEPÓSITO VAZIO — RECUPERE ARMAS ALIENÍGENAS',
    14,
    h - 10,
    lootCount > 0 ? '#ffd43b' : '#94a3b8'
  );
}

export function renderBaseDiorama(ctx, w, h, mode, campaign, time, hoveredRoom = null) {
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (mode === 'overview') {
    renderBaseOverview(ctx, w, h, campaign, time, hoveredRoom);
  } else if (mode === 'hangar') {
    renderHangarCloseUp(ctx, w, h, campaign, time);
  } else if (mode === 'research') {
    renderResearchCloseUp(ctx, w, h, campaign, time);
  } else if (mode === 'barracks') {
    renderBarracksCloseUp(ctx, w, h, campaign, time);
  } else if (mode === 'containment') {
    renderContainmentCloseUp(ctx, w, h, campaign, time);
  } else if (mode === 'armory') {
    renderArmoryCloseUp(ctx, w, h, campaign, time);
  }
}
