import React, { useEffect, useRef } from 'react';
import { MAP_SIZE, OBJECT, TERRAIN } from '../engine/constants';

const CELL = 6;
const SIZE = MAP_SIZE * CELL; // 132x132 crisp radar canvas

export default function RadarMinimap({ gameRef, selectedIdRef, onPanTo }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    let rafId;

    const draw = (now) => {
      const canvas = canvasRef.current;
      const g = gameRef.current;
      if (canvas && g) {
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = false;

        // Deep 1994 tactical phosphor screen background
        ctx.fillStyle = '#04090d';
        ctx.fillRect(0, 0, SIZE, SIZE);

        const { grid, units } = g;
        for (let y = 0; y < MAP_SIZE; y++) {
          for (let x = 0; x < MAP_SIZE; x++) {
            const t = grid[y][x];
            if (!t.explored) continue;

            // Terrain fill
            let col = t.visible ? '#173626' : '#0c1c16';
            if (t.terrain === TERRAIN.UFO_FLOOR) col = t.visible ? '#204f5c' : '#122930';
            else if (t.terrain === TERRAIN.WOOD_FLOOR) col = t.visible ? '#422c1b' : '#21170f';
            else if (t.terrain === TERRAIN.SKYRANGER) col = t.visible ? '#3e4d5e' : '#1f2730';
            else if (t.terrain === TERRAIN.DIRT) col = t.visible ? '#30271e' : '#191410';
            else if (t.terrain === TERRAIN.WATER) col = t.visible ? '#145a7a' : '#0a2b3d';
            else if (t.terrain === TERRAIN.BRIDGE) col = t.visible ? '#8f8452' : '#47422a';
            else if (t.terrain === TERRAIN.SCORCH) col = '#1a1719';

            ctx.fillStyle = col;
            ctx.fillRect(x * CELL, y * CELL, CELL, CELL);

            // Structure overlay
            if (t.object === OBJECT.UFO_WALL || t.object === OBJECT.UFO_DOOR_CLOSED) {
              ctx.fillStyle = t.visible ? '#4afce8' : '#226966';
              ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
            } else if (t.object === OBJECT.UFO_CORE) {
              ctx.fillStyle = '#5cff9d';
              ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
            } else if (t.object === OBJECT.WALL_BARN) {
              ctx.fillStyle = t.visible ? '#8c4c37' : '#47281e';
              ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
            } else if (t.object === OBJECT.WALL_STONE || t.object === OBJECT.TREE) {
              ctx.fillStyle = t.visible ? '#5a6b78' : '#2c353d';
              ctx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
            }

            // Active Fire & Electro-Flare blips
            if (t.visible && t.fire > 0) {
              ctx.fillStyle = now % 320 < 160 ? '#ff7b1c' : '#ffe066';
              ctx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
            }
            if (t.flare > 0) {
              ctx.strokeStyle = '#ff595e';
              ctx.lineWidth = 1;
              ctx.strokeRect(x * CELL - 1, y * CELL - 1, CELL + 2, CELL + 2);
            }
          }
        }

        // Subtle radar grid crosshairs
        ctx.strokeStyle = 'rgba(72, 245, 180, 0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(SIZE / 2, 0);
        ctx.lineTo(SIZE / 2, SIZE);
        ctx.moveTo(0, SIZE / 2);
        ctx.lineTo(SIZE, SIZE / 2);
        ctx.stroke();

        // Subtle rotating radar sweep beam
        const sweepAng = (now * 0.0014) % (Math.PI * 2);
        ctx.strokeStyle = 'rgba(92, 255, 157, 0.25)';
        ctx.beginPath();
        ctx.moveTo(SIZE / 2, SIZE / 2);
        ctx.lineTo(SIZE / 2 + Math.cos(sweepAng) * SIZE, SIZE / 2 + Math.sin(sweepAng) * SIZE);
        ctx.stroke();

        // Units: X-COM Squad (cyan / pulsing yellow selected) & Spotted Sectoids (pulsing red)
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.01);
        for (const u of units) {
          if (!u.alive) continue;
          if (u.team === 'alien' && !grid[u.y]?.[u.x]?.visible) continue;
          const cx = u.x * CELL + CELL / 2;
          const cy = u.y * CELL + CELL / 2;

          if (u.team === 'xcom') {
            const isSel = u.id === selectedIdRef.current;
            ctx.fillStyle = isSel ? '#ffe042' : '#4cc9f0';
            ctx.fillRect(Math.round(cx - 2), Math.round(cy - 2), 5, 5);
            if (isSel) {
              ctx.strokeStyle = `rgba(255, 224, 66, ${0.4 + pulse * 0.6})`;
              ctx.strokeRect(Math.round(cx - 4), Math.round(cy - 4), 9, 9);
            }
          } else {
            ctx.fillStyle = u.isLeader ? '#ff922b' : '#ff3b30';
            ctx.beginPath();
            ctx.arc(cx, cy, 2.5 + pulse * 1.1, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [gameRef, selectedIdRef]);

  const handleClick = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const gx = Math.floor(((e.clientX - rect.left) / rect.width) * MAP_SIZE);
    const gy = Math.floor(((e.clientY - rect.top) / rect.height) * MAP_SIZE);
    if (gx >= 0 && gy >= 0 && gx < MAP_SIZE && gy < MAP_SIZE) {
      onPanTo(gx, gy);
    }
  };

  return (
    <div className="radar-box" title="Clique no Radar para mover a câmera rapidamente">
      <div className="radar-hdr">
        <span>RADAR SETOR-94</span>
        <span className="radar-live">● AO VIVO</span>
      </div>
      <canvas
        ref={canvasRef}
        width={SIZE}
        height={SIZE}
        className="radar-canvas"
        onClick={handleClick}
      />
      <div className="radar-legend">
        <span><i style={{ background: '#4cc9f0' }} />X-COM</span>
        <span><i style={{ background: '#ff3b30' }} />ALIEN</span>
        <span><i style={{ background: '#4afce8' }} />OVNI</span>
      </div>
    </div>
  );
}
