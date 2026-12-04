import React, { useEffect, useRef } from 'react';
import { UFO_TYPES } from '../campaign/campaignData';

const BASE_X = 0.16;
const BASE_Y = 0.82;

function getShipColor(ufoTypeId) {
  return UFO_TYPES[ufoTypeId]?.accentColor || '#5cff9d';
}

// Compute alien maneuver position around its zone: sharp 90-deg vector zig-zags + sudden zip-dashes + eerie hover!
function getAlienManeuverPos(ct, timeSec) {
  const baseX = ct.x / 100;
  const baseY = ct.y / 100;
  const seed = ((ct.seed || 1994) % 97) * 0.37;
  const speed = ct.ufoTypeId === 'heavy_transport' ? 0.52 : ct.ufoTypeId === 'harvester' ? 0.74 : 1.05;
  const t = timeSec * speed + seed;
  const seg = Math.floor(t / 2.2);
  const f = (t % 2.2) / 2.2;

  // Deterministic pseudo-random waypoints around contact anchor (within ±7%)
  const wp = (idx) => {
    const a = Math.sin(idx * 12.9898 + seed) * 43758.5453;
    const b = Math.sin(idx * 78.233 + seed * 1.7) * 24634.6345;
    const ox = ((a - Math.floor(a)) - 0.5) * 0.13;
    const oy = ((b - Math.floor(b)) - 0.5) * 0.13;
    return {
      x: Math.max(0.08, Math.min(0.92, baseX + ox)),
      y: Math.max(0.1, Math.min(0.88, baseY + oy)),
    };
  };

  const p0 = wp(seg);
  const p1 = wp(seg + 1);
  // First 35% of each segment: sudden hyper-accelerated zip-dash; remaining 65%: eerie tactical hover!
  const dash = f < 0.35 ? 1 - Math.pow(1 - f / 0.35, 3) : 1;
  const jitter = f >= 0.35 ? Math.sin(timeSec * 9 + seed) * 0.003 : 0;

  return {
    x: p0.x + (p1.x - p0.x) * dash + jitter,
    y: p0.y + (p1.y - p0.y) * dash - jitter * 0.6,
    isDashing: f < 0.35,
  };
}

function drawCraftTriangle(ctx, x, y, angle, size, fill, stroke) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(size * 1.25, 0);
  ctx.lineTo(-size * 0.85, size * 0.72);
  ctx.lineTo(-size * 0.45, 0);
  ctx.lineTo(-size * 0.85, -size * 0.72);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawMiniUfo(ctx, x, y, ufoTypeId, color, now) {
  const rx = ufoTypeId === 'heavy_transport' ? 11 : ufoTypeId === 'harvester' ? 8.5 : 6;
  const ry = ufoTypeId === 'heavy_transport' ? 5.5 : ufoTypeId === 'harvester' ? 4.5 : 3.2;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(x, y, 1, x, y, rx * 2.2);
  g.addColorStop(0, `${color}99`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, rx * 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = '#0c1824';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = now % 240 < 120 ? '#ffffff' : color;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1.5, ry * 0.45), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export default function SectorRadarCanvas({ contacts = [], radarEvent = null }) {
  const canvasRef = useRef(null);
  const contactsRef = useRef(contacts);
  const eventRef = useRef(radarEvent);
  const trailsRef = useRef(new Map());
  const eventTrailRef = useRef([]);

  useEffect(() => {
    contactsRef.current = contacts;
  }, [contacts]);

  useEffect(() => {
    eventTrailRef.current = [];
    eventRef.current = radarEvent ? { ...radarEvent, startTime: performance.now() } : null;
  }, [radarEvent]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 820;
    const minMs = isMobile ? 33 : 16;
    let lastDraw = 0;
    let rafId = 0;

    const draw = (now) => {
      if (now - lastDraw >= minMs) {
        lastDraw = now;
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(240, Math.floor(rect.width));
        const h = Math.max(180, Math.floor(rect.height));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }

        ctx.clearRect(0, 0, w, h);
        const timeSec = now * 0.001;
        const activeContacts = contactsRef.current || [];
        const ev = eventRef.current;
        const trails = trailsRef.current;

        // 1. Live Alien Aerial Maneuvers (sharp 90° turns + zip-dash trails!)
        for (const ct of activeContacts) {
          if (ct.kind !== 'aerial_ufo') continue;
          if (ev && ev.contactId === ct.id && (ev.type === 'chase' || ev.type === 'crash')) continue;

          const pos = getAlienManeuverPos(ct, timeSec);
          const px = pos.x * w;
          const py = pos.y * h;
          const color = getShipColor(ct.ufoTypeId);

          let tr = trails.get(ct.id);
          if (!tr) {
            tr = [];
            trails.set(ct.id, tr);
          }
          tr.push({ x: px, y: py });
          if (tr.length > 22) tr.shift();

          // Luminous alien flight trail
          if (tr.length > 1) {
            ctx.save();
            ctx.lineCap = 'round';
            for (let i = 1; i < tr.length; i++) {
              const a = (i / tr.length) * (pos.isDashing ? 0.72 : 0.35);
              ctx.strokeStyle = color;
              ctx.globalAlpha = a;
              ctx.lineWidth = pos.isDashing ? 2.4 : 1.4;
              ctx.beginPath();
              ctx.moveTo(tr[i - 1].x, tr[i - 1].y);
              ctx.lineTo(tr[i].x, tr[i].y);
              ctx.stroke();
            }
            ctx.restore();
          }

          drawMiniUfo(ctx, px, py, ct.ufoTypeId, color, now);
        }

        // 2. Active Dramatic Radar Sequence (Chase / Crash Spiral / Escape / Falcão-1 Dispatch!)
        if (ev) {
          const p = Math.min(1, Math.max(0, (now - ev.startTime) / ev.duration));
          const bx = BASE_X * w;
          const by = BASE_Y * h;
          const tx = (ev.x / 100) * w;
          const ty = (ev.y / 100) * h;
          const color = getShipColor(ev.ufoTypeId);

          if (ev.type === 'chase') {
            // UFO attempts an evasive zig-zag maneuver while Águia-1 curves in to intercept!
            const ufoAngle = p * Math.PI * 2.1;
            const ux = tx + Math.cos(ufoAngle) * (1 - p * 0.45) * 34;
            const uy = ty + Math.sin(ufoAngle * 1.4) * (1 - p * 0.45) * 20;

            const ease = 1 - Math.pow(1 - p, 2);
            const curveX = Math.sin(p * Math.PI) * 24;
            const curveY = -Math.sin(p * Math.PI) * 32;
            const jx = bx + (ux - bx) * ease + curveX;
            const jy = by + (uy - by) * ease + curveY;

            // Short fading afterburner contrail behind the fighter (NOT anchored to the base!)
            const et = eventTrailRef.current;
            et.push({ x: jx, y: jy });
            if (et.length > 18) et.shift();

            const prevPt = et.length >= 2 ? et[et.length - 2] : { x: bx, y: by };
            const jAng = Math.atan2(jy - prevPt.y, jx - prevPt.x);

            if (et.length > 1) {
              ctx.save();
              ctx.lineCap = 'round';
              for (let i = 1; i < et.length; i++) {
                const frac = i / et.length;
                ctx.strokeStyle = frac > 0.72 ? '#fbbf24' : '#38bdf8';
                ctx.globalAlpha = frac * frac * 0.85;
                ctx.lineWidth = 0.8 + frac * 2.2;
                ctx.beginPath();
                ctx.moveTo(et[i - 1].x, et[i - 1].y);
                ctx.lineTo(et[i].x, et[i].y);
                ctx.stroke();
              }
              ctx.restore();
            }

            drawMiniUfo(ctx, ux, uy, ev.ufoTypeId, color, now);
            drawCraftTriangle(ctx, jx, jy, jAng, 7.5, '#38bdf8', '#ffffff');

            // Target Lock reticle snaps in during final 35%!
            if (p > 0.62) {
              const lockS = 26 - ((p - 0.62) / 0.38) * 10;
              ctx.save();
              ctx.strokeStyle = '#ff4d4f';
              ctx.lineWidth = 2;
              ctx.strokeRect(ux - lockS, uy - lockS, lockS * 2, lockS * 2);
              ctx.font = 'bold 10px ui-monospace, Consolas, monospace';
              ctx.fillStyle = '#fecaca';
              ctx.textAlign = 'center';
              ctx.fillText('⚡ ALVO TRAVADO', ux, uy - lockS - 6);
              ctx.restore();
            }
          } else if (ev.type === 'crash') {
            // Shot down UFO spirals down in flames + smoke trail + impact shockwave!
            const spiralR = (1 - p) * 34;
            const ang = p * Math.PI * 5;
            const cx = tx + Math.cos(ang) * spiralR;
            const cy = ty + Math.sin(ang) * spiralR;

            ctx.save();
            ctx.strokeStyle = 'rgba(251, 146, 60, 0.72)';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            for (let k = 0; k <= 18; k++) {
              const kp = Math.max(0, p - k * 0.025);
              const kr = (1 - kp) * 34;
              const ka = kp * Math.PI * 5;
              const sx = tx + Math.cos(ka) * kr;
              const sy = ty + Math.sin(ka) * kr;
              if (k === 0) ctx.moveTo(sx, sy);
              else ctx.lineTo(sx, sy);
            }
            ctx.stroke();
            ctx.restore();

            if (p < 0.85) {
              drawMiniUfo(ctx, cx, cy, ev.ufoTypeId, '#fb923c', now);
            } else {
              // Impact shockwave ring!
              const ip = (p - 0.85) / 0.15;
              ctx.save();
              ctx.strokeStyle = `rgba(255, 169, 64, ${1 - ip})`;
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(tx, ty, 6 + ip * 36, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }
          } else if (ev.type === 'escape') {
            // UFO dashes away to land while Águia-1 returns to Base S-94
            const ux = tx + Math.sin(p * Math.PI) * 28;
            const uy = ty - Math.sin(p * Math.PI) * 18;
            const jx = tx + (bx - tx) * p;
            const jy = ty + (by - ty) * p;
            drawMiniUfo(ctx, ux, uy, ev.ufoTypeId, '#da77f2', now);
            drawCraftTriangle(ctx, jx, jy, Math.atan2(by - ty, bx - tx), 6.5, '#38bdf8', '#e0f2fe');
          } else if (ev.type === 'dropship') {
            // Falcão-1 VTOL flies from Base S-94 with a short fading tactical wake!
            const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
            const fx = bx + (tx - bx) * ease + Math.sin(p * Math.PI) * 12;
            const fy = by + (ty - by) * ease - Math.sin(p * Math.PI) * 14;
            const et = eventTrailRef.current;
            et.push({ x: fx, y: fy });
            if (et.length > 14) et.shift();
            if (et.length > 1) {
              ctx.save();
              ctx.lineCap = 'round';
              for (let i = 1; i < et.length; i++) {
                const frac = i / et.length;
                ctx.strokeStyle = '#5cff9d';
                ctx.globalAlpha = frac * frac * 0.65;
                ctx.lineWidth = 0.8 + frac * 1.8;
                ctx.beginPath();
                ctx.moveTo(et[i - 1].x, et[i - 1].y);
                ctx.lineTo(et[i].x, et[i].y);
                ctx.stroke();
              }
              ctx.restore();
            }
            const prevPt = et.length >= 2 ? et[et.length - 2] : { x: bx, y: by };
            drawCraftTriangle(ctx, fx, fy, Math.atan2(fy - prevPt.y, fx - prevPt.x), 8.2, '#5cff9d', '#ffffff');
          }
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  return <canvas ref={canvasRef} className="sector-radar-canvas" />;
}
