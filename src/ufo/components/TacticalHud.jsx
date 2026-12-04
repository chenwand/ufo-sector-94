import React, { useState } from 'react';
import Icon from './Icon';
import { assetUrl } from '../renderer/artManifest';
import './UiKit.css';
import {
  WEAPONS,
  TU_COSTS,
  GRENADE_SPEC,
  FLARE_SPEC,
  getShotTuCost,
} from '../engine/constants';

export default function TacticalHud({
  hud,
  selectedId,
  actionMode,
  phase,
  reservedVal,
  logs,
  onSelectSoldier,
  onSetActionMode,
  onReload,
  onToggleKneel,
  onCycleReserve,
  onNextSoldier,
  onEndTurn,
}) {
  const [mobileExpanded, setMobileExpanded] = useState(false);
  const sel = hud?.selected;
  const selWeapon = sel ? WEAPONS[sel.weaponId] : null;

  return (
    <footer className={`ufo-hud ${mobileExpanded ? 'mobile-open' : 'mobile-compact'}`}>
      {/* Mobile / iPhone 1-Row Quick Action Dock (hidden on desktop) */}
      {sel && selWeapon && (
        <div className="mobile-quick-bar">
          <button
            className="mq-sol-btn"
            onClick={onNextSoldier}
            disabled={phase !== 'player'}
            title="Trocar soldado"
          >
            <img src={assetUrl(`ufo-art/${sel.portraitId || sel.id}.jpg`)} alt={sel.name} />
            <div className="mq-bars">
              <span>{sel.name.split(' ')[1] || sel.name}</span>
              <small>
                HP {sel.hp} • TU {sel.tu}
              </small>
            </div>
          </button>

          <button
            className={`retro-btn fire mq-btn ${actionMode === 'snap' ? 'selected' : ''}`}
            disabled={
              phase !== 'player' ||
              sel.tu < getShotTuCost(sel, 'snap') ||
              (!selWeapon.infiniteAmmo && sel.ammo <= 0)
            }
            onClick={() => onSetActionMode(actionMode === 'snap' ? 'move' : 'snap')}
          >
            <Icon name="snap" size={16} />
            <span>SNAP</span>
          </button>

          <button
            className={`retro-btn fire mq-btn ${actionMode === 'aimed' ? 'selected' : ''}`}
            disabled={
              phase !== 'player' ||
              sel.tu < getShotTuCost(sel, 'aimed') ||
              (!selWeapon.infiniteAmmo && sel.ammo <= 0)
            }
            onClick={() => onSetActionMode(actionMode === 'aimed' ? 'move' : 'aimed')}
          >
            <Icon name="aimed" size={16} />
            <span>MIRA</span>
          </button>

          <button
            className={`retro-btn explosive mq-btn ${actionMode === 'grenade' ? 'selected' : ''}`}
            disabled={phase !== 'player' || sel.grenades <= 0 || sel.tu < GRENADE_SPEC.tuCost}
            onClick={() => onSetActionMode(actionMode === 'grenade' ? 'move' : 'grenade')}
          >
            <Icon name="grenade" size={16} />
            <span>({sel.grenades})</span>
          </button>

          <button
            className="retro-btn end-turn mq-btn"
            disabled={phase !== 'player'}
            onClick={onEndTurn}
          >
            <Icon name="endturn" size={16} />
            <span>FIM</span>
          </button>

          <button
            className="retro-btn mq-btn"
            onClick={() => setMobileExpanded((v) => !v)}
          >
            <span>{mobileExpanded ? '▼' : '▲'}</span>
          </button>
        </div>
      )}
      {/* LEFT: SQUAD ROSTER + SELECTED SOLDIER STATS */}
      <div className="hud-panel hud-squad">
        <div className="squad-tabs">
          {hud?.xcom?.map((s, idx) => (
            <button
              key={s.id}
              className={`squad-tab ${s.id === selectedId ? 'active' : ''} ${!s.alive ? 'dead' : ''}`}
              onClick={() => s.alive && onSelectSoldier(s.id, true)}
              disabled={!s.alive}
            >
              <div className="sq-top">
                <img className="sq-thumb" src={assetUrl(`ufo-art/${s.portraitId || s.id}.jpg`)} alt={s.name} />
                <span className="sq-num">#{idx + 1}</span>
              </div>
              <span className="sq-name">{s.name.split(' ')[1] || s.name}</span>
              {s.alive ? (
                <span className="sq-mini-bars">
                  <i style={{ width: `${(s.hp / s.maxHp) * 100}%`, background: '#ff5252' }} />
                  <i style={{ width: `${(s.tu / s.maxTu) * 100}%`, background: '#52e052' }} />
                </span>
              ) : (
                <span className="sq-kia"><Icon name="skull" size={12} /> KIA</span>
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
                <img className="sol-portrait-img" src={assetUrl(`ufo-art/${sel.portraitId || sel.id}.jpg`)} alt={sel.name} />
              </div>
              <div className="sol-meta">
                <div className="sol-name">
                  {sel.name}{' '}
                  <span className="sol-stance">{sel.kneeling ? '• AJOELHADO' : '• DE PÉ'}</span>
                </div>
                <div className="sol-role">
                  {sel.role} • MIRA {sel.accuracy} • REAÇÃO {sel.reactions}
                </div>
              </div>
            </div>

            <div className="bars-stack">
              <div className="bar-row">
                <span className="bar-lbl"><Icon name="hp" size={12} />HP</span>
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
                <span className="bar-lbl"><Icon name="tu" size={12} />TU</span>
                <div className="bar-track">
                  <div
                    className="bar-fill tu"
                    style={{ width: `${Math.round((sel.tu / sel.maxTu) * 100)}%` }}
                  />
                  {reservedVal > 0 && (
                    <div
                      className="bar-reserve-marker"
                      style={{
                        width: `${Math.min(100, Math.round((reservedVal / sel.maxTu) * 100))}%`,
                      }}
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
                  MUNIÇÃO:{' '}
                  <strong>
                    {selWeapon.infiniteAmmo ? '∞ LASER' : `${sel.ammo}/${selWeapon.maxAmmo}`}
                  </strong>
                </span>
              </div>
              {!selWeapon.infiniteAmmo && (
                <button
                  className="retro-btn sm"
                  disabled={
                    phase !== 'player' ||
                    sel.ammo >= selWeapon.maxAmmo ||
                    sel.tu < TU_COSTS.RELOAD
                  }
                  onClick={onReload}
                >
                  <Icon name="reload" size={14} /> RECARREGAR ({TU_COSTS.RELOAD} TU)
                </button>
              )}
            </div>

            <div className="action-grid">
              <button
                className={`retro-btn fire ${actionMode === 'snap' ? 'selected' : ''}`}
                disabled={
                  phase !== 'player' ||
                  sel.tu < getShotTuCost(sel, 'snap') ||
                  (!selWeapon.infiniteAmmo && sel.ammo <= 0)
                }
                onClick={() => onSetActionMode(actionMode === 'snap' ? 'move' : 'snap')}
              >
                <Icon name="snap" size={22} />
                <span>[1] SNAP</span>
                <small>{getShotTuCost(sel, 'snap')} TU</small>
              </button>

              <button
                className={`retro-btn fire ${actionMode === 'aimed' ? 'selected' : ''}`}
                disabled={
                  phase !== 'player' ||
                  sel.tu < getShotTuCost(sel, 'aimed') ||
                  (!selWeapon.infiniteAmmo && sel.ammo <= 0)
                }
                onClick={() => onSetActionMode(actionMode === 'aimed' ? 'move' : 'aimed')}
              >
                <Icon name="aimed" size={22} />
                <span>[2] AIMED</span>
                <small>{getShotTuCost(sel, 'aimed')} TU</small>
              </button>

              {selWeapon.modes.auto ? (
                <button
                  className={`retro-btn fire ${actionMode === 'auto' ? 'selected' : ''}`}
                  disabled={
                    phase !== 'player' ||
                    sel.tu < getShotTuCost(sel, 'auto') ||
                    (!selWeapon.infiniteAmmo && sel.ammo <= 0)
                  }
                  onClick={() => onSetActionMode(actionMode === 'auto' ? 'move' : 'auto')}
                >
                  <Icon name="auto" size={22} />
                  <span>[3] AUTO x3</span>
                  <small>{getShotTuCost(sel, 'auto')} TU</small>
                </button>
              ) : (
                <button className="retro-btn" disabled>
                  <Icon name="auto" size={22} />
                  <span>AUTO N/D</span>
                  <small>PESADA</small>
                </button>
              )}

              <button
                className={`retro-btn explosive ${actionMode === 'grenade' ? 'selected' : ''}`}
                disabled={phase !== 'player' || sel.grenades <= 0 || sel.tu < GRENADE_SPEC.tuCost}
                onClick={() => onSetActionMode(actionMode === 'grenade' ? 'move' : 'grenade')}
              >
                <Icon name="grenade" size={22} />
                <span>[G] GRANADA ({sel.grenades})</span>
                <small>{GRENADE_SPEC.tuCost} TU</small>
              </button>

              <button
                className={`retro-btn ${sel.kneeling ? 'toggled' : ''}`}
                disabled={phase !== 'player' || sel.tu < TU_COSTS.KNEEL}
                onClick={onToggleKneel}
              >
                <Icon name="kneel" size={22} />
                <span>[K] {sel.kneeling ? 'LEVANTAR' : 'AJOELHAR'}</span>
                <small>{TU_COSTS.KNEEL} TU</small>
              </button>

              {sel.medikits > 0 ? (
                <button
                  className={`retro-btn heal ${actionMode === 'medikit' ? 'selected' : ''}`}
                  disabled={phase !== 'player' || sel.tu < TU_COSTS.MEDIKIT}
                  onClick={() => onSetActionMode(actionMode === 'medikit' ? 'move' : 'medikit')}
                >
                  <Icon name="medikit" size={22} />
                  <span>[H] MEDIKIT ({sel.medikits})</span>
                  <small>{TU_COSTS.MEDIKIT} TU</small>
                </button>
              ) : (
                <button
                  className={`retro-btn reserve ${sel.reservedTuMode !== 'none' ? 'toggled' : ''}`}
                  disabled={phase !== 'player'}
                  onClick={onCycleReserve}
                  title="Impede que você gaste TU de movimento reservado para Tiro de Reação"
                >
                  <Icon name="reserve" size={22} />
                  <span>RESERVA: {sel.reservedTuMode.toUpperCase()}</span>
                  <small>{reservedVal > 0 ? `${reservedVal} TU` : 'LIVRE'}</small>
                </button>
              )}
            </div>

            <div className="extra-reserve-row" style={{ gap: '6px' }}>
              <button
                className={`retro-btn sm explosive ${actionMode === 'flare' ? 'selected' : ''}`}
                disabled={phase !== 'player' || (sel.flares || 0) <= 0 || sel.tu < FLARE_SPEC.tuCost}
                onClick={() => onSetActionMode(actionMode === 'flare' ? 'move' : 'flare')}
                title="Lançar sinalizador luminoso para clarear a fazenda à noite"
              >
                <Icon name="flare" size={14} /> [F] FLARE ({sel.flares || 0}) • {FLARE_SPEC.tuCost} TU
              </button>
              {sel.medikits > 0 && (
                <button
                  className={`retro-btn sm reserve ${sel.reservedTuMode !== 'none' ? 'toggled' : ''}`}
                  disabled={phase !== 'player'}
                  onClick={onCycleReserve}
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
          <button className="retro-btn" disabled={phase !== 'player'} onClick={onNextSoldier}>
            <Icon name="next" size={16} /> PRÓX. SOLDADO [TAB]
          </button>
          <button
            className="retro-btn end-turn"
            disabled={phase !== 'player'}
            onClick={onEndTurn}
          >
            <Icon name="endturn" size={16} /> ENCERRAR TURNO [ENTER]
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
  );
}
