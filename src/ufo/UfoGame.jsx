import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  MAP_SIZE,
  OBJECT,
  WEAPONS,
  TU_COSTS,
  GRENADE_SPEC,
  FLARE_SPEC,
  getShotTuCost,
} from './engine/constants';
import { generateCrashSiteMission } from './engine/mapGenerator';
import {
  recomputeVisibility,
  computeHitChance,
  getDirection,
  inBounds,
} from './engine/visibility';
import { findPath } from './engine/pathfinding';
import {
  resolveSingleShot,
  resolveExplosion,
  findReactionShooter,
  processEnvironmentTick,
} from './engine/combat';
import { planAlienAction } from './engine/ai';
import {
  renderBattlescape,
  gridToIso,
  screenToGrid,
} from './renderer/isoRenderer';
import { HD2DRenderer } from './renderer/hd2dRenderer';
import { sfx } from './audio/sfx';
import './UfoGame.css';

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

function getReservedTuValue(unit) {
  if (!unit || unit.reservedTuMode === 'none') return 0;
  return getShotTuCost(unit, unit.reservedTuMode);
}

function beginTeamTurn(gameState, team) {
  gameState.activeTeam = team;
  for (const u of gameState.units) {
    if (u.team === team && u.alive) {
      u.tu = u.maxTu;
    }
  }
}

function advanceRoundToXcom(gameState) {
  gameState.turn += 1;
  beginTeamTurn(gameState, 'xcom');
  return processEnvironmentTick(gameState.grid, gameState.units, gameState.stats);
}

export default function UfoGame({ onSwitchGame }) {
  const canvasRef = useRef(null);
  const webglCanvasRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const hd2dRef = useRef(null);
  const containerRef = useRef(null);

  // Core mutable refs for smooth 60fps canvas + async turn animation
  const gameRef = useRef(null);
  const cameraRef = useRef({ x: 400, y: -220, zoom: 1.15 });
  const hoveredTileRef = useRef(null);
  const previewPathRef = useRef(null);
  const hitPreviewRef = useRef(null);
  const selectedIdRef = useRef('sol_1');
  const actionModeRef = useRef('move');
  const viewModeRef = useRef('hd2d');
  const busyRef = useRef(false);
  const dragRef = useRef({ active: false, moved: false, lastX: 0, lastY: 0, button: 0 });
  const keysRef = useRef(new Set());
  const fxRef = useRef({
    movingUnit: null,
    projectiles: [],
    explosions: [],
    popups: [],
    recoils: new Map(),
    hitFlashes: new Map(),
  });

  // React HUD snapshot state
  const [hud, setHud] = useState(null);
  const [actionMode, setActionModeState] = useState('move');
  const [selectedId, setSelectedIdState] = useState('sol_1');
  const [phase, setPhase] = useState('briefing'); // 'briefing' | 'player' | 'alien' | 'victory' | 'defeat'
  const [alienBanner, setAlienBanner] = useState('');
  const [logs, setLogs] = useState([]);
  const [muted, setMuted] = useState(false);
  const [viewMode, setViewModeState] = useState('hd2d'); // 'hd2d' | '2d'
  const [crtEnabled, setCrtEnabled] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  const toggleViewMode = useCallback(() => {
    setViewModeState((prev) => {
      const next = prev === 'hd2d' ? '2d' : 'hd2d';
      viewModeRef.current = next;
      return next;
    });
    sfx.playUiClick();
  }, []);

  const pushLog = useCallback((text, type = 'info') => {
    setLogs((prev) => [{ id: `${Date.now()}_${Math.random()}`, text, type }, ...prev].slice(0, 30));
  }, []);

  const addPopup = useCallback((x, y, text, color = '#ffffff') => {
    fxRef.current.popups.push({
      x,
      y,
      text,
      color,
      start: performance.now(),
      duration: 1150,
      progress: 0,
    });
  }, []);

  const centerCameraOn = useCallback((gx, gy) => {
    const iso = gridToIso(gx, gy);
    cameraRef.current.x = -iso.x;
    cameraRef.current.y = -iso.y - 16;
    if (hd2dRef.current) {
      hd2dRef.current.centerOn(gx, gy);
    }
  }, []);

  const syncHud = useCallback(() => {
    const g = gameRef.current;
    if (!g) return;
    const xcom = g.units.filter((u) => u.team === 'xcom');
    const visibleAliens = g.units.filter(
      (u) => u.team === 'alien' && u.alive && g.grid[u.y]?.[u.x]?.visible
    );
    const aliveAliens = g.units.filter((u) => u.team === 'alien' && u.alive).length;
    const aliveXcom = xcom.filter((u) => u.alive).length;

    // Auto-switch selection if selected soldier died
    let sel = xcom.find((u) => u.id === selectedIdRef.current && u.alive);
    if (!sel && aliveXcom > 0) {
      sel = xcom.find((u) => u.alive);
      if (sel) {
        selectedIdRef.current = sel.id;
        setSelectedIdState(sel.id);
      }
    }

    setHud({
      turn: g.turn,
      activeTeam: g.activeTeam,
      xcom: xcom.map((u) => ({ ...u })),
      selected: sel ? { ...sel } : null,
      visibleAliens: visibleAliens.map((a) => ({
        id: a.id,
        name: a.name,
        x: a.x,
        y: a.y,
        hp: a.hp,
        maxHp: a.maxHp,
        isLeader: a.isLeader,
      })),
      aliveAliens,
      aliveXcom,
      stats: { ...g.stats },
    });
  }, []);

  const setActionMode = useCallback((mode) => {
    actionModeRef.current = mode;
    setActionModeState(mode);
    previewPathRef.current = null;
    hitPreviewRef.current = null;
  }, []);

  const selectSoldier = useCallback(
    (id, center = false) => {
      const g = gameRef.current;
      if (!g) return;
      const u = g.units.find((x) => x.id === id && x.team === 'xcom' && x.alive);
      if (!u) return;
      selectedIdRef.current = u.id;
      setSelectedIdState(u.id);
      setActionMode('move');
      if (center) centerCameraOn(u.x, u.y);
      sfx.playUiClick();
      syncHud();
    },
    [centerCameraOn, setActionMode, syncHud]
  );

  const initNewMission = useCallback(
    (skipBriefing = false) => {
      const mission = generateCrashSiteMission(Date.now());
      recomputeVisibility(mission.grid, mission.units);
      gameRef.current = mission;
      fxRef.current = {
        movingUnit: null,
        projectiles: [],
        explosions: [],
        popups: [],
        recoils: new Map(),
        hitFlashes: new Map(),
      };
      busyRef.current = false;

      const first = mission.units.find((u) => u.team === 'xcom' && u.alive);
      selectedIdRef.current = first ? first.id : 'sol_1';
      setSelectedIdState(selectedIdRef.current);
      setActionMode('move');
      setAlienBanner('');
      setLogs([
        {
          id: 'init_1',
          text: 'SKYRANGER POUSOU. Queda de OVNI confirmada a Nordeste. Elimine todas as ameaças.',
          type: 'system',
        },
        {
          id: 'init_2',
          text: 'Dica: Deixe TU sobrando para Tiro de Reação (Overwatch) no turno alienígena!',
          type: 'info',
        },
      ]);

      if (first) centerCameraOn(first.x + 2, first.y - 2);
      setPhase(skipBriefing ? 'player' : 'briefing');
      syncHud();
    },
    [centerCameraOn, setActionMode, syncHud]
  );

  useEffect(() => {
    initNewMission(false);
  }, [initNewMission]);

  // Check win/loss conditions
  const checkMissionEnd = useCallback(() => {
    const g = gameRef.current;
    if (!g) return false;
    const aliveAliens = g.units.filter((u) => u.team === 'alien' && u.alive).length;
    const aliveXcom = g.units.filter((u) => u.team === 'xcom' && u.alive).length;

    if (aliveAliens === 0) {
      setPhase('victory');
      setAlienBanner('');
      sfx.playVictory();
      pushLog('MISSÃO CUMPRIDA! Todos os alienígenas neutralizados.', 'victory');
      syncHud();
      return true;
    }
    if (aliveXcom === 0) {
      setPhase('defeat');
      setAlienBanner('');
      sfx.playDefeat();
      pushLog('DERROTA! Todo o esquadrão X-COM foi perdido.', 'danger');
      syncHud();
      return true;
    }
    return false;
  }, [pushLog, syncHud]);

  // Play weapon sound helper
  const playWeaponSound = (soundKey) => {
    if (soundKey === 'rifle') sfx.playRifle();
    else if (soundKey === 'cannon') sfx.playCannon();
    else if (soundKey === 'laser') sfx.playLaser();
    else if (soundKey === 'plasma') sfx.playPlasma();
  };

  // Animate an explosion (grenade or UFO core chain reaction)
  const triggerExplosion = useCallback(
    async (cx, cy, attacker, radius = GRENADE_SPEC.radius, minDmg = GRENADE_SPEC.minDmg, maxDmg = GRENADE_SPEC.maxDmg, label = 'EXPLOSÃO') => {
      const g = gameRef.current;
      const queue = [{ x: cx, y: cy, radius, minDmg, maxDmg, label }];

      while (queue.length > 0) {
        const cur = queue.shift();
        sfx.playExplosion();
        hd2dRef.current?.spawnExplosion(cur.x, cur.y, cur.radius);
        fxRef.current.explosions.push({
          x: cur.x,
          y: cur.y,
          radius: cur.radius,
          start: performance.now(),
          duration: 460,
          progress: 0,
        });

        const res = resolveExplosion(
          g.grid,
          g.units,
          cur.x,
          cur.y,
          attacker,
          g.stats,
          cur.radius,
          cur.minDmg,
          cur.maxDmg
        );
        recomputeVisibility(g.grid, g.units);

        for (const au of res.affectedUnits) {
          fxRef.current.hitFlashes.set(au.unit.id, performance.now());
          addPopup(au.unit.x, au.unit.y, `-${au.damage} HP`, au.unit.team === 'alien' ? '#ffe066' : '#ff4d4f');
          if (au.killed) {
            if (au.unit.team === 'alien') sfx.playAlienDeath();
            else sfx.playSoldierHurt();
            pushLog(`${cur.label} eliminou ${au.unit.name}!`, au.unit.team === 'alien' ? 'hit' : 'danger');
          } else {
            pushLog(`${cur.label} atingiu ${au.unit.name} (-${au.damage} HP).`, 'hit');
          }
        }

        if (res.destroyedObjects.length > 0) {
          addPopup(cur.x, cur.y, `${res.destroyedObjects.length} ESTRUTURA(S) DESTRUÍDA(S)`, '#ffa940');
          pushLog(`${cur.label} destruiu ${res.destroyedObjects.map((o) => o.label).slice(0, 3).join(', ')}.`, 'info');
        }

        syncHud();
        await sleep(380);

        // Queue any chain explosions (e.g., alien UFO Power Core!)
        for (const ch of res.chainExplosions) {
          pushLog('REATOR DO OVNI DETONADO! Explosão em cadeia!', 'danger');
          addPopup(ch.x, ch.y, 'REATOR DETONADO!', '#5cff9d');
          queue.push({ x: ch.x, y: ch.y, radius: 3.2, minDmg: 65, maxDmg: 100, label: 'REATOR OVNI' });
        }
      }
    },
    [addPopup, pushLog, syncHud]
  );

  // Execute a weapon firing sequence (1 shot for Snap/Aimed, 3 for Auto)
  const executeWeaponFire = useCallback(
    async (shooter, targetX, targetY, modeKey, isReaction = false) => {
      const g = gameRef.current;
      const weapon = WEAPONS[shooter.weaponId];
      const mode = weapon?.modes?.[modeKey];
      if (!mode) return;

      const tuCost = getShotTuCost(shooter, modeKey);
      if (shooter.tu < tuCost) return;
      if (!weapon.infiniteAmmo && shooter.ammo <= 0) return;

      shooter.tu = Math.max(0, shooter.tu - tuCost);

      if (isReaction) {
        g.stats.reactionShots++;
        sfx.playReactionAlert();
        addPopup(shooter.x, shooter.y, 'TIRO DE REAÇÃO!', '#ffd43b');
        pushLog(`⚡ TIRO DE REAÇÃO de ${shooter.name}!`, 'reaction');
        centerCameraOn(shooter.x, shooter.y);
        await sleep(280);
      }

      const numShots = weapon.infiniteAmmo ? mode.shots : Math.min(mode.shots, shooter.ammo);

      for (let s = 0; s < numShots; s++) {
        if (!shooter.alive) break;
        if (!weapon.infiniteAmmo) shooter.ammo = Math.max(0, shooter.ammo - 1);

        const shotRes = resolveSingleShot(g.grid, g.units, shooter, targetX, targetY, modeKey, g.stats);
        playWeaponSound(weapon.sound);
        fxRef.current.recoils.set(shooter.id, performance.now());

        const duration = weapon.projectileType === 'laser' ? 160 : 210;
        fxRef.current.projectiles.push({
          from: shotRes.from,
          to: shotRes.to,
          color: weapon.projectileColor,
          type: weapon.projectileType,
          start: performance.now(),
          duration,
          progress: 0,
        });

        await sleep(duration + 25);

        if (shotRes.hitType === 'unit' && shotRes.hitUnit) {
          const hu = shotRes.hitUnit;
          fxRef.current.hitFlashes.set(hu.id, performance.now());
          hd2dRef.current?.spawnImpact(hu.x, hu.y, hu.team === 'alien' ? 'alien' : 'xcom');
          if (shotRes.killed) {
            if (hu.team === 'alien') sfx.playAlienDeath();
            else sfx.playSoldierHurt();
            addPopup(hu.x, hu.y, `-${shotRes.damage} ELIMINADO!`, hu.team === 'alien' ? '#69db7c' : '#ff4d4f');
            pushLog(
              `${shooter.name} eliminou ${hu.name} (${shotRes.damage} dano)${shotRes.strayHit ? ' [bala perdida!]' : ''}!`,
              hu.team === 'alien' ? 'hit' : 'danger'
            );
          } else {
            if (hu.team === 'xcom') sfx.playSoldierHurt();
            else sfx.playHit();
            addPopup(hu.x, hu.y, `-${shotRes.damage}`, hu.team === 'alien' ? '#ffe066' : '#ff6b6b');
            pushLog(`${shooter.name} acertou ${hu.name} (-${shotRes.damage} HP).`, hu.team === 'alien' ? 'hit' : 'danger');
          }
        } else if (shotRes.hitType === 'object') {
          sfx.playHit();
          hd2dRef.current?.spawnImpact(shotRes.to.x, shotRes.to.y, weapon.projectileType === 'plasma' ? 'plasma' : weapon.projectileType === 'laser' ? 'laser' : 'wall');
          if (shotRes.destroyedObject) {
            addPopup(shotRes.to.x, shotRes.to.y, `${shotRes.destroyedObject.toUpperCase()} DESTRUÍDO!`, '#ffa940');
            pushLog(`Disparo de ${shooter.name} destruiu ${shotRes.destroyedObject}!`, 'info');
            recomputeVisibility(g.grid, g.units);
          } else {
            addPopup(shotRes.to.x, shotRes.to.y, 'IMPACTO', '#adb5bd');
          }
          if (shotRes.chainExplosion) {
            await triggerExplosion(shotRes.chainExplosion.x, shotRes.chainExplosion.y, shooter, 3.2, 65, 100, 'REATOR OVNI');
          }
        } else {
          hd2dRef.current?.spawnImpact(shotRes.to.x, shotRes.to.y, weapon.projectileType === 'bullet' ? 'rifle' : weapon.projectileType);
          addPopup(shotRes.to.x, shotRes.to.y, 'ERROU', '#868e96');
          if (s === 0) pushLog(`${shooter.name} errou o disparo (${mode.label}).`, 'miss');
        }

        recomputeVisibility(g.grid, g.units);
        syncHud();
        if (checkMissionEnd()) return;
        if (s < numShots - 1) await sleep(95);
      }
    },
    [addPopup, centerCameraOn, checkMissionEnd, pushLog, syncHud, triggerExplosion]
  );

  // Move any unit step-by-step along a path, checking Fog of War & Reaction Fire each tile!
  const moveUnitAlongPath = useCallback(
    async (unit, path, isPlayerUnit) => {
      const g = gameRef.current;
      const previouslySeenAliens = new Set(
        g.units
          .filter((u) => u.team === 'alien' && u.alive && g.grid[u.y]?.[u.x]?.visible)
          .map((u) => u.id)
      );

      for (const step of path) {
        if (!unit.alive || unit.tu < step.stepTu) break;

        const startX = unit.x;
        const startY = unit.y;
        unit.facing = getDirection(startX, startY, step.x, step.y);
        unit.tu -= step.stepTu;

        // Smooth step interpolation (115ms per tile)
        const stepDuration = 115;
        const t0 = performance.now();
        const isVisibleStep = isPlayerUnit || g.grid[startY][startX].visible || g.grid[step.y][step.x].visible;

        if (isVisibleStep) {
          sfx.playStep();
          hd2dRef.current?.spawnFootDust(startX, startY);
          if (!isPlayerUnit) {
            setAlienBanner('⚠ ATIVIDADE ALIENÍGENA AVISTADA!');
            centerCameraOn(step.x, step.y);
          }
          await new Promise((resolve) => {
            const tick = (now) => {
              const p = Math.min(1, (now - t0) / stepDuration);
              fxRef.current.movingUnit = {
                id: unit.id,
                gx: startX + (step.x - startX) * p,
                gy: startY + (step.y - startY) * p,
              };
              if (p < 1) requestAnimationFrame(tick);
              else resolve();
            };
            requestAnimationFrame(tick);
          });
          fxRef.current.movingUnit = null;
        } else {
          await sleep(45);
        }

        unit.x = step.x;
        unit.y = step.y;
        recomputeVisibility(g.grid, g.units);
        syncHud();

        // Check if X-COM unit just spotted a NEW alien -> halt movement like classic X-COM!
        if (isPlayerUnit) {
          const newlySpotted = g.units.find(
            (u) =>
              u.team === 'alien' &&
              u.alive &&
              g.grid[u.y]?.[u.x]?.visible &&
              !previouslySeenAliens.has(u.id)
          );
          if (newlySpotted) {
            sfx.playReactionAlert();
            addPopup(newlySpotted.x, newlySpotted.y, 'ALIEN AVISTADO!', '#ff4d4f');
            pushLog(`👁️ ${unit.name} avistou ${newlySpotted.name}! Movimento interrompido.`, 'reaction');
            // Still allow enemy reaction check before stopping!
            const reactor = findReactionShooter(g.grid, g.units, unit);
            if (reactor) {
              await executeWeaponFire(reactor, unit.x, unit.y, 'snap', true);
            }
            break;
          }
        }

        // Check Reaction Fire from opposing team!
        const reactor = findReactionShooter(g.grid, g.units, unit);
        if (reactor) {
          await executeWeaponFire(reactor, unit.x, unit.y, 'snap', true);
          if (!unit.alive || checkMissionEnd()) break;
          // If hit by reaction fire during movement, stop moving
          if (isPlayerUnit) break;
        }
      }
    },
    [addPopup, centerCameraOn, checkMissionEnd, executeWeaponFire, pushLog, syncHud]
  );

  // Run full Alien Turn
  const runAlienTurn = useCallback(async () => {
    const g = gameRef.current;
    if (!g) return;
    busyRef.current = true;
    beginTeamTurn(g, 'alien');
    setPhase('alien');
    setActionMode('move');
    setAlienBanner('MOVIMENTO OCULTO...');
    pushLog(`--- TURNO ALIENÍGENA ${g.turn} ---`, 'system');
    syncHud();
    await sleep(450);

    const aliens = g.units.filter((u) => u.team === 'alien' && u.alive);

    for (const alien of aliens) {
      if (!alien.alive) continue;
      // Up to 2 actions per alien (e.g., shoot + reposition or move + shoot)
      for (let actIdx = 0; actIdx < 2; actIdx++) {
        if (!alien.alive) break;
        const plan = planAlienAction(g.grid, g.units, alien);
        if (!plan) break;

        if (plan.type === 'move') {
          await moveUnitAlongPath(alien, plan.path, false);
        } else if (plan.type === 'shoot') {
          const isVisible = g.grid[alien.y]?.[alien.x]?.visible;
          setAlienBanner(isVisible ? `⚠ ${alien.name.toUpperCase()} ATIRANDO!` : '⚠ DISPARO NO ESCURO!');
          centerCameraOn(plan.targetX, plan.targetY);
          await sleep(220);
          await executeWeaponFire(alien, plan.targetX, plan.targetY, plan.modeKey, false);

          // X-COM soldiers can fire Reaction Fire back at an alien that just shot!
          if (alien.alive) {
            const reactor = findReactionShooter(g.grid, g.units, alien);
            if (reactor) {
              await executeWeaponFire(reactor, alien.x, alien.y, 'snap', true);
            }
          }
        }

        if (checkMissionEnd()) {
          busyRef.current = false;
          return;
        }
        setAlienBanner('MOVIMENTO OCULTO...');
      }
      await sleep(160);
    }

    // Back to Player Turn! Advance fire, burn ticks, smoke & flares
    const burnEvents = advanceRoundToXcom(g);
    if (burnEvents?.length) {
      sfx.playFireBurn();
      for (const be of burnEvents) {
        fxRef.current.hitFlashes.set(be.unit.id, performance.now());
        addPopup(be.unit.x, be.unit.y, `🔥 -${be.damage} HP`, '#ff7b1c');
        pushLog(
          `🔥 ${be.unit.name} sofreu ${be.damage} de dano por fogo${be.killed ? ' e morreu!' : '!'}`,
          be.unit.team === 'alien' ? 'hit' : 'danger'
        );
      }
      if (checkMissionEnd()) {
        busyRef.current = false;
        return;
      }
    }

    recomputeVisibility(g.grid, g.units);
    setAlienBanner('');
    setPhase('player');
    sfx.playTurnChime();
    pushLog(`=== TURNO X-COM ${g.turn} ===`, 'system');
    busyRef.current = false;
    syncHud();
  }, [addPopup, centerCameraOn, checkMissionEnd, executeWeaponFire, moveUnitAlongPath, pushLog, setActionMode, syncHud]);

  // Soldier quick actions
  const handleToggleKneel = useCallback(() => {
    if (busyRef.current || phase !== 'player') return;
    const g = gameRef.current;
    const u = g.units.find((x) => x.id === selectedIdRef.current && x.alive);
    if (!u) return;
    if (u.tu < TU_COSTS.KNEEL) {
      addPopup(u.x, u.y, 'TU INSUFICIENTE', '#ff6b6b');
      return;
    }
    u.tu -= TU_COSTS.KNEEL;
    u.kneeling = !u.kneeling;
    sfx.playUiClick();
    addPopup(u.x, u.y, u.kneeling ? 'AJOELHADO (+15% MIRA)' : 'DE PÉ', '#7ce8ff');
    pushLog(`${u.name} ${u.kneeling ? 'ajoelhou (+15% precisão)' : 'levantou'}.`, 'info');
    syncHud();
  }, [addPopup, phase, pushLog, syncHud]);

  const handleReload = useCallback(() => {
    if (busyRef.current || phase !== 'player') return;
    const g = gameRef.current;
    const u = g.units.find((x) => x.id === selectedIdRef.current && x.alive);
    if (!u) return;
    const w = WEAPONS[u.weaponId];
    if (w.infiniteAmmo || u.ammo >= w.maxAmmo) return;
    if (u.tu < TU_COSTS.RELOAD) {
      addPopup(u.x, u.y, `PRECISA ${TU_COSTS.RELOAD} TU`, '#ff6b6b');
      return;
    }
    u.tu -= TU_COSTS.RELOAD;
    u.ammo = w.maxAmmo;
    sfx.playDoor();
    addPopup(u.x, u.y, 'RECARREGADO!', '#69db7c');
    pushLog(`${u.name} recarregou ${w.name}.`, 'info');
    syncHud();
  }, [addPopup, phase, pushLog, syncHud]);

  const handleCycleReserve = useCallback(() => {
    if (busyRef.current || phase !== 'player') return;
    const g = gameRef.current;
    const u = g.units.find((x) => x.id === selectedIdRef.current && x.alive);
    if (!u) return;
    const order = ['none', 'snap', 'aimed'];
    const next = order[(order.indexOf(u.reservedTuMode) + 1) % order.length];
    u.reservedTuMode = next;
    sfx.playUiClick();
    syncHud();
  }, [phase, syncHud]);

  const handleNextSoldier = useCallback(() => {
    if (busyRef.current || phase !== 'player') return;
    const g = gameRef.current;
    const alive = g.units.filter((u) => u.team === 'xcom' && u.alive);
    if (alive.length === 0) return;
    const idx = alive.findIndex((u) => u.id === selectedIdRef.current);
    const next = alive[(idx + 1) % alive.length];
    selectSoldier(next.id, true);
  }, [phase, selectSoldier]);

  const handleEndTurn = useCallback(() => {
    if (busyRef.current || phase !== 'player') return;
    sfx.playUiClick();
    runAlienTurn();
  }, [phase, runAlienTurn]);

  // Update hover preview (A* path or Hit % reticle)
  const updateHoverPreview = useCallback((tileCoord) => {
    const g = gameRef.current;
    if (!g || !tileCoord || !inBounds(tileCoord.x, tileCoord.y)) {
      previewPathRef.current = null;
      hitPreviewRef.current = null;
      return;
    }
    const sel = g.units.find((u) => u.id === selectedIdRef.current && u.alive);
    if (!sel) return;

    const mode = actionModeRef.current;
    if (mode === 'move') {
      hitPreviewRef.current = null;
      const tile = g.grid[tileCoord.y][tileCoord.x];
      if (!tile.explored) {
        previewPathRef.current = null;
        return;
      }
      previewPathRef.current = findPath(g.grid, g.units, sel.x, sel.y, tileCoord.x, tileCoord.y, sel.id);
    } else if (mode === 'snap' || mode === 'aimed' || mode === 'auto') {
      previewPathRef.current = null;
      const targetUnit = g.units.find(
        (u) =>
          u.alive &&
          u.x === tileCoord.x &&
          u.y === tileCoord.y &&
          (u.team === 'xcom' || g.grid[u.y][u.x].visible)
      );
      hitPreviewRef.current = computeHitChance(g.grid, sel, tileCoord.x, tileCoord.y, mode, targetUnit);
    } else {
      previewPathRef.current = null;
      hitPreviewRef.current = null;
    }
  }, []);

  // Main Canvas Click Handler
  const handleTileClick = useCallback(
    async (tx, ty) => {
      if (busyRef.current || phase !== 'player') return;
      const g = gameRef.current;
      if (!g || !inBounds(tx, ty)) return;

      const sel = g.units.find((u) => u.id === selectedIdRef.current && u.alive);
      if (!sel) return;

      const mode = actionModeRef.current;

      // 1. MOVE MODE
      if (mode === 'move') {
        // Clicking another alive X-COM soldier selects them
        const clickedSoldier = g.units.find(
          (u) => u.team === 'xcom' && u.alive && u.x === tx && u.y === ty
        );
        if (clickedSoldier) {
          selectSoldier(clickedSoldier.id, false);
          return;
        }

        // Clicking an adjacent UFO Door toggles it open/closed!
        const clickedTile = g.grid[ty][tx];
        if (
          (clickedTile.object === OBJECT.UFO_DOOR_CLOSED || clickedTile.object === OBJECT.UFO_DOOR_OPEN) &&
          Math.hypot(tx - sel.x, ty - sel.y) <= 1.5
        ) {
          if (sel.tu < TU_COSTS.DOOR) {
            addPopup(sel.x, sel.y, 'PRECISA 4 TU', '#ff6b6b');
            return;
          }
          sel.tu -= TU_COSTS.DOOR;
          sel.facing = getDirection(sel.x, sel.y, tx, ty);
          const opening = clickedTile.object === OBJECT.UFO_DOOR_CLOSED;
          clickedTile.object = opening ? OBJECT.UFO_DOOR_OPEN : OBJECT.UFO_DOOR_CLOSED;
          sfx.playDoor();
          recomputeVisibility(g.grid, g.units);
          addPopup(tx, ty, opening ? 'PORTA ABERTA' : 'PORTA FECHADA', '#5cff9d');
          pushLog(`${sel.name} ${opening ? 'abriu' : 'fechou'} a porta do OVNI.`, 'info');
          syncHud();
          return;
        }

        // Clicking a visible alien in move mode switches smoothly to Snap Shot aim!
        const clickedAlien = g.units.find(
          (u) => u.team === 'alien' && u.alive && u.x === tx && u.y === ty && g.grid[ty][tx].visible
        );
        if (clickedAlien) {
          setActionMode('snap');
          updateHoverPreview({ x: tx, y: ty });
          sfx.playUiClick();
          return;
        }

        // Otherwise move along A* path respecting TU & Reserve TU!
        const pathRes = findPath(g.grid, g.units, sel.x, sel.y, tx, ty, sel.id);
        if (!pathRes || pathRes.path.length === 0) return;

        const reserved = getReservedTuValue(sel);
        const allowedTu = Math.max(0, sel.tu - reserved);

        if (pathRes.path[0].stepTu > sel.tu) {
          addPopup(sel.x, sel.y, 'TU INSUFICIENTE', '#ff6b6b');
          return;
        }
        if (pathRes.path[0].stepTu > allowedTu) {
          addPopup(sel.x, sel.y, 'TU RESERVADO!', '#ffa940');
          pushLog(`Movimento bloqueado pela Reserva de TU (${sel.reservedTuMode.toUpperCase()}). Desative a reserva para gastar tudo.`, 'info');
          return;
        }

        // Walk as many steps as allowedTu permits
        const walkableSteps = pathRes.path.filter((st) => st.cumTu <= allowedTu);
        if (walkableSteps.length === 0) return;

        busyRef.current = true;
        previewPathRef.current = null;
        await moveUnitAlongPath(sel, walkableSteps, true);
        busyRef.current = false;
        syncHud();
        return;
      }

      // 2. WEAPON FIRE MODES (snap / aimed / auto)
      if (mode === 'snap' || mode === 'aimed' || mode === 'auto') {
        if (tx === sel.x && ty === sel.y) return;
        const weapon = WEAPONS[sel.weaponId];
        const tuCost = getShotTuCost(sel, mode);
        if (sel.tu < tuCost) {
          addPopup(sel.x, sel.y, `PRECISA ${tuCost} TU`, '#ff6b6b');
          return;
        }
        if (!weapon.infiniteAmmo && sel.ammo <= 0) {
          addPopup(sel.x, sel.y, 'SEM MUNIÇÃO!', '#ff6b6b');
          return;
        }

        busyRef.current = true;
        await executeWeaponFire(sel, tx, ty, mode, false);

        // Enemy Reaction Fire if soldier is still alive and mission continues!
        if (sel.alive && !checkMissionEnd()) {
          const reactor = findReactionShooter(g.grid, g.units, sel);
          if (reactor) {
            await executeWeaponFire(reactor, sel.x, sel.y, 'snap', true);
            checkMissionEnd();
          }
        }
        busyRef.current = false;
        setActionMode('move');
        syncHud();
        return;
      }

      // 3. GRENADE MODE
      if (mode === 'grenade') {
        if (sel.grenades <= 0) return;
        if (sel.tu < GRENADE_SPEC.tuCost) {
          addPopup(sel.x, sel.y, `PRECISA ${GRENADE_SPEC.tuCost} TU`, '#ff6b6b');
          return;
        }
        const dist = Math.hypot(tx - sel.x, ty - sel.y);
        if (dist > GRENADE_SPEC.maxRange) {
          addPopup(tx, ty, 'FORA DE ALCANCE', '#ff6b6b');
          return;
        }

        busyRef.current = true;
        sel.tu -= GRENADE_SPEC.tuCost;
        sel.grenades -= 1;
        sel.facing = getDirection(sel.x, sel.y, tx, ty);
        sfx.playUiClick();

        fxRef.current.projectiles.push({
          from: { x: sel.x, y: sel.y },
          to: { x: tx, y: ty },
          type: 'grenade',
          color: '#40c057',
          start: performance.now(),
          duration: 450,
          progress: 0,
        });
        await sleep(460);

        await triggerExplosion(tx, ty, sel, GRENADE_SPEC.radius, GRENADE_SPEC.minDmg, GRENADE_SPEC.maxDmg, 'GRANADA');
        checkMissionEnd();
        busyRef.current = false;
        setActionMode('move');
        syncHud();
        return;
      }

      // 3B. ELECTRO-FLARE MODE (Illuminates dark night tiles with 3D red-orange firelight!)
      if (mode === 'flare') {
        if ((sel.flares || 0) <= 0) return;
        if (sel.tu < FLARE_SPEC.tuCost) {
          addPopup(sel.x, sel.y, `PRECISA ${FLARE_SPEC.tuCost} TU`, '#ff6b6b');
          return;
        }
        const dist = Math.hypot(tx - sel.x, ty - sel.y);
        if (dist > FLARE_SPEC.maxRange) {
          addPopup(tx, ty, 'FORA DE ALCANCE', '#ff6b6b');
          return;
        }

        busyRef.current = true;
        sel.tu -= FLARE_SPEC.tuCost;
        sel.flares -= 1;
        sel.facing = getDirection(sel.x, sel.y, tx, ty);
        sfx.playUiClick();

        fxRef.current.projectiles.push({
          from: { x: sel.x, y: sel.y },
          to: { x: tx, y: ty },
          type: 'flare',
          color: '#ff595e',
          start: performance.now(),
          duration: 380,
          progress: 0,
        });
        await sleep(390);

        g.grid[ty][tx].flare = FLARE_SPEC.durationTurns;
        sfx.playFlareIgnite();
        hd2dRef.current?.spawnImpact(tx, ty, 'laser');
        recomputeVisibility(g.grid, g.units);
        addPopup(tx, ty, '🔥 FLARE ACESO!', '#ff7b54');
        pushLog(`${sel.name} lançou um Sinalizador iluminando a área por ${FLARE_SPEC.durationTurns} turnos!`, 'info');
        busyRef.current = false;
        setActionMode('move');
        syncHud();
        return;
      }

      // 4. MEDIKIT MODE
      if (mode === 'medikit') {
        if (sel.medikits <= 0) return;
        if (sel.tu < TU_COSTS.MEDIKIT) {
          addPopup(sel.x, sel.y, `PRECISA ${TU_COSTS.MEDIKIT} TU`, '#ff6b6b');
          return;
        }
        const target = g.units.find((u) => u.team === 'xcom' && u.alive && u.x === tx && u.y === ty);
        if (!target || Math.hypot(tx - sel.x, ty - sel.y) > 1.5) {
          addPopup(tx, ty, 'SELECIONE SOLDADO PRÓXIMO', '#ffa940');
          return;
        }
        if (target.hp >= target.maxHp) {
          addPopup(tx, ty, 'SAÚDE MÁXIMA', '#7ce8ff');
          return;
        }
        sel.tu -= TU_COSTS.MEDIKIT;
        sel.medikits -= 1;
        const healAmt = Math.min(28, target.maxHp - target.hp);
        target.hp += healAmt;
        sfx.playHeal();
        addPopup(target.x, target.y, `+${healAmt} HP`, '#69db7c');
        pushLog(`${sel.name} aplicou Medikit em ${target.name} (+${healAmt} HP).`, 'hit');
        setActionMode('move');
        syncHud();
      }
    },
    [
      addPopup,
      checkMissionEnd,
      executeWeaponFire,
      moveUnitAlongPath,
      phase,
      pushLog,
      selectSoldier,
      setActionMode,
      syncHud,
      triggerExplosion,
      updateHoverPreview,
    ]
  );

  // Keyboard controls (WASD pan + tactical shortcuts)
  useEffect(() => {
    const onKeyDown = (e) => {
      const k = e.key.toLowerCase();
      keysRef.current.add(k);

      if (phase !== 'player' || busyRef.current) return;
      const g = gameRef.current;
      const sel = g?.units.find((u) => u.id === selectedIdRef.current && u.alive);

      if (k === 'escape') {
        setActionMode('move');
      } else if (k === 'tab') {
        e.preventDefault();
        handleNextSoldier();
      } else if (k === 'c' || k === ' ') {
        e.preventDefault();
        if (sel) centerCameraOn(sel.x, sel.y);
      } else if (k === 'enter') {
        e.preventDefault();
        handleEndTurn();
      } else if (k === '1' && sel) {
        setActionMode(actionModeRef.current === 'snap' ? 'move' : 'snap');
      } else if (k === '2' && sel) {
        setActionMode(actionModeRef.current === 'aimed' ? 'move' : 'aimed');
      } else if (k === '3' && sel && WEAPONS[sel.weaponId]?.modes?.auto) {
        setActionMode(actionModeRef.current === 'auto' ? 'move' : 'auto');
      } else if (k === 'g' && sel && sel.grenades > 0) {
        setActionMode(actionModeRef.current === 'grenade' ? 'move' : 'grenade');
      } else if (k === 'f' && sel && (sel.flares || 0) > 0) {
        setActionMode(actionModeRef.current === 'flare' ? 'move' : 'flare');
      } else if (k === 'h' && sel && sel.medikits > 0) {
        setActionMode(actionModeRef.current === 'medikit' ? 'move' : 'medikit');
      } else if (k === 'k') {
        handleToggleKneel();
      } else if (k === 'r') {
        handleReload();
      } else if (k === 'q' && hd2dRef.current) {
        hd2dRef.current.rotateBy(-Math.PI / 4);
      } else if (k === 'e' && hd2dRef.current) {
        hd2dRef.current.rotateBy(Math.PI / 4);
      }
    };
    const onKeyUp = (e) => {
      keysRef.current.delete(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [centerCameraOn, handleEndTurn, handleNextSoldier, handleReload, handleToggleKneel, phase, setActionMode]);

  // Initialize / dispose Three.js HD-2D renderer when viewMode is 'hd2d'
  useEffect(() => {
    if (viewMode !== 'hd2d') {
      if (hd2dRef.current) {
        hd2dRef.current.dispose();
        hd2dRef.current = null;
      }
      return;
    }
    const webgl = webglCanvasRef.current;
    const overlay = overlayCanvasRef.current;
    if (!webgl || !overlay) return;

    const renderer = new HD2DRenderer(webgl, overlay);
    hd2dRef.current = renderer;

    const g = gameRef.current;
    const sel = g?.units.find((u) => u.id === selectedIdRef.current && u.alive);
    if (sel) {
      renderer.centerOn(sel.x + 1.5, sel.y - 1.5);
    }

    return () => {
      renderer.dispose();
      if (hd2dRef.current === renderer) hd2dRef.current = null;
    };
  }, [viewMode]);

  // 60FPS Animation & Render Loop (supports both 2.5D HD-2D Three.js & Classic 2D Canvas)
  useEffect(() => {
    let rafId;
    let lastTime = performance.now();

    const loop = (now) => {
      const dt = Math.min(50, now - lastTime) / 1000;
      lastTime = now;

      // Keyboard camera pan
      const ks = keysRef.current;
      const forward = (ks.has('w') || ks.has('arrowup') ? 1 : 0) - (ks.has('s') || ks.has('arrowdown') ? 1 : 0);
      const right = (ks.has('d') || ks.has('arrowright') ? 1 : 0) - (ks.has('a') || ks.has('arrowleft') ? 1 : 0);

      if (viewModeRef.current === 'hd2d' && hd2dRef.current) {
        if (forward !== 0 || right !== 0) {
          hd2dRef.current.panDirectional(forward, right, dt);
        }
      } else {
        const panSpeed = 380 / cameraRef.current.zoom;
        if (forward !== 0) cameraRef.current.y += forward * panSpeed * dt;
        if (right !== 0) cameraRef.current.x -= right * panSpeed * dt;
      }

      // Advance FX timers
      const fx = fxRef.current;
      fx.projectiles = fx.projectiles.filter((p) => {
        p.progress = Math.min(1, (now - p.start) / p.duration);
        return now - p.start < p.duration;
      });
      fx.explosions = fx.explosions.filter((e) => {
        e.progress = Math.min(1, (now - e.start) / e.duration);
        return now - e.start < e.duration;
      });
      fx.popups = fx.popups.filter((p) => {
        p.progress = Math.min(1, (now - p.start) / p.duration);
        return now - p.start < p.duration;
      });

      const g = gameRef.current;
      if (g) {
        const sel = g.units.find((u) => u.id === selectedIdRef.current && u.alive);
        const uiSnapshot = {
          camera: cameraRef.current,
          selectedUnitId: selectedIdRef.current,
          hoveredTile: hoveredTileRef.current,
          actionMode: actionModeRef.current,
          previewPath: previewPathRef.current,
          reservedTu: getReservedTuValue(sel),
          hitPreview: hitPreviewRef.current,
        };

        if (viewModeRef.current === 'hd2d' && hd2dRef.current && webglCanvasRef.current) {
          const rect = webglCanvasRef.current.parentElement.getBoundingClientRect();
          const w = Math.max(320, Math.floor(rect.width));
          const h = Math.max(240, Math.floor(rect.height));
          hd2dRef.current.render(w, h, g, uiSnapshot, fx, now, dt);
        } else if (canvasRef.current) {
          const canvas = canvasRef.current;
          const rect = canvas.parentElement.getBoundingClientRect();
          const w = Math.max(320, Math.floor(rect.width));
          const h = Math.max(240, Math.floor(rect.height));
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          const ctx = canvas.getContext('2d');
          renderBattlescape(ctx, w, h, g, uiSnapshot, fx, now);
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Mouse Events on Canvas (works seamlessly for 3D raycast picking AND 2D isometric!)
  const getCanvasTile = (e) => {
    if (viewModeRef.current === 'hd2d' && hd2dRef.current) {
      return hd2dRef.current.pickTile(e.clientX, e.clientY);
    }
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    return screenToGrid(sx, sy, cameraRef.current, canvas.width, canvas.height);
  };

  const onMouseDown = (e) => {
    if (e.button === 1 || e.button === 2) {
      dragRef.current = {
        active: true,
        moved: false,
        lastX: e.clientX,
        lastY: e.clientY,
        button: e.button,
      };
    }
  };

  const onMouseMove = (e) => {
    if (dragRef.current.active) {
      const dx = e.clientX - dragRef.current.lastX;
      const dy = e.clientY - dragRef.current.lastY;
      if (Math.hypot(dx, dy) > 2) dragRef.current.moved = true;
      if (viewModeRef.current === 'hd2d' && hd2dRef.current) {
        hd2dRef.current.panScreen(dx, dy);
      } else {
        cameraRef.current.x += dx / cameraRef.current.zoom;
        cameraRef.current.y += dy / cameraRef.current.zoom;
      }
      dragRef.current.lastX = e.clientX;
      dragRef.current.lastY = e.clientY;
      return;
    }

    const tile = getCanvasTile(e);
    const prev = hoveredTileRef.current;
    if (!prev || prev.x !== tile?.x || prev.y !== tile?.y) {
      hoveredTileRef.current = tile && inBounds(tile.x, tile.y) ? tile : null;
      updateHoverPreview(hoveredTileRef.current);
    }
  };

  const onMouseUp = (e) => {
    if (dragRef.current.active) {
      const wasRightClick = dragRef.current.button === 2 && !dragRef.current.moved;
      dragRef.current.active = false;

      if (wasRightClick && phase === 'player' && !busyRef.current) {
        if (actionModeRef.current !== 'move') {
          setActionMode('move');
          sfx.playUiClick();
        } else {
          // Rotate soldier toward hovered tile (classic X-COM 1 TU turn!)
          const tile = getCanvasTile(e);
          const g = gameRef.current;
          const sel = g?.units.find((u) => u.id === selectedIdRef.current && u.alive);
          if (sel && tile && inBounds(tile.x, tile.y) && sel.tu >= TU_COSTS.TURN) {
            sel.facing = getDirection(sel.x, sel.y, tile.x, tile.y);
            sel.tu -= TU_COSTS.TURN;
            sfx.playUiClick();
            syncHud();
          }
        }
      }
      return;
    }

    if (e.button === 0) {
      const tile = getCanvasTile(e);
      if (tile && inBounds(tile.x, tile.y)) {
        handleTileClick(tile.x, tile.y);
      }
    }
  };

  const onWheel = (e) => {
    e.preventDefault();
    if (viewModeRef.current === 'hd2d' && hd2dRef.current) {
      hd2dRef.current.zoomBy(e.deltaY < 0 ? 0.9 : 1.11);
    } else {
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      cameraRef.current.zoom = Math.max(0.7, Math.min(1.85, cameraRef.current.zoom * factor));
    }
  };

  const toggleMute = () => {
    const next = !muted;
    sfx.setMuted(next);
    setMuted(next);
  };

  const sel = hud?.selected;
  const selWeapon = sel ? WEAPONS[sel.weaponId] : null;
  const reservedVal = sel ? getReservedTuValue(sel) : 0;

  return (
    <div className="ufo-shell" ref={containerRef}>
      {/* TOP RETRO TACTICAL HEADER */}
      <header className="ufo-topbar">
        <div className="ufo-brand">
          <span className="ufo-badge">X-COM // 1994</span>
          <h1>UFO: SECTOR 94</h1>
          <span className="ufo-loc">QUEDA DE OVNI — FAZENDA NOTURNA</span>
        </div>

        <div className="ufo-top-stats">
          <div className="stat-chip">
            <span className="lbl">TURNO</span>
            <span className="val amber">{hud?.turn ?? 1}</span>
          </div>
          <div className="stat-chip">
            <span className="lbl">ESQUADRÃO</span>
            <span className="val green">{hud?.aliveXcom ?? 4}/4</span>
          </div>
          <div className="stat-chip">
            <span className="lbl">HOSTIS</span>
            <span className="val red">{hud?.aliveAliens ?? 6}</span>
          </div>

          {/* Iconic 1994 X-COM Spotted Alien Red Alert Buttons! */}
          {hud?.visibleAliens?.length > 0 && (
            <div className="spotted-bar">
              <span className="spotted-lbl">AVISTADOS:</span>
              {hud.visibleAliens.map((al, i) => (
                <button
                  key={al.id}
                  className="spotted-btn"
                  title={`Centralizar em ${al.name} (${al.hp}/${al.maxHp} HP)`}
                  onClick={() => {
                    centerCameraOn(al.x, al.y);
                    sfx.playUiClick();
                  }}
                >
                  👽{i + 1}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="ufo-top-actions">
          <button
            className={`mini-btn ${viewMode === 'hd2d' ? 'hd2d-chip' : ''}`}
            onClick={toggleViewMode}
            title="Alternar entre 2.5D HD-2D (Three.js Diorama) e 2D Clássico 1994"
          >
            {viewMode === 'hd2d' ? '✨ 2.5D HD-2D' : '👾 2D 1994'}
          </button>
          <button
            className={`mini-btn ${crtEnabled ? 'active-chip' : ''}`}
            onClick={() => setCrtEnabled((v) => !v)}
            title="Ativar/desativar scanlines de monitor CRT 1994"
          >
            📺 CRT {crtEnabled ? 'ON' : 'OFF'}
          </button>
          <button className="mini-btn" onClick={toggleMute}>
            {muted ? '🔇 MUDO' : '🔊 SOM'}
          </button>
          <button className="mini-btn" onClick={() => setShowHelp((v) => !v)}>
            ❓ AJUDA
          </button>
          <button className="mini-btn" onClick={() => initNewMission(true)}>
            🔄 NOVO MAPA
          </button>
          {onSwitchGame && (
            <button className="mini-btn switch-btn" onClick={onSwitchGame}>
              🚀 ASTRO WORLD
            </button>
          )}
        </div>
      </header>

      {/* MAIN BATTLESCAPE VIEWPORT (2.5D HD-2D Three.js Diorama OR Classic 2D Isometric) */}
      <div className={`ufo-viewport ${crtEnabled ? 'crt-on' : ''} ${viewMode === 'hd2d' ? 'hd2d-on' : ''}`}>
        {viewMode === 'hd2d' ? (
          <>
            <canvas
              ref={webglCanvasRef}
              className={`ufo-canvas ufo-webgl-canvas mode-${actionMode}`}
              onMouseDown={onMouseDown}
              onMouseMove={onMouseMove}
              onMouseUp={onMouseUp}
              onMouseLeave={() => {
                dragRef.current.active = false;
                hoveredTileRef.current = null;
              }}
              onWheel={onWheel}
              onContextMenu={(e) => e.preventDefault()}
            />
            <canvas ref={overlayCanvasRef} className="ufo-overlay-canvas" />
            {/* Signature HD-2D Tilt-Shift Miniature Diorama Blur */}
            <div className="hd2d-tilt-shift-top" />
            <div className="hd2d-tilt-shift-bottom" />
          </>
        ) : (
          <canvas
            ref={canvasRef}
            className={`ufo-canvas mode-${actionMode}`}
            onMouseDown={onMouseDown}
            onMouseMove={onMouseMove}
            onMouseUp={onMouseUp}
            onMouseLeave={() => {
              dragRef.current.active = false;
              hoveredTileRef.current = null;
            }}
            onWheel={onWheel}
            onContextMenu={(e) => e.preventDefault()}
          />
        )}

        {crtEnabled && <div className="crt-scanlines" />}

        {/* Zoom, Orbit Rotate (Q/E) & Center Controls */}
        <div className="cam-controls">
          {viewMode === 'hd2d' && (
            <>
              <button
                title="Girar câmera esquerda (Q)"
                onClick={() => hd2dRef.current?.rotateBy(-Math.PI / 4)}
              >
                ⟲
              </button>
              <button
                title="Girar câmera direita (E)"
                onClick={() => hd2dRef.current?.rotateBy(Math.PI / 4)}
              >
                ⟳
              </button>
            </>
          )}
          <button
            title="Zoom +"
            onClick={() => {
              if (viewMode === 'hd2d') hd2dRef.current?.zoomBy(0.86);
              else cameraRef.current.zoom = Math.min(1.85, cameraRef.current.zoom + 0.15);
            }}
          >
            +
          </button>
          <button
            title="Zoom -"
            onClick={() => {
              if (viewMode === 'hd2d') hd2dRef.current?.zoomBy(1.16);
              else cameraRef.current.zoom = Math.max(0.7, cameraRef.current.zoom - 0.15);
            }}
          >
            −
          </button>
          <button
            title="Centralizar no Soldado (C)"
            onClick={() => sel && centerCameraOn(sel.x, sel.y)}
          >
            ◎
          </button>
        </div>

        {/* Classic 1994 HIDDEN MOVEMENT Screen / Alert Banner */}
        {phase === 'alien' && alienBanner && (
          alienBanner === 'MOVIMENTO OCULTO...' ? (
            <div className="hidden-movement-card">
              <div className="hm-art-frame">
                <img src="/ufo-art/hidden_movement.jpg" alt="Movimento Oculto" />
                <div className="hm-art-caption">
                  <div className="hm-title">TURNO ALIENÍGENA</div>
                  <div className="hm-sub">MOVIMENTO OCULTO...</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="hidden-movement-banner">
              <div className="hm-box">
                <div className="hm-title">TURNO ALIENÍGENA</div>
                <div className="hm-sub">{alienBanner}</div>
              </div>
            </div>
          )
        )}

        {/* Active Aim Mode Indicator */}
        {phase === 'player' && actionMode !== 'move' && (
          <div className="aim-banner">
            MODO ATIVO: <strong>{actionMode.toUpperCase()}</strong> — Clique no alvo ou botão direito / ESC para cancelar
          </div>
        )}

        {/* Quick Controls Overlay */}
        {showHelp && (
          <div className="help-popover">
            <div className="help-head">
              <span>MANUAL TÁTICO — SECTOR 94</span>
              <button onClick={() => setShowHelp(false)}>✕</button>
            </div>
            <ul>
              <li><strong>Clique Esq:</strong> Mover / Selecionar soldado / Abrir porta do OVNI (adjacente) / Atirar no alvo</li>
              <li><strong>Clique Dir:</strong> Cancelar mira ou girar soldado (1 TU) — Arrastar move a câmera</li>
              <li><strong>WASD / Setas:</strong> Mover a câmera | <strong>Q / E:</strong> Girar diorama 3D | <strong>Scroll:</strong> Zoom</li>
              <li><strong>1 / 2 / 3:</strong> Snap / Aimed / Auto | <strong>G:</strong> Granada | <strong>F:</strong> Flare Noturno | <strong>K:</strong> Ajoelhar (+15% mira)</li>
              <li><strong>R:</strong> Recarregar | <strong>H:</strong> Medikit | <strong>TAB:</strong> Próximo soldado | <strong>ENTER:</strong> Fim do turno</li>
              <li><strong>Tiro de Reação:</strong> Deixe TU sobrando no fim do turno (use o botão <em>Reserva TU</em>) para atirar automaticamente nos Sectoids!</li>
            </ul>
          </div>
        )}
      </div>

      {/* CLASSIC 1994 X-COM BOTTOM TACTICAL DASHBOARD */}
      <footer className="ufo-hud">
        {/* LEFT: SQUAD ROSTER + SELECTED SOLDIER STATS */}
        <div className="hud-panel hud-squad">
          <div className="squad-tabs">
            {hud?.xcom?.map((s, idx) => (
              <button
                key={s.id}
                className={`squad-tab ${s.id === selectedId ? 'active' : ''} ${!s.alive ? 'dead' : ''}`}
                onClick={() => s.alive && selectSoldier(s.id, true)}
                disabled={!s.alive}
              >
                <div className="sq-top">
                  <img
                    className="sq-thumb"
                    src={`/ufo-art/${s.id}.jpg`}
                    alt={s.name}
                  />
                  <span className="sq-num">#{idx + 1}</span>
                </div>
                <span className="sq-name">{s.name.split(' ')[1]}</span>
                {s.alive ? (
                  <span className="sq-mini-bars">
                    <i style={{ width: `${(s.hp / s.maxHp) * 100}%`, background: '#ff5252' }} />
                    <i style={{ width: `${(s.tu / s.maxTu) * 100}%`, background: '#52e052' }} />
                  </span>
                ) : (
                  <span className="sq-kia">KIA</span>
                )}
              </button>
            ))}
          </div>

          {sel && (
            <div className="soldier-card">
              <div className="sol-header">
                <div
                  className={`sol-portrait-frame ${sel.hp < sel.maxHp * 0.45 ? 'wounded' : ''}`}
                  style={{ borderColor: sel.visorColor }}
                >
                  <img
                    className="sol-portrait-img"
                    src={`/ufo-art/${sel.id}.jpg`}
                    alt={sel.name}
                  />
                </div>
                <div className="sol-meta">
                  <div className="sol-name">
                    {sel.name} <span className="sol-stance">{sel.kneeling ? '• AJOELHADO' : '• DE PÉ'}</span>
                  </div>
                  <div className="sol-role">
                    {sel.role} • MIRA {sel.accuracy} • REAÇÃO {sel.reactions}
                  </div>
                </div>
              </div>

              <div className="bars-stack">
                <div className="bar-row">
                  <span className="bar-lbl">HP</span>
                  <div className="bar-track">
                    <div
                      className="bar-fill hp"
                      style={{ width: `${Math.round((sel.hp / sel.maxHp) * 100)}%` }}
                    />
                  </div>
                  <span className="bar-val">
                    {sel.hp}/{sel.maxHp}
                  </span>
                </div>

                <div className="bar-row">
                  <span className="bar-lbl">TU</span>
                  <div className="bar-track">
                    <div
                      className="bar-fill tu"
                      style={{ width: `${Math.round((sel.tu / sel.maxTu) * 100)}%` }}
                    />
                    {reservedVal > 0 && (
                      <div
                        className="bar-reserve-marker"
                        style={{ width: `${Math.min(100, Math.round((reservedVal / sel.maxTu) * 100))}%` }}
                        title={`TU Reservado: ${reservedVal}`}
                      />
                    )}
                  </div>
                  <span className="bar-val">
                    {sel.tu}/{sel.maxTu}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* CENTER: WEAPON & CLASSIC X-COM ACTION BUTTONS */}
        <div className="hud-panel hud-actions">
          {sel && selWeapon && (
            <>
              <div className="weapon-strip">
                <div>
                  <span className="wpn-name">{selWeapon.name}</span>
                  <span className="wpn-ammo">
                    MUNIÇÃO: <strong>{selWeapon.infiniteAmmo ? '∞ LASER' : `${sel.ammo}/${selWeapon.maxAmmo}`}</strong>
                  </span>
                </div>
                {!selWeapon.infiniteAmmo && (
                  <button
                    className="retro-btn sm"
                    disabled={phase !== 'player' || sel.ammo >= selWeapon.maxAmmo || sel.tu < TU_COSTS.RELOAD}
                    onClick={handleReload}
                  >
                    RECARREGAR ({TU_COSTS.RELOAD} TU)
                  </button>
                )}
              </div>

              <div className="action-grid">
                <button
                  className={`retro-btn fire ${actionMode === 'snap' ? 'selected' : ''}`}
                  disabled={phase !== 'player' || sel.tu < getShotTuCost(sel, 'snap') || (!selWeapon.infiniteAmmo && sel.ammo <= 0)}
                  onClick={() => setActionMode(actionMode === 'snap' ? 'move' : 'snap')}
                >
                  <span>[1] SNAP</span>
                  <small>{getShotTuCost(sel, 'snap')} TU</small>
                </button>

                <button
                  className={`retro-btn fire ${actionMode === 'aimed' ? 'selected' : ''}`}
                  disabled={phase !== 'player' || sel.tu < getShotTuCost(sel, 'aimed') || (!selWeapon.infiniteAmmo && sel.ammo <= 0)}
                  onClick={() => setActionMode(actionMode === 'aimed' ? 'move' : 'aimed')}
                >
                  <span>[2] AIMED</span>
                  <small>{getShotTuCost(sel, 'aimed')} TU</small>
                </button>

                {selWeapon.modes.auto ? (
                  <button
                    className={`retro-btn fire ${actionMode === 'auto' ? 'selected' : ''}`}
                    disabled={phase !== 'player' || sel.tu < getShotTuCost(sel, 'auto') || (!selWeapon.infiniteAmmo && sel.ammo <= 0)}
                    onClick={() => setActionMode(actionMode === 'auto' ? 'move' : 'auto')}
                  >
                    <span>[3] AUTO x3</span>
                    <small>{getShotTuCost(sel, 'auto')} TU</small>
                  </button>
                ) : (
                  <button className="retro-btn" disabled>
                    <span>AUTO N/D</span>
                    <small>PESADA</small>
                  </button>
                )}

                <button
                  className={`retro-btn explosive ${actionMode === 'grenade' ? 'selected' : ''}`}
                  disabled={phase !== 'player' || sel.grenades <= 0 || sel.tu < GRENADE_SPEC.tuCost}
                  onClick={() => setActionMode(actionMode === 'grenade' ? 'move' : 'grenade')}
                >
                  <span>[G] GRANADA ({sel.grenades})</span>
                  <small>{GRENADE_SPEC.tuCost} TU</small>
                </button>

                <button
                  className={`retro-btn ${sel.kneeling ? 'toggled' : ''}`}
                  disabled={phase !== 'player' || sel.tu < TU_COSTS.KNEEL}
                  onClick={handleToggleKneel}
                >
                  <span>[K] {sel.kneeling ? 'LEVANTAR' : 'AJOELHAR'}</span>
                  <small>{TU_COSTS.KNEEL} TU</small>
                </button>

                {sel.medikits > 0 ? (
                  <button
                    className={`retro-btn heal ${actionMode === 'medikit' ? 'selected' : ''}`}
                    disabled={phase !== 'player' || sel.tu < TU_COSTS.MEDIKIT}
                    onClick={() => setActionMode(actionMode === 'medikit' ? 'move' : 'medikit')}
                  >
                    <span>[H] MEDIKIT ({sel.medikits})</span>
                    <small>{TU_COSTS.MEDIKIT} TU</small>
                  </button>
                ) : (
                  <button
                    className={`retro-btn reserve ${sel.reservedTuMode !== 'none' ? 'toggled' : ''}`}
                    disabled={phase !== 'player'}
                    onClick={handleCycleReserve}
                    title="Impede que você gaste TU de movimento reservado para Tiro de Reação"
                  >
                    <span>RESERVA: {sel.reservedTuMode.toUpperCase()}</span>
                    <small>{reservedVal > 0 ? `${reservedVal} TU` : 'LIVRE'}</small>
                  </button>
                )}
              </div>

              <div className="extra-reserve-row" style={{ gap: '6px' }}>
                <button
                  className={`retro-btn sm explosive ${actionMode === 'flare' ? 'selected' : ''}`}
                  disabled={phase !== 'player' || (sel.flares || 0) <= 0 || sel.tu < FLARE_SPEC.tuCost}
                  onClick={() => setActionMode(actionMode === 'flare' ? 'move' : 'flare')}
                  title="Lançar sinalizador luminoso para clarear a fazenda à noite"
                >
                  🔥 [F] FLARE ({sel.flares || 0}) • {FLARE_SPEC.tuCost} TU
                </button>
                {sel.medikits > 0 && (
                  <button
                    className={`retro-btn sm reserve ${sel.reservedTuMode !== 'none' ? 'toggled' : ''}`}
                    disabled={phase !== 'player'}
                    onClick={handleCycleReserve}
                  >
                    RESERVA TU: {sel.reservedTuMode.toUpperCase()} ({reservedVal} TU)
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* RIGHT: TURN CONTROL + COMBAT LOG */}
        <div className="hud-panel hud-right">
          <div className="turn-buttons">
            <button className="retro-btn" disabled={phase !== 'player'} onClick={handleNextSoldier}>
              PRÓX. SOLDADO [TAB]
            </button>
            <button
              className="retro-btn end-turn"
              disabled={phase !== 'player'}
              onClick={handleEndTurn}
            >
              ENCERRAR TURNO [ENTER]
            </button>
          </div>

          <div className="combat-log">
            {logs.map((entry) => (
              <div key={entry.id} className={`log-line ${entry.type}`}>
                &gt; {entry.text}
              </div>
            ))}
          </div>
        </div>
      </footer>

      {/* MISSION BRIEFING MODAL (1994 X-COM STYLE) */}
      {phase === 'briefing' && (
        <div className="ufo-modal-backdrop">
          <div className="ufo-modal">
            <div className="briefing-hero">
              <img src="/ufo-art/briefing_crash.jpg" alt="Queda de OVNI na Fazenda" />
              <div className="briefing-hero-tag">INTERCEPTAÇÃO CONFIRMADA // SETOR 94</div>
            </div>
            <h2>OPERAÇÃO: FAZENDA NOTURNA</h2>
            <p>
              Nosso radar abateu um <strong>OVNI Batedor</strong> sobre uma zona rural à noite.
              O transporte <em>Skyranger-1</em> pousou no quadrante Sudoeste com 4 agentes X-COM.
            </p>
            <div className="briefing-grid">
              <div>
                <strong>🎯 OBJETIVO</strong>
                <span>Avançar pela fazenda, invadir o OVNI caído e neutralizar os 6 Sectoids.</span>
              </div>
              <div>
                <strong>⚡ REGRAS CLÁSSICAS 1994</strong>
                <span>
                  Tudo custa <em>Time Units (TU)</em>. Guarde TU no fim do turno para disparar{' '}
                  <strong>Tiros de Reação</strong> no turno inimigo!
                </span>
              </div>
              <div>
                <strong>💥 CENÁRIO DESTRUTÍVEL</strong>
                <span>
                  Granadas e o Canhão Pesado destroem muros, cercas, árvores e até o casco do OVNI.
                  Cuidado com o Reator verde lá dentro!
                </span>
              </div>
            </div>
            <button
              className="retro-btn launch-btn"
              onClick={() => {
                sfx.playTurnChime();
                setPhase('player');
              }}
            >
              ▶ INICIAR MISSÃO TÁTICA
            </button>
          </div>
        </div>
      )}

      {/* VICTORY / DEFEAT DEBRIEFING MODAL */}
      {(phase === 'victory' || phase === 'defeat') && hud && (
        <div className="ufo-modal-backdrop">
          <div className={`ufo-modal ${phase}`}>
            <div className="modal-tag">RELATÓRIO DA MISSÃO — X-COM HQ</div>
            <h2>{phase === 'victory' ? '🏆 MISSÃO CUMPRIDA!' : '💀 ESQUADRÃO PERDIDO'}</h2>
            <p>
              {phase === 'victory'
                ? 'O OVNI foi assegurado e toda tecnologia alienígena está pronta para pesquisa na base!'
                : 'A força alienígena dominou o local da queda. O Conselho exige nova incursão.'}
            </p>
            <div className="debrief-stats">
              <div>
                <span>Turnos Jogados</span>
                <strong>{hud.turn}</strong>
              </div>
              <div>
                <span>Alienígenas Eliminados</span>
                <strong>
                  {hud.stats.aliensKilled} / {hud.stats.totalAliens}
                </strong>
              </div>
              <div>
                <span>Soldados Sobreviventes</span>
                <strong>{hud.aliveXcom} / 4</strong>
              </div>
              <div>
                <span>Precisão X-COM</span>
                <strong>
                  {hud.stats.shotsFired > 0
                    ? `${Math.round((hud.stats.shotsHit / hud.stats.shotsFired) * 100)}%`
                    : '0%'}
                </strong>
              </div>
              <div>
                <span>Tiros de Reação</span>
                <strong>{hud.stats.reactionShots}</strong>
              </div>
              <div>
                <span>Estruturas Destruídas</span>
                <strong>{hud.stats.objectsDestroyed}</strong>
              </div>
            </div>
            <button className="retro-btn launch-btn" onClick={() => initNewMission(true)}>
              🔄 JOGAR NOVA MISSÃO
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
