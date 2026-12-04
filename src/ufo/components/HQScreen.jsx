import React, { useState } from 'react';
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
  final_bunker: 'monolith',
};

// Hand-drawn sector terrain: river, ridge hills, roads, forests & the Monolith valley
function SectorTerrain() {
  const trees = [
    [12, 20], [16, 24], [9, 30], [20, 14], [30, 22], [34, 30], [58, 18], [64, 12], [70, 20],
    [88, 40], [92, 48], [84, 54], [50, 82], [56, 88], [64, 84], [38, 76], [32, 90], [90, 86],
  ];
  return (
    <svg className="sector-terrain" viewBox="0 0 100 100" preserveAspectRatio="none">
      <defs>
        <linearGradient id="riverG" x1="0" x2="1">
          <stop offset="0" stopColor="#14425a" />
          <stop offset="1" stopColor="#1d6a82" />
        </linearGradient>
      </defs>
      <path d="M0 8 C 20 4, 30 12, 42 8 S 70 2, 100 10 L100 0 L0 0Z" fill="#0d1f1a" opacity="0.8" />
      <path d="M52 100 C 54 82, 40 74, 48 58 S 66 42, 60 28 S 74 10, 72 0 L 76 0 C 78 12, 66 28, 70 42 S 56 62, 54 76 S 62 90, 58 100Z" fill="url(#riverG)" opacity="0.7" />
      <path d="M0 44 C 18 38, 30 50, 46 44 S 80 40, 100 48" fill="none" stroke="#6b5a3a" strokeWidth="1" strokeDasharray="3 1.5" opacity="0.85" />
      <path d="M16 82 C 28 70, 34 64, 46 60 S 70 66, 78 70" fill="none" stroke="#6b5a3a" strokeWidth="0.8" strokeDasharray="3 1.5" opacity="0.7" />
      <path d="M46 44 L 46 42 C 50 34, 62 30, 74 26" fill="none" stroke="#6b5a3a" strokeWidth="0.7" strokeDasharray="2 1.5" opacity="0.7" />
      {[[20, 56, 11], [66, 58, 14], [84, 22, 10]].map(([cx, cy, r], i) => (
        <g key={i} fill="none" stroke="#2f5d46" strokeWidth="0.35" opacity="0.8">
          <ellipse cx={cx} cy={cy} rx={r} ry={r * 0.6} />
          <ellipse cx={cx} cy={cy} rx={r * 0.66} ry={r * 0.4} />
          <ellipse cx={cx} cy={cy} rx={r * 0.3} ry={r * 0.18} />
        </g>
      ))}
      {trees.map(([x, y], i) => (
        <path key={i} d={`M${x} ${y - 2.2} l1.4 3.2 h-2.8z`} fill="#1f5a3a" opacity="0.9" />
      ))}
      <rect x="40" y="38" width="3" height="2" fill="#2d3b4a" />
      <rect x="44" y="40" width="2.4" height="1.6" fill="#2d3b4a" />
      <rect x="38.5" y="41" width="2" height="1.6" fill="#2d3b4a" />
      <path d="M75 66 l3 -4 l3 4z" fill="#22303c" stroke="#5cff9d" strokeWidth="0.3" />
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
  onResolveDilemma,
  onResetCampaign,
  onQuickSkirmish,
  onSwitchGame,
  musicEnabled,
  onToggleMusic,
  muted,
  onToggleMute,
}) {
  const [tab, setTab] = useState('radar'); // 'radar' | 'research' | 'hangar' | 'barracks'
  const [interceptContact, setInterceptContact] = useState(null);
  const [openDossierId, setOpenDossierId] = useState(null);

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

      {/* 4 CLASSIC STRATEGIC HQ TABS */}
      <nav className="hq-nav">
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
                <SectorTerrain />
                <div className="sector-sweep" />
                <div className="sector-base-pin" style={{ left: '16%', top: '82%' }}>
                  <span><Icon name="star" size={14} /> BASE S-94</span>
                </div>

                {SECTOR_ZONES.map((z) => (
                  <div key={z.id} className="sector-zone-label" style={{ left: `${z.x}%`, top: `${z.y}%` }}>
                    {z.name}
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
                        if (campaign.interceptor.repairCycles === 0) setInterceptContact(ct);
                      } else if (readySquad.length > 0) {
                        onLaunchMission(ct);
                      }
                    }}
                  >
                    <span className="blip-icon">
                      <Icon name={CONTACT_ICON[ct.kind] || 'alien'} size={20} />
                    </span>
                    <span className="blip-txt">{ct.label}</span>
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
                    return (
                      <div key={ct.id} className={`op-item ${ct.kind}`}>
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
                                disabled={campaign.interceptor.repairCycles > 0}
                                onClick={() => {
                                  sfx.playUiClick();
                                  setInterceptContact(ct);
                                }}
                              >
                                <Icon name="plane" size={16} /> DECOLAR INTERCEPTADOR ({campaign.interceptor.name})
                              </button>
                              <button
                                className="retro-btn"
                                onClick={() => {
                                  sfx.playUiClick();
                                  onInterceptionComplete(ct.id, {
                                    result: 'escaped',
                                    interceptorHp: campaign.interceptor.hp,
                                  });
                                }}
                              >
                                ⏳ DEIXAR POUSAR
                              </button>
                            </>
                          ) : (
                            <button
                              className="retro-btn launch-btn"
                              disabled={readySquad.length === 0}
                              onClick={() => {
                                sfx.playTurnChime();
                                onLaunchMission(ct);
                              }}
                            >
                              <Icon name="dropship" size={16} /> LANÇAR FALCÃO-1 ({readySquad.length} AGENTES)
                            </button>
                          )}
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
                {ART_MANIFEST.covers.hangar && (
                  <img
                    className="hangar-hero-img"
                    src={assetUrl('ufo-art/hangar_aguia.jpg')}
                    alt="Hangar do Interceptador Águia-1"
                  />
                )}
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
                            <strong>[{s.rank}] {s.name}</strong>
                            <span className={`status-pill ${s.status}`}>
                              {s.status === 'ready'
                                ? s.activeInSquad
                                  ? 'NO ESQUADRÃO'
                                  : 'RESERVA'
                                : `ENFERMARIA (${s.woundedMissions}d)`}
                            </span>
                          </div>
                          <div className="roster-meta">
                            HP {s.maxHp} {s.armorUpgraded ? '(+LIGA)' : ''} • TU {s.maxTu} • MIRA {s.accuracy} • ABATES {s.kills} • ARMA: {wpn.name}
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
                            {!s.armorUpgraded && (campaign.inventory.armor_alloy || 0) > 0 && (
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
            const cid = interceptContact.id;
            setInterceptContact(null);
            onInterceptionComplete(cid, outcome);
          }}
        />
      )}

      {/* MORAL / TACTICAL DILEMMA MODAL */}
      {pendingDilemma && (
        <div className="ufo-modal-backdrop">
          <div className="ufo-modal">
            <div className="modal-tag">{pendingDilemma.title}</div>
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
    </div>
  );
}
