import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { UFO_TYPES, SECTOR_ZONES } from './campaign/campaignData';
import { CAMPAIGN_CUTSCENES, buildLandingCutscene } from './campaign/cutscenesData';
import {
  createNewCampaign,
  loadCampaign,
  saveCampaign,
  listSaveSlots,
  setActiveSaveSlot,
  advanceRadarScan,
  applyInterceptionOutcome,
  applyBattleResult,
  setActiveResearch,
  markDossierRead,
  craftItem,
  equipSoldierUpgrade,
  toggleSoldierActive,
  recruitSoldier,
  renameSoldier,
  interrogatePrisoner,
  reinforceContainment,
  processLootItem,
  dismissBreakoutEvent,
  resolveDilemma,
} from './campaign/campaignState';
import HQScreen from './components/HQScreen';
import CutscenePlayer from './components/CutscenePlayer';
import UfoGame from './UfoGame';
import { ART_MANIFEST, assetUrl } from './renderer/artManifest';
import { sfx } from './audio/sfx';
import { music } from './audio/music';
import './UfoGame.css';
import './components/HQScreen.css';

export default function UfoCampaignShell({ onSwitchGame }) {
  const [selectedSlot, setSelectedSlot] = useState(1);
  const [saveSlots, setSaveSlots] = useState(() => listSaveSlots());
  const [savedCampaign, setSavedCampaign] = useState(() => loadCampaign(1));
  const [campaign, setCampaign] = useState(null);
  const [screen, setScreen] = useState('menu'); // 'menu' | 'hq' | 'battle' | 'skirmish'
  const [combatMode, setCombatMode] = useState('turns'); // 'turns' | 'realtime'
  const [skirmishOrigin, setSkirmishOrigin] = useState('menu'); // 'menu' | 'hq'
  const [activeCutscene, setActiveCutscene] = useState(null); // { cutscene, onDone }
  const prevActRef = useRef(null);
  const [activeContact, setActiveContact] = useState(null);

  const [musicEnabled, setMusicEnabled] = useState(true);
  const [muted, setMuted] = useState(false);

  // Unlock iOS Safari Web Audio on first user touch + clean up on unmount
  useEffect(() => {
    const unlockAudio = () => {
      sfx.unlock();
    };
    window.addEventListener('touchstart', unlockAudio, { passive: true, once: true });
    return () => {
      window.removeEventListener('touchstart', unlockAudio);
      music.stop();
      sfx.stopAmbience();
    };
  }, []);

  const handleToggleMusic = useCallback(() => {
    setMusicEnabled((prev) => {
      const next = !prev;
      music.setEnabled(next);
      sfx.playUiClick();
      return next;
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      sfx.setMuted(next);
      return next;
    });
  }, []);

  const startMusicIfEnabled = useCallback(() => {
    if (musicEnabled) music.start();
  }, [musicEnabled]);

  const handleSelectSlot = (slot) => {
    setActiveSaveSlot(slot);
    setSelectedSlot(slot);
    setSavedCampaign(loadCampaign(slot));
    setSaveSlots(listSaveSlots());
    sfx.playUiClick();
  };

  const handleContinueCampaign = () => {
    setActiveSaveSlot(selectedSlot);
    const loaded = loadCampaign(selectedSlot);
    if (!loaded) return;
    sfx.playTurnChime();
    music.setMood('hq');
    startMusicIfEnabled();
    prevActRef.current = loaded.act || 1;
    setCampaign(loaded);
    setScreen('hq');
  };

  const handleStartNewCampaign = (difficulty) => {
    setActiveSaveSlot(selectedSlot);
    const fresh = createNewCampaign(difficulty);
    saveCampaign(fresh, selectedSlot);
    setSavedCampaign(fresh);
    setSaveSlots(listSaveSlots());
    prevActRef.current = fresh.act || 1;
    setCampaign(fresh);
    sfx.playTurnChime();
    music.setMood('hq');
    startMusicIfEnabled();
    setScreen('hq');
    setActiveCutscene({
      cutscene: CAMPAIGN_CUTSCENES.intro_1994,
      onDone: () => setActiveCutscene(null),
    });
  };

  const handleOpenMenu = () => {
    sfx.playUiClick();
    music.setMood('hq');
    setSaveSlots(listSaveSlots());
    setSavedCampaign(loadCampaign(selectedSlot));
    setActiveContact(null);
    setActiveCutscene(null);
    setScreen('menu');
  };

  const handleLaunchMission = (contact) => {
    setActiveContact(contact);
    const isHighAlert =
      contact.kind === 'base_defense' ||
      contact.kind === 'final_bunker' ||
      contact.kind === 'containment_breach';
    music.setMood(isHighAlert ? 'alert' : 'combat');
    if (contact.kind === 'base_defense' || contact.kind === 'containment_breach') {
      setScreen('battle');
      return;
    }
    const readySquad = (campaign?.roster || []).filter((s) => s.activeInSquad && s.status === 'ready');
    setActiveCutscene({
      cutscene: buildLandingCutscene(contact, readySquad),
      onDone: () => {
        setActiveCutscene(null);
        setScreen('battle');
      },
    });
  };

  // Trigger Act II / Act III cinematic transitions automatically when campaign.act advances!
  const applyCampaignUpdate = useCallback((updater) => {
    setCampaign((prev) => {
      const next = updater(prev);
      if (next && prev && next.act > prev.act && prevActRef.current !== next.act) {
        prevActRef.current = next.act;
        if (next.act === 2) {
          setActiveCutscene({
            cutscene: CAMPAIGN_CUTSCENES.act2_harvest,
            onDone: () => setActiveCutscene(null),
          });
        } else if (next.act === 3) {
          setActiveCutscene({
            cutscene: CAMPAIGN_CUTSCENES.act3_signal,
            onDone: () => setActiveCutscene(null),
          });
        }
      }
      return next;
    });
  }, []);

  const handleMissionComplete = (battleResult) => {
    if (!campaign || !activeContact) {
      setScreen('hq');
      return;
    }
    const updated = applyBattleResult(campaign, activeContact, battleResult);
    setCampaign(updated);
    setSavedCampaign(updated);
    setSaveSlots(listSaveSlots());
    setActiveContact(null);
    music.setMood('hq');
    setScreen('hq');
  };

  // Memoize mission config & active squad so UfoGame doesn't re-init mid-battle
  const activeMissionConfig = useMemo(() => {
    if (!activeContact || !campaign) return null;
    const ufo = UFO_TYPES[activeContact.ufoTypeId] || UFO_TYPES.scout;
    const zone = SECTOR_ZONES.find((z) => z.id === activeContact.zoneId);
    const biome =
      activeContact.kind === 'base_defense' || activeContact.kind === 'containment_breach'
        ? 'base_s94'
        : activeContact.kind === 'terror_site'
        ? 'blackout_town'
        : activeContact.kind === 'final_bunker'
        ? 'bunker_1962'
        : zone?.biome || 'farm_night';
    const alienCount =
      activeContact.kind === 'containment_breach'
        ? activeContact.alienCount || 2
        : activeContact.kind === 'crash_site'
        ? ufo.aliensCrash
        : activeContact.kind === 'final_bunker'
        ? 7
        : activeContact.kind === 'terror_site'
        ? 6
        : activeContact.kind === 'base_defense'
        ? 6
        : ufo.aliensLanded;
    const accuracyBonus = campaign.research.completed.includes('autopsy_gray') ? 10 : 0;
    const chryssalidBonus = campaign.research.completed.includes('autopsy_chryssalid') ? 15 : 0;
    return {
      ...activeContact,
      biome,
      alienCount,
      accuracyBonus,
      chryssalidBonus,
    };
  }, [activeContact, campaign]);

  const activeBattleSquad = useMemo(() => {
    if (!campaign || !activeContact) return null;
    return campaign.roster.filter((s) => s.activeInSquad && s.status === 'ready');
  }, [campaign, activeContact]);

  // 0. CINEMATIC CUTSCENE OVERLAY (Intro 1994, Act Transitions, Falcão-1 Landing Sequence!)
  if (activeCutscene) {
    return (
      <CutscenePlayer
        key={activeCutscene.cutscene.id}
        cutscene={activeCutscene.cutscene}
        onFinish={() => activeCutscene.onDone?.()}
      />
    );
  }

  // 1. BATTLESCAPE (CAMPAIGN OPERATION)
  if (screen === 'battle' && campaign && activeMissionConfig) {
    return (
      <UfoGame
        key={`${activeMissionConfig.id}_${combatMode}`}
        combatMode={combatMode}
        campaignMission={activeMissionConfig}
        campaignSquad={activeBattleSquad}
        onMissionComplete={handleMissionComplete}
        onReturnToHQ={() => {
          sfx.stopAmbience();
          sfx.playUiClick();
          music.setMood('hq');
          setActiveContact(null);
          setScreen('hq');
        }}
        onSwitchGame={onSwitchGame}
        sharedMusicEnabled={musicEnabled}
        onSharedToggleMusic={handleToggleMusic}
        sharedMuted={muted}
        onSharedToggleMute={handleToggleMute}
      />
    );
  }

  // 2. QUICK SKIRMISH (STANDALONE BATTLE)
  if (screen === 'skirmish') {
    return (
      <UfoGame
        combatMode={combatMode}
        onReturnToHQ={() => {
          sfx.stopAmbience();
          sfx.playUiClick();
          setScreen(skirmishOrigin === 'hq' && campaign ? 'hq' : 'menu');
        }}
        onSwitchGame={onSwitchGame}
        sharedMusicEnabled={musicEnabled}
        onSharedToggleMusic={handleToggleMusic}
        sharedMuted={muted}
        onSharedToggleMute={handleToggleMute}
      />
    );
  }

  // 3. STRATEGIC HQ — 4 TABS + AIR INTERCEPTION
  if (screen === 'hq' && campaign) {
    return (
      <HQScreen
        campaign={campaign}
        onAdvanceRadar={() => applyCampaignUpdate((c) => advanceRadarScan(c))}
        onInterceptionComplete={(contactId, outcome) =>
          applyCampaignUpdate((c) => applyInterceptionOutcome(c, contactId, outcome))
        }
        onLaunchMission={handleLaunchMission}
        onSelectResearch={(rid) => applyCampaignUpdate((c) => setActiveResearch(c, rid))}
        onMarkDossierRead={(rid) => applyCampaignUpdate((c) => markDossierRead(c, rid))}
        onCraftItem={(cid) => applyCampaignUpdate((c) => craftItem(c, cid))}
        onEquipSoldier={(sid, upg) => applyCampaignUpdate((c) => equipSoldierUpgrade(c, sid, upg))}
        onToggleSoldierActive={(sid) => applyCampaignUpdate((c) => toggleSoldierActive(c, sid))}
        onRecruit={() => applyCampaignUpdate((c) => recruitSoldier(c))}
        onRenameSoldier={(sid, name) => applyCampaignUpdate((c) => renameSoldier(c, sid, name))}
        onInterrogatePrisoner={(pid) => applyCampaignUpdate((c) => interrogatePrisoner(c, pid))}
        onReinforceContainment={() => applyCampaignUpdate((c) => reinforceContainment(c))}
        onProcessLoot={(lid, act) => applyCampaignUpdate((c) => processLootItem(c, lid, act))}
        onDismissBreakout={() => applyCampaignUpdate((c) => dismissBreakoutEvent(c))}
        onHuntBreakout={(ev) => {
          applyCampaignUpdate((c) => dismissBreakoutEvent(c));
          handleLaunchMission({
            id: `breach_${Date.now()}`,
            kind: 'containment_breach',
            ufoTypeId: 'scout',
            zoneId: 'base_s94',
            breakoutSpecies: ev.species,
            alienCount: ev.severity === 'critical' ? 2 : 1,
            label: `🚨 CAÇADA INTERNA — ${ev.name.toUpperCase()} SOLTO NA BASE S-94`,
            seed: Date.now() % 999999,
          });
        }}
        onResolveDilemma={(did, chId) => applyCampaignUpdate((c) => resolveDilemma(c, did, chId))}
        onResetCampaign={handleOpenMenu}
        onQuickSkirmish={() => {
          sfx.playUiClick();
          setSkirmishOrigin('hq');
          setActiveCutscene({
            cutscene: buildLandingCutscene({ id: 'skirmish', label: 'COMBATE RÁPIDO — SETOR 94' }, []),
            onDone: () => {
              setActiveCutscene(null);
              setScreen('skirmish');
            },
          });
        }}
        onSwitchGame={onSwitchGame}
        musicEnabled={musicEnabled}
        onToggleMusic={handleToggleMusic}
        muted={muted}
        onToggleMute={handleToggleMute}
      />
    );
  }

  // 4. RETRO 1994 CAMPAIGN TITLE MENU
  return (
    <div className="hq-shell" style={{ justifyContent: 'center', alignItems: 'center', padding: '18px' }}>
      <div className="ufo-modal" style={{ width: '610px', maxWidth: '96vw' }}>
        <div className="briefing-hero">
          <img
            src={
              ART_MANIFEST.covers.title
                ? assetUrl('ufo-art/cover_title.jpg')
                : assetUrl('ufo-art/briefing_crash.jpg')
            }
            alt="UFO: Sector 94 — Divisão S-94"
          />
          <div className="briefing-hero-tag">OUTUBRO DE 1994 // ZONA DE QUARENTENA</div>
        </div>

        <h2 style={{ fontSize: '24px', letterSpacing: '1.5px', marginBottom: '6px' }}>
          UFO: SECTOR 94
        </h2>
        <p style={{ marginBottom: '12px' }}>
          Um sinal de rádio de 1962 despertou sob o vale isolado do <strong>Setor 94</strong>. Comande a{' '}
          <em>Divisão S-94</em>: intercepte OVNIs com o caça <strong>Águia-1</strong>, lidere o esquadrão{' '}
          <strong>Falcão-1</strong> em combates táticos 2.5D HD-2D e decifre os dossiês confidenciais antes que
          o Sinal alcance o espaço profundo.
        </p>

        {/* Combat Mode Selector: Classic Turn-Based vs Real-Time (No Pause) */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
          <button
            type="button"
            onClick={() => {
              setCombatMode('turns');
              sfx.playUiClick();
            }}
            className={`retro-btn sm ${combatMode === 'turns' ? 'toggled' : ''}`}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              padding: '7px 10px',
              borderColor: combatMode === 'turns' ? '#5cff9d' : undefined,
            }}
          >
            <strong style={{ fontSize: 11, color: combatMode === 'turns' ? '#5cff9d' : '#cfe3f5' }}>
              ♟️ MODO TURNOS (ORIGINAL)
            </strong>
            <small style={{ fontSize: 10, color: '#94a3b8' }}>
              X-COM 1994 clássico com Time Units e Tiro de Reação
            </small>
          </button>
          <button
            type="button"
            onClick={() => {
              setCombatMode('realtime');
              sfx.playUiClick();
            }}
            className={`retro-btn sm ${combatMode === 'realtime' ? 'fire' : ''}`}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              padding: '7px 10px',
              borderColor: combatMode === 'realtime' ? '#ffa940' : undefined,
            }}
          >
            <strong style={{ fontSize: 11, color: combatMode === 'realtime' ? '#ffd43b' : '#cfe3f5' }}>
              ⚡ MODO TEMPO REAL (SEM PAUSAS)
            </strong>
            <small style={{ fontSize: 10, color: '#94a3b8' }}>
              Controle 1 Líder (WASD + Mouse) + esquadrão autônomo (Q/E)
            </small>
          </button>
        </div>

        {/* 3 Campaign Save Slots Selector */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 10 }}>
          {saveSlots.map((sl) => (
            <button
              key={sl.slot}
              type="button"
              onClick={() => handleSelectSlot(sl.slot)}
              className={`retro-btn sm ${selectedSlot === sl.slot ? 'toggled' : ''}`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                padding: '6px 8px',
                borderColor: selectedSlot === sl.slot ? '#5cff9d' : undefined,
              }}
            >
              <strong style={{ fontSize: 11, color: selectedSlot === sl.slot ? '#5cff9d' : '#cfe3f5' }}>
                💾 SLOT {sl.slot}
              </strong>
              <small style={{ fontSize: 10, color: '#94a3b8' }}>
                {sl.exists
                  ? `Dia ${sl.day} · Ato ${sl.act} (${sl.difficulty === 'classic' ? 'Clás.' : 'Tát.'})`
                  : 'Vazio'}
              </small>
            </button>
          ))}
        </div>

        {savedCampaign && !savedCampaign.ending && (
          <button
            className="retro-btn launch-btn"
            style={{ marginBottom: '10px' }}
            onClick={handleContinueCampaign}
          >
            ▶ CONTINUAR SLOT {selectedSlot} — DIA {savedCampaign.day} • ATO {savedCampaign.act} • SINAL{' '}
            {savedCampaign.signalMeter}% ({savedCampaign.difficulty === 'classic' ? 'CLÁSSICO' : 'TÁTICO'})
          </button>
        )}

        <div className="campaign-menu-grid">
          <button
            className="retro-btn dilemma-btn"
            onClick={() => handleStartNewCampaign('classic')}
          >
            <span>💀 NOVA CAMPANHA — CLÁSSICO 1994</span>
            <small>Morte permanente (Memorial), Enfermaria, Interceptação Aérea e 3 Finais.</small>
          </button>

          <button
            className="retro-btn dilemma-btn"
            onClick={() => handleStartNewCampaign('tactical')}
          >
            <span>🛡️ NOVA CAMPANHA — MODO TÁTICO</span>
            <small>Agentes derrubados vão à Enfermaria (sem morte permanente). Ideal para história.</small>
          </button>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            className="retro-btn"
            style={{ flex: 1 }}
            onClick={() => {
              sfx.playUiClick();
              setSkirmishOrigin('menu');
              setActiveCutscene({
                cutscene: buildLandingCutscene({ id: 'skirmish', label: 'FAZENDA NOTURNA — SETOR 94' }, []),
                onDone: () => {
                  setActiveCutscene(null);
                  setScreen('skirmish');
                },
              });
            }}
          >
            ⚔️ BATALHA RÁPIDA (FAZENDA NOTURNA AVULSA)
          </button>
          <button
            className="retro-btn"
            onClick={() => {
              sfx.playUiClick();
              setActiveCutscene({
                cutscene: CAMPAIGN_CUTSCENES.intro_1994,
                onDone: () => setActiveCutscene(null),
              });
            }}
          >
            🎬 VER ABERTURA
          </button>
          {onSwitchGame && (
            <button className="retro-btn" onClick={onSwitchGame}>
              🚀 SUPER ASTRO WORLD
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
