import React, { useState } from 'react';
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
  const [menuOpen, setMenuOpen] = useState(false);
  const squadTotal = hud?.xcom?.length ?? 4;

  return (
    <header className="ufo-topbar modern-topbar">
      {/* Left: Compact Mission & Tactical Telemetry Pill */}
      <div className="tb-pill tb-left">
        {onReturnToHQ && (
          <button
            className="tb-icon-btn"
            onClick={onReturnToHQ}
            title={isCampaignMode ? 'Voltar ao QG Divisão S-94' : 'Voltar ao Menu'}
          >
            ←
          </button>
        )}
        <div className="tb-title-group">
          <span className="tb-game-name">Sector 94</span>
          <span className="tb-sub">{missionSubtitle || 'Fazenda Noturna'}</span>
        </div>
        <div className="tb-divider" />
        <div className="tb-metrics">
          <span className="tb-metric" title="Turno atual">
            <i className="dot amber" />
            <small>T</small>
            <b>{hud?.turn ?? 1}</b>
          </span>
          <span className="tb-metric" title="Agentes ativos">
            <i className="dot green" />
            <b>
              {hud?.aliveXcom ?? squadTotal}/{squadTotal}
            </b>
          </span>
          <span className="tb-metric" title="Hostis restantes">
            <i className="dot red" />
            <b>{hud?.aliveAliens ?? 6}</b>
          </span>
        </div>
      </div>

      {/* Center: Spotted Alien Alert Chips (only visible when enemies are in LOS!) */}
      {hud?.visibleAliens?.length > 0 && (
        <div className="tb-pill tb-spotted">
          <span className="spotted-lbl">Avistados</span>
          {hud.visibleAliens.map((al, i) => (
            <button
              key={al.id}
              className="spotted-btn"
              title={`Centralizar em ${al.name} (${al.hp}/${al.maxHp} HP)`}
              onClick={() => onCenterOn(al.x, al.y)}
            >
              <Icon name="alien" size={13} />
              <span>{i + 1}</span>
            </button>
          ))}
        </div>
      )}

      {/* Right: Clean Radar Toggle + Single Settings Popover Button */}
      <div className="tb-pill tb-right">
        <button
          className={`tb-icon-btn ${radarVisible ? 'active' : ''}`}
          onClick={onToggleRadar}
          title="Mostrar/ocultar Radar"
        >
          <Icon name="radar" size={16} />
        </button>
        {!isCampaignMode && (
          <button
            className="tb-icon-btn"
            onClick={onNewMission}
            title="Próximo bioma / novo mapa"
          >
            ↻
          </button>
        )}
        <button
          className={`tb-icon-btn ${menuOpen ? 'active' : ''}`}
          onClick={() => setMenuOpen((v) => !v)}
          title="Opções & Controles"
        >
          ⚙
        </button>

        {menuOpen && (
          <div className="tb-settings-popover">
            <div className="tb-pop-title">Opções</div>
            <button
              className={`tb-pop-row ${viewMode === 'hd2d' ? 'on' : ''}`}
              onClick={onToggleViewMode}
            >
              <span>Modo Gráfico</span>
              <strong>{viewMode === 'hd2d' ? '2.5D HD-2D' : '2D Clássico'}</strong>
            </button>
            <button
              className={`tb-pop-row ${musicEnabled ? 'on' : ''}`}
              onClick={onToggleMusic}
            >
              <span>Trilha Sonora</span>
              <strong>{musicEnabled ? 'Ligada' : 'Muda'}</strong>
            </button>
            <button
              className={`tb-pop-row ${!muted ? 'on' : ''}`}
              onClick={onToggleMute}
            >
              <span>Efeitos (SFX)</span>
              <strong>{muted ? 'Mudo' : 'Ligado'}</strong>
            </button>
            <button
              className={`tb-pop-row ${crtEnabled ? 'on' : ''}`}
              onClick={onToggleCrt}
            >
              <span>Filtro CRT</span>
              <strong>{crtEnabled ? 'Ligado' : 'Desligado'}</strong>
            </button>
            <div className="tb-pop-sep" />
            <button
              className="tb-pop-row"
              onClick={() => {
                setMenuOpen(false);
                onToggleHelp();
              }}
            >
              <span>Manual &amp; Atalhos</span>
              <strong>?</strong>
            </button>
            {onSwitchGame && (
              <button
                className="tb-pop-row"
                onClick={() => {
                  setMenuOpen(false);
                  onSwitchGame();
                }}
              >
                <span>Super Astro World</span>
                <strong>→</strong>
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
