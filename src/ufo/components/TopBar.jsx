import React from 'react';
import Icon from './Icon';
import './UiKit.css';

export default function TopBar({
  hud,
  missionSubtitle,
  isCampaignMode,
  onReturnToHQ,
  viewMode,
  onToggleViewMode,
  crtEnabled,
  onToggleCrt,
  musicEnabled,
  onToggleMusic,
  muted,
  onToggleMute,
  radarVisible,
  onToggleRadar,
  onToggleHelp,
  onNewMission,
  onCenterOn,
  onSwitchGame,
}) {
  const squadTotal = hud?.xcom?.length ?? 4;
  return (
    <header className="ufo-topbar">
      <div className="ufo-brand">
        <span className="ufo-badge">{isCampaignMode ? 'DIVISÃO S-94 // 1994' : 'X-COM // 1994'}</span>
        <h1>UFO: SECTOR 94</h1>
        <span className="ufo-loc">{missionSubtitle || 'QUEDA DE OVNI — FAZENDA NOTURNA'}</span>
      </div>

      <div className="ufo-top-stats">
        <div className="stat-chip">
          <span className="lbl">TURNO</span>
          <span className="val amber">{hud?.turn ?? 1}</span>
        </div>
        <div className="stat-chip">
          <span className="lbl">ESQUADRÃO</span>
          <span className="val green">
            {hud?.aliveXcom ?? squadTotal}/{squadTotal}
          </span>
        </div>
        <div className="stat-chip">
          <span className="lbl">HOSTIS</span>
          <span className="val red">{hud?.aliveAliens ?? 6}</span>
        </div>

        {/* Iconic 1994 X-COM Spotted Alien Red Alert Buttons */}
        {hud?.visibleAliens?.length > 0 && (
          <div className="spotted-bar">
            <span className="spotted-lbl">AVISTADOS:</span>
            {hud.visibleAliens.map((al, i) => (
              <button
                key={al.id}
                className="spotted-btn"
                title={`Centralizar em ${al.name} (${al.hp}/${al.maxHp} HP)`}
                onClick={() => onCenterOn(al.x, al.y)}
              >
                <Icon name="alien" size={14} />{i + 1}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="ufo-top-actions">
        <button
          className={`mini-btn ${viewMode === 'hd2d' ? 'hd2d-chip' : ''}`}
          onClick={onToggleViewMode}
          title="Alternar entre 2.5D HD-2D (Three.js Diorama) e 2D Clássico 1994"
        >
          {viewMode === 'hd2d' ? '✨ 2.5D' : '👾 2D'}
        </button>
        <button
          className={`mini-btn ${radarVisible ? 'active-chip' : ''}`}
          onClick={onToggleRadar}
          title="Mostrar/ocultar Mini-mapa Radar tático"
        >
          <Icon name="radar" size={14} /> RADAR
        </button>
        <button
          className={`mini-btn ${musicEnabled ? 'active-chip' : ''}`}
          onClick={onToggleMusic}
          title="Ativar/desativar trilha sonora Dark-Synth 1994"
        >
          <Icon name="music" size={14} /> {musicEnabled ? 'TRILHA' : 'MUDO'}
        </button>
        <button className="mini-btn" onClick={onToggleMute} title="Ativar/desativar efeitos sonoros">
          <Icon name={muted ? 'mute' : 'sound'} size={14} /> SFX
        </button>
        <button
          className={`mini-btn ${crtEnabled ? 'active-chip' : ''}`}
          onClick={onToggleCrt}
          title="Ativar/desativar scanlines de monitor CRT 1994"
        >
          📺 CRT
        </button>
        <button className="mini-btn" onClick={onToggleHelp}>
          ❓
        </button>
        {!isCampaignMode && (
          <button className="mini-btn" onClick={onNewMission} title="Gerar novo mapa">
            🔄
          </button>
        )}
        {onReturnToHQ && (
          <button
            className="mini-btn"
            onClick={onReturnToHQ}
            title={isCampaignMode ? 'Abortar e retornar ao QG Divisão S-94' : 'Voltar ao Menu Principal'}
          >
            {isCampaignMode ? '⬅ QG S-94' : '⬅ MENU'}
          </button>
        )}
        {onSwitchGame && (
          <button className="mini-btn switch-btn" onClick={onSwitchGame}>
            🚀 ASTRO
          </button>
        )}
      </div>
    </header>
  );
}
