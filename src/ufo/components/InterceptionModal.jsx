import React, { useEffect, useRef, useState } from 'react';
import { AIR_WEAPONS, UFO_TYPES } from '../campaign/campaignData';
import { sfx } from '../audio/sfx';

const STANCES = {
  standoff: { label: 'CAUTELOSO', targetDist: 72, ufoHitChance: 0.34, desc: 'Longo alcance (Mísseis)' },
  standard: { label: 'PADRÃO', targetDist: 52, ufoHitChance: 0.56, desc: 'Equilíbrio fogo/esquiva' },
  aggressive: { label: 'AGRESSIVO', targetDist: 30, ufoHitChance: 0.82, desc: 'Fogo total de perto!' },
};

export default function InterceptionModal({ contact, interceptor, onFinish }) {
  const canvasRef = useRef(null);
  const ufoSpec = UFO_TYPES[contact.ufoTypeId] || UFO_TYPES.scout;
  const w1 = AIR_WEAPONS[interceptor.primaryWeapon] || AIR_WEAPONS.stingray;
  const w2 = AIR_WEAPONS[interceptor.secondaryWeapon] || AIR_WEAPONS.cannon20;

  const [stance, setStance] = useState('standard');
  const stanceRef = useRef('standard');
  const [telemetry, setTelemetry] = useState({
    dist: 88,
    jetHp: interceptor.hp,
    jetMaxHp: interceptor.maxHp,
    ufoHp: ufoSpec.hp,
    ufoMaxHp: ufoSpec.hp,
    fuel: 100,
    ammo1: w1.maxAmmo,
    ammo2: w2.maxAmmo,
    statusText: 'APROXIMANDO DO ALVO...',
    outcome: null, // null | 'shot_down' | 'escaped' | 'aborted' | 'damaged_out'
  });

  const simRef = useRef({
    dist: 88,
    jetHp: interceptor.hp,
    ufoHp: ufoSpec.hp,
    fuel: 100,
    ammo1: w1.maxAmmo,
    ammo2: w2.maxAmmo,
    cd1: 600,
    cd2: 800,
    cdUfo: 1200,
    shots: [], // { fromJet, progress, color, type }
    explosions: [],
    outcome: null,
    statusText: 'APROXIMANDO DO ALVO...',
    flashUfo: 0,
    flashJet: 0,
  });

  const changeStance = (next) => {
    if (simRef.current.outcome) return;
    stanceRef.current = next;
    setStance(next);
    sfx.playUiClick();
  };

  const handleAbort = () => {
    if (simRef.current.outcome) return;
    simRef.current.outcome = 'aborted';
    simRef.current.statusText = 'INTERCEPTAÇÃO ABORTADA — RETORNANDO À BASE';
    sfx.playUiClick();
    setTelemetry((t) => ({ ...t, outcome: 'aborted', statusText: simRef.current.statusText }));
  };

  useEffect(() => {
    sfx.playReactionAlert();
    let rafId;
    let last = performance.now();
    let hudTimer = 0;

    const loop = (now) => {
      const dtMs = Math.min(50, now - last);
      const dt = dtMs / 1000;
      last = now;
      const sim = simRef.current;

      if (!sim.outcome) {
        const st = STANCES[stanceRef.current];
        // Move fighter distance toward stance target
        const diff = st.targetDist - sim.dist;
        sim.dist += Math.sign(diff) * Math.min(Math.abs(diff), 18 * dt);
        sim.fuel = Math.max(0, sim.fuel - 4.2 * dt);

        if (sim.fuel <= 0) {
          sim.outcome = 'escaped';
          sim.statusText = 'COMBUSTÍVEL CRÍTICO — OVNI ESCAPOU E POUSOU!';
        }

        // Primary weapon fire
        sim.cd1 -= dtMs;
        if (sim.cd1 <= 0 && sim.dist <= w1.range && (w1.infinite || sim.ammo1 > 0)) {
          sim.cd1 = w1.cooldownMs;
          if (!w1.infinite) sim.ammo1 -= 1;
          const dmg = Math.round(w1.minDmg + Math.random() * (w1.maxDmg - w1.minDmg));
          sim.shots.push({ fromJet: true, progress: 0, color: w1.color, type: w1.type, dmg });
          if (w1.type === 'laser') sfx.playLaser();
          else if (w1.type === 'plasma') sfx.playPlasma();
          else sfx.playCannon();
        }

        // Secondary weapon fire
        sim.cd2 -= dtMs;
        if (sim.cd2 <= 0 && sim.dist <= w2.range && (w2.infinite || sim.ammo2 > 0)) {
          sim.cd2 = w2.cooldownMs;
          if (!w2.infinite) sim.ammo2 -= 1;
          const dmg = Math.round(w2.minDmg + Math.random() * (w2.maxDmg - w2.minDmg));
          sim.shots.push({ fromJet: true, progress: 0, color: w2.color, type: w2.type, dmg });
          if (w2.type === 'laser') sfx.playLaser();
          else if (w2.type === 'plasma') sfx.playPlasma();
          else sfx.playRifle();
        }

        // UFO alien plasma counter-fire when within 76km
        sim.cdUfo -= dtMs;
        if (sim.cdUfo <= 0 && sim.dist <= 78) {
          sim.cdUfo = 1150 + Math.random() * 550;
          const hit = Math.random() < st.ufoHitChance;
          const dmg = hit ? Math.round(ufoSpec.firepower * (0.75 + Math.random() * 0.5)) : 0;
          sim.shots.push({ fromJet: false, progress: 0, color: '#39ff14', type: 'plasma', dmg });
          sfx.playPlasma();
        }

        if (sim.dist > w1.range) sim.statusText = 'PERSEGUINDO CONTATO HOSTIL...';
        else sim.statusText = `EM COMBATE — POSTURA ${st.label}`;
      }

      // Advance active projectiles
      for (let i = sim.shots.length - 1; i >= 0; i--) {
        const sh = sim.shots[i];
        sh.progress += dt * (sh.type === 'laser' ? 4.8 : 2.3);
        if (sh.progress >= 1) {
          if (sh.fromJet && !sim.outcome) {
            sim.ufoHp = Math.max(0, sim.ufoHp - sh.dmg);
            sim.flashUfo = 1;
            sfx.playHit();
            if (sim.ufoHp <= 0) {
              sim.outcome = 'shot_down';
              sim.statusText = `ALVO ABATIDO! ${ufoSpec.name.toUpperCase()} CAINDO NO SETOR 94!`;
              sim.explosions.push({ progress: 0 });
              sfx.playExplosion(true);
            }
          } else if (!sh.fromJet && !sim.outcome && sh.dmg > 0) {
            sim.jetHp = Math.max(0, sim.jetHp - sh.dmg);
            sim.flashJet = 1;
            sfx.playSoldierHurt();
            if (sim.jetHp <= 0) {
              sim.outcome = 'damaged_out';
              sim.statusText = 'ÁGUIA-1 AVARIADO! EJEÇÃO/POUSO FORÇADO — OVNI POUSOU!';
              sfx.playExplosion(false);
            }
          }
          sim.shots.splice(i, 1);
        }
      }

      sim.flashUfo = Math.max(0, sim.flashUfo - dt * 4);
      sim.flashJet = Math.max(0, sim.flashJet - dt * 4);
      sim.explosions = sim.explosions.filter((e) => {
        e.progress += dt * 1.4;
        return e.progress < 1;
      });

      // Sync React HUD telemetry at ~12Hz
      hudTimer += dtMs;
      if (hudTimer >= 80 || sim.outcome) {
        hudTimer = 0;
        setTelemetry({
          dist: Math.round(sim.dist),
          jetHp: Math.round(sim.jetHp),
          jetMaxHp: interceptor.maxHp,
          ufoHp: Math.round(sim.ufoHp),
          ufoMaxHp: ufoSpec.hp,
          fuel: Math.round(sim.fuel),
          ammo1: sim.ammo1,
          ammo2: sim.ammo2,
          statusText: sim.statusText,
          outcome: sim.outcome,
        });
      }

      // Draw authentic 1994 CRT Green-Vector Air Combat Radar Canvas!
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        const W = canvas.width;
        const H = canvas.height;
        ctx.fillStyle = '#040b08';
        ctx.fillRect(0, 0, W, H);

        // Tactical CRT range rings & scrolling radar grid
        ctx.strokeStyle = 'rgba(65, 210, 125, 0.16)';
        ctx.lineWidth = 1;
        const scrollY = (now * 0.04) % 28;
        for (let y = scrollY; y < H; y += 28) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(W, y);
          ctx.stroke();
        }
        for (let x = 26; x < W; x += 36) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, H);
          ctx.stroke();
        }

        // Distance scale bar on left
        const ufoY = 58;
        const jetY = ufoY + 24 + (sim.dist / 95) * (H - 118);
        const cx = W / 2;

        // Weapon range indicator arcs around Águia-1
        const r1Px = (w1.range / 95) * (H - 118);
        const r2Px = (w2.range / 95) * (H - 118);
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(255, 212, 59, 0.32)';
        ctx.beginPath();
        ctx.arc(cx, jetY, r1Px, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255, 89, 94, 0.35)';
        ctx.beginPath();
        ctx.arc(cx, jetY, r2Px, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        ctx.setLineDash([]);

        // Draw UFO vector silhouette (wobbling slightly!)
        const ufoX = cx + Math.sin(now * 0.0022) * 18;
        if (sim.ufoHp > 0) {
          ctx.save();
          ctx.translate(ufoX, ufoY);
          ctx.fillStyle = sim.flashUfo > 0.2 ? '#ffffff' : '#264d42';
          ctx.strokeStyle = sim.flashUfo > 0.2 ? '#ffe066' : '#5cff9d';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(0, 0, 34, 14, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(0, -5, 16, 7, 0, 0, Math.PI * 2);
          ctx.stroke();
          // Pulsing emerald engine lights
          ctx.fillStyle = now % 300 < 150 ? '#39ff14' : '#b2f2bb';
          ctx.fillRect(-20, -1, 5, 3);
          ctx.fillRect(-2, 2, 5, 3);
          ctx.fillRect(15, -1, 5, 3);
          ctx.restore();
        }

        // Draw Águia-1 Interceptor vector silhouette!
        const jetX = cx + Math.sin(now * 0.003 + 1.2) * 8;
        ctx.save();
        ctx.translate(jetX, jetY);
        ctx.fillStyle = sim.flashJet > 0.2 ? '#ff4d4f' : '#264666';
        ctx.strokeStyle = sim.flashJet > 0.2 ? '#ffffff' : '#7ce8ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, -22);
        ctx.lineTo(7, -4);
        ctx.lineTo(24, 10);
        ctx.lineTo(24, 15);
        ctx.lineTo(7, 10);
        ctx.lineTo(10, 20);
        ctx.lineTo(0, 16);
        ctx.lineTo(-10, 20);
        ctx.lineTo(-7, 10);
        ctx.lineTo(-24, 15);
        ctx.lineTo(-24, 10);
        ctx.lineTo(-7, -4);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Twin afterburner flame
        ctx.fillStyle = now % 120 < 60 ? '#ffd43b' : '#ff7b1c';
        ctx.fillRect(-4, 17, 3, 7 + (now % 4));
        ctx.fillRect(1, 17, 3, 7 + ((now + 2) % 4));
        ctx.restore();

        // Draw active air-to-air shots
        for (const sh of sim.shots) {
          const sx = sh.fromJet ? jetX : ufoX;
          const sy = sh.fromJet ? jetY - 18 : ufoY + 12;
          const ex = sh.fromJet ? ufoX : jetX;
          const ey = sh.fromJet ? ufoY + 8 : jetY - 12;
          if (sh.type === 'laser') {
            ctx.strokeStyle = sh.color;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          } else {
            const px = sx + (ex - sx) * sh.progress;
            const py = sy + (ey - sy) * sh.progress;
            const tx = sx + (ex - sx) * Math.max(0, sh.progress - 0.16);
            const ty = sy + (ey - sy) * Math.max(0, sh.progress - 0.16);
            ctx.strokeStyle = sh.color;
            ctx.lineWidth = sh.type === 'missile' ? 3 : 2.5;
            ctx.beginPath();
            ctx.moveTo(tx, ty);
            ctx.lineTo(px, py);
            ctx.stroke();
            ctx.fillStyle = '#fff';
            ctx.fillRect(px - 2, py - 2, 4, 4);
          }
        }

        // Draw explosion burst when UFO goes down
        for (const exp of sim.explosions) {
          const r = 12 + exp.progress * 68;
          const a = Math.max(0, 1 - exp.progress);
          const grad = ctx.createRadialGradient(ufoX, ufoY, 2, ufoX, ufoY, r);
          grad.addColorStop(0, `rgba(255,255,220,${a})`);
          grad.addColorStop(0.5, `rgba(255,140,35,${a * 0.9})`);
          grad.addColorStop(1, 'rgba(200,30,10,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(ufoX, ufoY, r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Telemetry overlay text
        ctx.font = 'bold 11px monospace';
        ctx.fillStyle = '#5cff9d';
        ctx.fillText(`DIST: ${Math.round(sim.dist)} KM`, 10, 18);
        ctx.fillText(`ALVO: ${ufoSpec.name.toUpperCase()}`, 10, 34);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffd43b';
        ctx.fillText(`COMBUSTÍVEL: ${Math.round(sim.fuel)}%`, W - 10, 18);
        ctx.textAlign = 'left';
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [interceptor.maxHp, ufoSpec.firepower, ufoSpec.hp, ufoSpec.name, w1, w2]);

  return (
    <div className="ufo-modal-backdrop">
      <div className="hq-intercept-modal">
        <div className="intercept-head">
          <span>✈ MONITOR DE INTERCEPTAÇÃO AÉREA — ÁGUIA-1</span>
          <span className="intercept-tag">SETOR 94 // 1994</span>
        </div>

        <canvas ref={canvasRef} width={520} height={255} className="intercept-canvas" />

        <div className="intercept-status">{telemetry.statusText}</div>

        <div className="intercept-gauges">
          <div className="ig-col">
            <label>CASCO ÁGUIA-1 ({telemetry.jetHp}/{telemetry.jetMaxHp})</label>
            <div className="bar-track">
              <div
                className="bar-fill tu"
                style={{ width: `${Math.round((telemetry.jetHp / telemetry.jetMaxHp) * 100)}%` }}
              />
            </div>
            <div className="ig-weapons">
              <span>1: {w1.name} ({w1.infinite ? '∞' : telemetry.ammo1})</span>
              <span>2: {w2.name} ({w2.infinite ? '∞' : telemetry.ammo2})</span>
            </div>
          </div>

          <div className="ig-col">
            <label>INTEGRIDADE {ufoSpec.name.toUpperCase()} ({telemetry.ufoHp}/{telemetry.ufoMaxHp})</label>
            <div className="bar-track">
              <div
                className="bar-fill hp"
                style={{ width: `${Math.round((telemetry.ufoHp / telemetry.ufoMaxHp) * 100)}%` }}
              />
            </div>
            <div className="ig-weapons">
              <span>DISTÂNCIA: {telemetry.dist} KM</span>
              <span>COMBUSTÍVEL: {telemetry.fuel}%</span>
            </div>
          </div>
        </div>

        {!telemetry.outcome ? (
          <div className="intercept-controls">
            {Object.entries(STANCES).map(([key, st]) => (
              <button
                key={key}
                className={`retro-btn ${stance === key ? 'toggled' : ''}`}
                onClick={() => changeStance(key)}
              >
                <span>{st.label}</span>
                <small>{st.desc}</small>
              </button>
            ))}
            <button className="retro-btn fire" onClick={handleAbort}>
              <span>ABORTAR</span>
              <small>Salvar caça</small>
            </button>
          </div>
        ) : (
          <button
            className="retro-btn launch-btn"
            onClick={() =>
              onFinish({
                result: telemetry.outcome === 'shot_down' ? 'shot_down' : 'escaped',
                interceptorHp: telemetry.jetHp,
              })
            }
          >
            {telemetry.outcome === 'shot_down'
              ? '✔ CONFIRMAR QUEDA NO RADAR (PREPARAR FALCÃO-1)'
              : '↩ RETORNAR AO RADAR DO SETOR 94'}
          </button>
        )}
      </div>
    </div>
  );
}
