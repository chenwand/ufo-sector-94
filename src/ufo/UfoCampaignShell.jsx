import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { UFO_TYPES, SECTOR_ZONES } from './campaign/campaignData';
import {
  createNewCampaign,
  loadCampaign,
  saveCampaign,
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
import UfoGame from './UfoGame';
import { ART_MANIFEST, assetUrl } from './renderer/artManifest';
import { sfx } from './audio/sfx';
import { music } from './audio/music';
import './UfoGame.css';
import './components/HQScreen.css';

export default function UfoCampaignShell({ onSwitchGame }) {
  const [savedCampaign, setSavedCampaign] = useState(() => loadCampaign());
  const [campaign, setCampaign] = useState(null);
  const [screen, setScreen] = useState('menu'); // 'menu' | 'hq' | 'battle' | 'skirmish'
  const [skirmishOrigin, setSkirmishOrigin] = useState('menu'); // 'menu' | 'hq'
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

  const handleContinueCampaign = () => {
    const loaded = loadCampaign();
    if (!loaded) return;
    sfx.playTurnChime();
    startMusicIfEnabled();
    setCampaign(loaded);
    setScreen('hq');
  };

  const handleStartNewCampaign = (difficulty) => {
    const fresh = createNewCampaign(difficulty);
    saveCampaign(fresh);
    setSavedCampaign(fresh);
    setCampaign(fresh);
    sfx.playTurnChime();
    startMusicIfEnabled();
    setScreen('hq');
  };

  const handleOpenMenu = () => {
    sfx.playUiClick();
    setSavedCampaign(loadCampaign());
    setActiveContact(null);
    setScreen('menu');
  };

  const handleLaunchMission = (contact) => {
    setActiveContact(contact);
    setScreen('battle');
  };

  const handleMissionComplete = (battleResult) => {
    if (!campaign || !activeContact) {
      setScreen('hq');
      return;
    }
    const updated = applyBattleResult(campaign, activeContact, battleResult);
    setCampaign(updated);
    setSavedCampaign(updated);
    setActiveContact(null);
    setScreen('hq');
  };

  // Memoize mission config & active squad so UfoGame doesn't re-init mid-battle
  const activeMissionConfig = useMemo(() => {
    if (!activeContact || !campaign) return null;
    const ufo = UFO_TYPES[activeContact.ufoTypeId] || UFO_TYPES.scout;
    const zone = SECTOR_ZONES.find((z) => z.id === activeContact.zoneId);
    const biome =
      activeContact.kind === 'base_defense'
        ? 'base_s94'
        : activeContact.kind === 'final_bunker'
        ? 'bunker_1962'
        : zone?.biome || 'farm_night';
    const alienCount =
      activeContact.kind === 'crash_site'
        ? ufo.aliensCrash
        : activeContact.kind === 'final_bunker'
        ? 7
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

  // 1. BATTLESCAPE (CAMPAIGN OPERATION)
  if (screen === 'battle' && campaign && activeMissionConfig) {
    return (
      <UfoGame
        key={activeMissionConfig.id}
        campaignMission={activeMissionConfig}
        campaignSquad={activeBattleSquad}
        onMissionComplete={handleMissionComplete}
        onReturnToHQ={() => {
          sfx.stopAmbience();
          sfx.playUiClick();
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
        onAdvanceRadar={() => setCampaign((c) => advanceRadarScan(c))}
        onInterceptionComplete={(contactId, outcome) =>
          setCampaign((c) => applyInterceptionOutcome(c, contactId, outcome))
        }
        onLaunchMission={handleLaunchMission}
        onSelectResearch={(rid) => setCampaign((c) => setActiveResearch(c, rid))}
        onMarkDossierRead={(rid) => setCampaign((c) => markDossierRead(c, rid))}
        onCraftItem={(cid) => setCampaign((c) => craftItem(c, cid))}
        onEquipSoldier={(sid, upg) => setCampaign((c) => equipSoldierUpgrade(c, sid, upg))}
        onToggleSoldierActive={(sid) => setCampaign((c) => toggleSoldierActive(c, sid))}
        onRecruit={() => setCampaign((c) => recruitSoldier(c))}
        onRenameSoldier={(sid, name) => setCampaign((c) => renameSoldier(c, sid, name))}
        onInterrogatePrisoner={(pid) => setCampaign((c) => interrogatePrisoner(c, pid))}
        onReinforceContainment={() => setCampaign((c) => reinforceContainment(c))}
        onProcessLoot={(lid, act) => setCampaign((c) => processLootItem(c, lid, act))}
        onDismissBreakout={() => setCampaign((c) => dismissBreakoutEvent(c))}
        onResolveDilemma={(did, chId) => setCampaign((c) => resolveDilemma(c, did, chId))}
        onResetCampaign={handleOpenMenu}
        onQuickSkirmish={() => {
          sfx.playUiClick();
          setSkirmishOrigin('hq');
          setScreen('skirmish');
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

        {savedCampaign && !savedCampaign.ending && (
          <button
            className="retro-btn launch-btn"
            style={{ marginBottom: '10px' }}
            onClick={handleContinueCampaign}
          >
            ▶ CONTINUAR CAMPANHA — DIA {savedCampaign.day} • ATO {savedCampaign.act} • SINAL{' '}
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
              setScreen('skirmish');
            }}
          >
            ⚔️ BATALHA RÁPIDA (FAZENDA NOTURNA AVULSA)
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
