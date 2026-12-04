import React, { useEffect, useRef, useState, useCallback } from 'react';
import { assetUrl } from '../renderer/artManifest';
import { sfx } from '../audio/sfx';
import './CutscenePlayer.css';

// Cohesive real-time Canvas 2D atmospheric VFX overlay per cutscene!
function CutsceneFxCanvas({ fx = 'ambient' }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const startT = performance.now();
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 820;
    const minFrameMs = isMobile ? 33 : 16; // 30fps on mobile for battery & smoothness
    let lastDraw = 0;
    let rafId = 0;

    // Pre-seeded particles (zero per-frame allocations)
    const particles = Array.from({ length: isMobile ? 24 : 42 }, (_, i) => ({
      seed: i * 1.618,
      x: (i * 0.073) % 1,
      y: (i * 0.137) % 1,
      spd: 0.4 + (i % 5) * 0.22,
      sz: 1.4 + (i % 3) * 1.1,
    }));

    const draw = (now) => {
      if (now - lastDraw < minFrameMs) {
        rafId = requestAnimationFrame(draw);
        return;
      }
      lastDraw = now;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(240, Math.floor(rect.width));
      const h = Math.max(120, Math.floor(rect.height));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      const elapsed = (now - startT) * 0.001;
      ctx.clearRect(0, 0, w, h);

      if (fx === 'landing') {
        // 1. Pulsing amber VTOL jet thruster glow (left & right nacelles)
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const jetPulse = 0.55 + Math.sin(elapsed * 22) * 0.22 + Math.sin(elapsed * 37) * 0.12;
        for (const [nx, ny, nr] of [
          [w * 0.24, h * 0.48, w * 0.16],
          [w * 0.72, h * 0.46, w * 0.13],
        ]) {
          const g = ctx.createRadialGradient(nx, ny, 4, nx, ny, nr);
          g.addColorStop(0, `rgba(255, 235, 160, ${0.55 * jetPulse})`);
          g.addColorStop(0.4, `rgba(255, 130, 30, ${0.32 * jetPulse})`);
          g.addColorStop(1, 'rgba(255, 80, 0, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(nx, ny, nr, 0, Math.PI * 2);
          ctx.fill();
        }

        // 2. Landing floodlight volumetric shimmer
        const flPulse = 0.22 + Math.sin(elapsed * 5.2) * 0.08;
        const fg = ctx.createRadialGradient(w * 0.45, h * 0.36, 4, w * 0.52, h * 0.62, w * 0.32);
        fg.addColorStop(0, `rgba(220, 245, 255, ${flPulse})`);
        fg.addColorStop(1, 'rgba(180, 220, 255, 0)');
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, w, h);

        // 3. Swirling touchdown dust & embers blasting outward from beneath the dropship!
        const blast = Math.max(0.28, 1.0 - elapsed * 0.16);
        for (const p of particles) {
          const t = (elapsed * (0.65 + p.spd * 0.45) + p.seed) % 1;
          const side = p.seed % 2 > 1 ? 1 : -1;
          const px = w * (0.48 + side * t * (0.28 + (p.x * 0.24)));
          const py = h * (0.78 - t * 0.26 + Math.sin(t * 5 + p.seed) * 0.04);
          const alpha = (1 - t) * 0.48 * blast;
          ctx.fillStyle =
            p.sz > 2.8 ? `rgba(255, 196, 110, ${alpha})` : `rgba(210, 220, 230, ${alpha * 0.85})`;
          ctx.beginPath();
          ctx.arc(px, py, p.sz * (1 + t * 2.4), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (fx === 'intro_beam') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // Pulsing central emerald UFO beam
        const beamPulse = 0.24 + Math.sin(elapsed * 4.5) * 0.1;
        const bg = ctx.createLinearGradient(w * 0.44, 0, w * 0.56, 0);
        bg.addColorStop(0, 'rgba(56, 255, 180, 0)');
        bg.addColorStop(0.5, `rgba(92, 255, 195, ${beamPulse})`);
        bg.addColorStop(1, 'rgba(56, 255, 180, 0)');
        ctx.fillStyle = bg;
        ctx.fillRect(w * 0.42, 0, w * 0.16, h * 0.72);

        // Distant storm lightning flash every ~4.5s
        const bolt = Math.sin(elapsed * 1.4);
        if (bolt > 0.96) {
          ctx.fillStyle = `rgba(190, 235, 255, ${(bolt - 0.96) * 8})`;
          ctx.fillRect(0, 0, w, h * 0.5);
        }

        // Radar dish green telemetry waves on the right hill
        const rx = w * 0.87;
        const ry = h * 0.44;
        for (let k = 0; k < 2; k++) {
          const pr = ((elapsed * 34 + k * 28) % 56);
          ctx.strokeStyle = `rgba(92, 255, 157, ${(1 - pr / 56) * 0.55})`;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(rx, ry, pr + 8, Math.PI * 0.72, Math.PI * 1.38);
          ctx.stroke();
        }

        // Rising energy motes in the beam
        for (const p of particles) {
          const t = (elapsed * 0.35 * p.spd + p.seed) % 1;
          const px = w * (0.46 + p.x * 0.08 + Math.sin(elapsed * 2 + p.seed) * 0.01);
          const py = h * (0.72 - t * 0.65);
          ctx.fillStyle = `rgba(160, 255, 225, ${(1 - t) * 0.6})`;
          ctx.fillRect(px, py, p.sz, p.sz * 2.2);
        }
        ctx.restore();
      } else if (fx === 'harvest') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // Tractor beam pulse down onto the dam
        const pulse = 0.22 + Math.sin(elapsed * 5.2) * 0.1;
        const tg = ctx.createRadialGradient(w * 0.62, h * 0.42, 8, w * 0.62, h * 0.52, w * 0.26);
        tg.addColorStop(0, `rgba(92, 255, 165, ${pulse})`);
        tg.addColorStop(1, 'rgba(0, 255, 120, 0)');
        ctx.fillStyle = tg;
        ctx.fillRect(w * 0.3, h * 0.18, w * 0.6, h * 0.65);

        // Crackling blue electrical arcs on both power pylons
        for (const [ex, ey] of [
          [w * 0.24, h * 0.42],
          [w * 0.84, h * 0.46],
        ]) {
          if (Math.sin(elapsed * 19 + ex) > 0.2) {
            const eg = ctx.createRadialGradient(ex, ey, 2, ex, ey, 34);
            eg.addColorStop(0, 'rgba(210, 240, 255, 0.85)');
            eg.addColorStop(0.45, 'rgba(56, 155, 255, 0.45)');
            eg.addColorStop(1, 'rgba(0, 100, 255, 0)');
            ctx.fillStyle = eg;
            ctx.beginPath();
            ctx.arc(ex, ey, 34, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        // Rising mist/harvest particles
        for (const p of particles) {
          const t = (elapsed * 0.4 * p.spd + p.seed) % 1;
          const px = w * (0.45 + p.x * 0.34);
          const py = h * (0.75 - t * 0.45);
          ctx.fillStyle = `rgba(120, 255, 185, ${(1 - t) * 0.55})`;
          ctx.beginPath();
          ctx.arc(px, py, p.sz, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (fx === 'monolith') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        // Expanding hypnotic emerald rings from the 1962 Monolith
        const mx = w * 0.61;
        const my = h * 0.44;
        for (let k = 0; k < 3; k++) {
          const r = ((elapsed * 42 + k * 34) % 102);
          ctx.strokeStyle = `rgba(74, 255, 165, ${(1 - r / 102) * 0.55})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(mx, my, r * 1.1, r * 0.42, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        // Blinking red bunker warning light (top-left)
        const redBlink = 0.25 + 0.55 * Math.abs(Math.sin(elapsed * 4.2));
        const rg = ctx.createRadialGradient(w * 0.29, h * 0.16, 2, w * 0.29, h * 0.16, 42);
        rg.addColorStop(0, `rgba(255, 70, 70, ${redBlink})`);
        rg.addColorStop(1, 'rgba(255, 0, 0, 0)');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(w * 0.29, h * 0.16, 42, 0, Math.PI * 2);
        ctx.fill();

        // Swirling psionic sparks
        for (const p of particles) {
          const t = (elapsed * 0.3 * p.spd + p.seed) % 1;
          const px = mx + Math.sin(elapsed * 2.2 + p.seed) * (w * 0.12);
          const py = h * (0.82 - t * 0.65);
          ctx.fillStyle = `rgba(120, 255, 200, ${(1 - t) * 0.58})`;
          ctx.beginPath();
          ctx.arc(px, py, p.sz, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else {
        // Subtle drifting atmospheric dust motes
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const p of particles.slice(0, 22)) {
          const px = ((p.x + elapsed * 0.02 * p.spd) % 1) * w;
          const py = ((p.y - elapsed * 0.015 * p.spd + 1) % 1) * h;
          const a = 0.14 + 0.16 * Math.abs(Math.sin(elapsed * 1.5 + p.seed));
          ctx.fillStyle = `rgba(180, 230, 255, ${a})`;
          ctx.beginPath();
          ctx.arc(px, py, p.sz * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [fx]);

  return <canvas ref={canvasRef} className="cutscene-fx-canvas" />;
}

export default function CutscenePlayer({ cutscene, onFinish }) {
  const slides = cutscene?.slides || [];
  const [slideIdx, setSlideIdx] = useState(0);
  const [typedLen, setTypedLen] = useState(0);

  const slide = slides[slideIdx];
  const fullText = slide?.text || '';
  const isTypingDone = typedLen >= fullText.length;

  const playSlideSfx = useCallback((sfxKey) => {
    if (sfxKey === 'psionic') sfx.playPsionic();
    else if (sfxKey === 'alarm') sfx.playDropshipAlarm();
    else if (sfxKey === 'landing') {
      sfx.playDropshipAlarm();
      setTimeout(() => sfx.playDoor(), 520);
    } else if (sfxKey === 'turn') sfx.playTurnChime();
  }, []);

  const audioRef = useRef(null);

  useEffect(() => {
    if (!slide) return undefined;
    playSlideSfx(slide.sfx);

    // Play generated Portuguese TTS narration if available and audio is not muted
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (slide.audio && !sfx.muted && typeof Audio !== 'undefined') {
      const voice = new Audio(assetUrl(slide.audio));
      voice.volume = 0.88;
      voice.play().catch(() => {});
      audioRef.current = voice;
    }
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [slideIdx, slide, playSlideSfx]);

  // Smooth typewriter reveal
  useEffect(() => {
    if (!slide || typedLen >= fullText.length) return undefined;
    const step = cutscene?.isLanding ? 3 : 2;
    const timer = window.setTimeout(() => {
      setTypedLen((n) => Math.min(fullText.length, n + step));
    }, 18);
    return () => clearTimeout(timer);
  }, [slide, typedLen, fullText.length, cutscene?.isLanding]);

  const handleAdvance = useCallback(() => {
    if (!isTypingDone) {
      setTypedLen(fullText.length);
      return;
    }
    sfx.playUiClick();
    if (slideIdx + 1 < slides.length) {
      setSlideIdx((i) => i + 1);
      setTypedLen(0);
    } else {
      onFinish?.();
    }
  }, [isTypingDone, fullText.length, slideIdx, slides.length, onFinish]);

  // Optional auto-advance for short Falcão-1 landing sequence after text finishes
  useEffect(() => {
    if (!cutscene?.autoAdvanceMs || !isTypingDone) return undefined;
    const t = window.setTimeout(() => {
      onFinish?.();
    }, 1900);
    return () => clearTimeout(t);
  }, [cutscene?.autoAdvanceMs, isTypingDone, onFinish]);

  // Keyboard shortcuts (Space/Enter advance, Escape skip)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        sfx.playUiClick();
        onFinish?.();
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        handleAdvance();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleAdvance, onFinish]);

  if (!slide) return null;

  return (
    <div
      className={`cutscene-backdrop ${cutscene?.isLanding ? 'is-landing' : ''}`}
      onClick={handleAdvance}
      role="dialog"
      aria-modal="true"
    >
      <div className="cutscene-stage" onClick={(e) => e.stopPropagation()}>
        <div className={`cutscene-frame kb-${slide.kenBurns || 'zoom-in'}`}>
          <img
            key={`${cutscene.id}_${slideIdx}`}
            src={assetUrl(slide.image)}
            alt={slide.title}
            className="cutscene-img"
          />
          <CutsceneFxCanvas fx={slide.fx || 'ambient'} />
          <div className="cutscene-vignette" />
          <div className="cutscene-scanlines" />

          {cutscene?.isLanding && (
            <div className="landing-hud-overlay">
              <span className="landing-blink">● VTOL FALCÃO-1 · TOUCHDOWN</span>
              <span>ALT: 000m · RAMPA ABERTA</span>
            </div>
          )}

          {/* Top progress pips */}
          {slides.length > 1 && (
            <div className="cutscene-pips">
              {slides.map((_, i) => (
                <span
                  key={i}
                  className={`cutscene-pip ${i === slideIdx ? 'active' : i < slideIdx ? 'done' : ''}`}
                />
              ))}
            </div>
          )}
        </div>

        <div className="cutscene-caption" style={{ borderTopColor: slide.accent || '#5cff9d' }}>
          <div className="cutscene-tag" style={{ color: slide.accent || '#5cff9d' }}>
            {slide.tag}
          </div>
          <h2>{slide.title}</h2>
          <p>
            {fullText.slice(0, typedLen)}
            {!isTypingDone && <span className="cutscene-cursor">▌</span>}
          </p>

          <div className="cutscene-actions">
            <button
              className="retro-btn sm"
              onClick={() => {
                sfx.playUiClick();
                onFinish?.();
              }}
            >
              ⏭ PULAR
            </button>
            <button className="retro-btn launch-btn" onClick={handleAdvance}>
              {!isTypingDone
                ? 'COMPLETAR TEXTO'
                : slideIdx + 1 < slides.length
                ? 'PRÓXIMO ▶'
                : cutscene?.isLanding
                ? '▶ DESEMBARCAR EM COMBATE'
                : '▶ CONTINUAR'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
