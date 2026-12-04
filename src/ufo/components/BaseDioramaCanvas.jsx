import React, { useEffect, useRef, useState } from 'react';
import { renderBaseDiorama, hitTestOverviewRoom } from '../renderer/baseDioramaRenderer';
import { sfx } from '../audio/sfx';

export default function BaseDioramaCanvas({
  mode = 'overview',
  campaign,
  onSelectRoom = null,
  className = '',
}) {
  const canvasRef = useRef(null);
  const campaignRef = useRef(campaign);
  const hoveredRoomRef = useRef(null);
  const [hoveredLabel, setHoveredLabel] = useState(null);

  useEffect(() => {
    campaignRef.current = campaign;
  }, [campaign]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 820;
    const minFrameMs = isMobile ? 33 : 16; // 30fps on mobile for battery, 60fps on desktop
    let lastDraw = 0;
    let rafId = 0;

    const draw = (now) => {
      if (now - lastDraw >= minFrameMs) {
        lastDraw = now;
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(260, Math.floor(rect.width));
        const h = Math.max(100, Math.floor(rect.height));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        renderBaseDiorama(ctx, w, h, mode, campaignRef.current, now, hoveredRoomRef.current);
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [mode]);

  const getNormalizedCoords = (e) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      nx: (e.clientX - rect.left) / rect.width,
      ny: (e.clientY - rect.top) / rect.height,
    };
  };

  const handleMouseMove = (e) => {
    if (mode !== 'overview') return;
    const pt = getNormalizedCoords(e);
    if (!pt) return;
    const room = hitTestOverviewRoom(pt.nx, pt.ny);
    hoveredRoomRef.current = room;
    setHoveredLabel(room ? room.label : null);
  };

  const handleMouseLeave = () => {
    hoveredRoomRef.current = null;
    setHoveredLabel(null);
  };

  const handleClick = (e) => {
    if (mode !== 'overview' || !onSelectRoom) return;
    const pt = getNormalizedCoords(e);
    if (!pt) return;
    const room = hitTestOverviewRoom(pt.nx, pt.ny);
    if (room) {
      sfx.playUiClick();
      onSelectRoom(room.id);
    }
  };

  return (
    <div className={`base-diorama-wrap mode-${mode} ${className}`}>
      <canvas
        ref={canvasRef}
        className={`base-diorama-canvas ${mode === 'overview' && hoveredLabel ? 'clickable' : ''}`}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        onClick={handleClick}
      />
      {mode === 'overview' && (
        <div className="diorama-hint-pill">
          {hoveredLabel ? `Abrir: ${hoveredLabel}` : 'Toque em qualquer setor da Base S-94 para entrar'}
        </div>
      )}
    </div>
  );
}
