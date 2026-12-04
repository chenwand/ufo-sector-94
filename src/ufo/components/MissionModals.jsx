import React from 'react';
import { ART_MANIFEST, assetUrl } from '../renderer/artManifest';
import { WEAPONS } from '../engine/constants';

const SHIP_CLASS_LABEL = {
  scout: 'OVNI Batedor (7×7 · 1 Porta · 1 Reator)',
  harvester: 'Sonda de Colheita (9×9 · 2 Portas · 2 Câmaras)',
  heavy_transport: 'Transporte Pesado (11×11 · 2 Portas · 2 Reatores)',
};

const BIOME_DESC = {
  farm_night: 'Fazendas do Oeste — terreno aberto rural com cercas e celeiros.',
  blackout_town: 'Vila em Blackout — cruzamento urbano, carros e postes apagados.',
  dam_industrial: 'Represa Norte — canal hidrelétrico com 2 pontes metálicas táticas.',
  bunker_1962: 'Bunker 1962 — complexo subterrâneo de concreto ao redor do Monólito.',
};

export default function MissionModals({
  phase,
  hud,
  alienBanner,
  showHelp,
  onCloseHelp,
  onStartMission,
  onNewMission,
  campaignMission,
  onMissionComplete,
  onReturnToHQ,
}) {
  const isCampaign = Boolean(campaignMission);
  const squadTotal = hud?.xcom?.length ?? 4;
  const alienTotal = hud?.stats?.totalAliens ?? campaignMission?.alienCount ?? 6;

  const briefingTag = !isCampaign
    ? 'INTERCEPTAÇÃO CONFIRMADA // SETOR 94'
    : campaignMission.kind === 'final_bunker'
    ? 'OPERAÇÃO FINAL // BUNKER 1962'
    : campaignMission.kind === 'landed_ufo'
    ? 'OVNI POUSADO INTACTO // +50% SAQUE'
    : 'QUEDA CONFIRMADA // FALCÃO-1';

  const briefingTitle = !isCampaign
    ? 'OPERAÇÃO: FAZENDA NOTURNA'
    : campaignMission.label.toUpperCase();

  const briefingDesc = !isCampaign
    ? 'Nosso radar abateu um OVNI Batedor sobre uma zona rural à noite. O transporte Falcão-1 pousou no quadrante Sudoeste com 4 agentes.'
    : campaignMission.kind === 'final_bunker'
    ? 'A câmara externa do Bunker de 1962 foi localizada! A guarda de elite alienígena protege o núcleo do Sinal. Neutralize todas as ameaças para silenciar o Monólito de uma vez por todas!'
    : campaignMission.kind === 'landed_ufo'
    ? 'A nave hostil pousou intacta sem brechas no casco. A tripulação completa está em alerta, mas a recuperação de Isótopo-115 e Ligas rende +50% de saque!'
    : 'O interceptador Águia-1 derrubou o alvo no Setor 94! O casco sofreu brecha na queda e alguns alienígenas estão feridos. Assegure os destroços!';

  return (
    <>
      {/* Classic 1994 HIDDEN MOVEMENT Screen / Alert Banner */}
      {phase === 'alien' && alienBanner && (
        alienBanner === 'MOVIMENTO OCULTO...' ? (
          <div className="hidden-movement-card">
            <div className="hm-art-frame">
              <img src={assetUrl('ufo-art/hidden_movement.jpg')} alt="Movimento Oculto" />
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

      {/* Quick Controls Overlay */}
      {showHelp && (
        <div className="help-popover">
          <div className="help-head">
            <span>MANUAL TÁTICO — SECTOR 94</span>
            <button onClick={onCloseHelp}>✕</button>
          </div>
          <ul>
            <li>
              <strong>Clique Esq:</strong> Mover / Selecionar soldado / Abrir porta do OVNI (adjacente) / Atirar
            </li>
            <li>
              <strong>Clique Dir:</strong> Cancelar mira ou girar soldado (1 TU) — Arrastar move a câmera
            </li>
            <li>
              <strong>WASD / Setas:</strong> Mover câmera | <strong>Q / E:</strong> Girar diorama 3D |{' '}
              <strong>Scroll:</strong> Zoom
            </li>
            <li>
              <strong>1 / 2 / 3:</strong> Snap / Aimed / Auto | <strong>G:</strong> Granada |{' '}
              <strong>F:</strong> Flare Noturno | <strong>K:</strong> Ajoelhar (+15% mira)
            </li>
            <li>
              <strong>R:</strong> Recarregar | <strong>H:</strong> Medikit | <strong>TAB:</strong> Próximo
              soldado | <strong>ENTER:</strong> Fim do turno
            </li>
            <li>
              <strong>Escudos de Cobertura &amp; Radar:</strong> Passe o mouse sobre um quadrado para ver os
              escudos de cobertura antes de andar; clique no <em>Radar</em> para saltar a câmera!
            </li>
          </ul>
        </div>
      )}

      {/* MISSION BRIEFING MODAL (1994 X-COM STYLE) */}
      {phase === 'briefing' && (
        <div className="ufo-modal-backdrop">
          <div className="ufo-modal">
            <div className="briefing-hero">
              <img
                src={
                  campaignMission?.kind === 'final_bunker' && ART_MANIFEST.covers.bunker
                    ? assetUrl('ufo-art/briefing_bunker.jpg')
                    : campaignMission?.kind === 'landed_ufo' && campaignMission?.ufoTypeId
                    ? assetUrl(`ufo-art/ufo_${campaignMission.ufoTypeId}.jpg`)
                    : campaignMission?.biome === 'dam_industrial' && ART_MANIFEST.covers.dam
                    ? assetUrl('ufo-art/briefing_dam.jpg')
                    : campaignMission?.ufoTypeId
                    ? assetUrl(`ufo-art/ufo_${campaignMission.ufoTypeId}.jpg`)
                    : assetUrl('ufo-art/briefing_crash.jpg')
                }
                alt="Briefing Tático — Setor 94"
              />
              <div className="briefing-hero-tag">{briefingTag}</div>
            </div>
            <h2>{briefingTitle}</h2>
            <p>{briefingDesc}</p>
            {hud?.xcom?.length > 0 && (
              <div className="briefing-squad-strip">
                <div className="bs-hdr">
                  ESQUADRÃO EMBARCADO NO FALCÃO-1 ({hud.xcom.length} AGENTES)
                </div>
                <div className="bs-list">
                  {hud.xcom.map((s) => {
                    const wpn = WEAPONS[s.weaponId] || WEAPONS.rifle;
                    return (
                      <div key={s.id} className="bs-chip">
                        <img
                          src={assetUrl(`ufo-art/${s.portraitId || s.id}.jpg`)}
                          alt={s.name}
                        />
                        <div>
                          <strong>{s.name}</strong>
                          <small>
                            {wpn.name} · {s.maxHp} HP
                          </small>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="briefing-grid">
              <div>
                <strong>🎯 OBJETIVO &amp; SETOR</strong>
                <span>
                  {BIOME_DESC[campaignMission?.biome] || BIOME_DESC.farm_night}{' '}
                  {campaignMission?.ufoTypeId && campaignMission?.kind !== 'final_bunker'
                    ? `Alvo: ${SHIP_CLASS_LABEL[campaignMission.ufoTypeId] || 'OVNI Hostil'}. `
                    : ''}
                  Neutralize os {alienTotal} hostis.
                  {campaignMission?.accuracyBonus > 0
                    ? ` (+${campaignMission.accuracyBonus}% mira via Autópsia!)`
                    : ''}
                </span>
              </div>
              <div>
                <strong>⚡ REGRAS CLÁSSICAS 1994</strong>
                <span>
                  Tudo custa <em>Time Units (TU)</em>. Guarde TU no fim do turno para disparar{' '}
                  <strong>Tiros de Reação</strong> no turno inimigo!
                </span>
              </div>
            </div>
            <button className="retro-btn launch-btn" onClick={onStartMission}>
              ▶ INICIAR MISSÃO TÁTICA
            </button>
          </div>
        </div>
      )}

      {/* VICTORY / DEFEAT DEBRIEFING MODAL */}
      {(phase === 'victory' || phase === 'defeat') && hud && (
        <div className="ufo-modal-backdrop">
          <div className={`ufo-modal ${phase}`}>
            <div className="modal-tag">
              {isCampaign ? 'RELATÓRIO DE OPERAÇÃO — DIVISÃO S-94' : 'RELATÓRIO DA MISSÃO — X-COM HQ'}
            </div>
            <h2>{phase === 'victory' ? '🏆 MISSÃO CUMPRIDA!' : '💀 ESQUADRÃO PERDIDO'}</h2>
            <p>
              {phase === 'victory'
                ? 'O OVNI foi assegurado! Isótopo-115, Ligas Alienígenas e dados táticos prontos para o QG.'
                : 'A força alienígena dominou o local. O Conselho registra o recuo e o Sinal se intensifica.'}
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
              {(hud.stats.aliensCaptured || 0) > 0 && (
                <div>
                  <span>⚡ Capturados Vivos</span>
                  <strong style={{ color: '#38bdf8' }}>{hud.stats.aliensCaptured}</strong>
                </div>
              )}
              {(hud.stats.aliensFled || 0) > 0 && (
                <div>
                  <span>🏃 Fugiram em Pânico</span>
                  <strong style={{ color: '#ffd43b' }}>{hud.stats.aliensFled}</strong>
                </div>
              )}
              {(hud.stats.totalCivilians || 0) > 0 && (
                <div>
                  <span>🛟 Civis Resgatados</span>
                  <strong style={{ color: '#69db7c' }}>
                    {hud.stats.civiliansSaved || 0} / {hud.stats.totalCivilians}
                  </strong>
                </div>
              )}
              <div>
                <span>Soldados Sobreviventes</span>
                <strong>
                  {hud.aliveXcom} / {squadTotal}
                </strong>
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
            {isCampaign && onMissionComplete ? (
              <button className="retro-btn launch-btn" onClick={onMissionComplete}>
                ↩ RETORNAR AO QG DIVISÃO S-94
              </button>
            ) : (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button className="retro-btn launch-btn" style={{ flex: 1 }} onClick={onNewMission}>
                  🔄 JOGAR NOVA MISSÃO
                </button>
                {onReturnToHQ && (
                  <button className="retro-btn" onClick={onReturnToHQ}>
                    📋 VOLTAR AO MENU
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
