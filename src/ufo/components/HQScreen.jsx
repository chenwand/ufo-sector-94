import React, { useEffect, useRef, useState } from 'react';
import {
  OFFICERS,
  SECTOR_ZONES,
  UFO_TYPES,
  AIR_WEAPONS,
  RESEARCH_ITEMS,
  CRAFTABLES,
  DILEMMAS,
} from '../campaign/campaignData';
import { WEAPONS } from '../engine/constants';
import InterceptionModal from './InterceptionModal';
import BaseDioramaCanvas from './BaseDioramaCanvas';
import SectorRadarCanvas from './SectorRadarCanvas';
import Icon from './Icon';
import { ART_MANIFEST, assetUrl } from '../renderer/artManifest';
import { sfx } from '../audio/sfx';
import './HQScreen.css';
import './UiKit.css';

function OfficerAvatar({ officer }) {
  if (ART_MANIFEST.officers[officer.id]) {
    return (
      <img
        className="off-portrait"
        src={assetUrl(`ufo-art/officer_${officer.id}.jpg`)}
        alt={officer.name}
        style={{ borderColor: officer.color }}
      />
    );
  }
  return (
    <div className="off-badge" style={{ background: officer.color }}>
      {officer.initials}
    </div>
  );
}

const CONTACT_ICON = {
  aerial_ufo: 'ufo',
  crash_site: 'fire',
  landed_ufo: 'landed',
  terror_site: 'fire',
  base_defense: 'fire',
  final_bunker: 'monolith',
};

const SHORT_ZONE_LABEL = {
  farm_west: 'Fazendas',
  blackout_town: 'Vila',
  north_dam: 'Represa',
  base_s94: 'Base S-94',
  old_bunker: 'Bunker 62',
};

function getShortBlipLabel(ct) {
  if (ct.kind === 'base_defense') return '🚨 INVASÃO S-94';
  if (ct.kind === 'terror_site') return '🚨 TERROR · VILA';
  if (ct.kind === 'final_bunker') return 'Bunker 62';
  const ufoShort =
    ct.ufoTypeId === 'heavy_transport'
      ? 'Transporte'
      : ct.ufoTypeId === 'harvester'
      ? 'Sonda'
      : 'Batedor';
  if (ct.kind === 'crash_site') return `Queda · ${ufoShort}`;
  if (ct.kind === 'landed_ufo') return `Pousado · ${ufoShort}`;
  return ufoShort;
}

// Tactical radar overlay: subtle concentric range rings from Base S-94 (no cluttered straight lines!)
function SectorRadarOverlay() {
  return (
    <svg className="sector-terrain" viewBox="0 0 100 100" preserveAspectRatio="none">
      {[20, 42, 66].map((r) => (
        <circle
          key={r}
          cx="16"
          cy="82"
          r={r}
          fill="none"
          stroke="rgba(92, 255, 157, 0.14)"
          strokeWidth="0.24"
          strokeDasharray="1.4 1.8"
        />
      ))}
    </svg>
  );
}

const ACT_TITLES = {
  1: 'ATO I — A FARSA DA QUEDA',
  2: 'ATO II — COLHEITA SILENCIOSA',
  3: 'ATO III — O SINAL ENTERRADO',
};

const ENDINGS = {
  truth: {
    tag: 'FINAL A // VERDADE REVELADA',
    title: '🏆 O SINAL FOI SILENCIADO — E O MUNDO DESPERTOU',
    text: 'O Monólito sob o Bunker de 1962 foi destruído antes de completar a transmissão. Contra as ordens do Conselho, a Dra. Helena Vasconcelos vazou os arquivos da Guerra Fria e as autópsias dos Grays para a imprensa global. A humanidade sabe que não está sozinha — e agora vai se preparar às claras.',
    accent: '#5cff9d',
  },
  silence: {
    tag: 'FINAL B // PROTOCOLO SILÊNCIO',
    title: '🕶️ QUARENTENA CONTIDA — O SEGREDO PERMANECE',
    text: 'O Monólito do Setor 94 foi neutralizado. Sob as diretrizes do Diretor Mercer, a mídia recebeu o laudo de "acidente químico industrial". A Divisão S-94 se torna uma organização permanente nas sombras, equipada com armas de plasma e pronta para a próxima onda.',
    accent: '#ffd43b',
  },
  defeat_signal: {
    tag: 'FINAL C // QUARENTENA ROMPIDA',
    title: '📡 O SINAL ALCANÇOU O ESPAÇO PROFUNDO',
    text: 'O Medidor do Sinal atingiu 100%. Um feixe esmeralda rasgou o céu noturno do Setor 94 — minutos depois, dezenas de novos ecos surgiram nos radares globais. A invasão silenciosa acabou; começou a guerra aberta.',
    accent: '#ff595e',
  },
  defeat_squad: {
    tag: 'FINAL C // DIVISÃO S-94 ANIQULADA',
    title: '💀 ESQUADRÃO PERDIDO SEM RECURSOS',
    text: 'Sem agentes ativos nem verba para novas equipes, a base do Setor 94 foi evacuada às pressas enquanto os OVNIs tomavam o vale.',
    accent: '#ff595e',
  },
};

export default function HQScreen({
  campaign,
  onAdvanceRadar,
  onInterceptionComplete,
  onLaunchMission,
  onSelectResearch,
  onMarkDossierRead,
  onCraftItem,
  onEquipSoldier,
  onToggleSoldierActive,
  onRecruit,
  onRenameSoldier,
  onInterrogatePrisoner,
  onReinforceContainment,
  onProcessLoot,
  onDismissBreakout,
  onHuntBreakout,
  onResolveDilemma,
  onResetCampaign,
  onQuickSkirmish,
  onSwitchGame,
  musicEnabled,
  onToggleMusic,
  muted,
  onToggleMute,
}) {
  const [tab, setTab] = useState('base'); // 'base' | 'radar' | 'research' | 'hangar' | 'barracks'
  const [interceptContact, setInterceptContact] = useState(null);
  const [openDossierId, setOpenDossierId] = useState(null);
  const [radarEvent, setRadarEvent] = useState(null);
  const [renamingId, setRenamingId] = useState(null);
  const [renameDraft, setRenameDraft] = useState('');
  const radarTimerRef = useRef(null);

  useEffect(
    () => () => {
      if (radarTimerRef.current) clearTimeout(radarTimerRef.current);
    },
    []
  );

  const startInterceptChase = (ct) => {
    if (radarEvent) return;
    sfx.playReactionAlert();
    setTab('radar');
    setRadarEvent({
      type: 'chase',
      contactId: ct.id,
      ufoTypeId: ct.ufoTypeId,
      x: ct.x,
      y: ct.y,
      duration: 1650,
    });
    radarTimerRef.current = setTimeout(() => {
      setRadarEvent(null);
      setInterceptContact(ct);
    }, 1650);
  };

  const startDropshipFlight = (ct) => {
    if (radarEvent) return;
    sfx.playTurnChime();
    setTab('radar');
    setRadarEvent({
      type: 'dropship',
      contactId: ct.id,
      ufoTypeId: ct.ufoTypeId,
      x: ct.x,
      y: ct.y,
      duration: 1050,
    });
    radarTimerRef.current = setTimeout(() => {
      setRadarEvent(null);
      onLaunchMission(ct);
    }, 1050);
  };

  const readySquad = campaign.roster.filter((s) => s.activeInSquad && s.status === 'ready');
  const pendingDilemma = campaign.pendingDilemmaId
    ? DILEMMAS.find((d) => d.id === campaign.pendingDilemmaId)
    : null;
  const unreadCount = campaign.research.unreadDossiers?.length || 0;

  const w1 = AIR_WEAPONS[campaign.interceptor.primaryWeapon] || AIR_WEAPONS.stingray;
  const w2 = AIR_WEAPONS[campaign.interceptor.secondaryWeapon] || AIR_WEAPONS.cannon20;
  const activeResearchSpec = RESEARCH_ITEMS.find((r) => r.id === campaign.research.activeId);

  return (
    <div className="hq-shell">
      {/* TOP STRATEGIC COMMAND BAR */}
      <header className="hq-topbar">
        <div className="hq-brand">
          <span className="ufo-badge">DIVISÃO S-94 // 1994</span>
          <h1>UFO: SECTOR 94</h1>
          <span className="hq-act">{ACT_TITLES[campaign.act] || ACT_TITLES[1]}</span>
        </div>

        <div className="hq-resources">
          <div className="res-chip day">
            <Icon name="cal" size={16} />
            <span className="lbl">DIA</span>
            <strong className="amber">{campaign.day}</strong>
          </div>
          <div className="res-chip signal-chip" title="Se o Medidor do Sinal chegar a 100%, a quarentena rompe!">
            <Icon name="signal" size={16} />
            <span className="lbl">SINAL</span>
            <div className="signal-mini-bar">
              <div
                className={`signal-fill ${campaign.signalMeter >= 70 ? 'danger' : ''}`}
                style={{ width: `${campaign.signalMeter}%` }}
              />
            </div>
            <strong className={campaign.signalMeter >= 70 ? 'red' : 'green'}>
              {campaign.signalMeter}%
            </strong>
          </div>
          <div className="res-chip iso" title="Isótopo-115 (energia alienígena)">
            <Icon name="isotope" size={16} />
            <span className="lbl">ISO-115</span>
            <strong className="green">{campaign.resources.isotope}</strong>
          </div>
          <div className="res-chip alloy" title="Ligas Alienígenas">
            <Icon name="alloy" size={16} />
            <span className="lbl">LIGAS</span>
            <strong className="cyan">{campaign.resources.alloys}</strong>
          </div>
          <div className="res-chip funds" title="Verba de Operação">
            <Icon name="funds" size={16} />
            <span className="lbl">VERBA</span>
            <strong className="amber">${campaign.resources.funds}</strong>
          </div>
        </div>

        <div className="hq-top-actions">
          <button
            className={`mini-btn ${musicEnabled ? 'active-chip' : ''}`}
            onClick={onToggleMusic}
          >
            <Icon name="music" size={14} /> {musicEnabled ? 'TRILHA' : 'MUDO'}
          </button>
          <button className="mini-btn" onClick={onToggleMute}>
            <Icon name={muted ? 'mute' : 'sound'} size={14} /> SFX
          </button>
          <button className="mini-btn" onClick={onQuickSkirmish} title="Pular para uma batalha avulsa rápida">
            <Icon name="snap" size={14} /> AVULSA
          </button>
          <button className="mini-btn" onClick={onResetCampaign} title="Voltar ao menu / Nova Campanha">
            <Icon name="menu" size={14} /> MENU
          </button>
          {onSwitchGame && (
            <button className="mini-btn switch-btn" onClick={onSwitchGame}>
              🚀 ASTRO
            </button>
          )}
        </div>
      </header>

      {/* 5 STRATEGIC HQ TABS (Base Ant-Farm + Radar + Lab + Hangar + Squad) */}
      <nav className="hq-nav hq-nav-5">
        <button
          className={`hq-tab ${tab === 'base' ? 'active' : ''}`}
          onClick={() => {
            sfx.playUiClick();
            setTab('base');
          }}
        >
          <Icon name="star" size={16} />
          <span className="tab-full">BASE S-94 (AO VIVO)</span>
          <span className="tab-short">Base</span>
        </button>
        <button
          className={`hq-tab ${tab === 'radar' ? 'active' : ''}`}
          onClick={() => {
            sfx.playUiClick();
            setTab('radar');
          }}
        >
          <Icon name="radar" size={16} />
          <span className="tab-full">RADAR DO SETOR 94 ({campaign.contacts.length})</span>
          <span className="tab-short">Radar ({campaign.contacts.length})</span>
        </button>
        <button
          className={`hq-tab ${tab === 'research' ? 'active' : ''}`}
          onClick={() => {
            sfx.playUiClick();
            setTab('research');
          }}
        >
          <Icon name="lab" size={16} />
          <span className="tab-full">
            LABORATÓRIO &amp; DOSSIÊS {unreadCount > 0 ? `(${unreadCount} NOVO!)` : ''}
          </span>
          <span className="tab-short">Lab{unreadCount > 0 ? ` (${unreadCount})` : ''}</span>
        </button>
        <button
          className={`hq-tab ${tab === 'hangar' ? 'active' : ''}`}
          onClick={() => {
            sfx.playUiClick();
            setTab('hangar');
          }}
        >
          <Icon name="wrench" size={16} />
          <span className="tab-full">OFICINA &amp; HANGAR ({campaign.interceptor.name})</span>
          <span className="tab-short">Oficina</span>
        </button>
        <button
          className={`hq-tab ${tab === 'barracks' ? 'active' : ''}`}
          onClick={() => {
            sfx.playUiClick();
            setTab('barracks');
          }}
        >
          <Icon name="helmet" size={16} />
          <span className="tab-full">QUARTEL &amp; MEMORIAL ({readySquad.length}/4 PRONTOS)</span>
          <span className="tab-short">Time ({readySquad.length}/4)</span>
        </button>
      </nav>

      {/* MAIN HQ CONTENT AREA */}
      <main className="hq-main">
        {/* TAB 0: LIVING BASE S-94 CROSS-SECTION (ANT-FARM OVERVIEW) */}
        {tab === 'base' && (
          <div className="hq-grid-2 base-overview-grid">
            <section className="hq-card">
              <div className="card-hdr">
                <span>INSTALAÇÕES SUBTERRÂNEAS — BASE S-94</span>
                <span className="tag-green">AO VIVO • CLIQUE EM UM SETOR</span>
              </div>
              <BaseDioramaCanvas
                mode="overview"
                campaign={campaign}
                onSelectRoom={(targetTab) => setTab(targetTab)}
              />
              <div className="radar-footer-bar">
                <button
                  className="retro-btn launch-btn"
                  onClick={() => {
                    sfx.playUiClick();
                    setTab('radar');
                  }}
                >
                  <Icon name="radar" size={16} /> IR PARA RADAR &amp; OPERAÇÕES ({campaign.contacts.length} CONTATOS)
                </button>
              </div>
            </section>

            <section className="hq-card">
              <div className="card-hdr">
                <span>ATIVIDADE EM TEMPO REAL NA BASE</span>
                <span className="tag-amber">DIA {campaign.day}</span>
              </div>
              <div className="ops-list">
                <div className="op-item final_bunker">
                  <div className="op-top">
                    <strong><Icon name="plane" size={14} /> Hangar — Falcão-1 &amp; {campaign.interceptor.name}</strong>
                    <span className="op-badge">
                      {campaign.interceptor.repairCycles > 0
                        ? `REPARO (${campaign.interceptor.repairCycles}d)`
                        : 'PRONTOS'}
                    </span>
                  </div>
                  <p className="op-desc">
                    Caça {campaign.interceptor.name} ({campaign.interceptor.hp}/{campaign.interceptor.maxHp} HP) armado com {w1.name} e {w2.name}. Transporte Falcão-1 abastecido na Baia 01.
                  </p>
                  <button className="retro-btn sm" onClick={() => { sfx.playUiClick(); setTab('hangar'); }}>
                    Abrir Hangar &amp; Oficina →
                  </button>
                </div>

                <div className="op-item crash_site">
                  <div className="op-top">
                    <strong><Icon name="lab" size={14} /> Laboratório da Dra. Helena</strong>
                    <span className="op-badge">
                      {activeResearchSpec ? 'PESQUISANDO' : 'OCIOSO'}
                    </span>
                  </div>
                  <p className="op-desc">
                    {activeResearchSpec
                      ? `Analisando "${activeResearchSpec.title}" (${campaign.research.progress[activeResearchSpec.id] || 0}/${activeResearchSpec.cost} ciclos).`
                      : 'Nenhuma pesquisa em andamento. Selecione um dossiê para iniciar análise!'}
                  </p>
                  <button className="retro-btn sm" onClick={() => { sfx.playUiClick(); setTab('research'); }}>
                    Abrir Laboratório ({campaign.research.completed.length}/{RESEARCH_ITEMS.length}) →
                  </button>
                </div>

                <div className="op-item landed_ufo">
                  <div className="op-top">
                    <strong><Icon name="helmet" size={14} /> Quartel &amp; Enfermaria</strong>
                    <span className="op-badge">{readySquad.length}/4 PRONTOS</span>
                  </div>
                  <p className="op-desc">
                    {campaign.roster.filter((s) => s.status === 'wounded').length > 0
                      ? `${campaign.roster.filter((s) => s.status === 'wounded').length} agente(s) em recuperação na enfermaria.`
                      : 'Todos os agentes ativos saudáveis e em prontidão no pátio tático.'}
                  </p>
                  <button className="retro-btn sm" onClick={() => { sfx.playUiClick(); setTab('barracks'); }}>
                    Gerenciar Esquadrão →
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 1: REGIONAL RADAR & OPERATIONS */}
        {tab === 'radar' && (
          <div className="hq-grid-2">
            <section className="hq-card radar-map-card">
              <div className="card-hdr">
                <span>MAPA AÉREO &amp; QUARENTENA — VALE DO SETOR 94</span>
                <span className="tag-green">
                  {campaign.difficulty === 'classic' ? 'MODO CLÁSSICO 1994' : 'MODO TÁTICO'}
                </span>
              </div>

              <div className="sector-map">
                {ART_MANIFEST.base?.sectorMap && (
                  <img
                    className="sector-map-bg"
                    src={assetUrl('ufo-art/sector94_map.jpg')}
                    alt="Mapa Satelital do Vale do Setor 94"
                  />
                )}
                <SectorRadarOverlay />
                <SectorRadarCanvas contacts={campaign.contacts} radarEvent={radarEvent} />
                <div className="sector-sweep" />
                <div className="sector-base-pin" style={{ left: '16%', top: '82%' }}>
                  <span><Icon name="star" size={11} /> S-94</span>
                </div>

                {SECTOR_ZONES.map((z) => (
                  <div key={z.id} className="sector-zone-label" style={{ left: `${z.x}%`, top: `${z.y}%` }}>
                    {SHORT_ZONE_LABEL[z.id] || z.name}
                  </div>
                ))}

                {campaign.contacts.map((ct) => (
                  <button
                    key={ct.id}
                    className={`sector-blip ${ct.kind}`}
                    style={{ left: `${ct.x}%`, top: `${ct.y}%` }}
                    title={ct.label}
                    onClick={() => {
                      sfx.playUiClick();
                      if (ct.kind === 'aerial_ufo') {
                        if (campaign.interceptor.repairCycles === 0) startInterceptChase(ct);
                      } else if (readySquad.length > 0) {
                        startDropshipFlight(ct);
                      }
                    }}
                  >
                    <span className="blip-icon">
                      <Icon name={CONTACT_ICON[ct.kind] || 'alien'} size={13} />
                    </span>
                    <span className="blip-txt">{getShortBlipLabel(ct)}</span>
                  </button>
                ))}
              </div>

              <div className="radar-footer-bar">
                <button
                  className="retro-btn launch-btn"
                  onClick={() => {
                    sfx.playTurnChime();
                    onAdvanceRadar();
                  }}
                >
                  ⏩ VARRER RADAR (AVANÇAR 1 DIA • REPAROS / PESQUISA / NOVOS CONTATOS)
                </button>
              </div>
            </section>

            <section className="hq-card ops-panel">
              <div className="card-hdr">
                <span>OPERAÇÕES ATIVAS NO VALE</span>
                <span className="tag-amber">ÁGUIA-1: {campaign.interceptor.repairCycles > 0 ? `REPARO (${campaign.interceptor.repairCycles}d)` : 'PRONTO'}</span>
              </div>

              {campaign.contacts.length === 0 ? (
                <div className="empty-box">
                  Nenhum contato ativo no espaço aéreo. Clique em <strong>VARRER RADAR</strong> para avançar o dia, curar feridos e detectar novas naves!
                </div>
              ) : (
                <div className="ops-list">
                  {campaign.contacts.map((ct) => {
                    const ufo = UFO_TYPES[ct.ufoTypeId] || UFO_TYPES.scout;
                    const ufoArt =
                      ct.kind === 'final_bunker'
                        ? 'ufo-art/briefing_bunker.jpg'
                        : `ufo-art/ufo_${ufo.id}.jpg`;
                    return (
                      <div key={ct.id} className={`op-item ${ct.kind}`}>
                        <div className="art-card-row">
                          <div className="art-thumb op-ufo-thumb">
                            <img src={assetUrl(ufoArt)} alt={ct.label} loading="lazy" />
                          </div>
                          <div className="art-card-body">
                            <div className="op-top">
                              <strong>
                                <Icon name={CONTACT_ICON[ct.kind] || 'alien'} size={16} /> {ct.label}
                              </strong>
                              <span className="op-badge">
                                {ct.kind === 'aerial_ufo'
                                  ? 'NO AR'
                                  : ct.kind === 'crash_site'
                                  ? 'QUEDA DE OVNI'
                                  : ct.kind === 'final_bunker'
                                  ? 'ASSALTO FINAL'
                                  : 'OVNI POUSADO (+50% SAQUE)'}
                              </span>
                            </div>
                            <p className="op-desc">
                              {ct.kind === 'aerial_ufo'
                                ? `Nave hostil (${ufo.hp} HP). Intercepte com o Águia-1 para derrubá-la ou deixe pousar para saque máximo.`
                                : ct.kind === 'crash_site'
                                ? `Destroços em chamas (${ufo.aliensCrash} hostis estimados). Envie o transporte Falcão-1!`
                                : ct.kind === 'final_bunker'
                                ? 'Câmara subterrânea do Monólito de 1962. Neutralize a guarnição de elite e encerre o Sinal!'
                                : `Nave pousada intacta (${ufo.aliensLanded} hostis estimados). Combate pesado, recompensa +50% Isótopo e Ligas!`}
                            </p>
                            <div className="op-actions">
                              {ct.kind === 'aerial_ufo' ? (
                                <>
                                  <button
                                    className="retro-btn launch-btn"
                                    disabled={campaign.interceptor.repairCycles > 0 || Boolean(radarEvent)}
                                    onClick={() => startInterceptChase(ct)}
                                  >
                                    <Icon name="plane" size={16} /> DECOLAR ({campaign.interceptor.name})
                                  </button>
                                  <button
                                    className="retro-btn"
                                    disabled={Boolean(radarEvent)}
                                    onClick={() => {
                                      sfx.playUiClick();
                                      onInterceptionComplete(ct.id, {
                                        result: 'escaped',
                                        interceptorHp: campaign.interceptor.hp,
                                      });
                                    }}
                                  >
                                    ⏳ POUSAR
                                  </button>
                                </>
                              ) : (
                                <button
                                  className="retro-btn launch-btn"
                                  disabled={readySquad.length === 0 || Boolean(radarEvent)}
                                  onClick={() => startDropshipFlight(ct)}
                                >
                                  <Icon name="dropship" size={16} /> LANÇAR FALCÃO-1 ({readySquad.length} AGENTES)
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="hq-comm-box">
                <div className="comm-hdr">REGISTRO DE COMANDO S-94</div>
                <div className="hq-comm-log">
                  {campaign.hqLog.map((line, i) => (
                    <div key={i} className="comm-line">&gt; {line}</div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: LABORATORY & CONFIDENTIAL DOSSIERS */}
        {tab === 'research' && (
          <div className="hq-grid-2">
            <section className="hq-card">
              <div className="officer-banner" style={{ borderColor: OFFICERS.helena.color }}>
                <OfficerAvatar officer={OFFICERS.helena} />
                <div>
                  <strong>{OFFICERS.helena.name}</strong> — <span>{OFFICERS.helena.role}</span>
                  <p>
                    {activeResearchSpec
                      ? `"Pesquisa ativa: ${activeResearchSpec.title}. Cada missão vencida ou varredura de radar avança nossa análise."`
                      : '"Laboratório ocioso, Comandante! Selecione o próximo projeto de pesquisa abaixo."'}
                  </p>
                </div>
              </div>

              <BaseDioramaCanvas mode="research" campaign={campaign} />

              <div className="research-list">
                {RESEARCH_ITEMS.map((item) => {
                  const done = campaign.research.completed.includes(item.id);
                  const active = campaign.research.activeId === item.id;
                  const unlocked = item.prereq.every((p) => campaign.research.completed.includes(p));
                  const prog = campaign.research.progress[item.id] || 0;
                  const unread = campaign.research.unreadDossiers.includes(item.id);

                  return (
                    <div
                      key={item.id}
                      className={`research-item ${done ? 'done' : active ? 'active' : !unlocked ? 'locked' : ''}`}
                    >
                      <div className="art-card-row">
                        {ART_MANIFEST.dossiers?.[item.id] && (
                          <div className={`art-thumb dossier-thumb ${!done && !unlocked ? 'classified' : ''}`}>
                            <img
                              src={assetUrl(`ufo-art/dossier_${item.id}.jpg`)}
                              alt={item.title}
                              loading="lazy"
                            />
                            {!done && !unlocked && <span className="classified-tag">SIGILO</span>}
                          </div>
                        )}
                        <div className="art-card-body">
                          <div className="res-top">
                            <strong>
                              {done ? '✅ ' : active ? '🔬 ' : !unlocked ? '🔒 ' : '📄 '}
                              {item.title}
                            </strong>
                            <span className="res-status">
                              {done ? 'CONCLUÍDO' : `${prog}/${item.cost} CICLOS`}
                            </span>
                          </div>
                          <p>{item.summary}</p>
                          <div className="res-unlocks">
                            {item.unlocks.map((u, idx) => (
                              <span key={idx}>• {u}</span>
                            ))}
                          </div>
                          <div className="res-actions">
                            {done ? (
                              <button
                                className={`retro-btn sm ${unread ? 'end-turn' : ''}`}
                                onClick={() => {
                                  sfx.playUiClick();
                                  setOpenDossierId(item.id);
                                  onMarkDossierRead(item.id);
                                }}
                              >
                                📂 {unread ? 'LER NOVO DOSSIÊ!' : 'ABRIR DOSSIÊ 1994'}
                              </button>
                            ) : unlocked ? (
                              <button
                                className={`retro-btn sm ${active ? 'toggled' : ''}`}
                                disabled={active}
                                onClick={() => {
                                  sfx.playUiClick();
                                  onSelectResearch(item.id);
                                }}
                              >
                                {active ? 'PESQUISANDO...' : 'INICIAR PESQUISA'}
                              </button>
                            ) : (
                              <span className="locked-hint">
                                Requer: {item.prereq.map((p) => RESEARCH_ITEMS.find((r) => r.id === p)?.title).join(' + ')}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="hq-card dossier-reader">
              {/* ALIEN CONTAINMENT CELL ("PRESÍDIO S-94") */}
              <div className="card-hdr">
                <span>🔒 CELA DE CONTENÇÃO ALIENÍGENA</span>
                {campaign.containment?.reinforced ? (
                  <span className="tag-green">🛡️ CAMPO DUPLO</span>
                ) : (
                  <button
                    className="mini-btn"
                    disabled={campaign.resources.funds < 80}
                    onClick={() => {
                      sfx.playTurnChime();
                      onReinforceContainment?.();
                    }}
                    title="Reduz pela metade o risco de fuga de prisioneiros"
                  >
                    🛡️ REFORÇAR ($80)
                  </button>
                )}
              </div>

              <BaseDioramaCanvas mode="containment" campaign={campaign} />

              {(campaign.containment?.prisoners || []).length > 0 && (
                <div className="research-list" style={{ marginBottom: 14 }}>
                  {campaign.containment.prisoners.map((p) => {
                    const effRisk = Math.round(
                      (p.danger || 12) * (campaign.containment?.reinforced ? 0.5 : 1)
                    );
                    return (
                      <div key={p.id} className="research-item active" style={{ padding: '8px 10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifyContent: 'space-between', flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <img
                              src={assetUrl(`ufo-art/sprites/${p.species || 'sectoid'}.png`)}
                              alt={p.name}
                              style={{ width: 34, height: 34, imageRendering: 'pixelated', background: '#07151c', borderRadius: 6, border: '1px solid rgba(56, 189, 248, 0.4)' }}
                            />
                            <div>
                              <strong style={{ fontSize: 12, color: '#e2f8ff', display: 'block' }}>{p.name}</strong>
                              <small style={{ color: effRisk >= 18 ? '#ff8787' : '#74c0fc', fontSize: 11 }}>
                                Risco de fuga: {effRisk}% / ciclo · +1 pesq. passiva
                              </small>
                            </div>
                          </div>
                          <button
                            className="retro-btn sm"
                            onClick={() => {
                              sfx.playHeal();
                              onInterrogatePrisoner?.(p.id);
                            }}
                          >
                            🧪 INTERROGAR (+PESQ / +$)
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="card-hdr">
                <span>ARQUIVO CONFIDENCIAL — DOSSIÊS S-94</span>
                <span className="tag-green">{campaign.research.completed.length}/{RESEARCH_ITEMS.length} DECIFRADOS</span>
              </div>
              {(() => {
                const selectedId =
                  openDossierId ||
                  campaign.research.completed[campaign.research.completed.length - 1];
                const doc = RESEARCH_ITEMS.find((r) => r.id === selectedId);
                if (!doc || !campaign.research.completed.includes(doc.id)) {
                  return (
                    <div className="empty-box">
                      Conclua sua primeira pesquisa (como a <strong>Autópsia: Espécime Gray</strong>) para liberar dossiês confidenciais revelando os segredos do Setor 94!
                    </div>
                  );
                }
                return (
                  <article key={doc.id} className="dossier-paper">
                    {ART_MANIFEST.dossiers?.[doc.id] && (
                      <div className="dossier-hero-frame">
                        <img
                          src={assetUrl(`ufo-art/dossier_${doc.id}.jpg`)}
                          alt={doc.title}
                        />
                        <span className="dossier-stamp-badge">ULTRA-SECRETO</span>
                      </div>
                    )}
                    <div className="dossier-stamp">{doc.dossier.code}</div>
                    <div className="dossier-date">{doc.dossier.date}</div>
                    <h3>{doc.title}</h3>
                    <p>{doc.dossier.text}</p>
                    <div className="dossier-foot">
                      AUTENTICADO POR: {OFFICERS[doc.officer]?.name.toUpperCase()}
                    </div>
                  </article>
                );
              })()}
            </section>
          </div>
        )}

        {/* TAB 3: WORKSHOP & HANGAR (ÁGUIA-1) */}
        {tab === 'hangar' && (
          <div className="hq-grid-2">
            <section className="hq-card">
              <div className="officer-banner" style={{ borderColor: OFFICERS.ferro.color }}>
                <OfficerAvatar officer={OFFICERS.ferro} />
                <div>
                  <strong>{OFFICERS.ferro.name}</strong> — <span>{OFFICERS.ferro.role}</span>
                  <p>
                    "Traga ligas e Isótopo-115 dos OVNIs que eu transformo o Águia-1 e os rifles do esquadrão em máquinas de guerra!"
                  </p>
                </div>
              </div>

              <div className="hangar-jet-card">
                <BaseDioramaCanvas mode="hangar" campaign={campaign} />
                <h3><Icon name="plane" size={18} /> INTERCEPTADOR {campaign.interceptor.name.toUpperCase()}</h3>
                <div className="jet-stats">
                  <div>
                    <span>Casco</span>
                    <strong>{campaign.interceptor.hp} / {campaign.interceptor.maxHp} HP</strong>
                  </div>
                  <div>
                    <span>Status</span>
                    <strong className={campaign.interceptor.repairCycles > 0 ? 'amber' : 'green'}>
                      {campaign.interceptor.repairCycles > 0
                        ? `EM REPARO (${campaign.interceptor.repairCycles}d)`
                        : 'PRONTO P/ COMBATE'}
                    </strong>
                  </div>
                  <div>
                    <span>Abates Aéreos</span>
                    <strong>{campaign.interceptor.kills} OVNIs</strong>
                  </div>
                </div>
                <div className="jet-loadout">
                  <div><strong>Arma Primária:</strong> {w1.name} ({w1.minDmg}–{w1.maxDmg} dmg, alcance {w1.range}km)</div>
                  <div><strong>Arma Secundária:</strong> {w2.name} ({w2.minDmg}–{w2.maxDmg} dmg, alcance {w2.range}km)</div>
                </div>
              </div>

              <div className="stock-summary">
                <strong>Estoque para Equipar no Quartel:</strong>
                <span>🛡️ Coletes de Liga: <b>{campaign.inventory.armor_alloy || 0}</b></span>
                <span>🪲 Quitina Carmesim: <b>{campaign.inventory.armor_chitin || 0}</b></span>
                <span>⚡ Rifles de Plasma S-94: <b>{campaign.inventory.plasma_rifle_craft || 0}</b></span>
              </div>
            </section>

            <section className="hq-card">
              <div className="card-hdr">
                <span>LINHA DE FABRICAÇÃO &amp; UPGRADES</span>
              </div>
              <div className="craft-list">
                {CRAFTABLES.map((item) => {
                  const resOk = !item.reqResearch || campaign.research.completed.includes(item.reqResearch);
                  const alreadyInstalled =
                    (item.slot === 'primary' && campaign.interceptor.primaryWeapon === item.weaponId) ||
                    (item.slot === 'secondary' && campaign.interceptor.secondaryWeapon === item.weaponId) ||
                    (item.hullBonus && campaign.interceptor.armorUpgraded);
                  const canAfford =
                    campaign.resources.isotope >= item.cost.isotope &&
                    campaign.resources.alloys >= item.cost.alloys &&
                    campaign.resources.funds >= item.cost.funds;

                  return (
                    <div key={item.id} className={`craft-item ${!resOk ? 'locked' : ''}`}>
                      <div className="art-card-row">
                        {ART_MANIFEST.craftables?.[item.id] && (
                          <div className={`art-thumb craft-thumb ${!resOk ? 'classified' : ''}`}>
                            <img
                              src={assetUrl(`ufo-art/item_${item.id}.jpg`)}
                              alt={item.name}
                              loading="lazy"
                            />
                          </div>
                        )}
                        <div className="art-card-body">
                          <div className="craft-top">
                            <strong>{item.name}</strong>
                            <span className="craft-cat">
                              <Icon name={item.category === 'interceptor' ? 'plane' : 'helmet'} size={12} />{' '}
                              {item.category === 'interceptor' ? 'HANGAR' : 'ESQUADRÃO'}
                            </span>
                          </div>
                          <p>{item.desc}</p>
                          <div className="craft-foot">
                            <span className="craft-cost">
                              <Icon name="isotope" size={12} /> {item.cost.isotope} • <Icon name="alloy" size={12} /> {item.cost.alloys} • <Icon name="funds" size={12} /> ${item.cost.funds}
                            </span>
                            {alreadyInstalled ? (
                              <span className="installed-tag">✔ INSTALADO</span>
                            ) : !resOk ? (
                              <span className="locked-hint">Requer pesquisa no Lab</span>
                            ) : (
                              <button
                                className="retro-btn sm"
                                disabled={!canAfford}
                                onClick={() => {
                                  sfx.playReload();
                                  onCraftItem(item.id);
                                }}
                              >
                                FABRICAR
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* CAPTURED ALIEN LOOT ARMORY / SALVAGE DEPOT */}
              <div className="card-hdr" style={{ marginTop: 14 }}>
                <span>📦 DEPÓSITO DE ESPÓLIOS ALIENÍGENAS</span>
                <span className="tag-green">{(campaign.capturedLoot || []).length} ITENS</span>
              </div>
              <BaseDioramaCanvas mode="armory" campaign={campaign} />
              {(campaign.capturedLoot || []).length === 0 ? (
                <div className="empty-box" style={{ marginTop: 8 }}>
                  Vença missões táticas para armazenar armas de Plasma e carapaças intactas para vender ou desmontar.
                </div>
              ) : (
                <div className="research-list" style={{ marginTop: 8 }}>
                  {campaign.capturedLoot.map((item) => (
                    <div key={item.id} className="research-item" style={{ padding: '8px 10px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <div>
                          <strong style={{ fontSize: 12, color: '#ffe066', display: 'block' }}>{item.name}</strong>
                          <small style={{ color: '#94a3b8', fontSize: 11 }}>
                            Venda: +${item.sellValue} · Desmonte: +{item.alloyYield} Ligas, +{item.isotopeYield} Iso
                          </small>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {(item.itemId === 'plasma_rifle' || item.itemId === 'plasma_pistol' || item.itemId === 'heavy_plasma') && (
                            <button
                              className="retro-btn sm fire"
                              disabled={!campaign.research.completed.includes('plasma_weapons')}
                              title={
                                campaign.research.completed.includes('plasma_weapons')
                                  ? 'Calibrar e equipar esta arma alienígena em um soldado'
                                  : 'Requer pesquisa Armas de Plasma concluída no Lab'
                              }
                              onClick={() => {
                                sfx.playReload();
                                onProcessLoot?.(item.id, 'equip');
                              }}
                            >
                              ⚡ EQUIPAR
                            </button>
                          )}
                          <button
                            className="retro-btn sm"
                            onClick={() => {
                              sfx.playPickup();
                              onProcessLoot?.(item.id, 'sell');
                            }}
                          >
                            💰 +${item.sellValue}
                          </button>
                          <button
                            className="retro-btn sm toggled"
                            onClick={() => {
                              sfx.playReload();
                              onProcessLoot?.(item.id, 'salvage');
                            }}
                          >
                            🔩 DESMONTAR
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 4: BARRACKS, INFIRMARY & MEMORIAL */}
        {tab === 'barracks' && (
          <div className="hq-grid-2">
            <section className="hq-card">
              <div className="card-hdr">
                <span>QUARTEL &amp; EQUIPAMENTOS ({readySquad.length}/4 NO FALCÃO-1)</span>
                <button
                  className="mini-btn active-chip"
                  disabled={campaign.resources.funds < 120}
                  onClick={() => {
                    sfx.playTurnChime();
                    onRecruit();
                  }}
                >
                  + RECRUTAR ($120)
                </button>
              </div>

              <BaseDioramaCanvas mode="barracks" campaign={campaign} />

              <div className="roster-list">
                {campaign.roster
                  .filter((s) => s.status !== 'kia')
                  .map((s) => {
                    const wpn = WEAPONS[s.weaponId] || WEAPONS.rifle;
                    return (
                      <div key={s.id} className={`roster-card ${s.status} ${s.activeInSquad ? 'in-squad' : ''}`}>
                        <img
                          className="roster-portrait"
                          src={assetUrl(`ufo-art/${s.portraitId || 'sol_1'}.jpg`)}
                          alt={s.name}
                        />
                        <div className="roster-info">
                          <div className="roster-name">
                            {renamingId === s.id ? (
                              <form
                                style={{ display: 'flex', gap: 6, alignItems: 'center', flex: 1 }}
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  if (renameDraft.trim()) onRenameSoldier?.(s.id, renameDraft);
                                  setRenamingId(null);
                                }}
                              >
                                <input
                                  type="text"
                                  value={renameDraft}
                                  maxLength={26}
                                  autoFocus
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  style={{
                                    background: '#0a121c',
                                    color: '#e9f7ef',
                                    border: '1px solid #5cff9d',
                                    borderRadius: 4,
                                    padding: '2px 6px',
                                    fontSize: 12,
                                    width: 145,
                                  }}
                                />
                                <button type="submit" className="retro-btn sm">✓</button>
                                <button
                                  type="button"
                                  className="retro-btn sm"
                                  onClick={() => setRenamingId(null)}
                                >
                                  ✕
                                </button>
                              </form>
                            ) : (
                              <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                <span>🎖️ [{s.rank}] {s.name}</span>
                                <button
                                  type="button"
                                  title="Renomear soldado"
                                  onClick={() => {
                                    setRenamingId(s.id);
                                    setRenameDraft(s.name);
                                  }}
                                  style={{
                                    background: 'transparent',
                                    border: '1px solid rgba(130, 160, 195, 0.35)',
                                    color: '#9bb3cc',
                                    borderRadius: 4,
                                    padding: '0 5px',
                                    fontSize: 11,
                                    cursor: 'pointer',
                                  }}
                                >
                                  ✎
                                </button>
                              </strong>
                            )}
                            <span className={`status-pill ${s.status}`}>
                              {s.status === 'ready'
                                ? s.activeInSquad
                                  ? 'NO ESQUADRÃO'
                                  : 'RESERVA'
                                : `ENFERMARIA (${s.woundedMissions}d)`}
                            </span>
                          </div>
                          <div className="roster-meta">
                            HP {s.maxHp} {s.chitinUpgraded ? '(+QUITINA)' : s.armorUpgraded ? '(+LIGA)' : ''} • TU {s.maxTu} • MIRA {s.accuracy} • COR {s.bravery ?? 68} • ABATES {s.kills}
                          </div>
                          <div className="roster-wpn-chip">
                            <img
                              src={assetUrl(
                                s.weaponId === 'plasma_rifle'
                                  ? 'ufo-art/item_plasma_rifle_craft.jpg'
                                  : s.weaponId === 'laser_rifle'
                                  ? 'ufo-art/wpn_laser.jpg'
                                  : s.weaponId === 'heavy_cannon'
                                  ? 'ufo-art/wpn_heavy.jpg'
                                  : 'ufo-art/wpn_rifle.jpg'
                              )}
                              alt={wpn.name}
                              loading="lazy"
                            />
                            <span>{wpn.name}</span>
                          </div>
                          <div className="roster-btns">
                            {s.status === 'ready' && (
                              <button
                                className="retro-btn sm"
                                onClick={() => {
                                  sfx.playUiClick();
                                  onToggleSoldierActive(s.id);
                                }}
                              >
                                {s.activeInSquad ? 'MOVER P/ RESERVA' : 'ESCALAR P/ FALCÃO-1'}
                              </button>
                            )}
                            {!s.armorUpgraded && !s.chitinUpgraded && (campaign.inventory.armor_alloy || 0) > 0 && (
                              <button
                                className="retro-btn sm toggled"
                                onClick={() => {
                                  sfx.playKneel();
                                  onEquipSoldier(s.id, 'armor_alloy');
                                }}
                              >
                                🛡️ EQUIPAR COLETE (+25 HP)
                              </button>
                            )}
                            {!s.chitinUpgraded && (campaign.inventory.armor_chitin || 0) > 0 && (
                              <button
                                className="retro-btn sm fire"
                                onClick={() => {
                                  sfx.playKneel();
                                  onEquipSoldier(s.id, 'armor_chitin');
                                }}
                              >
                                🪲 EQUIPAR QUITINA (+{s.armorUpgraded ? 20 : 45} HP)
                              </button>
                            )}
                            {s.weaponId !== 'plasma_rifle' && (campaign.inventory.plasma_rifle_craft || 0) > 0 && (
                              <button
                                className="retro-btn sm fire"
                                onClick={() => {
                                  sfx.playReload();
                                  onEquipSoldier(s.id, 'plasma_rifle_craft');
                                }}
                              >
                                ⚡ EQUIPAR PLASMA
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </section>

            <section className="hq-card">
              <div className="card-hdr">
                <span>MEMORIAL DOS CAÍDOS — DIVISÃO S-94</span>
                <span className="tag-red">{campaign.memorial.length} BAIXAS</span>
              </div>
              {campaign.memorial.length === 0 ? (
                <div className="empty-box">
                  Nenhum agente perdido até o momento. Mantenha o esquadrão vivo — no <strong>Modo Clássico</strong>, cada baixa é permanente!
                </div>
              ) : (
                <div className="memorial-list">
                  {campaign.memorial.map((m, i) => (
                    <div key={i} className="memorial-item">
                      <strong>✝ [{m.rank}] {m.name}</strong>
                      <span>Dia {m.day} • {m.mission} • {m.kills} alienígenas abatidos</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* AIR INTERCEPTION 1994 CRT MODAL */}
      {interceptContact && (
        <InterceptionModal
          contact={interceptContact}
          interceptor={campaign.interceptor}
          onFinish={(outcome) => {
            const finished = interceptContact;
            setInterceptContact(null);
            onInterceptionComplete(finished.id, outcome);
            // Play post-interception crash spiral or escape/RTB animation right on the Radar!
            setRadarEvent({
              type: outcome.result === 'shot_down' ? 'crash' : 'escape',
              contactId: finished.id,
              ufoTypeId: finished.ufoTypeId,
              x: finished.x,
              y: finished.y,
              startTime: performance.now(),
              duration: 1600,
            });
            radarTimerRef.current = setTimeout(() => setRadarEvent(null), 1600);
          }}
        />
      )}

      {/* MORAL / TACTICAL DILEMMA MODAL */}
      {pendingDilemma && (
        <div className="ufo-modal-backdrop">
          <div className="ufo-modal">
            {ART_MANIFEST.dilemmas?.[pendingDilemma.id] && (
              <div className="briefing-hero">
                <img
                  src={assetUrl(`ufo-art/${pendingDilemma.id}.jpg`)}
                  alt={pendingDilemma.title}
                />
                <div className="briefing-hero-tag">{pendingDilemma.title}</div>
              </div>
            )}
            <div className="officer-banner" style={{ borderColor: OFFICERS[pendingDilemma.officer].color }}>
              <OfficerAvatar officer={OFFICERS[pendingDilemma.officer]} />
              <div>
                <strong>{OFFICERS[pendingDilemma.officer].name}</strong>
                <p>{pendingDilemma.text}</p>
              </div>
            </div>
            <div className="dilemma-choices">
              {pendingDilemma.choices.map((ch) => (
                <button
                  key={ch.id}
                  className="retro-btn dilemma-btn"
                  onClick={() => {
                    sfx.playTurnChime();
                    onResolveDilemma(pendingDilemma.id, ch.id);
                  }}
                >
                  <span>▶ {ch.label}</span>
                  <small>{ch.effectText}</small>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CAMPAIGN ENDING EPILOGUE MODAL */}
      {campaign.ending && ENDINGS[campaign.ending] && (
        <div className="ufo-modal-backdrop">
          <div className="ufo-modal" style={{ borderColor: ENDINGS[campaign.ending].accent }}>
            <div className="briefing-hero">
              <img
                src={assetUrl(
                  campaign.ending === 'truth'
                    ? 'ufo-art/ending_truth.jpg'
                    : campaign.ending === 'silence'
                    ? 'ufo-art/ending_silence.jpg'
                    : 'ufo-art/ending_defeat.jpg'
                )}
                alt={ENDINGS[campaign.ending].title}
              />
              <div className="briefing-hero-tag" style={{ color: ENDINGS[campaign.ending].accent }}>
                {ENDINGS[campaign.ending].tag}
              </div>
            </div>
            <h2>{ENDINGS[campaign.ending].title}</h2>
            <p>{ENDINGS[campaign.ending].text}</p>
            <div className="debrief-stats">
              <div>
                <span>Dias de Operação</span>
                <strong>{campaign.day}</strong>
              </div>
              <div>
                <span>Missões Vencidas</span>
                <strong>{campaign.missionsCompleted}</strong>
              </div>
              <div>
                <span>OVNIs Abatidos (Águia-1)</span>
                <strong>{campaign.interceptor.kills}</strong>
              </div>
            </div>
            <button className="retro-btn launch-btn" onClick={onResetCampaign}>
              🔄 NOVA CAMPANHA — SETOR 94
            </button>
          </div>
        </div>
      )}

      {/* ALIEN CONTAINMENT BREAKOUT EMERGENCY MODAL */}
      {campaign.lastBreakoutEvent && !campaign.ending && (
        <div className="ufo-modal-backdrop">
          <div className="ufo-modal defeat" style={{ borderColor: '#ff4d4f' }}>
            <div className="modal-tag" style={{ color: '#ff6b6b' }}>
              🚨 EMERGÊNCIA INTERNA // DIA {campaign.lastBreakoutEvent.day}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, margin: '8px 0 12px' }}>
              <img
                src={assetUrl(`ufo-art/sprites/${campaign.lastBreakoutEvent.species || 'sectoid'}.png`)}
                alt={campaign.lastBreakoutEvent.name}
                style={{
                  width: 72,
                  height: 72,
                  imageRendering: 'pixelated',
                  background: 'rgba(40, 8, 12, 0.85)',
                  border: '2px solid #ff4d4f',
                  borderRadius: 10,
                  padding: 4,
                }}
              />
              <div style={{ textAlign: 'left' }}>
                <h2 style={{ margin: 0, color: '#ff6b6b' }}>FUGA DA CONTENÇÃO!</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13 }}>
                  <strong>{campaign.lastBreakoutEvent.name}</strong> rompeu a câmara de vidro e causou estragos antes de ser neutralizado pela segurança!
                </p>
              </div>
            </div>
            <div
              style={{
                background: 'rgba(60, 12, 16, 0.55)',
                border: '1px solid rgba(255, 77, 79, 0.45)',
                borderRadius: 8,
                padding: '10px 12px',
                color: '#ffd8a8',
                fontSize: 13,
                marginBottom: 14,
              }}
            >
              <strong>Danos registrados:</strong> {campaign.lastBreakoutEvent.damageSummary}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                className="retro-btn launch-btn"
                style={{ flex: 1 }}
                disabled={readySquad.length === 0}
                onClick={() => {
                  sfx.playDropshipAlarm();
                  onHuntBreakout?.(campaign.lastBreakoutEvent);
                }}
              >
                ⚔️ CAÇAR FUGITIVO NA BASE S-94 ({readySquad.length} AGENTES)
              </button>
              <button
                className="retro-btn"
                onClick={() => {
                  sfx.playUiClick();
                  onDismissBreakout?.();
                }}
              >
                🛡️ DEIXAR SEGURANÇA CONTER
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
