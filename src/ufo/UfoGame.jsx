import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  MAP_SIZE,
  OBJECT,
  WEAPONS,
  TU_COSTS,
  GRENADE_SPEC,
  FLARE_SPEC,
  SMOKE_SPEC,
  STUN_SPEC,
  LOOT_TU_COST,
  getShotTuCost,
} from './engine/constants';
import { generateCrashSiteMission } from './engine/mapGenerator';
import {
  recomputeVisibility,
  computeHitChance,
  canThrowTo,
  getDirection,
  inBounds,
} from './engine/visibility';
import { findPath } from './engine/pathfinding';
import {
  resolveSingleShot,
  resolveExplosion,
  resolveSmokeGrenade,
  applyStunAttack,
  collectTileLoot,
  findReactionShooter,
  processEnvironmentTick,
} from './engine/combat';
import {
  applySquadMoraleEvent,
  applyAlienMoraleEvent,
  evaluateTurnStartPanic,
  evaluateAlienPanic,
  planCivilianMove,
  resolvePsiAttack,
  isOnDropshipRamp,
  isAtMapEscapeEdge,
  adjustMorale,
} from './engine/morale';
import { createRealtimeState, stepRealtimeTick } from './engine/realtimeEngine';
import { planAlienAction } from './engine/ai';
import {
  renderBattlescape,
  gridToIso,
  screenToGrid,
} from './renderer/isoRenderer';
import { HD2DRenderer } from './renderer/hd2dRenderer';
import { sfx } from './audio/sfx';
import { music } from './audio/music';
import TopBar from './components/TopBar';
import TacticalHud from './components/TacticalHud';
import MissionModals from './components/MissionModals';
import RadarMinimap from './components/RadarMinimap';
import './UfoGame.css';

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

const BIOME_CYCLE = ['farm_night', 'blackout_town', 'dam_industrial', 'base_s94', 'bunker_1962'];
const BIOME_LABELS = {
  farm_night: 'QUEDA DE OVNI — FAZENDA NOTURNA',
  blackout_town: 'OPERAÇÃO NOTURNA — VILA EM BLACKOUT',
  dam_industrial: 'ASSALTO TÁTICO — REPRESA NORTE',
  base_s94: '🚨 DEFESA DA BASE S-94 — INVASÃO NO HANGAR',
  bunker_1962: 'ASSALTO À BASE ALIENÍGENA — BUNKER 1962',
};

function getReservedTuValue(unit) {
  if (!unit || unit.reservedTuMode === 'none') return 0;
  return getShotTuCost(unit, unit.reservedTuMode);
}

function beginTeamTurn(gameState, team) {
  gameState.activeTeam = team;
  for (const u of gameState.units) {
    if (u.team === team && u.alive) {
      u.tu = u.maxTu;
      if (team === 'alien') u.psiUsedThisTurn = false;
    }
  }
}

function advanceRoundToXcom(gameState) {
  gameState.turn += 1;
  beginTeamTurn(gameState, 'xcom');
  return processEnvironmentTick(gameState.grid, gameState.units, gameState.stats);
}

function finalizeTerrorRescue(gameState) {
  for (const u of gameState.units) {
    if (u.team === 'civilian' && u.alive && !u.rescued) {
      u.rescued = true;
      gameState.stats.civiliansSaved = (gameState.stats.civiliansSaved || 0) + 1;
    }
  }
}

export default function UfoGame({
  onSwitchGame,
  combatMode = 'turns', // 'turns' | 'realtime'
  campaignMission = null,
  campaignSquad = null,
  onMissionComplete = null,
  onReturnToHQ = null,
  sharedMusicEnabled = null,
  onSharedToggleMusic = null,
  sharedMuted = null,
  onSharedToggleMute = null,
}) {
  const canvasRef = useRef(null);
  const webglCanvasRef = useRef(null);
  const overlayCanvasRef = useRef(null);
  const hd2dRef = useRef(null);
  const containerRef = useRef(null);

  const isRealtime = combatMode === 'realtime';
  const isRealtimeRef = useRef(isRealtime);
  useEffect(() => {
    isRealtimeRef.current = isRealtime;
  }, [isRealtime]);
  const rtRef = useRef(null);
  const rtFireTargetRef = useRef(null);
  const [rtStance, setRtStance] = useState('engage'); // 'regroup' | 'engage'
  const phaseRef = useRef('briefing');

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
  const touchRef = useRef({ mode: 'none', moved: false, startX: 0, startY: 0, lastX: 0, lastY: 0, pinchDist: 0 });
  const lastTouchTimeRef = useRef(0);
  const keysRef = useRef(new Set());
  const fxRef = useRef({
    movingUnit: null,
    projectiles: [],
    explosions: [],
    popups: [],
    recoils: new Map(),
    hitFlashes: new Map(),
    deathAnims: new Map(),
    shake2d: 0,
  });

  // React HUD snapshot state
  const [hud, setHud] = useState(null);
  const [actionMode, setActionModeState] = useState('move');
  const [selectedId, setSelectedIdState] = useState('sol_1');
  const [phase, setPhase] = useState('briefing'); // 'briefing' | 'player' | 'alien' | 'victory' | 'defeat'
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  const rtCallbacksRef = useRef({});
  const [alienBanner, setAlienBanner] = useState('');
  const [reactionAlert, setReactionAlert] = useState(null); // { shooterName, team }
  const [logs, setLogs] = useState([]);
  const [localMuted, setLocalMuted] = useState(false);
  const [localMusicEnabled, setLocalMusicEnabled] = useState(true);
  const muted = sharedMuted !== null ? sharedMuted : localMuted;
  const musicEnabled = sharedMusicEnabled !== null ? sharedMusicEnabled : localMusicEnabled;
  const [radarVisible, setRadarVisible] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth > 820 : true)
  );
  const [touchConfirm, setTouchConfirm] = useState(null); // { x, y, label } for iPhone 2-tap confirm bar
  const [viewMode, setViewModeState] = useState('hd2d'); // 'hd2d' | '2d'
  const [hideRoof, setHideRoof] = useState(false);
  const hideRoofRef = useRef(false);
  const [dropshipPanic, setDropshipPanic] = useState(null); // { unitId, unitName, turnsLeft }
  const [crtEnabled, setCrtEnabled] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showQuickTips, setShowQuickTips] = useState(() => {
    try {
      return typeof window !== 'undefined' && !window.localStorage.getItem('ufo_s94_tips_seen');
    } catch {
      return false;
    }
  });
  const [skirmishBiomeIdx, setSkirmishBiomeIdx] = useState(0);
  const skirmishBiomeIdxRef = useRef(0);

  // Stop night farm ambience cleanly on unmount (stop music too if standalone)
  useEffect(
    () => () => {
      sfx.stopAmbience();
      if (sharedMusicEnabled === null) {
        music.stop();
      }
    },
    [sharedMusicEnabled]
  );

  const toggleViewMode = useCallback(() => {
    setViewModeState((prev) => {
      const next = prev === 'hd2d' ? '2d' : 'hd2d';
      viewModeRef.current = next;
      return next;
    });
    sfx.playUiClick();
  }, []);

  const toggleRoof = useCallback(() => {
    setHideRoof((prev) => {
      const next = !prev;
      hideRoofRef.current = next;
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

    let nearbyLoot = null;
    if (sel) {
      lootLoop: for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const lx = sel.x + dx;
          const ly = sel.y + dy;
          if (g.grid[ly]?.[lx]?.loot?.length > 0) {
            nearbyLoot = { x: lx, y: ly, count: g.grid[ly][lx].loot.length };
            break lootLoop;
          }
        }
      }
    }

    setHud({
      turn: g.turn,
      activeTeam: g.activeTeam,
      hasDropship: g.hasDropship !== false,
      nearbyLoot,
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
    setTouchConfirm(null);
  }, []);

  const selectSoldier = useCallback(
    (id, center = false) => {
      const g = gameRef.current;
      if (!g) return;
      const u = g.units.find((x) => x.id === id && x.team === 'xcom' && x.alive);
      if (!u) return;
      selectedIdRef.current = u.id;
      setSelectedIdState(u.id);
      if (rtRef.current) rtRef.current.leaderId = u.id;
      setActionMode('move');
      if (center) centerCameraOn(u.x, u.y);
      sfx.playUiClick();
      syncHud();
    },
    [centerCameraOn, setActionMode, syncHud]
  );

  const initNewMission = useCallback(
    (skipBriefing = false, cycleBiome = false) => {
      if (cycleBiome && !campaignMission) {
        skirmishBiomeIdxRef.current = (skirmishBiomeIdxRef.current + 1) % BIOME_CYCLE.length;
        setSkirmishBiomeIdx(skirmishBiomeIdxRef.current);
      }
      const biome = campaignMission?.biome || BIOME_CYCLE[skirmishBiomeIdxRef.current];
      const seed = campaignMission?.seed || Date.now();
      const mission = generateCrashSiteMission(seed, {
        customSquad: campaignSquad,
        missionKind: campaignMission?.kind || (biome === 'bunker_1962' ? 'final_bunker' : 'crash_site'),
        biome,
        ufoTypeId: campaignMission?.ufoTypeId || null,
        alienCount: campaignMission?.alienCount || 6,
        accuracyBonus: campaignMission?.accuracyBonus || 0,
        chryssalidBonus: campaignMission?.chryssalidBonus || 0,
        fromInterception: campaignMission?.kind === 'crash_site',
        breakoutSpecies: campaignMission?.breakoutSpecies || null,
      });
      recomputeVisibility(mission.grid, mission.units);
      gameRef.current = mission;
      fxRef.current = {
        movingUnit: null,
        movingUnits: new Map(),
        projectiles: [],
        explosions: [],
        popups: [],
        recoils: new Map(),
        hitFlashes: new Map(),
        deathAnims: new Map(),
        shake2d: 0,
      };
      busyRef.current = false;

      const first = mission.units.find((u) => u.team === 'xcom' && u.alive);
      selectedIdRef.current = first ? first.id : 'sol_1';
      setSelectedIdState(selectedIdRef.current);
      rtRef.current = isRealtimeRef.current && first ? createRealtimeState(mission, first.id) : null;
      rtFireTargetRef.current = null;
      setRtStance('engage');
      setActionMode('move');
      setAlienBanner('');
      setDropshipPanic(null);
      setLogs([
        {
          id: 'init_1',
          text: campaignMission
            ? `FALCÃO-1 POUSOU — ${campaignMission.label.toUpperCase()}. Elimine todos os hostis.`
            : 'FALCÃO-1 POUSOU. Queda de OVNI confirmada a Nordeste. Elimine todas as ameaças.',
          type: 'system',
        },
        {
          id: 'init_2',
          text: isRealtimeRef.current
            ? '⚡ TEMPO REAL: WASD/Setas movem o Líder · Clique p/ atirar ou mover · Q Reunir · E Fogo Livre · Tab/1-4 Trocar.'
            : 'Dica: Deixe TU sobrando para Tiro de Reação (Overwatch) no turno alienígena!',
          type: 'info',
        },
      ]);

      if (first) centerCameraOn(first.x + 2, first.y - 2);
      setPhase(skipBriefing ? 'player' : 'briefing');
      syncHud();
    },
    [campaignMission, campaignSquad, centerCameraOn, setActionMode, syncHud]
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
      // Any surviving civilians in a Terror Mission are automatically rescued!
      finalizeTerrorRescue(g);
      setPhase('victory');
      setAlienBanner('');
      setDropshipPanic(null);
      sfx.playVictory();
      pushLog('MISSÃO CUMPRIDA! Todos os alienígenas neutralizados.', 'victory');
      syncHud();
      return true;
    }
    if (aliveXcom === 0) {
      setPhase('defeat');
      setAlienBanner('');
      setDropshipPanic(null);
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
        sfx.playExplosion(cur.radius > 2.6);
        hd2dRef.current?.spawnExplosion(cur.x, cur.y, cur.radius);
        fxRef.current.shake2d = Math.max(fxRef.current.shake2d || 0, 0.48);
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
            fxRef.current.deathAnims.set(au.unit.id, { start: performance.now() });
            if (au.unit.team === 'alien') {
              sfx.playAlienDeath();
              applySquadMoraleEvent(g.units, 'alien_killed', au.unit);
              const am = applyAlienMoraleEvent(g.units, 'alien_killed', au.unit);
              if (am.leaderKilled) {
                pushLog('🟣 Elo telepático quebrado! A moral dos alienígenas despencou!', 'hit');
              }
            } else {
              sfx.playSoldierHurt();
              applySquadMoraleEvent(g.units, 'ally_killed', au.unit);
            }
            pushLog(`${cur.label} eliminou ${au.unit.name}!`, au.unit.team === 'alien' ? 'hit' : 'danger');
          } else {
            if (au.unit.team === 'xcom' && au.damage >= 18) {
              applySquadMoraleEvent(g.units, 'heavy_wound', au.unit);
            } else if (au.unit.team === 'alien') {
              applyAlienMoraleEvent(g.units, 'alien_wounded', au.unit);
            }
            pushLog(`${cur.label} atingiu ${au.unit.name} (-${au.damage} HP).`, 'hit');
          }
        }

        if (res.destroyedObjects.length > 0) {
          sfx.playDestroyStructure(res.destroyedObjects[0].label);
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
        setReactionAlert({ shooterName: shooter.name, team: shooter.team });
        addPopup(shooter.x, shooter.y, 'TIRO DE REAÇÃO!', '#ffd43b');
        pushLog(`⚡ TIRO DE REAÇÃO de ${shooter.name}!`, 'reaction');
        if (viewModeRef.current === 'hd2d' && hd2dRef.current) {
          hd2dRef.current.smoothCenterOn(shooter.x, shooter.y);
        } else {
          const iso = gridToIso(shooter.x, shooter.y);
          cameraRef.current.targetX = -iso.x;
          cameraRef.current.targetY = -iso.y;
        }
        await sleep(320);
      }

      const numShots = weapon.infiniteAmmo ? mode.shots : Math.min(mode.shots, shooter.ammo);

      for (let s = 0; s < numShots; s++) {
        if (!shooter.alive) break;
        if (!weapon.infiniteAmmo) shooter.ammo = Math.max(0, shooter.ammo - 1);

        const shotRes = resolveSingleShot(g.grid, g.units, shooter, targetX, targetY, modeKey, g.stats);
        playWeaponSound(weapon.sound);
        fxRef.current.recoils.set(shooter.id, performance.now());
        hd2dRef.current?.triggerMuzzleFlash(
          shooter.x,
          shooter.y,
          weapon.projectileColor || '#ffd466',
          weapon.projectileType === 'plasma' ? 12 : weapon.projectileType === 'laser' ? 10 : 9
        );
        const shotShake = weapon.projectileType === 'plasma' || weapon.id === 'heavy_cannon' ? 0.14 : 0.05;
        hd2dRef.current?.triggerShake(shotShake);
        fxRef.current.shake2d = Math.max(fxRef.current.shake2d || 0, shotShake);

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
            fxRef.current.deathAnims.set(hu.id, { start: performance.now() });
            hd2dRef.current?.triggerShake(0.22);
            fxRef.current.shake2d = Math.max(fxRef.current.shake2d || 0, 0.22);
            if (hu.team === 'alien') {
              sfx.playAlienDeath();
              applySquadMoraleEvent(g.units, 'alien_killed', hu);
              const am = applyAlienMoraleEvent(g.units, 'alien_killed', hu);
              if (am.leaderKilled) {
                pushLog('🟣 Elo telepático quebrado! A moral dos alienígenas despencou!', 'hit');
              }
              if (shooter.team === 'xcom') {
                const quips = ['"Alvo neutralizado!"', '"Hostil no chão!"', '"Menos um!"', '"Contato eliminado!"'];
                const q = quips[(shooter.kills || 0) % quips.length];
                pushLog(`📻 ${shooter.name}: ${q}`, 'info');
              }
            } else {
              sfx.playSoldierHurt();
              applySquadMoraleEvent(g.units, 'ally_killed', hu);
              pushLog(`⚠ Moral do esquadrão abalada pela perda de ${hu.name}!`, 'danger');
            }
            addPopup(hu.x, hu.y, `-${shotRes.damage} ELIMINADO!`, hu.team === 'alien' ? '#69db7c' : '#ff4d4f');
            pushLog(
              `${shooter.name} eliminou ${hu.name} (${shotRes.damage} dano)${shotRes.strayHit ? ' [bala perdida!]' : ''}!`,
              hu.team === 'alien' ? 'hit' : 'danger'
            );
          } else {
            if (hu.team === 'xcom') {
              sfx.playSoldierHurt();
              if (shotRes.damage >= 18) applySquadMoraleEvent(g.units, 'heavy_wound', hu);
            } else {
              sfx.playHit();
              applyAlienMoraleEvent(g.units, 'alien_wounded', hu);
            }
            addPopup(hu.x, hu.y, `-${shotRes.damage}`, hu.team === 'alien' ? '#ffe066' : '#ff6b6b');
            pushLog(`${shooter.name} acertou ${hu.name} (-${shotRes.damage} HP).`, hu.team === 'alien' ? 'hit' : 'danger');
          }
        } else if (shotRes.hitType === 'object') {
          sfx.playHit();
          hd2dRef.current?.spawnImpact(shotRes.to.x, shotRes.to.y, weapon.projectileType === 'plasma' ? 'plasma' : weapon.projectileType === 'laser' ? 'laser' : 'wall');
          if (shotRes.destroyedObject) {
            sfx.playDestroyStructure(shotRes.destroyedObject);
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
        if (checkMissionEnd()) {
          if (isReaction) setReactionAlert(null);
          return;
        }
        if (s < numShots - 1) await sleep(95);
      }
      if (isReaction) {
        setTimeout(() => setReactionAlert(null), 420);
      }
    },
    [addPopup, checkMissionEnd, pushLog, syncHud, triggerExplosion]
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

        // Auto-open closed UFO doors seamlessly when walking through them!
        const nextTile = g.grid[step.y][step.x];
        if (nextTile.object === OBJECT.UFO_DOOR_CLOSED) {
          nextTile.object = OBJECT.UFO_DOOR_OPEN;
          if (isPlayerUnit || g.grid[startY][startX].visible || nextTile.visible) {
            sfx.playDoor();
            if (isPlayerUnit) {
              addPopup(step.x, step.y, 'PORTA ABERTA', '#5cff9d');
              pushLog(`${unit.name} abriu a escotilha do OVNI.`, 'info');
            }
          }
          recomputeVisibility(g.grid, g.units);
        }

        // Smooth step interpolation (115ms per tile)
        const stepDuration = 115;
        const t0 = performance.now();
        const isVisibleStep = isPlayerUnit || g.grid[startY][startX].visible || g.grid[step.y][step.x].visible;

        if (isVisibleStep) {
          sfx.playStep(g.grid[step.y][step.x].terrain);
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
            sfx.playAlienSpotted();
            addPopup(newlySpotted.x, newlySpotted.y, 'ALIEN AVISTADO!', '#ff4d4f');
            pushLog(`👁️ ${unit.name} avistou ${newlySpotted.name}! Movimento interrompido.`, 'reaction');
            if (newlySpotted.species === 'chryssalid' && !g.chryssalidSpotted) {
              g.chryssalidSpotted = true;
              applySquadMoraleEvent(g.units, 'chryssalid_spotted');
              addPopup(unit.x, unit.y, '🩸 TERROR! -MORAL', '#ff4d6d');
              pushLog('🩸 TERROR! Predador Carmesim avistado — a moral do esquadrão caiu!', 'danger');
            }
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

  // Evacuate mission via Falcão-1 (manual abort OR panicked soldier taking off with the dropship!)
  const executeDropshipEvacuation = useCallback(
    (isPanicFlight = false, pilotName = '') => {
      const g = gameRef.current;
      if (!g || !g.hasDropship) return;
      const xcomAlive = g.units.filter((u) => u.team === 'xcom' && u.alive);
      let rescued = 0;
      let mia = 0;
      for (const u of xcomAlive) {
        if (isOnDropshipRamp(g.grid, u.x, u.y)) {
          rescued++;
        } else {
          u.alive = false;
          u.mia = true;
          mia++;
          g.stats.soldiersLost++;
        }
      }
      g.dropshipPanic = null;
      setDropshipPanic(null);
      setAlienBanner('');
      setDropshipPanic(null);
      setPhase('defeat');
      sfx.playDefeat();
      if (isPanicFlight) {
        pushLog(
          `🚁 FUGA EM PÂNICO! ${pilotName} decolou com o Falcão-1! (${rescued} evacuado(s), ${mia} deixado(s) para trás como MIA!)`,
          'danger'
        );
      } else {
        pushLog(
          `🚁 EVACUAÇÃO DO FALCÃO-1! ${rescued} soldado(s) extraído(s) com vida${mia > 0 ? `, ${mia} MIA` : ''}.`,
          'system'
        );
      }
      syncHud();
    },
    [pushLog, syncHud]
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

      // Alien Morale & Panic check (classic 1994 telepathic breakdown & fleeing!)
      const alienPanic = evaluateAlienPanic(g.grid, g.units, alien, g.biome);
      if (alienPanic) {
        const isVis = g.grid[alien.y]?.[alien.x]?.visible;
        if (alienPanic.type === 'freeze') {
          if (isVis) addPopup(alien.x, alien.y, '😱 ALIEN EM PÂNICO!', '#a9e34b');
          pushLog(`😱 ${alien.name} entrou em pânico e congelou!`, 'hit');
          await sleep(240);
          continue;
        } else if (alienPanic.type === 'berserk' && alienPanic.target?.alive) {
          setAlienBanner(`💢 ${alien.name.toUpperCase()} EM BERSERK!`);
          if (isVis) addPopup(alien.x, alien.y, '💢 BERSERK!', '#ff922b');
          pushLog(`💢 ${alien.name} entrou em BERSERK e disparou sem controle!`, 'danger');
          await executeWeaponFire(alien, alienPanic.target.x, alienPanic.target.y, 'snap', false);
          if (checkMissionEnd()) {
            busyRef.current = false;
            return;
          }
          continue;
        } else if (alienPanic.type === 'flee') {
          if (isVis) {
            setAlienBanner(`🏃 ${alien.name.toUpperCase()} FUGINDO EM PÂNICO!`);
            addPopup(alien.x, alien.y, '🏃 FUGINDO!', '#ffd43b');
          }
          pushLog(`🏃 ${alien.name} entrou em pânico e está fugindo!`, 'hit');
          if (alienPanic.path?.length) {
            await moveUnitAlongPath(alien, alienPanic.path, false);
          }
          if (alien.alive && isAtMapEscapeEdge(alien.x, alien.y, g.biome)) {
            alien.alive = false;
            alien.fled = true;
            g.stats.aliensFled = (g.stats.aliensFled || 0) + 1;
            addPopup(alien.x, alien.y, '🏃 ESCAPOU DO MAPA!', '#ffd43b');
            pushLog(`🏃 ${alien.name} escapou em pânico do campo de batalha!`, 'hit');
            recomputeVisibility(g.grid, g.units);
            syncHud();
            if (checkMissionEnd()) {
              busyRef.current = false;
              return;
            }
          }
          await sleep(160);
          continue;
        }
      }

      // Up to 2 actions per alien (e.g., shoot + reposition or move + shoot)
      for (let actIdx = 0; actIdx < 2; actIdx++) {
        if (!alien.alive) break;
        const plan = planAlienAction(g.grid, g.units, alien);
        if (!plan) break;

        if (plan.type === 'psi_panic') {
          const target = g.units.find((u) => u.id === plan.targetId && u.alive);
          if (target) {
            alien.psiUsedThisTurn = true;
            alien.tu = Math.max(0, alien.tu - 18);
            setAlienBanner('🟣 ATAQUE PSIÔNICO DETECTADO!');
            centerCameraOn(target.x, target.y);
            sfx.playPsionic();
            fxRef.current.projectiles.push({
              from: { x: alien.x, y: alien.y },
              to: { x: target.x, y: target.y },
              type: 'plasma',
              color: '#c084fc',
              start: performance.now(),
              duration: 420,
              progress: 0,
            });
            await sleep(430);
            const psi = resolvePsiAttack(alien, target);
            if (psi.hit) {
              hd2dRef.current?.triggerShake(0.24);
              fxRef.current.shake2d = Math.max(fxRef.current.shake2d || 0, 0.24);
              addPopup(target.x, target.y, `🟣 PSI! -${psi.moraleLoss} MORAL`, '#d0bfff');
              pushLog(
                `🟣 ${alien.name} lançou Ataque Psiônico contra ${target.name} (-${psi.moraleLoss} Moral${psi.shaken ? ' · ABALADO!' : ''})!`,
                'danger'
              );
            } else {
              addPopup(target.x, target.y, '🛡 MENTE RESISTIU!', '#69db7c');
              pushLog(`🛡 ${target.name} resistiu ao ataque psiônico de ${alien.name}!`, 'info');
            }
            syncHud();
            await sleep(260);
          }
        } else if (plan.type === 'move') {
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

    // Civilian turn in Village Terror Missions: civilians flee toward Falcão-1!
    const civilians = g.units.filter((u) => u.team === 'civilian' && u.alive);
    for (const civ of civilians) {
      civ.tu = civ.maxTu;
      const steps = planCivilianMove(g.grid, g.units, civ, g.lz);
      if (steps?.length) {
        await moveUnitAlongPath(civ, steps, false);
      }
      if (civ.alive && g.hasDropship && isOnDropshipRamp(g.grid, civ.x, civ.y)) {
        civ.alive = false;
        civ.rescued = true;
        g.stats.civiliansSaved = (g.stats.civiliansSaved || 0) + 1;
        sfx.playHeal();
        addPopup(civ.x, civ.y, '🛟 CIVIL RESGATADO!', '#69db7c');
        pushLog(`🛟 ${civ.name} embarcou em segurança no Falcão-1!`, 'victory');
        syncHud();
      }
    }

    recomputeVisibility(g.grid, g.units);

    // Check if a panicked soldier already ignited Falcão-1 last turn -> FORCED TAKEOFF!
    if (g.hasDropship && g.dropshipPanic) {
      const pilot = g.units.find((u) => u.id === g.dropshipPanic.unitId && u.alive);
      if (pilot && isOnDropshipRamp(g.grid, pilot.x, pilot.y)) {
        g.dropshipPanic.turnsLeft -= 1;
        if (g.dropshipPanic.turnsLeft <= 0) {
          busyRef.current = false;
          executeDropshipEvacuation(true, pilot.name);
          return;
        }
        setDropshipPanic({ ...g.dropshipPanic });
      } else {
        g.dropshipPanic = null;
        setDropshipPanic(null);
      }
    }

    // Classic 1994 Turn-Start Morale & Panic Checks!
    const panicEvents = evaluateTurnStartPanic(g.grid, g.units, g.hasDropship, g.lz);
    for (const ev of panicEvents) {
      if (!ev.unit.alive) continue;
      centerCameraOn(ev.unit.x, ev.unit.y);
      if (ev.type === 'freeze') {
        addPopup(ev.unit.x, ev.unit.y, '😱 PÂNICO: CONGELADO!', '#ff8787');
        pushLog(`😱 ${ev.unit.name} entrou em pânico e congelou (TU reduzido)!`, 'danger');
        await sleep(320);
      } else if (ev.type === 'berserk' && ev.target?.alive) {
        addPopup(ev.unit.x, ev.unit.y, '💢 PÂNICO: BERSERK!', '#ff4d4f');
        pushLog(`💢 ${ev.unit.name} entrou em BERSERK e abriu fogo descontrolado!`, 'danger');
        await executeWeaponFire(ev.unit, ev.target.x, ev.target.y, 'snap', false);
        if (checkMissionEnd()) {
          busyRef.current = false;
          return;
        }
      } else if (ev.type === 'flee') {
        addPopup(ev.unit.x, ev.unit.y, '🏃 PÂNICO: FUGINDO!', '#ffa940');
        pushLog(`🏃 ${ev.unit.name} entrou em pânico e fugiu em direção ao Falcão-1!`, 'danger');
        if (ev.path?.length) {
          await moveUnitAlongPath(ev.unit, ev.path, true);
        }
        if (ev.unit.alive && g.hasDropship && isOnDropshipRamp(g.grid, ev.unit.x, ev.unit.y)) {
          g.dropshipPanic = { unitId: ev.unit.id, unitName: ev.unit.name, turnsLeft: 1 };
          setDropshipPanic({ ...g.dropshipPanic });
          sfx.playDropshipAlarm();
          addPopup(ev.unit.x, ev.unit.y, '🚨 LIGANDO FALCÃO-1!', '#ff4d4f');
          pushLog(
            `🚨 ALERTA! ${ev.unit.name} subiu no Falcão-1 em pânico e ligou as turbinas! Corte a ignição ou embarque em 1 turno!`,
            'danger'
          );
        }
      } else if (ev.type === 'dropship_ignition' && g.hasDropship) {
        g.dropshipPanic = { unitId: ev.unit.id, unitName: ev.unit.name, turnsLeft: 1 };
        setDropshipPanic({ ...g.dropshipPanic });
        sfx.playDropshipAlarm();
        addPopup(ev.unit.x, ev.unit.y, '🚨 LIGANDO FALCÃO-1!', '#ff4d4f');
        pushLog(
          `🚨 ALERTA! ${ev.unit.name} está em pânico na cabine do Falcão-1 e ligou as turbinas! 1 turno para acalmar ou evacuar!`,
          'danger'
        );
        await sleep(360);
      }
    }

    setAlienBanner('');
    setPhase('player');
    sfx.playTurnChime();
    pushLog(`=== TURNO X-COM ${g.turn} ===`, 'system');
    busyRef.current = false;
    syncHud();
  }, [
    addPopup,
    centerCameraOn,
    checkMissionEnd,
    executeDropshipEvacuation,
    executeWeaponFire,
    moveUnitAlongPath,
    pushLog,
    setActionMode,
    syncHud,
  ]);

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
    sfx.playKneel();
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
    sfx.playReload();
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

  const handleCalmDropshipPanic = useCallback(() => {
    if (busyRef.current || phase !== 'player') return;
    const g = gameRef.current;
    if (!g || !g.dropshipPanic) return;
    const sel = g.units.find((u) => u.id === selectedIdRef.current && u.alive);
    const pilot = g.units.find((u) => u.id === g.dropshipPanic.unitId && u.alive);
    if (!sel || !pilot) return;
    const dist = Math.hypot(sel.x - pilot.x, sel.y - pilot.y);
    if (sel.id === pilot.id) {
      addPopup(sel.x, sel.y, 'USE OUTRO SOLDADO!', '#ffa940');
      return;
    }
    if (dist > 3.2 && !isOnDropshipRamp(g.grid, sel.x, sel.y)) {
      addPopup(sel.x, sel.y, 'APROXIME-SE DA RAMPA!', '#ffa940');
      return;
    }
    if (sel.tu < 8) {
      addPopup(sel.x, sel.y, 'PRECISA 8 TU', '#ff6b6b');
      return;
    }
    sel.tu -= 8;
    adjustMorale(pilot, 28);
    pilot.panicState = null;
    g.dropshipPanic = null;
    setDropshipPanic(null);
    sfx.playHeal();
    addPopup(pilot.x, pilot.y, '🔌 IGNIÇÃO CORTADA! +28 MORAL', '#69db7c');
    pushLog(`🔌 ${sel.name} acalmou ${pilot.name} e cortou as turbinas do Falcão-1!`, 'hit');
    syncHud();
  }, [addPopup, phase, pushLog, syncHud]);

  const handleEvacuateDropship = useCallback(() => {
    if (busyRef.current || phase !== 'player') return;
    const g = gameRef.current;
    if (!g || !g.hasDropship) return;
    const onRamp = g.units.filter(
      (u) => u.team === 'xcom' && u.alive && isOnDropshipRamp(g.grid, u.x, u.y)
    );
    if (onRamp.length === 0) {
      addPopup(4, MAP_SIZE - 5, 'EMBARQUE NA RAMPA DO FALCÃO-1', '#ffa940');
      pushLog('Para evacuar, mova pelo menos 1 soldado para a zona amarela do Falcão-1.', 'info');
      return;
    }
    executeDropshipEvacuation(false, '');
  }, [addPopup, executeDropshipEvacuation, phase, pushLog]);

  const handlePickupLoot = useCallback(() => {
    if (busyRef.current || phase !== 'player') return;
    const g = gameRef.current;
    if (!g) return;
    const sel = g.units.find((u) => u.id === selectedIdRef.current && u.alive);
    if (!sel) return;
    if (sel.tu < LOOT_TU_COST) {
      addPopup(sel.x, sel.y, `PRECISA ${LOOT_TU_COST} TU`, '#ff6b6b');
      return;
    }
    let found = null;
    searchLoot: for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const lx = sel.x + dx;
        const ly = sel.y + dy;
        if (g.grid[ly]?.[lx]?.loot?.length > 0) {
          found = { x: lx, y: ly };
          break searchLoot;
        }
      }
    }
    if (!found) return;
    sel.tu -= LOOT_TU_COST;
    const picked = collectTileLoot(g.grid, sel, found.x, found.y);
    sfx.playPickup();
    const summary = (picked || []).join(', ');
    addPopup(sel.x, sel.y, `🎒 ${summary}`, '#ffd43b');
    pushLog(`🎒 ${sel.name} recolheu do chão: ${summary}.`, 'hit');
    syncHud();
  }, [addPopup, phase, pushLog, syncHud]);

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
    } else if (mode === 'grenade' || mode === 'flare' || mode === 'smoke') {
      previewPathRef.current = null;
      const maxRange =
        mode === 'grenade'
          ? GRENADE_SPEC.maxRange
          : mode === 'smoke'
          ? SMOKE_SPEC.maxRange
          : FLARE_SPEC.maxRange;
      const check = canThrowTo(g.grid, sel.x, sel.y, tileCoord.x, tileCoord.y, maxRange);
      hitPreviewRef.current = check.ok
        ? null
        : { blocked: true, throwBlocked: true, label: check.label, chance: 0, cover: 0 };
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

        // Clicking a visible alien in move mode switches smoothly to Snap Shot aim (or fires immediately in Real-Time!)
        const clickedAlien = g.units.find(
          (u) => u.team === 'alien' && u.alive && u.x === tx && u.y === ty && g.grid[ty][tx].visible
        );
        if (clickedAlien) {
          if (isRealtimeRef.current && rtRef.current) {
            rtFireTargetRef.current = { x: tx, y: ty };
            return;
          }
          setActionMode('snap');
          updateHoverPreview({ x: tx, y: ty });
          sfx.playUiClick();
          return;
        }

        // Real-Time Mode: click-to-move sets continuous A* path on the Leader (no turn/TU lock!)
        if (isRealtimeRef.current && rtRef.current) {
          const pathRes = findPath(g.grid, g.units, sel.x, sel.y, tx, ty, sel.id);
          if (pathRes && pathRes.path.length > 0) {
            const info = rtRef.current.rtUnits.get(sel.id);
            if (info) info.path = pathRes.path.map((st) => ({ x: st.x, y: st.y }));
          }
          previewPathRef.current = null;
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
        if (isRealtimeRef.current && rtRef.current) {
          rtFireTargetRef.current = { x: tx, y: ty };
          setActionMode('move');
          return;
        }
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
        const throwCheck = canThrowTo(g.grid, sel.x, sel.y, tx, ty, GRENADE_SPEC.maxRange);
        if (!throwCheck.ok) {
          addPopup(tx, ty, throwCheck.label, '#ff6b6b');
          if (throwCheck.reason === 'BLOCKED_BY_ROOF') {
            pushLog('Arremesso bloqueado pelo teto fechado! Abra a porta ou use uma brecha no casco.', 'danger');
          }
          return;
        }

        busyRef.current = true;
        sel.tu -= GRENADE_SPEC.tuCost;
        sel.grenades -= 1;
        sel.facing = getDirection(sel.x, sel.y, tx, ty);
        sfx.playThrow();

        fxRef.current.projectiles.push({
          from: { x: sel.x, y: sel.y },
          to: { x: tx, y: ty },
          type: 'grenade',
          color: '#40c057',
          start: performance.now(),
          duration: 450,
          progress: 0,
        });
        await sleep(430);
        sfx.playGrenadeBounce();
        await sleep(165);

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
        const throwCheck = canThrowTo(g.grid, sel.x, sel.y, tx, ty, FLARE_SPEC.maxRange);
        if (!throwCheck.ok) {
          addPopup(tx, ty, throwCheck.label, '#ff6b6b');
          if (throwCheck.reason === 'BLOCKED_BY_ROOF') {
            pushLog('Sinalizador bloqueado pelo teto fechado! Arremesse por uma porta aberta ou brecha.', 'danger');
          }
          return;
        }

        busyRef.current = true;
        sel.tu -= FLARE_SPEC.tuCost;
        sel.flares -= 1;
        sel.facing = getDirection(sel.x, sel.y, tx, ty);
        sfx.playThrow();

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

      // 3C. SMOKE GRENADE MODE (Deploys thick obscuring smoke curtain: +35% cover!)
      if (mode === 'smoke') {
        if ((sel.smokeGrenades || 0) <= 0) return;
        if (sel.tu < SMOKE_SPEC.tuCost) {
          addPopup(sel.x, sel.y, `PRECISA ${SMOKE_SPEC.tuCost} TU`, '#ff6b6b');
          return;
        }
        const throwCheck = canThrowTo(g.grid, sel.x, sel.y, tx, ty, SMOKE_SPEC.maxRange);
        if (!throwCheck.ok) {
          addPopup(tx, ty, throwCheck.label, '#ff6b6b');
          return;
        }

        busyRef.current = true;
        sel.tu -= SMOKE_SPEC.tuCost;
        sel.smokeGrenades -= 1;
        sel.facing = getDirection(sel.x, sel.y, tx, ty);
        sfx.playThrow();

        fxRef.current.projectiles.push({
          from: { x: sel.x, y: sel.y },
          to: { x: tx, y: ty },
          type: 'grenade',
          color: '#94a3b8',
          start: performance.now(),
          duration: 420,
          progress: 0,
        });
        await sleep(420);

        resolveSmokeGrenade(g.grid, tx, ty, SMOKE_SPEC.radius);
        sfx.playSmokeHiss();
        addPopup(tx, ty, '🌫️ CORTINA DE FUMAÇA (+35% COB)', '#cbd5e1');
        pushLog(`🌫️ ${sel.name} lançou Granada de Fumaça (+35% cobertura na área)!`, 'info');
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
        return;
      }

      // 5. STUN ROD MODE (Classic 1994 Live Alien Capture!)
      if (mode === 'stun') {
        if (sel.tu < STUN_SPEC.tuCost) {
          addPopup(sel.x, sel.y, `PRECISA ${STUN_SPEC.tuCost} TU`, '#ff6b6b');
          return;
        }
        const target = g.units.find(
          (u) => u.team === 'alien' && u.alive && u.x === tx && u.y === ty && g.grid[ty][tx].visible
        );
        if (!target || Math.hypot(tx - sel.x, ty - sel.y) > STUN_SPEC.range) {
          addPopup(tx, ty, 'APROXIME-SE DO ALIEN!', '#38bdf8');
          return;
        }
        sel.tu -= STUN_SPEC.tuCost;
        sfx.playStun();
        hd2dRef.current?.spawnImpact(tx, ty, 'plasma');
        fxRef.current.hitFlashes.set(target.id, performance.now());
        const res = applyStunAttack(g.grid, sel, target, g.stats);
        if (res.captured) {
          fxRef.current.deathAnims.set(target.id, { start: performance.now() });
          applySquadMoraleEvent(g.units, 'alien_killed', target);
          applyAlienMoraleEvent(g.units, 'alien_killed', target);
          addPopup(tx, ty, '⚡ CAPTURADO VIVO!', '#38bdf8');
          pushLog(`⚡ ${sel.name} atordoou e CAPTUROU ${target.name} VIVO para interrogatório!`, 'victory');
        } else {
          addPopup(tx, ty, `⚡ STUN +${res.stunDmg} (${res.totalStun}/${target.hp})`, '#74c0fc');
          pushLog(
            `⚡ ${sel.name} aplicou choque em ${target.name} (${res.totalStun}/${target.hp} atordoamento).`,
            'hit'
          );
        }
        recomputeVisibility(g.grid, g.units);
        checkMissionEnd();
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

      if (isRealtimeRef.current && rtRef.current) {
        if (k === 'q') {
          rtRef.current.stance = 'regroup';
          setRtStance('regroup');
          sfx.playUiClick();
          pushLog('📣 Ordem de Esquadrão [Q]: REUNIR junto ao Líder!', 'info');
          return;
        }
        if (k === 'e') {
          rtRef.current.stance = 'engage';
          setRtStance('engage');
          sfx.playUiClick();
          pushLog('📣 Ordem de Esquadrão [E]: AVANÇAR / FOGO LIVRE!', 'info');
          return;
        }
        if (k === '1' || k === '2' || k === '3' || k === '4') {
          const xcomList = g?.units.filter((u) => u.team === 'xcom') || [];
          const pick = xcomList[Number(k) - 1];
          if (pick && pick.alive) {
            selectSoldier(pick.id, true);
          }
          return;
        }
        if (k === '[' && hd2dRef.current) {
          hd2dRef.current.rotateBy(-Math.PI / 4);
          return;
        }
        if (k === ']' && hd2dRef.current) {
          hd2dRef.current.rotateBy(Math.PI / 4);
          return;
        }
        if (k === 'r' && sel) {
          const w = WEAPONS[sel.weaponId];
          const info = rtRef.current.rtUnits.get(sel.id);
          if (w && !w.infiniteAmmo && sel.ammo < w.maxAmmo && info && info.reloadTimer <= 0) {
            info.reloadTimer = 1.45;
            sfx.playReload();
            addPopup(sel.x, sel.y, 'RECARREGANDO...', '#7ce8ff');
          }
          return;
        }
        if (k === 'enter') {
          e.preventDefault();
          return;
        }
      }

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
  }, [addPopup, centerCameraOn, handleEndTurn, handleNextSoldier, handleReload, handleToggleKneel, phase, pushLog, selectSoldier, setActionMode]);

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

  // Keep fresh callbacks accessible to the 60FPS Real-Time loop without restarting RAF
  useEffect(() => {
    rtCallbacksRef.current = {
      syncHud,
      checkMissionEnd,
      pushLog,
      addPopup,
      triggerExplosion,
    };
  }, [syncHud, checkMissionEnd, pushLog, addPopup, triggerExplosion]);

  // 60FPS Animation & Render Loop (supports both 2.5D HD-2D Three.js & Classic 2D Canvas)
  useEffect(() => {
    let rafId;
    let lastTime = performance.now();
    let lastHudSync = 0;

    const loop = (now) => {
      const dt = Math.min(50, now - lastTime) / 1000;
      lastTime = now;

      // Keyboard input
      const ks = keysRef.current;
      const forward = (ks.has('w') || ks.has('arrowup') ? 1 : 0) - (ks.has('s') || ks.has('arrowdown') ? 1 : 0);
      const right = (ks.has('d') || ks.has('arrowright') ? 1 : 0) - (ks.has('a') || ks.has('arrowleft') ? 1 : 0);

      const g = gameRef.current;
      const fx = fxRef.current;
      const activeRealtime =
        isRealtimeRef.current && phaseRef.current === 'player' && rtRef.current && g;

      if (activeRealtime) {
        // Real-Time Mode (No-Pause): WASD/Arrows move the Leader relative to camera orientation
        let moveX = 0;
        let moveY = 0;
        if (forward !== 0 || right !== 0) {
          if (viewModeRef.current === 'hd2d' && hd2dRef.current) {
            const yaw = hd2dRef.current.camYaw || 0;
            moveX = right * Math.cos(yaw) - forward * Math.sin(yaw);
            moveY = -right * Math.sin(yaw) - forward * Math.cos(yaw);
          } else {
            moveX = right - forward;
            moveY = -right - forward;
          }
        }

        const fireTarget = rtFireTargetRef.current;
        rtFireTargetRef.current = null;
        const rt = rtRef.current;
        const events = stepRealtimeTick(g, rt, { moveX, moveY, fireTarget }, dt);

        // Sync smooth multi-unit interpolation map for 2.5D & 2D renderers
        if (!fx.movingUnits) fx.movingUnits = new Map();
        fx.movingUnits.clear();
        for (const u of g.units) {
          if (!u.alive) continue;
          const info = rt.rtUnits.get(u.id);
          if (info && (info.moving || Math.abs(info.rx - u.x) > 0.02 || Math.abs(info.ry - u.y) > 0.02)) {
            fx.movingUnits.set(u.id, { gx: info.rx, gy: info.ry, moving: info.moving });
          }
        }

        // Smooth camera tracking of Leader when moving
        const leader = g.units.find((u) => u.id === rt.leaderId && u.alive);
        if (leader) {
          const lInfo = rt.rtUnits.get(leader.id);
          if (lInfo && lInfo.moving) {
            if (viewModeRef.current === 'hd2d' && hd2dRef.current) {
              hd2dRef.current.smoothCenterOn(lInfo.rx, lInfo.ry);
            } else {
              const iso = gridToIso(lInfo.rx, lInfo.ry);
              cameraRef.current.targetX = -iso.x;
              cameraRef.current.targetY = -iso.y;
            }
          }
        }

        const cbs = rtCallbacksRef.current;
        let needMissionCheck = false;

        if (events.doorOpened) sfx.playDoor();

        if (events.leaderSwitched) {
          selectedIdRef.current = events.leaderSwitched.id;
          setSelectedIdState(events.leaderSwitched.id);
          cbs.addPopup?.(events.leaderSwitched.x, events.leaderSwitched.y, '⭐ NOVO LÍDER!', '#ffd43b');
          cbs.pushLog?.(`⚡ Líder abatido! Controle assumido por ${events.leaderSwitched.name}.`, 'warning');
          needMissionCheck = true;
        }

        for (const ev of events.shots) {
          const { shooter, shotRes, weapon } = ev;
          playWeaponSound(weapon.sound);
          fx.recoils.set(shooter.id, now);
          hd2dRef.current?.triggerMuzzleFlash(
            shooter.x,
            shooter.y,
            weapon.projectileColor || '#ffd466',
            weapon.projectileType === 'plasma' ? 12 : weapon.projectileType === 'laser' ? 10 : 9
          );
          const shotShake = weapon.projectileType === 'plasma' || weapon.id === 'heavy_cannon' ? 0.1 : 0.035;
          hd2dRef.current?.triggerShake(shotShake);
          fx.shake2d = Math.max(fx.shake2d || 0, shotShake);
          const toPos = shotRes.to || { x: shooter.x, y: shooter.y };
          fx.projectiles.push({
            from: shotRes.from || { x: shooter.x, y: shooter.y },
            to: toPos,
            type: weapon.projectileType,
            color: weapon.projectileColor,
            start: now,
            duration: weapon.projectileType === 'laser' ? 150 : 190,
            progress: 0,
          });
          if (shotRes.hitType === 'unit' && shotRes.hitUnit) {
            const hu = shotRes.hitUnit;
            fx.hitFlashes.set(hu.id, now);
            hd2dRef.current?.spawnImpact(hu.x, hu.y, hu.team === 'alien' ? 'alien' : 'xcom');
            if (shotRes.killed) {
              fx.deathAnims.set(hu.id, { start: now });
              hd2dRef.current?.triggerShake(0.2);
              fx.shake2d = Math.max(fx.shake2d || 0, 0.2);
              if (hu.team === 'alien') {
                sfx.playAlienDeath();
                cbs.addPopup?.(hu.x, hu.y, `-${shotRes.damage} ABATIDO!`, '#5cff9d');
                cbs.pushLog?.(`💥 ${shooter.name} eliminou ${hu.name}!`, 'hit');
              } else {
                sfx.playSoldierHurt();
                cbs.addPopup?.(hu.x, hu.y, `-${shotRes.damage} KIA!`, '#ff4d4d');
                cbs.pushLog?.(`☠️ ${hu.name} foi abatido por ${shooter.name}!`, 'danger');
              }
              needMissionCheck = true;
            } else {
              if (hu.team === 'xcom') sfx.playSoldierHurt();
              else sfx.playHit();
              cbs.addPopup?.(hu.x, hu.y, `-${shotRes.damage}`, hu.team === 'alien' ? '#ffe066' : '#ff6b6b');
            }
          } else if (shotRes.hitType === 'object') {
            sfx.playHit();
            hd2dRef.current?.spawnImpact(
              toPos.x,
              toPos.y,
              weapon.projectileType === 'plasma' ? 'plasma' : weapon.projectileType === 'laser' ? 'laser' : 'wall'
            );
            if (shotRes.destroyedObject) {
              sfx.playDestroyStructure(shotRes.destroyedObject);
              cbs.addPopup?.(toPos.x, toPos.y, `${shotRes.destroyedObject.toUpperCase()} DESTRUÍDO!`, '#ffa940');
            }
          }
        }

        for (const p of events.popups) {
          cbs.addPopup?.(p.x, p.y, p.text, p.color);
        }
        for (const b of events.burnEvents) {
          cbs.addPopup?.(b.unit.x, b.unit.y, `🔥 -${b.damage}`, '#ff922b');
          if (b.killed) {
            fx.deathAnims.set(b.unit.id, { start: now });
            needMissionCheck = true;
          }
        }
        for (const ce of events.chainExplosions) {
          cbs.triggerExplosion?.(ce.x, ce.y, ce.shooter, 3.2, 65, 100, 'REATOR OVNI');
          needMissionCheck = true;
        }
        for (const civ of events.civilianRescued) {
          cbs.addPopup?.(civ.x, civ.y, '✅ CIVIL SALVO!', '#5cff9d');
          cbs.pushLog?.(`🚁 ${civ.name} embarcou no Falcão-1 a salvo!`, 'victory');
        }

        if (needMissionCheck) {
          cbs.checkMissionEnd?.();
          cbs.syncHud?.();
          lastHudSync = now;
        } else if (now - lastHudSync > 320) {
          cbs.syncHud?.();
          lastHudSync = now;
        }
      } else {
        // Turn-Based Mode (Original): WASD/Arrows pan camera
        if (viewModeRef.current === 'hd2d' && hd2dRef.current) {
          if (forward !== 0 || right !== 0) {
            hd2dRef.current.panDirectional(forward, right, dt);
          }
        } else {
          const panSpeed = 380 / cameraRef.current.zoom;
          if (forward !== 0) cameraRef.current.y += forward * panSpeed * dt;
          if (right !== 0) cameraRef.current.x -= right * panSpeed * dt;
        }
      }

      // Advance FX timers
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
      if (fx.shake2d > 0.002) {
        fx.shake2d *= Math.pow(0.04, dt);
      } else {
        fx.shake2d = 0;
      }
      // Smooth 2D camera glide (matches 2.5D smoothCenterOn!)
      if (cameraRef.current.targetX != null && cameraRef.current.targetY != null) {
        const alpha = Math.min(1, dt * 6.5);
        cameraRef.current.x += (cameraRef.current.targetX - cameraRef.current.x) * alpha;
        cameraRef.current.y += (cameraRef.current.targetY - cameraRef.current.y) * alpha;
        if (
          Math.hypot(
            cameraRef.current.targetX - cameraRef.current.x,
            cameraRef.current.targetY - cameraRef.current.y
          ) < 1.5
        ) {
          cameraRef.current.x = cameraRef.current.targetX;
          cameraRef.current.y = cameraRef.current.targetY;
          cameraRef.current.targetX = null;
          cameraRef.current.targetY = null;
        }
      }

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
          hideRoof: hideRoofRef.current,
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
    if (performance.now() - lastTouchTimeRef.current < 650) return; // Ignore iOS synthetic ghost mouse events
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
    if (performance.now() - lastTouchTimeRef.current < 650) return;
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
    if (performance.now() - lastTouchTimeRef.current < 650) return;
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

  // Mobile Touch Controls: 1-finger pan, 2-finger pinch zoom, and 2-tap confirm (preview -> confirm)!
  const onTouchStart = (e) => {
    lastTouchTimeRef.current = performance.now();
    if (e.touches.length === 1) {
      const t = e.touches[0];
      touchRef.current = {
        mode: 'pan',
        moved: false,
        startX: t.clientX,
        startY: t.clientY,
        lastX: t.clientX,
        lastY: t.clientY,
        pinchDist: 0,
      };
    } else if (e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]];
      touchRef.current = {
        mode: 'pinch',
        moved: true,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
        pinchDist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
      };
    }
  };

  const onTouchMove = (e) => {
    if (touchRef.current.mode === 'pinch' && e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]];
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      if (touchRef.current.pinchDist > 10 && dist > 10) {
        const ratio = touchRef.current.pinchDist / dist;
        if (viewModeRef.current === 'hd2d' && hd2dRef.current) {
          hd2dRef.current.zoomBy(Math.max(0.85, Math.min(1.18, ratio)));
        } else {
          cameraRef.current.zoom = Math.max(0.7, Math.min(1.85, cameraRef.current.zoom / ratio));
        }
      }
      touchRef.current.pinchDist = dist;
      return;
    }

    if (touchRef.current.mode === 'pan' && e.touches.length === 1) {
      const t = e.touches[0];
      const dx = t.clientX - touchRef.current.lastX;
      const dy = t.clientY - touchRef.current.lastY;
      if (Math.hypot(t.clientX - touchRef.current.startX, t.clientY - touchRef.current.startY) > 10) {
        touchRef.current.moved = true;
      }
      if (touchRef.current.moved) {
        if (viewModeRef.current === 'hd2d' && hd2dRef.current) {
          hd2dRef.current.panScreen(dx, dy);
        } else {
          cameraRef.current.targetX = null;
          cameraRef.current.targetY = null;
          cameraRef.current.x += dx / cameraRef.current.zoom;
          cameraRef.current.y += dy / cameraRef.current.zoom;
        }
      }
      touchRef.current.lastX = t.clientX;
      touchRef.current.lastY = t.clientY;
    }
  };

  const onTouchEnd = (e) => {
    lastTouchTimeRef.current = performance.now();
    if (touchRef.current.mode === 'pan' && !touchRef.current.moved && e.changedTouches.length > 0) {
      const t = e.changedTouches[0];
      const tile = getCanvasTile({ clientX: t.clientX, clientY: t.clientY });
      if (tile && inBounds(tile.x, tile.y)) {
        const g = gameRef.current;
        // Selecting a friendly soldier works immediately on 1st tap
        const tappedSoldier =
          actionModeRef.current === 'move' &&
          g?.units.find((u) => u.team === 'xcom' && u.alive && u.x === tile.x && u.y === tile.y);
        const prev = hoveredTileRef.current;
        if (tappedSoldier || (prev && prev.x === tile.x && prev.y === tile.y)) {
          handleTileClick(tile.x, tile.y);
          hoveredTileRef.current = null;
          setTouchConfirm(null);
        } else {
          hoveredTileRef.current = tile;
          updateHoverPreview(tile);
          const mode = actionModeRef.current;
          let label = `CONFIRMAR (${tile.x},${tile.y})`;
          if (mode === 'move') {
            const p = previewPathRef.current;
            label = p?.totalTu ? `MOVER (${p.totalTu} TU)` : 'INTERAGIR / MOVER';
          } else if (mode === 'snap' || mode === 'aimed' || mode === 'auto') {
            const hp = hitPreviewRef.current;
            label = hp ? `${mode.toUpperCase()} (${hp.chance}%)` : `ATIRAR (${mode.toUpperCase()})`;
          } else if (mode === 'grenade') label = 'LANÇAR GRANADA';
          else if (mode === 'flare') label = 'LANÇAR FLARE';
          else if (mode === 'medikit') label = 'APLICAR MEDIKIT';
          setTouchConfirm({ x: tile.x, y: tile.y, label });
          sfx.playUiClick();
        }
      }
    }
    if (e.touches.length === 0) {
      touchRef.current.mode = 'none';
    }
  };

  const toggleMute = () => {
    if (onSharedToggleMute) {
      onSharedToggleMute();
      return;
    }
    const next = !localMuted;
    sfx.setMuted(next);
    setLocalMuted(next);
  };

  const toggleMusic = () => {
    if (onSharedToggleMusic) {
      onSharedToggleMusic();
      return;
    }
    const next = !localMusicEnabled;
    setLocalMusicEnabled(next);
    music.setEnabled(next);
    sfx.playUiClick();
  };

  const handleFinishCampaignMission = () => {
    const g = gameRef.current;
    if (!g || !onMissionComplete) return;
    sfx.stopAmbience();
    onMissionComplete({
      victory: phase === 'victory',
      soldiers: g.units
        .filter((u) => u.team === 'xcom')
        .map((u) => ({
          id: u.id,
          alive: u.alive,
          hp: u.hp,
          kills: u.kills || 0,
        })),
      stats: { ...g.stats },
      aliensCaptured: g.stats.aliensCaptured || 0,
      aliensFled: g.stats.aliensFled || 0,
      capturedAliens: g.units
        .filter((u) => u.team === 'alien' && u.captured)
        .map((u) => ({
          species: u.species || 'sectoid',
          name: u.name,
          isLeader: Boolean(u.isLeader),
        })),
      recoveredLoot:
        phase === 'victory'
          ? g.units
              .filter((u) => u.team === 'alien' && !u.alive && !u.fled)
              .slice(0, 4)
              .map((u) =>
                u.species === 'chryssalid'
                  ? {
                      itemId: 'chitin_carapace',
                      name: 'Carapaça Carmesim Intacta',
                      sellValue: 110,
                      alloyYield: 2,
                      isotopeYield: 1,
                    }
                  : u.weaponId === 'plasma_rifle' || u.weaponId === 'heavy_plasma'
                  ? {
                      itemId: u.weaponId,
                      name: 'Rifle de Plasma Capturado',
                      sellValue: 95,
                      alloyYield: 2,
                      isotopeYield: 1,
                    }
                  : {
                      itemId: 'plasma_pistol',
                      name: 'Pistola de Plasma Capturada',
                      sellValue: 65,
                      alloyYield: 1,
                      isotopeYield: 1,
                    }
              )
          : [],
    });
  };

  const sel = hud?.selected;
  const reservedVal = sel ? getReservedTuValue(sel) : 0;

  return (
    <div className="ufo-shell" ref={containerRef}>
      <TopBar
        hud={hud}
        missionSubtitle={
          campaignMission?.label?.toUpperCase() || BIOME_LABELS[BIOME_CYCLE[skirmishBiomeIdx]]
        }
        isCampaignMode={Boolean(campaignMission)}
        onReturnToHQ={onReturnToHQ}
        viewMode={viewMode}
        onToggleViewMode={toggleViewMode}
        crtEnabled={crtEnabled}
        onToggleCrt={() => setCrtEnabled((v) => !v)}
        musicEnabled={musicEnabled}
        onToggleMusic={toggleMusic}
        muted={muted}
        onToggleMute={toggleMute}
        radarVisible={radarVisible}
        onToggleRadar={() => setRadarVisible((v) => !v)}
        onToggleHelp={() => setShowHelp((v) => !v)}
        onNewMission={() => initNewMission(true, true)}
        onCenterOn={(x, y) => {
          centerCameraOn(x, y);
          sfx.playUiClick();
        }}
        onSwitchGame={onSwitchGame}
      />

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
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
              onContextMenu={(e) => e.preventDefault()}
            />
            <canvas ref={overlayCanvasRef} className="ufo-overlay-canvas" />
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
            onTouchStart={onTouchStart}
            onTouchMove={onTouchMove}
            onTouchEnd={onTouchEnd}
            onContextMenu={(e) => e.preventDefault()}
          />
        )}

        {crtEnabled && <div className="crt-scanlines" />}

        {/* Clickable 1994 Tactical Phosphor Radar Minimap */}
        {radarVisible && (
          <RadarMinimap
            gameRef={gameRef}
            selectedIdRef={selectedIdRef}
            onPanTo={(gx, gy) => {
              centerCameraOn(gx, gy);
              sfx.playUiClick();
            }}
          />
        )}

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
          <button
            title={hideRoof ? 'Mostrar teto do OVNI (Auto)' : 'Ocultar teto do OVNI'}
            onClick={toggleRoof}
            style={hideRoof ? { borderColor: '#5cff9d', color: '#5cff9d' } : undefined}
          >
            {hideRoof ? '⬜' : '🛸'}
          </button>
          {hud?.hasDropship !== false && phase === 'player' && (
            <button
              title="Evacuar no Falcão-1 (soldados na rampa escapam)"
              onClick={handleEvacuateDropship}
              style={{ borderColor: '#ffa940', color: '#ffd43b' }}
            >
              🚁
            </button>
          )}
        </div>

        {/* Panicking Soldier in Falcão-1 Emergency Alert */}
        {dropshipPanic && phase === 'player' && (
          <div
            className="reaction-alert-banner alien"
            style={{
              top: 66,
              flexDirection: 'column',
              gap: 6,
              padding: '10px 16px',
              maxWidth: 420,
              pointerEvents: 'auto',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="ra-bolt">🚨</span>
              <div>
                <strong>PÂNICO NO FALCÃO-1!</strong>
                <small style={{ display: 'block' }}>
                  {dropshipPanic.unitName} ligou as turbinas! Decolagem em {dropshipPanic.turnsLeft} turno.
                </small>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, width: '100%' }}>
              <button
                onClick={handleCalmDropshipPanic}
                style={{
                  flex: 1,
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: '1px solid #69db7c',
                  background: 'rgba(18, 56, 36, 0.92)',
                  color: '#d3f9d8',
                  fontWeight: 700,
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                🔌 Cortar Ignição (8 TU)
              </button>
              <button
                onClick={handleEvacuateDropship}
                style={{
                  flex: 1,
                  padding: '6px 10px',
                  borderRadius: 6,
                  border: '1px solid #ffa940',
                  background: 'rgba(62, 34, 10, 0.92)',
                  color: '#ffe8cc',
                  fontWeight: 700,
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                🚁 Evacuar Agora
              </button>
            </div>
          </div>
        )}

        {/* Real-Time No-Pause Squad Command Bar (clickable for desktop + mobile/iPhone) */}
        {isRealtime && phase === 'player' && (
          <div
            className="aim-banner"
            style={{
              top: 12,
              background: 'rgba(8, 22, 34, 0.9)',
              borderColor: 'rgba(92, 255, 157, 0.5)',
              gap: 8,
              padding: '5px 10px',
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 800, color: '#8ce99a', letterSpacing: 0.4 }}>
              ⚡ TEMPO REAL
            </span>
            <button
              className="retro-btn"
              onClick={() => {
                if (rtRef.current) rtRef.current.stance = 'regroup';
                setRtStance('regroup');
                sfx.playUiClick();
                pushLog('📣 Ordem de Esquadrão [Q]: REUNIR junto ao Líder!', 'info');
              }}
              style={{
                padding: '3px 8px',
                fontSize: 11,
                background: rtStance === 'regroup' ? 'rgba(255, 169, 64, 0.28)' : 'rgba(15, 23, 42, 0.7)',
                borderColor: rtStance === 'regroup' ? '#ffa940' : 'rgba(148, 163, 184, 0.35)',
                color: rtStance === 'regroup' ? '#ffe8cc' : '#cbd5e1',
              }}
            >
              [Q] Reunir
            </button>
            <button
              className="retro-btn"
              onClick={() => {
                if (rtRef.current) rtRef.current.stance = 'engage';
                setRtStance('engage');
                sfx.playUiClick();
                pushLog('📣 Ordem de Esquadrão [E]: AVANÇAR / FOGO LIVRE!', 'info');
              }}
              style={{
                padding: '3px 8px',
                fontSize: 11,
                background: rtStance === 'engage' ? 'rgba(92, 255, 157, 0.24)' : 'rgba(15, 23, 42, 0.7)',
                borderColor: rtStance === 'engage' ? '#5cff9d' : 'rgba(148, 163, 184, 0.35)',
                color: rtStance === 'engage' ? '#d3f9d8' : '#cbd5e1',
              }}
            >
              [E] Fogo Livre
            </button>
          </div>
        )}

        {/* Dramatic Reaction Fire Alert Pill */}
        {!isRealtime && phase === 'player' && hud?.turn === 1 && showQuickTips && !dropshipPanic && actionMode === 'move' && (
          <div
            className="aim-banner"
            style={{
              top: 12,
              background: 'rgba(8, 22, 34, 0.92)',
              borderColor: 'rgba(92, 255, 157, 0.5)',
              maxWidth: '92vw',
            }}
          >
            <span style={{ fontSize: 12 }}>
              💡 <strong>Dica S-94:</strong> Guarde TU p/ Tiro de Reação · Suba em Mezaninos (+15% mira) · Use{' '}
              <strong>⚡ Atordoar</strong> p/ capturar aliens vivos!
            </span>
            <button
              className="aim-cancel-btn"
              onClick={() => {
                setShowQuickTips(false);
                try {
                  window.localStorage.setItem('ufo_s94_tips_seen', '1');
                } catch {
                  // Ignore storage errors
                }
                sfx.playUiClick();
              }}
              title="Dispensar dica"
              aria-label="Dispensar dica"
            >
              ✕
            </button>
          </div>
        )}

        {reactionAlert && (
          <div className={`reaction-alert-banner ${reactionAlert.team}`}>
            <span className="ra-bolt">⚡</span>
            <div>
              <strong>TIRO DE REAÇÃO</strong>
              <small>{reactionAlert.shooterName}</small>
            </div>
          </div>
        )}

        {/* Active Aim Mode Indicator */}
        {phase === 'player' && actionMode !== 'move' && (
          <div className="aim-banner">
            <span>
              <strong>
                {actionMode === 'snap'
                  ? 'Tiro Rápido'
                  : actionMode === 'aimed'
                  ? 'Tiro Mirado'
                  : actionMode === 'auto'
                  ? 'Rajada x3'
                  : actionMode === 'grenade'
                  ? 'Granada'
                  : actionMode === 'flare'
                  ? 'Sinalizador'
                  : actionMode === 'smoke'
                  ? 'Granada de Fumaça'
                  : actionMode === 'medikit'
                  ? 'Medikit'
                  : actionMode === 'stun'
                  ? 'Bastão Atordoador'
                  : actionMode.toUpperCase()}
              </strong>{' '}
              · Selecione o alvo
            </span>
            <button
              className="aim-cancel-btn"
              onClick={() => {
                setActionMode('move');
                setTouchConfirm(null);
                sfx.playUiClick();
              }}
              title="Cancelar modo de mira (ESC)"
              aria-label="Cancelar mira"
            >
              ✕
            </button>
          </div>
        )}

        {/* iPhone / Touch 2-Tap Confirmation Floating Pill */}
        {phase === 'player' && touchConfirm && (
          <div className="touch-confirm-bar">
            <button
              className="retro-btn launch-btn touch-ok-btn"
              onClick={() => {
                const { x, y } = touchConfirm;
                setTouchConfirm(null);
                hoveredTileRef.current = null;
                handleTileClick(x, y);
              }}
            >
              ✓ {touchConfirm.label}
            </button>
            <button
              className="retro-btn touch-cancel-btn"
              onClick={() => {
                setTouchConfirm(null);
                hoveredTileRef.current = null;
                previewPathRef.current = null;
                hitPreviewRef.current = null;
                sfx.playUiClick();
              }}
            >
              ✕
            </button>
          </div>
        )}

        <MissionModals
          phase={phase}
          hud={hud}
          alienBanner={alienBanner}
          showHelp={showHelp}
          onCloseHelp={() => setShowHelp(false)}
          onStartMission={() => {
            sfx.playTurnChime();
            sfx.startAmbience();
            if (musicEnabled) music.start();
            setPhase('player');
            // Cinematic Falcão-1 landing zone pan -> squad leader (both 2.5D & 2D!)
            const g = gameRef.current;
            const leader = g?.units?.find((u) => u.team === 'xcom' && u.alive);
            if (leader) {
              const lzX = g?.lz?.shipX ?? 1.4;
              const lzY = g?.lz?.shipY ?? MAP_SIZE - 2.8;
              if (viewModeRef.current === 'hd2d' && hd2dRef.current) {
                hd2dRef.current.centerOn(lzX, lzY);
                setTimeout(() => {
                  hd2dRef.current?.smoothCenterOn(leader.x, leader.y);
                }, 280);
              } else {
                const startIso = gridToIso(lzX, lzY);
                const endIso = gridToIso(leader.x, leader.y);
                cameraRef.current.x = -startIso.x;
                cameraRef.current.y = -startIso.y;
                setTimeout(() => {
                  cameraRef.current.targetX = -endIso.x;
                  cameraRef.current.targetY = -endIso.y;
                }, 280);
              }
            }
          }}
          onNewMission={() => initNewMission(true)}
          campaignMission={campaignMission}
          onMissionComplete={onMissionComplete ? handleFinishCampaignMission : null}
          onReturnToHQ={onReturnToHQ}
        />
      </div>

      <TacticalHud
        hud={hud}
        selectedId={selectedId}
        actionMode={actionMode}
        phase={phase}
        reservedVal={reservedVal}
        logs={logs}
        combatMode={combatMode}
        onSelectSoldier={selectSoldier}
        onSetActionMode={setActionMode}
        onReload={handleReload}
        onToggleKneel={handleToggleKneel}
        onCycleReserve={handleCycleReserve}
        onPickupLoot={handlePickupLoot}
        onNextSoldier={handleNextSoldier}
        onEndTurn={handleEndTurn}
      />
    </div>
  );
}
