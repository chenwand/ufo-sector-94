import React from 'react';

export default function MissionModals({
  phase,
  hud,
  alienBanner,
  showHelp,
  onCloseHelp,
  onStartMission,
  onNewMission,
}) {
  return (
    <>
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
              <img src="/ufo-art/briefing_crash.jpg" alt="Queda de OVNI na Fazenda" />
              <div className="briefing-hero-tag">INTERCEPTAÇÃO CONFIRMADA // SETOR 94</div>
            </div>
            <h2>OPERAÇÃO: FAZENDA NOTURNA</h2>
            <p>
              Nosso radar abateu um <strong>OVNI Batedor</strong> sobre uma zona rural à noite. O transporte{' '}
              <em>Skyranger-1</em> pousou no quadrante Sudoeste com 4 agentes X-COM.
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
                <strong>💥 CENÁRIO DESTRUTÍVEL &amp; FLARES</strong>
                <span>
                  Granadas incendeiam cercas, feno e o celeiro. Use <strong>Flares [F]</strong> para clarear
                  a noite e veja os <strong>escudos de cobertura</strong> ao passar o mouse!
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
            <button className="retro-btn launch-btn" onClick={onNewMission}>
              🔄 JOGAR NOVA MISSÃO
            </button>
          </div>
        </div>
      )}
    </>
  );
}
